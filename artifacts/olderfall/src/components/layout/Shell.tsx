import React, { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useWallet } from '@/contexts/WalletContext';
import { LogOut, PackageSearch, ScrollText, Tent, ChevronDown, Menu, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatAddress } from '@/lib/utils';
import { cn } from '@/lib/utils';

const SECTIONS = [
  { name: 'Inventory', base: '/inventory', icon: PackageSearch },
  { name: 'Marketplace', base: '/marketplace', icon: ScrollText },
  { name: 'Trading Post', base: '/trading-post', icon: Tent },
];

const CATEGORIES = [
  { name: 'Fallens', slug: 'fallens' },
  { name: 'Armor', slug: 'armor' },
  { name: 'Weapons', slug: 'weapons' },
  { name: 'Boosters', slug: 'boosters' },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const { walletAddress, logout } = useWallet();
  const [location] = useLocation();
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  if (!walletAddress) {
    return <>{children}</>;
  }

  const NavLinks = () => (
    <div className="space-y-6">
      {SECTIONS.map((section) => {
        const isActiveSection = location.startsWith(section.base);
        return (
          <div key={section.name} className="space-y-1">
            <Link href={section.base} onClick={() => setIsMobileOpen(false)}>
              <div className={cn(
                "flex items-center gap-3 px-3 py-2 rounded-sm font-serif font-bold uppercase tracking-widest transition-colors cursor-pointer",
                isActiveSection ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
              )}>
                <section.icon className="w-5 h-5" />
                <span>{section.name}</span>
              </div>
            </Link>
            
            <div className="pl-11 space-y-1 mt-1">
              {CATEGORIES.map(category => {
                const href = `${section.base}/${category.slug}`;
                const isActiveCat = location === href;
                return (
                  <Link key={category.slug} href={href} onClick={() => setIsMobileOpen(false)}>
                    <div className={cn(
                      "block px-3 py-1.5 rounded-sm text-sm uppercase tracking-wider font-medium transition-colors cursor-pointer",
                      isActiveCat ? "text-primary bg-primary/5" : "text-muted-foreground hover:text-foreground hover:bg-muted/30"
                    )}>
                      {category.name}
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-[100dvh] flex flex-col md:flex-row relative bg-background">
      <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/black-scales.png')] opacity-20 pointer-events-none mix-blend-overlay"></div>
      
      {/* Mobile Header */}
      <header className="md:hidden sticky top-0 z-40 w-full border-b border-primary/20 bg-background/90 backdrop-blur-md">
        <div className="px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-sm bg-primary/20 border border-primary/50 flex items-center justify-center">
              <Tent className="w-5 h-5 text-primary" />
            </div>
            <span className="font-serif font-bold text-xl tracking-widest text-primary">
              OLDERFALL
            </span>
          </div>
          
          <Button variant="ghost" size="icon" onClick={() => setIsMobileOpen(!isMobileOpen)}>
            {isMobileOpen ? <X /> : <Menu />}
          </Button>
        </div>
      </header>

      {/* Sidebar */}
      <aside className={cn(
        "fixed inset-y-0 left-0 z-30 w-64 bg-card/90 backdrop-blur-xl border-r border-primary/20 transform transition-transform duration-300 ease-in-out md:relative md:translate-x-0 flex flex-col",
        isMobileOpen ? "translate-x-0 pt-16 md:pt-0" : "-translate-x-full"
      )}>
        <div className="p-6 hidden md:flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-sm bg-primary/20 border border-primary/50 flex items-center justify-center shadow-[0_0_15px_rgba(218,165,32,0.15)]">
            <Tent className="w-6 h-6 text-primary" />
          </div>
          <span className="font-serif font-bold text-2xl tracking-widest text-primary">
            OLDERFALL
          </span>
        </div>

        <nav className="flex-1 px-4 py-6 md:py-0 overflow-y-auto">
          <NavLinks />
        </nav>

        <div className="p-4 border-t border-primary/20 bg-background/50">
          <div className="px-3 py-2 bg-secondary border border-border rounded-sm text-xs font-mono text-muted-foreground tracking-wider flex items-center gap-2 mb-3">
            <span className="w-2 h-2 rounded-full bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.6)]"></span>
            {formatAddress(walletAddress)}
          </div>
          <Button variant="outline" className="w-full justify-start text-muted-foreground hover:text-destructive hover:bg-destructive/10 border-border" onClick={logout}>
            <LogOut className="w-4 h-4 mr-2" /> Disconnect
          </Button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 relative z-10 w-full md:w-[calc(100%-16rem)]">
        <div className="p-4 md:p-8 max-w-7xl mx-auto">
          {children}
        </div>
      </main>

      {/* Mobile Overlay */}
      {isMobileOpen && (
        <div 
          className="fixed inset-0 bg-background/80 backdrop-blur-sm z-20 md:hidden"
          onClick={() => setIsMobileOpen(false)}
        />
      )}
    </div>
  );
}
