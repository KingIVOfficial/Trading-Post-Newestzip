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
import { sequenceSign } from '@/lib/sequence';

const schema = z.object({
  wallet: z
    .string()
    .regex(
      /^0x[a-fA-F0-9]{40}$/,
      'Invalid wallet address. Must start with 0x and be 42 characters long.'
    ),
});

export default function Connect() {
  const { walletAddress, login } = useWallet();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [isSigning, setIsSigning] = useState(false);
  const [signingStep, setSigningStep] = useState<string>('');

  const requestChallenge = useRequestAuthChallenge();
  const verifySignature = useVerifyAuthSignature();

  useEffect(() => {
    if (walletAddress) {
      setLocation('/marketplace/fallens');
    }
  }, [walletAddress, setLocation]);

  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { wallet: '' },
  });

  const onSubmit = async (values: z.infer<typeof schema>) => {
    try {
      setIsSigning(true);

      // 1. Request challenge nonce from backend
      setSigningStep('Generating challenge…');
      const challenge = await requestChallenge.mutateAsync({
        data: { wallet: values.wallet },
      });

      // 2. Sign via Sequence — opens sequence.app popup, never touches window.ethereum
      setSigningStep('Opening Sequence wallet…');
      const { address: sequenceAddress, signature } = await sequenceSign(challenge.message);

      // 3. Verify the connected Sequence wallet matches what the user pasted
      if (sequenceAddress.toLowerCase() !== values.wallet.toLowerCase()) {
        throw new Error(
          `Sequence wallet mismatch: connected as ${sequenceAddress} but you entered ${values.wallet}. ` +
            'Please re-enter the address shown in your Sequence wallet.'
        );
      }

      // 4. Verify signature on backend → receive JWT
      setSigningStep('Verifying signature…');
      const session = await verifySignature.mutateAsync({
        data: { wallet: values.wallet, signature },
      });

      // 5. Persist and redirect
      login(session.wallet, session.token);
      setLocation('/marketplace/fallens');
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'An error occurred during sign-in.';
      toast({
        variant: 'destructive',
        title: 'Authentication Failed',
        description: message,
      });
    } finally {
      setIsSigning(false);
      setSigningStep('');
    }
  };

  if (walletAddress) return null;

  return (
    <div className="min-h-[100dvh] w-full flex items-center justify-center relative overflow-hidden bg-background">
      <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/black-scales.png')] opacity-20 pointer-events-none mix-blend-overlay" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-primary/5 rounded-full blur-3xl pointer-events-none" />

      <div className="relative z-10 w-full max-w-md p-4">
        <div className="flex flex-col items-center mb-12">
          <div className="w-16 h-16 rounded-sm bg-primary/10 border border-primary/30 flex items-center justify-center mb-6 shadow-[0_0_30px_rgba(218,165,32,0.15)]">
            <Tent className="w-8 h-8 text-primary" />
          </div>
          <h1 className="text-4xl font-serif font-bold text-primary tracking-widest text-center uppercase">
            Olderfall
          </h1>
          <p className="text-muted-foreground mt-3 text-center tracking-widest uppercase text-sm font-medium">
            Trading Post &amp; Marketplace
          </p>
        </div>

        <Card className="border-primary/20 bg-card/80 backdrop-blur-md shadow-2xl">
          <CardHeader className="text-center pb-4">
            <CardTitle className="text-xl">Enter the Post</CardTitle>
            <CardDescription>
              Paste your Sequence wallet address to sign in
            </CardDescription>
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
                          placeholder="0x…"
                          {...field}
                          className="font-mono text-center h-12 bg-background/50 focus-visible:ring-primary/50"
                          disabled={isSigning}
                          autoComplete="off"
                          spellCheck={false}
                        />
                      </FormControl>
                      <FormMessage className="text-center" />
                    </FormItem>
                  )}
                />

                <Button
                  type="submit"
                  className="w-full h-12 text-md"
                  disabled={isSigning}
                >
                  {isSigning ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      {signingStep || 'Signing…'}
                    </>
                  ) : (
                    'Connect with Sequence'
                  )}
                </Button>

                <p className="text-xs text-center text-muted-foreground/60 leading-relaxed">
                  Signing is handled by{' '}
                  <span className="text-primary/70 font-medium">Sequence</span>.
                  No browser extension is required and no injected wallet will
                  be triggered.
                </p>
              </form>
            </Form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
