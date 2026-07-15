import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatAddress(address: string | undefined) {
  if (!address) return '';
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

// ─── Category display helpers ─────────────────────────────────────────────────

export const CATEGORY_LABELS: Record<string, string> = {
  elf_fallen:      'Elf Fallen',
  vamp_fallen:     'Vamp Fallen',
  moonbeam_fallen: 'Moonbeam Fallen',
  n3mus_fallen:    'N3mus Fallen',
  nova_fallen:     'Nova Fallen',
  olderfall_fallen: 'Olderfall Fallen',
  armor:           'Armor',
  weapon:          'Weapon',
  booster:         'Booster',
};

export function categoryLabel(category: string | undefined): string {
  if (!category) return '';
  return CATEGORY_LABELS[category] ?? category;
}

export function getCategoriesForSlug(slug: string): string[] {
  switch (slug) {
    case 'fallens': return ['elf_fallen', 'vamp_fallen', 'moonbeam_fallen', 'n3mus_fallen', 'nova_fallen', 'olderfall_fallen'];
    case 'armor': return ['armor'];
    case 'weapons': return ['weapon'];
    case 'boosters': return ['booster'];
    default: return [];
  }
}

// ─── Chain display helpers ────────────────────────────────────────────────────

export const CHAIN_LABELS: Record<string, string> = {
  polygon:       'Polygon',
  moonbeam:      'Moonbeam',
  arbitrum_nova: 'Arbitrum Nova',
  skale:         'SKALE',
};

export const CHAIN_COLORS: Record<string, string> = {
  polygon:       'border-violet-400/40 text-violet-300',
  moonbeam:      'border-cyan-400/40   text-cyan-300',
  arbitrum_nova: 'border-orange-400/40 text-orange-300',
  skale:         'border-teal-400/40   text-teal-300',
};

export function chainLabel(chain: string | undefined): string {
  if (!chain) return '';
  return CHAIN_LABELS[chain] ?? chain;
}
