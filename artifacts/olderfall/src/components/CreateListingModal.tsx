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
import { Switch } from '@/components/ui/switch';
import { useQueryClient } from '@tanstack/react-query';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter
} from '@/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { useToast } from '@/hooks/use-toast';
import { Loader2 } from 'lucide-react';

const formSchema = z.object({
  price: z.string().optional(),
  currency: z.string().optional(),
  sellNowPrice: z.string().optional(),
  openForTrade: z.boolean().default(false),
  seeking: z.string().optional(),
  tradeNotes: z.string().optional(),
}).refine(data => {
  if (!data.openForTrade && !data.sellNowPrice && !data.price) {
    return false;
  }
  return true;
}, {
  message: "Must set a price or open for trade",
  path: ["openForTrade"]
});

interface CreateListingModalProps {
  item: InventoryItem;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  defaultTradeMode?: boolean;
}

export function CreateListingModal({ item, open: controlledOpen, onOpenChange: controlledOnOpenChange, defaultTradeMode = false }: CreateListingModalProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = isControlled && controlledOnOpenChange ? controlledOnOpenChange : setInternalOpen;

  const { walletAddress } = useWallet();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const createListing = useCreateListing();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      price: '',
      currency: 'ETH',
      sellNowPrice: '',
      openForTrade: defaultTradeMode,
      seeking: '',
      tradeNotes: '',
    },
  });

  useEffect(() => {
    if (open) {
      form.reset({
        price: '',
        currency: 'ETH',
        sellNowPrice: '',
        openForTrade: defaultTradeMode,
        seeking: '',
        tradeNotes: '',
      });
    }
  }, [open, defaultTradeMode, form]);

  const watchTrade = form.watch('openForTrade');
  const watchSellNowPrice = form.watch('sellNowPrice');

  const getFeePreview = () => {
    if (watchTrade && !watchSellNowPrice) return "Flat $0.02 trading post fee";
    if (!watchTrade && watchSellNowPrice) return "2% marketplace fee on successful sale";
    if (watchTrade && watchSellNowPrice) return "2% marketplace fee on sale, or $0.02 on trade";
    return "";
  };

  const onSubmit = (values: z.infer<typeof formSchema>) => {
    if (!walletAddress) return;

    createListing.mutate({
      data: {
        sellerWallet: walletAddress,
        contractAddress: item.contractAddress,
        tokenId: item.tokenId,
        category: item.category,
        name: item.name,
        description: item.description,
        image: item.image,
        attributes: item.attributes,
        quantity: 1,
        price: values.price || undefined,
        currency: values.currency || undefined,
        sellNowPrice: values.sellNowPrice || undefined,
        openForTrade: values.openForTrade,
        seeking: values.seeking || undefined,
        tradeNotes: values.tradeNotes || undefined,
      }
    }, {
      onSuccess: () => {
        toast({
          title: "Listing created",
          description: "Your item is now available in the marketplace.",
        });
        setOpen(false);
        form.reset();
        
        setLocation(values.openForTrade ? '/trading-post' : '/marketplace');
      },
      onError: (err) => {
        toast({
          variant: "destructive",
          title: "Failed to create listing",
          description: err instanceof Error ? err.message : "Unknown error occurred"
        });
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!isControlled && (
        <DialogTrigger asChild>
          <Button variant="outline" className="w-full">Create Listing</Button>
        </DialogTrigger>
      )}
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>List Item</DialogTitle>
          <DialogDescription>
            Offer {item.name} on the marketplace or trading post.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            <div className="flex gap-4 p-4 bg-muted/30 rounded-sm border border-border">
              <img src={item.image} alt="" className="w-16 h-16 object-cover rounded-sm border border-border" />
              <div>
                <h4 className="font-serif font-bold text-primary">{item.name}</h4>
                <p className="text-xs text-muted-foreground uppercase tracking-wider">{categoryLabel(item.category)}</p>
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="text-sm font-medium uppercase tracking-wider text-muted-foreground border-b border-border pb-2">Direct Sale</h4>
              
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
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
                  control={form.control}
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

            <div className="space-y-4 pt-4">
              <div className="flex items-center justify-between border-b border-border pb-2">
                <h4 className="text-sm font-medium uppercase tracking-wider text-muted-foreground">Open to Trade</h4>
                <FormField
                  control={form.control}
                  name="openForTrade"
                  render={({ field }) => (
                    <FormItem className="flex items-center space-x-2 space-y-0">
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />
              </div>

              {watchTrade && (
                <div className="space-y-4 animate-in slide-in-from-top-2 fade-in duration-300">
                  <FormField
                    control={form.control}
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
                    control={form.control}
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
              )}
            </div>

            {getFeePreview() && (
              <div className="bg-primary/5 border border-primary/20 rounded-sm p-3 mt-4 text-xs text-muted-foreground text-center font-mono">
                {getFeePreview()}
              </div>
            )}

            <DialogFooter>
              <Button 
                type="button" 
                variant="ghost" 
                onClick={() => setOpen(false)}
                disabled={createListing.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createListing.isPending}>
                {createListing.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Sign & List
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}