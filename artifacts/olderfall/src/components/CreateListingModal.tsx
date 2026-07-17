import { useState, useEffect } from 'react';
import { useLocation } from 'wouter';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useWallet } from '@/contexts/WalletContext';
import { InventoryItem, useCreateListing } from '@workspace/api-client-react';
import { categoryLabel } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useQueryClient } from '@tanstack/react-query';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter
} from '@/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Coins, GitCompareArrows } from 'lucide-react';

// ─── Schemas ──────────────────────────────────────────────────────────────────
// Two separate schemas — one per mode — so each validates only its own fields.

const marketSchema = z.object({
  sellNowPrice: z.string().min(1, "A buy-now price is required"),
  currency: z.string().optional(),
});

const tradeSchema = z.object({
  seeking: z.string().optional(),
  tradeNotes: z.string().optional(),
});

type MarketValues = z.infer<typeof marketSchema>;
type TradeValues = z.infer<typeof tradeSchema>;

// ─── Component ────────────────────────────────────────────────────────────────

interface CreateListingModalProps {
  item: InventoryItem;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** true = Trading Post (trade-only), false = Marketplace (sale-only) */
  defaultTradeMode?: boolean;
}

export function CreateListingModal({
  item,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  defaultTradeMode = false,
}: CreateListingModalProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = isControlled && controlledOnOpenChange ? controlledOnOpenChange : setInternalOpen;

  const { walletAddress } = useWallet();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const createListing = useCreateListing();

  // Two separate forms, one per mode — avoids cross-contamination of state.
  const marketForm = useForm<MarketValues>({
    resolver: zodResolver(marketSchema),
    defaultValues: { sellNowPrice: '', currency: 'ETH' },
  });

  const tradeForm = useForm<TradeValues>({
    resolver: zodResolver(tradeSchema),
    defaultValues: { seeking: '', tradeNotes: '' },
  });

  useEffect(() => {
    if (open) {
      marketForm.reset({ sellNowPrice: '', currency: 'ETH' });
      tradeForm.reset({ seeking: '', tradeNotes: '' });
    }
  }, [open]);

  const handleMarketSubmit = (values: MarketValues) => {
    if (!walletAddress) return;
    createListing.mutate(
      {
        data: {
          sellerWallet: walletAddress,
          contractAddress: item.contractAddress,
          tokenId: item.tokenId,
          category: item.category,
          subCategory: (item as any).subCategory ?? undefined,
          name: item.name,
          description: item.description,
          image: item.image,
          attributes: item.attributes,
          quantity: 1,
          sellNowPrice: values.sellNowPrice,
          currency: values.currency || 'ETH',
          openForTrade: false,
        },
      },
      {
        onSuccess: () => {
          toast({ title: 'Listed for sale', description: 'Your item is now in the Marketplace.' });
          setOpen(false);
          marketForm.reset();
          queryClient.invalidateQueries();
          setLocation('/marketplace');
        },
        onError: (err) => {
          toast({
            variant: 'destructive',
            title: 'Failed to create listing',
            description: err instanceof Error ? err.message : 'Unknown error',
          });
        },
      },
    );
  };

  const handleTradeSubmit = (values: TradeValues) => {
    if (!walletAddress) return;
    createListing.mutate(
      {
        data: {
          sellerWallet: walletAddress,
          contractAddress: item.contractAddress,
          tokenId: item.tokenId,
          category: item.category,
          subCategory: (item as any).subCategory ?? undefined,
          name: item.name,
          description: item.description,
          image: item.image,
          attributes: item.attributes,
          quantity: 1,
          openForTrade: true,
          seeking: values.seeking || undefined,
          tradeNotes: values.tradeNotes || undefined,
        },
      },
      {
        onSuccess: () => {
          toast({ title: 'Listed for trade', description: 'Your item is now in the Trading Post.' });
          setOpen(false);
          tradeForm.reset();
          queryClient.invalidateQueries();
          setLocation('/trading-post');
        },
        onError: (err) => {
          toast({
            variant: 'destructive',
            title: 'Failed to create listing',
            description: err instanceof Error ? err.message : 'Unknown error',
          });
        },
      },
    );
  };

  const isPending = createListing.isPending;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto pb-8">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {defaultTradeMode
              ? <><GitCompareArrows className="w-5 h-5 text-primary" /> Offer for Trade</>
              : <><Coins className="w-5 h-5 text-primary" /> List for Sale</>
            }
          </DialogTitle>
          <DialogDescription>
            {defaultTradeMode
              ? `Propose a trade for ${item.name} in the Trading Post.`
              : `Set a price for ${item.name} in the Marketplace.`
            }
          </DialogDescription>
        </DialogHeader>

        {/* Item preview */}
        <div className="flex gap-4 p-4 bg-muted/30 rounded-sm border border-border">
          <img
            src={item.image}
            alt=""
            className="w-16 h-16 object-cover rounded-sm border border-border"
            onError={(e) => { (e.target as HTMLImageElement).src = 'https://placehold.co/64x64/1a1a1a/daa520?text=?'; }}
          />
          <div>
            <h4 className="font-serif font-bold text-primary">{item.name}</h4>
            <p className="text-xs text-muted-foreground uppercase tracking-wider">{categoryLabel(item.category)}</p>
          </div>
        </div>

        {/* ── MARKETPLACE mode ─────────────────────────────────────────────── */}
        {!defaultTradeMode && (
          <Form {...marketForm}>
            <form onSubmit={marketForm.handleSubmit(handleMarketSubmit)} className="space-y-6">
              <div className="space-y-4">
                <h4 className="text-sm font-medium uppercase tracking-wider text-muted-foreground border-b border-border pb-2">
                  Direct Sale
                </h4>
                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={marketForm.control}
                    name="sellNowPrice"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Buy Now Price</FormLabel>
                        <FormControl>
                          <Input placeholder="e.g. 0.5" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={marketForm.control}
                    name="currency"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Currency</FormLabel>
                        <FormControl>
                          <Input placeholder="ETH" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </div>

              <div className="bg-primary/5 border border-primary/20 rounded-sm p-3 text-xs text-muted-foreground text-center font-mono">
                2% marketplace fee on successful sale
              </div>

              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={isPending}>
                  Cancel
                </Button>
                <Button type="submit" disabled={isPending}>
                  {isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                  <Coins className="w-4 h-4 mr-2" /> List for Sale
                </Button>
              </DialogFooter>
            </form>
          </Form>
        )}

        {/* ── TRADING POST mode ────────────────────────────────────────────── */}
        {defaultTradeMode && (
          <Form {...tradeForm}>
            <form onSubmit={tradeForm.handleSubmit(handleTradeSubmit)} className="space-y-6">
              <div className="space-y-4">
                <h4 className="text-sm font-medium uppercase tracking-wider text-muted-foreground border-b border-border pb-2">
                  Trade Details
                </h4>
                <FormField
                  control={tradeForm.control}
                  name="seeking"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Seeking</FormLabel>
                      <FormControl>
                        <Input placeholder="What are you looking for in return?" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={tradeForm.control}
                  name="tradeNotes"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Trade Notes</FormLabel>
                      <FormControl>
                        <Textarea placeholder="Any specific requirements or flexibility..." {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <div className="bg-primary/5 border border-primary/20 rounded-sm p-3 text-xs text-muted-foreground text-center font-mono">
                Flat $0.02 trading post fee on accepted trade
              </div>

              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={isPending}>
                  Cancel
                </Button>
                <Button type="submit" disabled={isPending}>
                  {isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                  <GitCompareArrows className="w-4 h-4 mr-2" /> Offer for Trade
                </Button>
              </DialogFooter>
            </form>
          </Form>
        )}
      </DialogContent>
    </Dialog>
  );
}
