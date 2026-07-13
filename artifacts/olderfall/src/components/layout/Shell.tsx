import React from 'react';
import { Link, useLocation } from 'wouter';
import { useWallet } from '@/contexts/WalletContext';
import { LogOut, PackageSearch, ScrollText, Tent } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatAddress } from '@/lib/utils';

export function Shell({ children }: { children: React.ReactNode }) {
  const { walletAddress, logout } = useWallet();
  const [location] = useLocation();

  if (!walletAddress) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-[100dvh] flex flex-col relative">
      <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/black-scales.png')] opacity-20 pointer-events-none mix-blend-overlay"></div>
      
      <header className="sticky top-0 z-40 w-full border-b border-primary/20 bg-background/80 backdrop-blur-md">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-sm bg-primary/20 border border-primary/50 flex items-center justify-center">
                <Tent className="w-5 h-5 text-primary" />
              </div>
              <span className="font-serif font-bold text-xl tracking-widest text-primary hidden sm:inline-block">
                OLDERFALL
              </span>
            </div>
            
            <nav className="flex items-center gap-1 sm:gap-2">
              <Link href="/inventory" className={location === '/inventory' ? "bg-primary/10 text-primary px-3 py-2 rounded-sm text-sm font-medium uppercase tracking-wider transition-colors" : "text-muted-foreground hover:text-primary hover:bg-primary/5 px-3 py-2 rounded-sm text-sm font-medium uppercase tracking-wider transition-colors"}>
                <span className="flex items-center gap-2">
                  <PackageSearch className="w-4 h-4" />
                  <span className="hidden sm:inline">Inventory</span>
                </span>
              </Link>
              <Link href="/marketplace" className={location.startsWith('/marketplace') || location.startsWith('/listings') ? "bg-primary/10 text-primary px-3 py-2 rounded-sm text-sm font-medium uppercase tracking-wider transition-colors" : "text-muted-foreground hover:text-primary hover:bg-primary/5 px-3 py-2 rounded-sm text-sm font-medium uppercase tracking-wider transition-colors"}>
                <span className="flex items-center gap-2">
                  <ScrollText className="w-4 h-4" />
                  <span className="hidden sm:inline">Market</span>
                </span>
              </Link>
              <Link href="/trading-post" className={location === '/trading-post' ? "bg-primary/10 text-primary px-3 py-2 rounded-sm text-sm font-medium uppercase tracking-wider transition-colors" : "text-muted-foreground hover:text-primary hover:bg-primary/5 px-3 py-2 rounded-sm text-sm font-medium uppercase tracking-wider transition-colors"}>
                <span className="flex items-center gap-2">
                  <Tent className="w-4 h-4" />
                  <span className="hidden sm:inline">Trading Post</span>
                </span>
              </Link>
            </nav>
          </div>
          
          <div className="flex items-center gap-4">
            <div className="px-3 py-1.5 bg-secondary border border-border rounded-sm text-xs font-mono text-muted-foreground tracking-wider flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.6)]"></span>
              {formatAddress(walletAddress)}
            </div>
            <Button variant="ghost" size="icon" onClick={logout} title="Disconnect" className="text-muted-foreground hover:text-destructive hover:bg-destructive/10">
              <LogOut className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </header>
      
      <main className="flex-1 container mx-auto px-4 py-8 relative z-10">
        {children}
      </main>
    </div>
  );
}
