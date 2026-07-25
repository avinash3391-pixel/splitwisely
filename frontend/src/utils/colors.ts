// Splitwise-inspired jewel tone color palette
export const Colors = {
  // Core Colors
  background: '#F5F5F7',
  surface: '#FFFFFF',
  surfaceSecondary: '#F0F0F2',
  
  // Brand Colors - Splitwise Teal
  primary: '#1CC29F',
  primaryDark: '#17A085',
  primaryLight: '#E8F8F4',
  
  // Secondary Colors
  secondary: '#8E8E93',
  
  // Jewel Tones for avatars and accents
  teal: '#1CC29F',
  coral: '#FF6B6B',
  purple: '#9B59B6',
  blue: '#3498DB',
  orange: '#F39C12',
  pink: '#E91E63',
  indigo: '#5C6BC0',
  amber: '#FFC107',
  
  // Semantic Colors
  border: '#E5E5EA',
  success: '#1CC29F',
  successLight: '#E8F8F4',
  danger: '#FF3B30',
  dangerLight: '#FFEBEE',
  warning: '#FF9500',
  warningLight: '#FFF3E0',
  
  // Text Colors
  textPrimary: '#1C1C1E',
  textSecondary: '#8E8E93',
  textTertiary: '#AEAEB2',
  textInverse: '#FFFFFF',
  
  // Balance Colors
  positive: '#1CC29F',  // You are owed
  negative: '#FF6B6B',  // You owe
};

// Avatar colors array for random assignment
export const AvatarColors = [
  '#1CC29F', // Teal
  '#FF6B6B', // Coral
  '#9B59B6', // Purple
  '#3498DB', // Blue
  '#F39C12', // Orange
  '#E91E63', // Pink
  '#5C6BC0', // Indigo
  '#26A69A', // Cyan
];

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
};

export const BorderRadius = {
  sm: 8,
  md: 12,
  lg: 20,
  xl: 28,
  pill: 999,
};

export const Shadows = {
  sm: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  md: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 4,
  },
  lg: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 8,
  },
};

// Helper function to get avatar color based on user ID
export const getAvatarColor = (userId: string): string => {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = userId.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AvatarColors[Math.abs(hash) % AvatarColors.length];
};

// Helper function to get initials from name
export const getInitials = (name: string): string => {
  if (!name) return '?';
  const parts = name.trim().split(' ');
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name.substring(0, 2).toUpperCase();
};

// Currency symbols map
export const CurrencySymbols: { [key: string]: string } = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  INR: '₹',
  JPY: '¥',
  CAD: 'C$',
  AUD: 'A$',
  CNY: '¥',
  KRW: '₩',
  MXN: '$',
  BRL: 'R$',
  CHF: 'CHF',
  SEK: 'kr',
  NZD: 'NZ$',
  SGD: 'S$',
  HKD: 'HK$',
  THB: '฿',
  PHP: '₱',
  IDR: 'Rp',
  MYR: 'RM',
};

// Get currency symbol
export const getCurrencySymbol = (currencyCode: string): string => {
  return CurrencySymbols[currencyCode?.toUpperCase()] || currencyCode || '$';
};

// Format amount with currency
export const formatCurrency = (amount: number, currencyCode: string = 'USD'): string => {
  const symbol = getCurrencySymbol(currencyCode);
  const absAmount = Math.abs(amount).toFixed(2);
  return `${symbol}${absAmount}`;
};
