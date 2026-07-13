import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';

interface WalletContextType {
  walletAddress: string | null;
  setWalletAddress: (address: string | null) => void;
  logout: () => void;
}

const WalletContext = createContext<WalletContextType | undefined>(undefined);

export function WalletProvider({ children }: { children: ReactNode }) {
  const [walletAddress, setWalletAddressState] = useState<string | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem('olderfall_wallet');
    if (saved) {
      setWalletAddressState(saved);
    }
    setIsLoaded(true);
  }, []);

  const setWalletAddress = (address: string | null) => {
    setWalletAddressState(address);
    if (address) {
      localStorage.setItem('olderfall_wallet', address);
    } else {
      localStorage.removeItem('olderfall_wallet');
    }
  };

  const logout = () => {
    setWalletAddress(null);
  };

  if (!isLoaded) return null;

  return (
    <WalletContext.Provider value={{ walletAddress, setWalletAddress, logout }}>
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
