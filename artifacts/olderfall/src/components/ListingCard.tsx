import { Link } from 'wouter';
import { Listing } from '@workspace/api-client-react';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { formatAddress, categoryLabel, chainLabel, CHAIN_COLORS } from '@/lib/utils';
import { Coins, GitCompareArrows } from 'lucide-react';

export function ListingCard({ listing, variant = 'market' }: { listing: Listing, variant?: 'market' | 'trade' }) {
  const isTrade = variant === 'trade';

  return (
    <Link href={`/listings/${listing.id}`}>
      <Card className="flex flex-col overflow-hidden group hover:border-primary/50 transition-colors cursor-pointer h-full">
        <div className="relative aspect-square overflow-hidden bg-muted">
          <img 
            src={listing.image} 
            alt={listing.name} 
            className="object-cover w-full h-full group-hover:scale-105 transition-transform duration-500 ease-in-out"
            onError={(e) => {
              const target = e.target as HTMLImageElement;
              target.src = 'https://placehold.co/400x400/1a1a1a/daa520?text=Relic';
            }}
          />
          <div className="absolute top-2 right-2 flex flex-col gap-1 items-end">
            <Badge variant={listing.category as any} className="shadow-lg backdrop-blur-md bg-background/80">
              {categoryLabel(listing.category)}
            </Badge>
            {listing.openForTrade && !isTrade && (
              <Badge variant="outline" className="shadow-lg backdrop-blur-md bg-background/80 border-primary/30 text-primary flex items-center gap-1">
                <GitCompareArrows className="w-3 h-3" /> Trade
              </Badge>
            )}
          </div>
          <div className="absolute bottom-2 left-2 px-2 py-1 bg-background/80 backdrop-blur-md rounded-sm text-[10px] font-mono border border-border uppercase tracking-wider text-muted-foreground flex items-center gap-1">
            Seller: {formatAddress(listing.sellerWallet)}
          </div>
        </div>
        <CardHeader className="pb-3 flex-1">
          <h3 className="font-serif font-bold text-lg leading-tight line-clamp-1 text-primary-foreground dark:text-foreground group-hover:text-primary transition-colors">{listing.name}</h3>
        </CardHeader>
        <CardFooter className="pt-0 mt-auto border-t border-border bg-muted/20 p-4 flex items-center justify-between">
          {isTrade ? (
            <div className="flex-1">
              <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Seeking</p>
              <p className="text-sm font-medium line-clamp-1 text-primary">
                {listing.seeking || "Open to offers"}
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-primary font-mono text-lg font-bold">
              {listing.sellNowPrice ? (
                <>
                  <Coins className="w-5 h-5 text-primary/70" />
                  <span>{listing.sellNowPrice} {listing.currency || 'ETH'}</span>
                </>
              ) : (
                <span className="text-sm uppercase tracking-widest text-muted-foreground font-sans">Open to offers</span>
              )}
            </div>
          )}
        </CardFooter>
      </Card>
    </Link>
  );
}