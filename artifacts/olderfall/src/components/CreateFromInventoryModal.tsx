import { useState, useMemo } from 'react';
import { useWallet } from '@/contexts/WalletContext';
import { useGetInventory, getGetInventoryQueryKey, InventoryItem } from '@workspace/api-client-react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardContent } from '@/components/ui/card';
import { categoryLabel } from '@/lib/utils';
import { CreateListingModal } from './CreateListingModal';

// Base URL for manual fetches — mirrors the setBaseUrl() call in main.tsx.
const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '';

interface CreateFromInventoryModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultTradeMode?: boolean;
}

export function CreateFromInventoryModal({ open, onOpenChange, defaultTradeMode = false }: CreateFromInventoryModalProps) {
  const { walletAddress } = useWallet();
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);

  const { data: mainInventory, isLoading: mainLoading } = useGetInventory(
    { wallet: walletAddress || '' },
    { query: { enabled: !!walletAddress && open, queryKey: getGetInventoryQueryKey({ wallet: walletAddress || '' }) } }
  );

  // Dedicated SKALE Fallen route — fetched separately so SKALE items always
  // appear in the picker even when the main RPC scan is slow or fails.
  const { data: skaleFallensData, isLoading: skaleLoading } = useQuery({
    queryKey: ['skale-fallens-picker', walletAddress],
    enabled: !!walletAddress && open,
    queryFn: async () => {
      const resp = await fetch(`${API_BASE}/api/inventory/skale-fallens/${walletAddress}`);
      if (!resp.ok) return { items: [] as InventoryItem[] };
      return resp.json() as Promise<{ items: InventoryItem[] }>;
    },
  });

  // Merge SKALE fallens into the main list, deduplicating by contractAddress+tokenId.
  const inventory = useMemo<InventoryItem[]>(() => {
    const base: InventoryItem[] = mainInventory ?? [];
    const extra: InventoryItem[] = skaleFallensData?.items ?? [];
    const seen = new Set(base.map(i => `${i.contractAddress}-${i.tokenId}`));
    const deduped = extra.filter(i => !seen.has(`${i.contractAddress}-${i.tokenId}`));
    return [...base, ...deduped];
  }, [mainInventory, skaleFallensData]);

  const isLoading = mainLoading || skaleLoading;

  const handleClose = () => {
    onOpenChange(false);
    setTimeout(() => setSelectedItem(null), 300);
  };

  return (
    <>
      <Dialog open={open && !selectedItem} onOpenChange={handleClose}>
        <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Select Item to List</DialogTitle>
            <DialogDescription>
              {defaultTradeMode
                ? 'Choose an item from your vault to offer for trade in the Trading Post.'
                : 'Choose an item from your vault to list for sale in the Marketplace.'}
            </DialogDescription>
          </DialogHeader>

          {isLoading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 mt-4">
              {[1, 2, 3, 4].map(i => <Skeleton key={i} className="aspect-square w-full rounded-sm" />)}
            </div>
          ) : inventory.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground font-serif italic">
              Your vault is empty. You have no items to list.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 mt-4">
              {inventory.map(item => (
                <Card 
                  key={`${item.contractAddress}-${item.tokenId}`}
                  className={`overflow-hidden cursor-pointer transition-colors ${item.locked ? 'opacity-50 grayscale cursor-not-allowed' : 'hover:border-primary/50'}`}
                  onClick={() => {
                    if (!item.locked) setSelectedItem(item);
                  }}
                >
                  <div className="aspect-square bg-muted relative">
                    <img 
                      src={item.image} 
                      alt={item.name} 
                      className="w-full h-full object-cover" 
                      onError={(e) => { (e.target as HTMLImageElement).src = 'https://placehold.co/400x400/1a1a1a/daa520?text=Relic'; }}
                    />
                    {item.locked && (
                      <div className="absolute inset-0 bg-background/60 flex items-center justify-center">
                        <span className="bg-background/80 text-foreground px-2 py-1 text-xs font-bold uppercase tracking-wider rounded-sm">Locked</span>
                      </div>
                    )}
                  </div>
                  <CardContent className="p-3">
                    <p className="font-serif font-bold text-sm line-clamp-1">{item.name}</p>
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wider">
                      {categoryLabel((item as any).subCategory || item.category)}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {selectedItem && (
        <CreateListingModal 
          item={selectedItem} 
          open={!!selectedItem} 
          onOpenChange={(isOpen) => {
            if (!isOpen) {
              setSelectedItem(null);
              onOpenChange(false);
            }
          }}
          defaultTradeMode={defaultTradeMode}
        />
      )}
    </>
  );
}
