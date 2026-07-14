import { useState } from 'react';
import { Listing, useExecuteListing, getGetListingQueryKey } from '@workspace/api-client-react';
import { useWallet } from '@/contexts/WalletContext';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Coins, GitCompareArrows } from 'lucide-react';

interface ExecuteListingModalProps {
  listing: Listing;
  variant: 'buy' | 'trade';
}

export function ExecuteListingModal({ listing, variant }: ExecuteListingModalProps) {
  const [open, setOpen] = useState(false);
  const { walletAddress } = useWallet();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const executeListing = useExecuteListing();

  const handleExecute = () => {
    if (!walletAddress) return;

    executeListing.mutate({
      id: listing.id,
      data: {
        buyerWallet: walletAddress,
        txHash: "pending",
        quantity: 1
      }
    }, {
      onSuccess: () => {
        toast({
          title: "Transaction Successful",
          description: "The item has been transferred to your vault.",
        });
        setOpen(false);
        queryClient.invalidateQueries({ queryKey: getGetListingQueryKey(listing.id) });
      },
      onError: (err) => {
        toast({
          variant: "destructive",
          title: "Transaction Failed",
          description: err instanceof Error ? err.message : "An unknown error occurred"
        });
      }
    });
  };

  const isBuy = variant === 'buy';

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {isBuy ? (
          <Button className="flex-1 h-12 text-lg font-serif bg-primary hover:bg-primary/90 text-primary-foreground">
            <Coins className="w-5 h-5 mr-2" /> Buy Now
          </Button>
        ) : (
          <Button className="flex-1 h-12 text-lg font-serif bg-green-600 hover:bg-green-700 text-white">
            <GitCompareArrows className="w-5 h-5 mr-2" /> Accept Trade
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{isBuy ? "Confirm Purchase" : "Confirm Trade"}</DialogTitle>
          <DialogDescription>
            Review the transaction details and fees before executing.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="flex gap-4 p-4 bg-muted/30 rounded-sm border border-border">
            <img src={listing.image} alt="" className="w-16 h-16 object-cover rounded-sm border border-border" />
            <div>
              <h4 className="font-serif font-bold text-primary">{listing.name}</h4>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">{listing.category}</p>
            </div>
          </div>

          <div className="bg-background border border-border rounded-sm p-4 space-y-3 font-mono text-sm">
            <h5 className="font-sans font-medium uppercase tracking-wider text-muted-foreground text-xs mb-2 border-b border-border pb-2">Fee Breakdown</h5>
            
            {isBuy && listing.sellNowPrice ? (
              <>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Item Price:</span>
                  <span>{listing.sellNowPrice} {listing.currency}</span>
                </div>
                <div className="flex justify-between text-green-500">
                  <span>To Seller (98%):</span>
                  <span>{(parseFloat(listing.sellNowPrice) * 0.98).toFixed(4)} {listing.currency}</span>
                </div>
                <div className="flex justify-between text-primary">
                  <span>Market Fee (2%):</span>
                  <span>{(parseFloat(listing.sellNowPrice) * 0.02).toFixed(4)} {listing.currency}</span>
                </div>
                <div className="flex justify-between border-t border-border pt-2 mt-2 font-bold text-lg text-foreground">
                  <span>Total Cost:</span>
                  <span>{listing.sellNowPrice} {listing.currency}</span>
                </div>
              </>
            ) : (
              <>
                <div className="flex justify-between text-primary">
                  <span>Trading Post Fee:</span>
                  <span>$0.02 (Flat)</span>
                </div>
                <div className="flex justify-between border-t border-border pt-2 mt-2 font-bold text-lg text-foreground">
                  <span>Total Fee:</span>
                  <span>$0.02</span>
                </div>
              </>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button 
            type="button" 
            variant="ghost" 
            onClick={() => setOpen(false)}
            disabled={executeListing.isPending}
          >
            Cancel
          </Button>
          <Button onClick={handleExecute} disabled={executeListing.isPending}>
            {executeListing.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Confirm & Execute
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
