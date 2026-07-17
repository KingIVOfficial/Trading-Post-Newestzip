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

type DirectResult = { items: InventoryItem[] };

function useFallenDirect(slug: string, wallet: string | null, enabled: boolean) {
  return useQuery<DirectResult>({
    queryKey: [`picker-${slug}-direct`, wallet],
    enabled: !!wallet && enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const resp = await fetch(`${API_BASE}/api/inventory/${slug}-direct/${wallet}`);
      if (!resp.ok) return { items: [] };
      return resp.json() as Promise<DirectResult>;
    },
  });
}

export function CreateFromInventoryModal({ open, onOpenChange, defaultTradeMode = false }: CreateFromInventoryModalProps) {
  const { walletAddress } = useWallet();
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);

  const { data: mainInventory, isLoading: mainLoading } = useGetInventory(
    { wallet: walletAddress || '' },
    { query: { enabled: !!walletAddress && open, queryKey: getGetInventoryQueryKey({ wallet: walletAddress || '' }) } }
  );

  // Direct pulls for every fallen chain — ensures SKALE and other fallens appear
  // in the picker even when the main RPC scan is slow or Etherscan is unavailable.
  const { data: elfDirect }      = useFallenDirect('elf',      walletAddress, open);
  const { data: vampDirect }     = useFallenDirect('vamp',     walletAddress, open);
  const { data: moonbeamDirect } = useFallenDirect('moonbeam', walletAddress, open);
  const { data: n3musDirect }    = useFallenDirect('n3mus',    walletAddress, open);
  const { data: novaDirect }     = useFallenDirect('nova',     walletAddress, open);
  const { data: skaleDirect }    = useFallenDirect('skale',    walletAddress, open);

  // Build full inventory: weapons + armor + boosters from main buckets,
  // then merge and deduplicate fallens from main + all 6 direct routes.
  const inventory = useMemo<InventoryItem[]>(() => {
    const nonFallens: InventoryItem[] = [
      ...(mainInventory?.weapons  ?? []),
      ...(mainInventory?.armor    ?? []),
      ...(mainInventory?.boosters ?? []),
    ];

    // Fallen merge: main bucket first, then direct routes to fill in gaps.
    const allFallens: InventoryItem[] = [
      ...(mainInventory?.fallens  ?? []),
      ...(elfDirect?.items      ?? []),
      ...(vampDirect?.items     ?? []),
      ...(moonbeamDirect?.items ?? []),
      ...(n3musDirect?.items    ?? []),
      ...(novaDirect?.items     ?? []),
      ...(skaleDirect?.items    ?? []),
    ];
    const fallenDedup = new Map<string, InventoryItem>();
    allFallens.forEach(i => fallenDedup.set(`${i.contractAddress}-${i.tokenId}`, i));
    const mergedFallens = Array.from(fallenDedup.values());

    return [...nonFallens, ...mergedFallens];
  }, [mainInventory, elfDirect, vampDirect, moonbeamDirect, n3musDirect, novaDirect, skaleDirect]);

  const isLoading = mainLoading;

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
