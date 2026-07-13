import { useEffect } from 'react';
import { useLocation } from 'wouter';
import { useWallet } from '@/contexts/WalletContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tent } from 'lucide-react';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Form, FormControl, FormField, FormItem, FormMessage } from '@/components/ui/form';

const schema = z.object({
  wallet: z.string().regex(/^0x[a-fA-F0-9]{40}$/, "Invalid wallet address. Must start with 0x and be 42 characters long.")
});

export default function Connect() {
  const { walletAddress, setWalletAddress } = useWallet();
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (walletAddress) {
      setLocation('/inventory');
    }
  }, [walletAddress, setLocation]);

  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      wallet: ''
    }
  });

  const onSubmit = (values: z.infer<typeof schema>) => {
    setWalletAddress(values.wallet);
    setLocation('/inventory');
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
                        />
                      </FormControl>
                      <FormMessage className="text-center" />
                    </FormItem>
                  )}
                />
                <Button type="submit" className="w-full h-12 text-md">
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