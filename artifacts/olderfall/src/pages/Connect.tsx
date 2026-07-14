import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { useWallet } from '@/contexts/WalletContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tent, Loader2 } from 'lucide-react';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Form, FormControl, FormField, FormItem, FormMessage } from '@/components/ui/form';
import { useRequestAuthChallenge, useVerifyAuthSignature } from '@workspace/api-client-react';
import { useToast } from '@/hooks/use-toast';

const schema = z.object({
  wallet: z.string().regex(/^0x[a-fA-F0-9]{40}$/, "Invalid wallet address. Must start with 0x and be 42 characters long.")
});

export default function Connect() {
  const { walletAddress, login } = useWallet();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [isSigning, setIsSigning] = useState(false);

  const requestChallenge = useRequestAuthChallenge();
  const verifySignature = useVerifyAuthSignature();

  useEffect(() => {
    if (walletAddress) {
      setLocation('/marketplace/fallens');
    }
  }, [walletAddress, setLocation]);

  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      wallet: ''
    }
  });

  const onSubmit = async (values: z.infer<typeof schema>) => {
    try {
      setIsSigning(true);
      
      // 1. Request challenge
      const challenge = await requestChallenge.mutateAsync({
        data: { wallet: values.wallet }
      });
      
      // 2. Sign with metamask (window.ethereum)
      if (!window.ethereum) {
        throw new Error("No crypto wallet found. Please install MetaMask or similar.");
      }

      const signature = await window.ethereum.request({
        method: 'personal_sign',
        params: [challenge.message, values.wallet],
      });

      if (!signature) throw new Error("Signature was rejected or failed");

      // 3. Verify signature
      const session = await verifySignature.mutateAsync({
        data: { wallet: values.wallet, signature: signature as string }
      });

      // 4. Login and store in context/localStorage
      login(session.wallet, session.token);
      setLocation('/marketplace/fallens');
      
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Authentication Failed",
        description: err.message || "An error occurred during sign in."
      });
    } finally {
      setIsSigning(false);
    }
  };

  if (walletAddress) return null;

  return (
    <div className="min-h-[100dvh] w-full flex items-center justify-center relative overflow-hidden bg-background">
      <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/black-scales.png')] opacity-20 pointer-events-none mix-blend-overlay"></div>
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-primary/5 rounded-full blur-3xl pointer-events-none"></div>

      <div className="relative z-10 w-full max-w-md p-4">
        <div className="flex flex-col items-center mb-12">
          <div className="w-16 h-16 rounded-sm bg-primary/10 border border-primary/30 flex items-center justify-center mb-6 shadow-[0_0_30px_rgba(218,165,32,0.15)]">
            <Tent className="w-8 h-8 text-primary" />
          </div>
          <h1 className="text-4xl font-serif font-bold text-primary tracking-widest text-center uppercase">
            Olderfall
          </h1>
          <p className="text-muted-foreground mt-3 text-center tracking-widest uppercase text-sm font-medium">
            Trading Post & Marketplace
          </p>
        </div>

        <Card className="border-primary/20 bg-card/80 backdrop-blur-md shadow-2xl">
          <CardHeader className="text-center pb-4">
            <CardTitle className="text-xl">Enter the Post</CardTitle>
            <CardDescription>Present your credentials to view your inventory</CardDescription>
          </CardHeader>
          <CardContent>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                <FormField
                  control={form.control}
                  name="wallet"
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <Input 
                          placeholder="0x..." 
                          {...field} 
                          className="font-mono text-center h-12 bg-background/50 focus-visible:ring-primary/50"
                          disabled={isSigning}
                        />
                      </FormControl>
                      <FormMessage className="text-center" />
                    </FormItem>
                  )}
                />
                <Button type="submit" className="w-full h-12 text-md" disabled={isSigning}>
                  {isSigning && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Connect Wallet
                </Button>
              </form>
            </Form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}