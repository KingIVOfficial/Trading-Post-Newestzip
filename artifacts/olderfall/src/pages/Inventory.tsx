import { useEffect, useMemo } from 'react';
import { useLocation, useParams } from 'wouter';
import { useWallet } from '@/contexts/WalletContext';
import { useGetInventory, getGetInventoryQueryKey, InventoryItem } from '@workspace/api-client-react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { CreateListingModal } from '@/components/CreateListingModal';
import { categoryLabel, chainLabel, CHAIN_COLORS, getCategoriesForSlug } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';

// Base URL for manual fetches — mirrors the setBaseUrl() call in main.tsx.
const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '';

type DirectResult = { items: InventoryItem[] };

function useFallenDirect(slug: string, wallet: string | null, enabled: boolean) {
  return useQuery<DirectResult>({
    queryKey: [`${slug}-direct`, wallet],
    enabled: !!wallet && enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const resp = await fetch(`${API_BASE}/api/inventory/${slug}-direct/${wallet}`);
      if (!resp.ok) return { items: [] };
      return resp.json() as Promise<DirectResult>;
    },
  });
}

export default function Inventory() {
  const { walletAddress } = useWallet();
  const [, setLocation] = useLocation();
  const { category: slug } = useParams<{ category?: string }>();

  useEffect(() => {
    if (!walletAddress) setLocation('/');
  }, [walletAddress, setLocation]);

  // Main inventory — all chains via Etherscan + RPC event scan, bucketed by category.
  const { data: mainInventory, isLoading: mainLoading } = useGetInventory(
    { wallet: walletAddress || '' },
    { query: { enabled: !!walletAddress, queryKey: getGetInventoryQueryKey({ wallet: walletAddress || '' }) } }
  );

  // Direct contract pull for every fallen chain — resilience fallback that
  // works without an Etherscan API key and catches enumerable-only contracts.
  const { data: elfDirect,      isLoading: elfLoading }      = useFallenDirect('elf',      walletAddress, !!walletAddress);
  const { data: vampDirect,     isLoading: vampLoading }     = useFallenDirect('vamp',     walletAddress, !!walletAddress);
  const { data: moonbeamDirect, isLoading: moonbeamLoading } = useFallenDirect('moonbeam', walletAddress, !!walletAddress);
  const { data: n3musDirect,    isLoading: n3musLoading }    = useFallenDirect('n3mus',    walletAddress, !!walletAddress);
  const { data: novaDirect,     isLoading: novaLoading }     = useFallenDirect('nova',     walletAddress, !!walletAddress);
  const { data: skaleDirect,    isLoading: skaleLoading }    = useFallenDirect('skale',    walletAddress, !!walletAddress);

  // The four base buckets from the main inventory response.
  const weaponsList  = mainInventory?.weapons  ?? [];
  const armorList    = mainInventory?.armor    ?? [];
  const boostersList = mainInventory?.boosters ?? [];

  // Merge all fallen items, deduplicating by contractAddress+tokenId.
  // Main inventory fallens come first so their data takes precedence; direct
  // pulls fill in any gaps (items not yet indexed by Etherscan).
  const mergedFallens = useMemo<InventoryItem[]>(() => {
    const all: InventoryItem[] = [
      ...(mainInventory?.fallens   ?? []),
      ...(elfDirect?.items      ?? []),
      ...(vampDirect?.items     ?? []),
      ...(moonbeamDirect?.items ?? []),
      ...(n3musDirect?.items    ?? []),
      ...(novaDirect?.items     ?? []),
      ...(skaleDirect?.items    ?? []),
    ];
    const dedup = new Map<string, InventoryItem>();
    all.forEach(item => dedup.set(`${item.contractAddress}-${item.tokenId}`, item));
    return Array.from(dedup.values());
  }, [mainInventory, elfDirect, vampDirect, moonbeamDirect, n3musDirect, novaDirect, skaleDirect]);

  const isLoading = mainLoading || elfLoading || vampLoading || moonbeamLoading || n3musLoading || novaLoading || skaleLoading;

  if (!walletAddress) return null;

  // Determine which items to show based on the URL slug.
  let filteredInventory: InventoryItem[];
  if (!slug) {
    filteredInventory = [...weaponsList, ...armorList, ...boostersList, ...mergedFallens];
  } else if (slug === 'fallens') {
    filteredInventory = mergedFallens;
  } else if (slug === 'weapons') {
    filteredInventory = weaponsList;
  } else if (slug === 'armor') {
    filteredInventory = armorList;
  } else if (slug === 'boosters') {
    filteredInventory = boostersList;
  } else {
    // Generic fallback: filter the full merged set by category slug.
    const validCategories = getCategoriesForSlug(slug);
    filteredInventory = [...weaponsList, ...armorList, ...boostersList, ...mergedFallens].filter(
      i => validCategories.includes(i.category)
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div>
        <h1 className="text-3xl font-serif font-bold text-primary uppercase tracking-widest flex items-center gap-3">
          My Vault {slug && <span className="text-muted-foreground text-xl">/ {slug.replace('-', ' ')}</span>}
        </h1>
        <p className="text-muted-foreground mt-2">Your collected items, weapons, and relics.</p>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Card key={i} className="overflow-hidden">
              <Skeleton className="h-48 w-full rounded-none" />
              <CardHeader><Skeleton className="h-6 w-2/3" /></CardHeader>
              <CardContent><Skeleton className="h-20 w-full" /></CardContent>
            </Card>
          ))}
        </div>
      ) : filteredInventory.length === 0 ? (
        <Card className="border-dashed bg-transparent">
          <CardContent className="flex flex-col items-center justify-center h-64 text-center">
            <div className="w-16 h-16 mb-4 rounded-full bg-muted flex items-center justify-center">
              <span className="text-2xl text-muted-foreground">?</span>
            </div>
            <h3 className="text-xl font-serif text-primary">Your vault is empty</h3>
            <p className="text-muted-foreground mt-2">Venture out and acquire some relics.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-6">
          {filteredInventory.map((item) => (
            <Card key={`${item.contractAddress}-${item.tokenId}`} className="flex flex-col overflow-hidden group hover:border-primary/50 transition-colors bg-card">
              <div className="relative aspect-square overflow-hidden bg-muted">
                <img
                  src={item.image}
                  alt={item.name}
                  className="object-cover w-full h-full group-hover:scale-105 transition-transform duration-500 ease-in-out"
                  onError={(e) => {
                    const target = e.target as HTMLImageElement;
                    target.src = 'https://placehold.co/400x400/1a1a1a/daa520?text=Relic';
                  }}
                />

                <div className="absolute top-2 right-2 flex flex-col gap-1 items-end">
                  <Badge
                    variant={((item as any).subCategory || item.category) as any}
                    className="shadow-lg backdrop-blur-md bg-background/80 border-border"
                  >
                    {categoryLabel((item as any).subCategory || item.category)}
                  </Badge>
                  {item.chain && (
                    <span className={`text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded-sm border bg-background/80 backdrop-blur-md ${CHAIN_COLORS[item.chain] ?? 'border-border text-muted-foreground'}`}>
                      {chainLabel(item.chain)}
                    </span>
                  )}
                </div>

                {item.locked && (
                  <div className="absolute inset-0 bg-background/40 backdrop-blur-[2px] flex items-center justify-center">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <div className="w-12 h-12 rounded-full bg-background/80 border border-border flex items-center justify-center text-muted-foreground shadow-xl">
                          <Lock className="w-6 h-6" />
                        </div>
                      </TooltipTrigger>
                      <TooltipContent side="top">
                        <p>This Fallen is game-locked and cannot be listed</p>
                      </TooltipContent>
                    </Tooltip>
                  </div>
                )}

                <div className="absolute bottom-2 left-2 px-2 py-1 bg-background/80 backdrop-blur-md rounded-sm text-xs font-mono border border-border">
                  x{item.quantity}
                </div>
              </div>
              <CardHeader className="pb-3 flex-1 p-4">
                <h3 className="font-serif font-bold text-lg leading-tight line-clamp-1 text-primary-foreground dark:text-foreground">{item.name}</h3>
                {item.attributes && item.attributes.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {item.attributes.slice(0, 3).map((attr, i) => (
                      <span key={i} className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 bg-muted rounded-sm text-muted-foreground">
                        {attr.trait_type}: {attr.value}
                      </span>
                    ))}
                    {item.attributes.length > 3 && (
                      <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 bg-muted rounded-sm text-muted-foreground">
                        +{item.attributes.length - 3} more
                      </span>
                    )}
                  </div>
                )}
              </CardHeader>
              <CardFooter className="pt-0 mt-auto border-t border-border bg-muted/20 p-4">
                {item.locked ? (
                  <Button variant="outline" className="w-full opacity-50" disabled>Locked</Button>
                ) : (
                  <CreateListingModal item={item} />
                )}
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
