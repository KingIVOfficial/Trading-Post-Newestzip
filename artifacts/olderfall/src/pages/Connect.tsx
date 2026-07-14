import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { useWallet } from '@/contexts/WalletContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tent, Loader2, ArrowLeft } from 'lucide-react';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { useRequestAuthChallenge, useVerifyAuthSignature } from '@workspace/api-client-react';
import type { AuthChallengeInput } from '@workspace/api-client-react';
import { useToast } from '@/hooks/use-toast';

// ─── Step 1: wallet + email ───────────────────────────────────────────────────

const step1Schema = z.object({
  wallet: z
    .string()
    .regex(/^0x[a-fA-F0-9]{40}$/, 'Must be a valid 0x wallet address (42 characters).'),
  email: z
    .string()
    .email('Must be a valid email address.'),
});

// ─── Step 2: OTP ─────────────────────────────────────────────────────────────

const step2Schema = z.object({
  otp: z
    .string()
    .min(4, 'Code must be at least 4 characters.')
    .max(10, 'Code is too long.'),
});

// ─── Component ────────────────────────────────────────────────────────────────

export default function Connect() {
  const { walletAddress, login } = useWallet();
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  // null = step 1 (wallet+email), non-null = step 2 (OTP entry)
  const [pendingWallet, setPendingWallet] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const requestChallenge = useRequestAuthChallenge();
  const verifySignature = useVerifyAuthSignature();

  useEffect(() => {
    if (walletAddress) setLocation('/marketplace/fallens');
  }, [walletAddress, setLocation]);

  // ── Step 1 form
  const step1Form = useForm<z.infer<typeof step1Schema>>({
    resolver: zodResolver(step1Schema),
    defaultValues: { wallet: '', email: '' },
  });

  // ── Step 2 form
  const step2Form = useForm<z.infer<typeof step2Schema>>({
    resolver: zodResolver(step2Schema),
    defaultValues: { otp: '' },
  });

  // ── Submit step 1: request OTP
  const onStep1Submit = async (values: z.infer<typeof step1Schema>) => {
    try {
      setIsLoading(true);

      // Pass email alongside wallet in the request body.
      // JSON.stringify includes all fields regardless of the generated TS type.
      await requestChallenge.mutateAsync({
        data: { wallet: values.wallet, email: values.email } as AuthChallengeInput,
      });

      setPendingWallet(values.wallet);
    } catch (err: unknown) {
      toast({
        variant: 'destructive',
        title: 'Could not send code',
        description: err instanceof Error ? err.message : 'An error occurred. Please try again.',
      });
    } finally {
      setIsLoading(false);
    }
  };

  // ── Submit step 2: verify OTP, receive JWT
  const onStep2Submit = async (values: z.infer<typeof step2Schema>) => {
    if (!pendingWallet) return;
    try {
      setIsLoading(true);

      // The generated verify hook expects { wallet, signature }.
      // We pass the OTP as the signature field — the backend treats it as the code.
      const session = await verifySignature.mutateAsync({
        data: { wallet: pendingWallet, signature: values.otp.trim() },
      });

      login(session.wallet, session.token);
      setLocation('/marketplace/fallens');
    } catch (err: unknown) {
      toast({
        variant: 'destructive',
        title: 'Verification failed',
        description: err instanceof Error ? err.message : 'Invalid code. Please try again.',
      });
    } finally {
      setIsLoading(false);
    }
  };

  if (walletAddress) return null;

  return (
    <div className="min-h-[100dvh] w-full flex items-center justify-center relative overflow-hidden bg-background">
      <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/black-scales.png')] opacity-20 pointer-events-none mix-blend-overlay" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-primary/5 rounded-full blur-3xl pointer-events-none" />

      <div className="relative z-10 w-full max-w-md p-4">
        {/* Logo */}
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

        {/* ── Step 1: wallet + email ── */}
        {!pendingWallet && (
          <Card className="border-primary/20 bg-card/80 backdrop-blur-md shadow-2xl">
            <CardHeader className="text-center pb-4">
              <CardTitle className="text-xl">Enter the Post</CardTitle>
              <CardDescription>
                Paste your wallet address and the email linked to your Sequence account.
                We'll send you a one-time code.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Form {...step1Form}>
                <form onSubmit={step1Form.handleSubmit(onStep1Submit)} className="space-y-4">
                  <FormField
                    control={step1Form.control}
                    name="wallet"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-muted-foreground text-xs tracking-widest uppercase">
                          Wallet Address
                        </FormLabel>
                        <FormControl>
                          <Input
                            placeholder="0x…"
                            {...field}
                            className="font-mono text-center h-12 bg-background/50 focus-visible:ring-primary/50"
                            disabled={isLoading}
                            autoComplete="off"
                            spellCheck={false}
                          />
                        </FormControl>
                        <FormMessage className="text-center" />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={step1Form.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-muted-foreground text-xs tracking-widest uppercase">
                          Sequence Account Email
                        </FormLabel>
                        <FormControl>
                          <Input
                            type="email"
                            placeholder="you@example.com"
                            {...field}
                            className="text-center h-12 bg-background/50 focus-visible:ring-primary/50"
                            disabled={isLoading}
                            autoComplete="email"
                          />
                        </FormControl>
                        <FormMessage className="text-center" />
                      </FormItem>
                    )}
                  />

                  <Button
                    type="submit"
                    className="w-full h-12 text-md mt-2"
                    disabled={isLoading}
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Sending code…
                      </>
                    ) : (
                      'Send One-Time Code'
                    )}
                  </Button>

                  <p className="text-xs text-center text-muted-foreground/60 leading-relaxed">
                    No browser extension required. No wallet signature triggered.
                  </p>
                </form>
              </Form>
            </CardContent>
          </Card>
        )}

        {/* ── Step 2: OTP entry ── */}
        {pendingWallet && (
          <Card className="border-primary/20 bg-card/80 backdrop-blur-md shadow-2xl">
            <CardHeader className="text-center pb-4">
              <CardTitle className="text-xl">Check Your Inbox</CardTitle>
              <CardDescription>
                A one-time code was sent to your Sequence account email.
                Enter it below to sign in.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Form {...step2Form}>
                <form onSubmit={step2Form.handleSubmit(onStep2Submit)} className="space-y-6">
                  <FormField
                    control={step2Form.control}
                    name="otp"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-muted-foreground text-xs tracking-widest uppercase">
                          One-Time Code
                        </FormLabel>
                        <FormControl>
                          <Input
                            placeholder="123456"
                            {...field}
                            className="font-mono text-center text-2xl tracking-[0.5em] h-14 bg-background/50 focus-visible:ring-primary/50"
                            disabled={isLoading}
                            autoComplete="one-time-code"
                            inputMode="numeric"
                            maxLength={10}
                          />
                        </FormControl>
                        <FormMessage className="text-center" />
                      </FormItem>
                    )}
                  />

                  <Button
                    type="submit"
                    className="w-full h-12 text-md"
                    disabled={isLoading}
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Verifying…
                      </>
                    ) : (
                      'Enter the Post'
                    )}
                  </Button>

                  <button
                    type="button"
                    onClick={() => {
                      setPendingWallet(null);
                      step2Form.reset();
                    }}
                    className="flex items-center justify-center gap-1 w-full text-xs text-muted-foreground/50 hover:text-muted-foreground transition-colors"
                  >
                    <ArrowLeft className="h-3 w-3" />
                    Use a different address or email
                  </button>
                </form>
              </Form>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
