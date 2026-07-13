import { useEffect } from 'react';
import { useLocation } from 'wouter';
import { useWallet } from '@/contexts/WalletContext';
import { useGetListings, getGetListingsQueryKey } from '@workspace/api-client-react';
import { Skeleton } from '@/components/ui/skeleton';
import { ListingCard } from '@/components/ListingCard';
import { Card, CardContent } from '@/components/ui/card';
import { GitCompareArrows } from 'lucide-react';

export default function TradingPost() {
  const { walletAddress } = useWallet();
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (!walletAddress) {
      setLocation('/');
    }
  }, [walletAddress, setLocation]);

  const { data: listings, isLoading } = useGetListings(
    { openForTrade: true }, 
    { query: { enabled: !!walletAddress, queryKey: getGetListingsQueryKey({ openForTrade: true }) } }
  );

  if (!walletAddress) return null;

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div>
        <h1 className="text-3xl font-serif font-bold text-primary uppercase tracking-widest flex items-center gap-3">
          <GitCompareArrows className="w-8 h-8" /> Trading Post
        </h1>
        <p className="text-muted-foreground mt-2">Barter your assets. Propose trades for items you seek.</p>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="rounded-sm border border-border bg-card overflow-hidden">
              <Skeleton className="h-48 w-full rounded-none" />
              <div className="p-6 pb-3 space-y-2"><Skeleton className="h-6 w-2/3" /></div>
              <div className="p-4 pt-0 mt-4 border-t border-border bg-muted/20"><Skeleton className="h-6 w-1/3" /></div>
            </div>
          ))}
        </div>
      ) : listings?.length === 0 ? (
        <Card className="border-dashed bg-transparent">
          <CardContent className="flex flex-col items-center justify-center h-64 text-center">
            <div className="w-16 h-16 mb-4 rounded-full bg-muted flex items-center justify-center">
              <span className="text-2xl text-muted-foreground">~</span>
            </div>
            <h3 className="text-xl font-serif text-primary">No trades available</h3>
            <p className="text-muted-foreground mt-2">No items are currently listed for trade.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {listings?.map((listing) => (
            <ListingCard key={listing.id} listing={listing} variant="trade" />
          ))}
        </div>
      )}
    </div>
  );
}