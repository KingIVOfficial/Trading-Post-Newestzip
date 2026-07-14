import React, { createContext, useContext, useState, useEffect, ReactNode, useCallback } from 'react';

interface WalletContextType {
  walletAddress: string | null;
  token: string | null;
  login: (wallet: string, token: string) => void;
  logout: () => void;
}

const WalletContext = createContext<WalletContextType | undefined>(undefined);

export function WalletProvider({ children }: { children: ReactNode }) {
  const [walletAddress, setWalletAddressState] = useState<string | null>(null);
  const [token, setTokenState] = useState<string | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    const savedWallet = localStorage.getItem('olderfall_wallet');
    const savedToken = localStorage.getItem('olderfall_token');
    if (savedWallet && savedToken) {
      setWalletAddressState(savedWallet);
      setTokenState(savedToken);
    }
    setIsLoaded(true);
  }, []);

  const login = useCallback((wallet: string, tokenStr: string) => {
    setWalletAddressState(wallet);
    setTokenState(tokenStr);
    localStorage.setItem('olderfall_wallet', wallet);
    localStorage.setItem('olderfall_token', tokenStr);
  }, []);

  const logout = useCallback(() => {
    setWalletAddressState(null);
    setTokenState(null);
    localStorage.removeItem('olderfall_wallet');
    localStorage.removeItem('olderfall_token');
  }, []);

  if (!isLoaded) return null;

  return (
    <WalletContext.Provider value={{ walletAddress, token, login, logout }}>
      {children}
    </WalletContext.Provider>
  );
}

export function useWallet() {
  const context = useContext(WalletContext);
  if (context === undefined) {
    throw new Error('useWallet must be used within a WalletProvider');
  }
  return context;
}
