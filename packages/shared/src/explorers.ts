import { BASE_SEPOLIA, ETHEREUM_SEPOLIA, HEDERA_TESTNET } from './addresses.js';

/** Format a Hedera transaction ID (`0.0.123@1700000000.123456789`) into a HashScan deep link. */
export function hashScanTxUrl(txId: string, network: 'testnet' | 'mainnet' = 'testnet'): string {
  const base = network === 'mainnet' ? 'https://hashscan.io/mainnet' : HEDERA_TESTNET.explorerUrl;
  return `${base}/transaction/${encodeURIComponent(txId)}`;
}

export function hashScanTopicUrl(
  topicId: string,
  network: 'testnet' | 'mainnet' = 'testnet',
): string {
  const base = network === 'mainnet' ? 'https://hashscan.io/mainnet' : HEDERA_TESTNET.explorerUrl;
  return `${base}/topic/${encodeURIComponent(topicId)}`;
}

export function hashScanAccountUrl(
  accountId: string,
  network: 'testnet' | 'mainnet' = 'testnet',
): string {
  const base = network === 'mainnet' ? 'https://hashscan.io/mainnet' : HEDERA_TESTNET.explorerUrl;
  return `${base}/account/${encodeURIComponent(accountId)}`;
}

export function hashScanContractUrl(
  idOrAddress: string,
  network: 'testnet' | 'mainnet' = 'testnet',
): string {
  const base = network === 'mainnet' ? 'https://hashscan.io/mainnet' : HEDERA_TESTNET.explorerUrl;
  return `${base}/contract/${encodeURIComponent(idOrAddress)}`;
}

export function hashScanTokenUrl(
  tokenId: string,
  network: 'testnet' | 'mainnet' = 'testnet',
): string {
  const base = network === 'mainnet' ? 'https://hashscan.io/mainnet' : HEDERA_TESTNET.explorerUrl;
  return `${base}/token/${encodeURIComponent(tokenId)}`;
}

export function sepoliaTxUrl(txHash: `0x${string}`): string {
  return `${ETHEREUM_SEPOLIA.explorerUrl}/tx/${txHash}`;
}

export function sepoliaAddressUrl(address: `0x${string}`): string {
  return `${ETHEREUM_SEPOLIA.explorerUrl}/address/${address}`;
}

export function baseSepoliaTxUrl(txHash: `0x${string}`): string {
  return `${BASE_SEPOLIA.explorerUrl}/tx/${txHash}`;
}

export function baseSepoliaAddressUrl(address: `0x${string}`): string {
  return `${BASE_SEPOLIA.explorerUrl}/address/${address}`;
}

export function shortenHex(hex: string, leading = 6, trailing = 4): string {
  if (hex.length <= leading + trailing + 3) return hex;
  return `${hex.slice(0, leading)}...${hex.slice(-trailing)}`;
}
