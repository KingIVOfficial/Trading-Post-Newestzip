import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useWallet } from '@/contexts/WalletContext';
import { Listing, useCreateOffer } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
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
import { Loader2, GitCompareArrows } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { getGetOffersQueryKey } from '@workspace/api-client-react';

const formSchema = z.object({
  offerText: z.string().min(1, "Please describe your offer"),
  offerItems: z.string().optional(),
  offerPrice: z.string().optional(),
});

export function MakeOfferModal({ listing }: { listing: Listing }) {
  const [open, setOpen] = useState(false);
  const { walletAddress } = useWallet();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const createOffer = useCreateOffer();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      offerText: '',
      offerItems: '',
      offerPrice: '',
    },
  });

  const onSubmit = (values: z.infer<typeof formSchema>) => {
    if (!walletAddress) return;

    createOffer.mutate({
      data: {
        listingId: listing.id,
        offererWallet: walletAddress,
        offerText: values.offerText,
        offerItems: values.offerItems || undefined,
        offerPrice: values.offerPrice || undefined,
      }
    }, {
      onSuccess: () => {
        toast({
          title: "Offer submitted",
          description: "Your offer has been sent to the seller.",
        });
        setOpen(false);
        form.reset();
        
        // Invalidate offers query to show the new offer if viewing
        queryClient.invalidateQueries({
          queryKey: getGetOffersQueryKey({ listingId: listing.id, requesterWallet: walletAddress })
        });
      },
      onError: (err) => {
        toast({
          variant: "destructive",
          title: "Failed to submit offer",
          description: err instanceof Error ? err.message : "Unknown error occurred"
        });
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="w-full flex-1">
          <GitCompareArrows className="w-4 h-4 mr-2" /> Make Offer
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Make an Offer</DialogTitle>
          <DialogDescription>
            Propose a trade or price for {listing.name}.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 pt-4">
            <FormField
              control={form.control}
              name="offerText"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Message to Seller</FormLabel>
                  <FormControl>
                    <Textarea placeholder="Explain why your offer is fair..." className="h-20" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="offerItems"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Items Offered</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g. 2x Potions, 1x Rare Sword" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="offerPrice"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Currency Added (Optional)</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g. 0.1 ETH" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter className="pt-4">
              <Button 
                type="button" 
                variant="ghost" 
                onClick={() => setOpen(false)}
                disabled={createOffer.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createOffer.isPending}>
                {createOffer.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Send Offer
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}