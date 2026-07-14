import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import { Route, Switch, Router as WouterRouter } from 'wouter';
import { WalletProvider } from '@/contexts/WalletContext';
import { Shell } from '@/components/layout/Shell';

import Connect from '@/pages/Connect';
import Inventory from '@/pages/Inventory';
import Marketplace from '@/pages/Marketplace';
import TradingPost from '@/pages/TradingPost';
import ListingDetail from '@/pages/ListingDetail';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
});

function Router() {
  return (
    <Shell>
      <Switch>
        <Route path="/" component={Connect} />
        <Route path="/inventory" component={Inventory} />
        <Route path="/inventory/:category" component={Inventory} />
        <Route path="/marketplace" component={Marketplace} />
        <Route path="/marketplace/:category" component={Marketplace} />
        <Route path="/trading-post" component={TradingPost} />
        <Route path="/trading-post/:category" component={TradingPost} />
        <Route path="/listings/:id" component={ListingDetail} />
        <Route component={NotFound} />
      </Switch>
    </Shell>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WalletProvider>
          <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
            <Router />
          </WouterRouter>
        </WalletProvider>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;