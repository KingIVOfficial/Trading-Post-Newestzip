import { useEffect } from 'react';
import { useLocation, useParams } from 'wouter';
import { useWallet } from '@/contexts/WalletContext';
import { useGetListing, getGetListingQueryKey, useGetOffers, getGetOffersQueryKey, useAcceptOffer } from '@workspace/api-client-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatAddress, categoryLabel, chainLabel, CHAIN_COLORS } from '@/lib/utils';
import { Coins, Loader2, Check, ArrowLeft } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { MakeOfferModal } from '@/components/MakeOfferModal';
import { useQueryClient } from '@tanstack/react-query';

export default function ListingDetail() {
  const { id } = useParams<{ id: string }>();
  const { walletAddress } = useWallet();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!walletAddress) {
      setLocation('/');
    }
  }, [walletAddress, setLocation]);

  const { data: listing, isLoading, error } = useGetListing(
    id || '',
    { query: { enabled: !!walletAddress && !!id, queryKey: getGetListingQueryKey(id || '') } }
  );

  const isSeller = !!(walletAddress && listing && walletAddress.toLowerCase() === listing.sellerWallet.toLowerCase());

  const { data: offers, isLoading: isLoadingOffers } = useGetOffers(
    { listingId: id || '', requesterWallet: walletAddress || '' },
    { query: { enabled: !!walletAddress && !!id && isSeller, queryKey: getGetOffersQueryKey({ listingId: id || '', requesterWallet: walletAddress || '' }) } }
  );

  const acceptOffer = useAcceptOffer();

  const handleBuyNow = () => {
    toast({
      title: "Transaction Initiated",
      description: "Approve the transaction in your wallet to complete the purchase.",
    });
  };

  const handleAcceptOffer = (offerId: string) => {
    if (!walletAddress) return;
    
    acceptOffer.mutate({
      id: offerId,
      data: { sellerWallet: walletAddress }
    }, {
      onSuccess: () => {
        toast({
          title: "Offer Accepted",
          description: "Trade agreement registered successfully.",
        });
        queryClient.invalidateQueries({ queryKey: getGetListingQueryKey(id || '') });
        queryClient.invalidateQueries({ queryKey: getGetOffersQueryKey({ listingId: id || '', requesterWallet: walletAddress }) });
      },
      onError: (err) => {
        toast({
          variant: "destructive",
          title: "Failed to accept offer",
          description: err instanceof Error ? err.message : "Unknown error occurred"
        });
      }
    });
  };

  if (!walletAddress) return null;

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in duration-500">
        <Button variant="ghost" className="mb-4 text-muted-foreground"><ArrowLeft className="w-4 h-4 mr-2" /> Back</Button>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <Skeleton className="w-full aspect-square rounded-sm" />
          <div className="space-y-6">
            <Skeleton className="h-10 w-2/3" />
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="h-32 w-full" />
            <div className="flex gap-4">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!listing) {
    return (
      <div className="max-w-4xl mx-auto text-center py-20">
        <h2 className="text-2xl font-serif text-destructive">Listing not found</h2>
        <Button variant="outline" className="mt-4" onClick={() => setLocation('/marketplace')}>Return to Market</Button>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-8 animate-in fade-in duration-500 pb-12">
      <Button variant="ghost" onClick={() => window.history.back()} className="mb-2 text-muted-foreground hover:text-foreground">
        <ArrowLeft className="w-4 h-4 mr-2" /> Back
      </Button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* LEFT COL: Image */}
        <div className="lg:col-span-5 space-y-4">
          <div className="relative aspect-square overflow-hidden bg-muted rounded-sm border border-border shadow-xl">
            <img 
              src={listing.image} 
              alt={listing.name} 
              className="object-cover w-full h-full"
              onError={(e) => {
                const target = e.target as HTMLImageElement;
                target.src = 'https://placehold.co/800x800/1a1a1a/daa520?text=Relic';
              }}
            />
            <div className="absolute top-4 right-4 flex flex-col gap-1.5 items-end">
              <Badge variant={listing.category as any} className="shadow-lg px-3 py-1 text-sm bg-background/80 backdrop-blur-md">
                {categoryLabel(listing.category)}
              </Badge>
            </div>
          </div>
          
          <Card className="bg-muted/10 border-border/50">
            <CardHeader className="py-4">
              <CardTitle className="text-sm text-muted-foreground uppercase tracking-wider">Provenance</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm font-mono pb-4">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Seller:</span>
                <span className="text-primary">{formatAddress(listing.sellerWallet)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Contract:</span>
                <span>{formatAddress(listing.contractAddress)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Token ID:</span>
                <span>{listing.tokenId}</span>
              </div>
              <div className="pt-1 mt-1 border-t border-border/50 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">Category:</span>
                  <span className="font-sans">{categoryLabel(listing.category)}</span>
                </div>
                {listing.chain && (
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground">Chain:</span>
                    <span className={`font-sans text-xs px-1.5 py-0.5 rounded-sm border ${CHAIN_COLORS[listing.chain] ?? 'border-border text-foreground'}`}>
                      {chainLabel(listing.chain)}
                    </span>
                  </div>
                )}
                {listing.tokenStandard && (
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground">Standard:</span>
                    <span className="font-sans text-xs">{listing.tokenStandard}</span>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* RIGHT COL: Details */}
        <div className="lg:col-span-7 space-y-6 flex flex-col">
          <div>
            <div className="flex items-center justify-between mb-2">
              <Badge variant={listing.status === 'active' ? 'default' : 'secondary'} className="uppercase tracking-widest text-[10px]">
                {listing.status}
              </Badge>
              <span className="text-xs text-muted-foreground font-mono">
                {new Date(listing.createdAt).toLocaleDateString()}
              </span>
            </div>
            <h1 className="text-4xl sm:text-5xl font-serif font-bold text-primary mb-2 leading-tight">
              {listing.name}
            </h1>
            <p className="text-muted-foreground text-lg italic">
              {listing.description || "A mysterious artifact of unknown origins."}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Card className="bg-background">
              <CardContent className="p-4 flex flex-col items-center justify-center text-center h-24">
                <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Buy Now Price</p>
                {listing.sellNowPrice ? (
                  <p className="text-2xl font-bold font-mono text-primary flex items-center gap-2">
                    <Coins className="w-5 h-5 text-primary/70" />
                    {listing.sellNowPrice} <span className="text-sm">{listing.currency || 'ETH'}</span>
                  </p>
                ) : (
                  <p className="text-lg text-muted-foreground font-serif">Not for sale</p>
                )}
              </CardContent>
            </Card>

            <Card className="bg-background">
              <CardContent className="p-4 flex flex-col items-center justify-center text-center h-24">
                <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Trade Status</p>
                <p className={`text-lg font-serif ${listing.openForTrade ? 'text-green-500' : 'text-muted-foreground'}`}>
                  {listing.openForTrade ? 'Open to Offers' : 'Closed'}
                </p>
              </CardContent>
            </Card>
          </div>

          {listing.attributes && listing.attributes.length > 0 && (
            <div>
              <h3 className="text-sm font-medium uppercase tracking-wider text-muted-foreground mb-3">Attributes</h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {listing.attributes.map((attr, i) => (
                  <div key={i} className="bg-muted/20 border border-border/50 rounded-sm p-3 flex flex-col">
                    <span className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">{attr.trait_type}</span>
                    <span className="font-serif font-medium text-foreground text-sm line-clamp-1">{attr.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(listing.seeking || listing.tradeNotes) && (
            <Card className="border-primary/20 bg-primary/5">
              <CardHeader className="py-4">
                <CardTitle className="text-sm text-primary uppercase tracking-wider">Trade Requirements</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 pb-4">
                {listing.seeking && (
                  <div>
                    <span className="text-xs uppercase text-muted-foreground block mb-1">Seeking</span>
                    <p className="font-serif text-foreground">{listing.seeking}</p>
                  </div>
                )}
                {listing.tradeNotes && (
                  <div>
                    <span className="text-xs uppercase text-muted-foreground block mb-1">Notes</span>
                    <p className="text-sm text-muted-foreground italic border-l-2 border-primary/30 pl-3">{listing.tradeNotes}</p>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <div className="pt-4 mt-auto">
            {listing.status !== 'active' ? (
              <Button disabled className="w-full h-12 text-lg font-serif">Listing {listing.status}</Button>
            ) : isSeller ? (
              <Button variant="secondary" className="w-full h-12 text-lg font-serif pointer-events-none">You own this listing</Button>
            ) : (
              <div className="flex gap-4">
                {listing.sellNowPrice && (
                  <Button onClick={handleBuyNow} className="flex-1 h-12 text-lg font-serif bg-primary hover:bg-primary/90 text-primary-foreground">
                    Buy Now
                  </Button>
                )}
                {listing.openForTrade && (
                  <MakeOfferModal listing={listing} />
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* OFFERS SECTION (Seller Only) */}
      {isSeller && listing.status === 'active' && listing.openForTrade && (
        <div className="mt-12 pt-12 border-t border-border">
          <h2 className="text-2xl font-serif font-bold text-primary mb-6 flex items-center gap-3">
            Received Offers
            <Badge variant="secondary" className="font-sans">{offers?.length || 0}</Badge>
          </h2>

          {isLoadingOffers ? (
            <div className="space-y-4">
              {[1, 2].map(i => <Skeleton key={i} className="h-32 w-full rounded-sm" />)}
            </div>
          ) : offers?.length === 0 ? (
            <Card className="bg-muted/10 border-dashed">
              <CardContent className="p-8 text-center text-muted-foreground font-serif italic">
                No offers have been placed yet.
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {offers?.map(offer => (
                <Card key={offer.id} className={`border-${offer.status === 'accepted' ? 'green-500' : 'border'} transition-colors hover:border-primary/50`}>
                  <CardContent className="p-6">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6">
                      <div className="space-y-3 flex-1">
                        <div className="flex items-center gap-3 mb-2">
                          <span className="font-mono text-sm bg-muted px-2 py-1 rounded-sm border border-border">
                            {formatAddress(offer.offererWallet)}
                          </span>
                          <span className="text-xs text-muted-foreground uppercase tracking-widest">
                            {new Date(offer.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        
                        <div>
                          <p className="font-serif text-lg leading-relaxed text-foreground">
                            "{offer.offerText}"
                          </p>
                        </div>
                        
                        <div className="flex flex-wrap gap-4 pt-2">
                          {offer.offerItems && (
                            <div className="bg-background border border-border px-3 py-2 rounded-sm text-sm">
                              <span className="text-xs text-muted-foreground uppercase mr-2">Items:</span>
                              <span className="font-medium text-primary">{offer.offerItems}</span>
                            </div>
                          )}
                          {offer.offerPrice && (
                            <div className="bg-background border border-border px-3 py-2 rounded-sm text-sm font-mono">
                              <span className="text-xs text-muted-foreground uppercase mr-2 font-sans">Added:</span>
                              <span className="font-medium text-primary">{offer.offerPrice}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex sm:flex-col items-center gap-3 min-w-[140px]">
                        {offer.status === 'accepted' ? (
                          <div className="w-full text-center px-4 py-2 bg-green-500/10 text-green-500 border border-green-500/30 rounded-sm font-bold tracking-wider uppercase text-sm flex items-center justify-center gap-2">
                            <Check className="w-4 h-4" /> Accepted
                          </div>
                        ) : listing.status === 'active' ? (
                          <Button 
                            onClick={() => handleAcceptOffer(offer.id)} 
                            disabled={acceptOffer.isPending}
                            className="w-full bg-green-600 hover:bg-green-700 text-white border-none h-12 uppercase tracking-widest font-bold"
                          >
                            {acceptOffer.isPending && acceptOffer.variables?.id === offer.id ? (
                              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                            ) : (
                              <Check className="w-4 h-4 mr-2" />
                            )}
                            Accept
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}