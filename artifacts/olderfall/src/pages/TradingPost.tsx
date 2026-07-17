import { useEffect, useState } from 'react';
import { useLocation, useParams } from 'wouter';
import { useWallet } from '@/contexts/WalletContext';
import { useGetListings, getGetListingsQueryKey } from '@workspace/api-client-react';
import { Skeleton } from '@/components/ui/skeleton';
import { ListingCard } from '@/components/ListingCard';
import { Card, CardContent } from '@/components/ui/card';
import { GitCompareArrows, Plus } from 'lucide-react';
import { getCategoriesForSlug } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { CreateFromInventoryModal } from '@/components/CreateFromInventoryModal';

export default function TradingPost() {
  const { walletAddress } = useWallet();
  const [, setLocation] = useLocation();
  const { category: slug } = useParams<{ category?: string }>();
  const [createModalOpen, setCreateModalOpen] = useState(false);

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

  // Client-side filter: only show trade listings (belt-and-suspenders on top of
  // the server-side openForTrade=true filter, using the derived listingType field).
  let filteredListings = listings?.filter(l => (l as any).listingType === 'trade' || l.openForTrade);
  if (filteredListings && slug) {
    const validCategories = getCategoriesForSlug(slug);
    if (validCategories.length > 0) {
      filteredListings = filteredListings.filter(item =>
        validCategories.includes(item.category) ||
        validCategories.includes((item as any).subCategory)
      );
    }
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-500 relative pb-20">
      <div>
        <h1 className="text-3xl font-serif font-bold text-primary uppercase tracking-widest flex items-center gap-3">
          <GitCompareArrows className="w-8 h-8" /> Trading Post {slug && <span className="text-muted-foreground text-xl">/ {slug.replace('-', ' ')}</span>}
        </h1>
        <p className="text-muted-foreground mt-2">Barter your assets. Propose trades for items you seek.</p>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="rounded-sm border border-border bg-card overflow-hidden">
              <Skeleton className="h-48 w-full rounded-none" />
              <div className="p-6 pb-3 space-y-2"><Skeleton className="h-6 w-2/3" /></div>
              <div className="p-4 pt-0 mt-4 border-t border-border bg-muted/20"><Skeleton className="h-6 w-1/3" /></div>
            </div>
          ))}
        </div>
      ) : filteredListings?.length === 0 ? (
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
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6">
          {filteredListings?.map((listing) => (
            <ListingCard key={listing.id} listing={listing} variant="trade" />
          ))}
        </div>
      )}

      {/* Floating Action Button */}
      <CreateFromInventoryModal 
        open={createModalOpen} 
        onOpenChange={setCreateModalOpen} 
        defaultTradeMode={true} 
      />
      <Button 
        size="icon" 
        className="fixed bottom-8 right-8 w-14 h-14 rounded-full shadow-2xl shadow-primary/20 z-50 hover:scale-105 transition-transform bg-primary hover:bg-primary/90"
        onClick={() => setCreateModalOpen(true)}
      >
        <Plus className="w-6 h-6 text-primary-foreground" />
      </Button>
    </div>
  );
}