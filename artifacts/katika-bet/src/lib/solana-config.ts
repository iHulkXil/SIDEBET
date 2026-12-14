export const SOLANA_CLUSTER_NAME = (
  (import.meta.env.VITE_SOLANA_CLUSTER || 'mainnet-beta').trim()
) as 'mainnet-beta' | 'devnet';

export const SOLANA_RPC_URL =
  (import.meta.env.VITE_SOLANA_RPC || '').trim() ||
  (SOLANA_CLUSTER_NAME === 'devnet'
    ? 'https://api.devnet.solana.com'
    : 'https://api.mainnet-beta.solana.com');

export const SOLANA_WS_URL = SOLANA_RPC_URL.replace(/^http/, 'ws');

export const SOLANA_CAIP_CHAIN = (
  SOLANA_CLUSTER_NAME === 'devnet' ? 'solana:devnet' : 'solana:mainnet'
) as 'solana:devnet' | 'solana:mainnet';
