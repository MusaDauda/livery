/**
 * Hedera testnet (@hiero-ledger/sdk@2.90.1) ECDSA client factory & Mirror Node REST helpers.
 *
 * Hedera is a public, proof-of-stake distributed ledger using hashgraph consensus.
 * NOTE: AccountBalanceQuery is deprecated in @hiero-ledger/sdk@2.90.1 — all balance
 * and token association checks use the Hedera Mirror Node REST API exclusively.
 */

import {
  AccountCreateTransaction,
  AccountId,
  Client,
  Hbar,
  PrivateKey,
} from '@hiero-ledger/sdk';
import { HEDERA_TESTNET, parseEnvConfig, type EvmAddress } from '@livery/shared';

export function cleanHexPrivateKey(raw: string): string {
  const trimmed = raw.trim();
  return trimmed.startsWith('0x') ? trimmed.slice(2) : trimmed;
}

export function parseEcdsaPrivateKey(raw: string): PrivateKey {
  return PrivateKey.fromStringECDSA(cleanHexPrivateKey(raw));
}

export function createHederaEcdsaClient(accountId: string, privateKeyHex: string): Client {
  const key = parseEcdsaPrivateKey(privateKeyHex);
  const client = Client.forTestnet();
  client.setOperator(AccountId.fromString(accountId.trim()), key);
  return client;
}

export function getMirrorBaseUrl(): string {
  return parseEnvConfig().hederaMirrorNodeUrl || HEDERA_TESTNET.mirrorNodeUrl;
}

export interface MirrorAccountInfo {
  account: string;
  evmAddress: EvmAddress | null;
  balanceTinybars: bigint;
  tokens: Array<{ tokenId: string; balance: bigint }>;
}

export async function getMirrorAccountInfo(accountId: string): Promise<MirrorAccountInfo> {
  const url = `${getMirrorBaseUrl()}/accounts/${encodeURIComponent(accountId.trim())}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(6_000),
  });
  if (!res.ok) {
    throw new Error(`Mirror Node GET /accounts/${accountId} returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    account?: string;
    evm_address?: string | null;
    balance?: {
      balance?: number | string;
      tokens?: Array<{ token_id: string; balance: number | string }>;
    };
  };
  const evm =
    data.evm_address && /^0x[a-fA-F0-9]{40}$/.test(data.evm_address)
      ? (data.evm_address as EvmAddress)
      : null;
  return {
    account: data.account ?? accountId,
    evmAddress: evm,
    balanceTinybars: BigInt(data.balance?.balance ?? 0),
    tokens: (data.balance?.tokens ?? []).map((t) => ({
      tokenId: t.token_id,
      balance: BigInt(t.balance ?? 0),
    })),
  };
}

export async function getMirrorBalanceTinybars(accountId: string): Promise<bigint> {
  const info = await getMirrorAccountInfo(accountId);
  return info.balanceTinybars;
}

export async function getMirrorAccountTokens(
  accountId: string,
  tokenId?: string,
): Promise<Array<{ tokenId: string; balance: bigint }>> {
  const query = tokenId ? `?token.id=${encodeURIComponent(tokenId)}` : '?limit=50';
  const url = `${getMirrorBaseUrl()}/accounts/${encodeURIComponent(accountId.trim())}/tokens${query}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(6_000),
  });
  if (!res.ok) {
    throw new Error(`Mirror Node GET /accounts/${accountId}/tokens returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    tokens?: Array<{ token_id: string; balance: number | string }>;
  };
  return (data.tokens ?? []).map((t) => ({
    tokenId: t.token_id,
    balance: BigInt(t.balance ?? 0),
  }));
}

export async function getMirrorAccountEvmAddress(accountId: string): Promise<EvmAddress> {
  const info = await getMirrorAccountInfo(accountId);
  if (info.evmAddress) return info.evmAddress;
  const longZero = AccountId.fromString(accountId).toEvmAddress();
  return (longZero.startsWith('0x') ? longZero : `0x${longZero}`) as EvmAddress;
}

export interface MirrorTopicMessageRaw {
  consensusTimestamp: string;
  sequenceNumber: number;
  topicId: string;
  messageUtf8: string;
  runningHash?: string;
}

export async function getMirrorTopicMessages(
  topicId: string,
  limit = 50,
  order: 'asc' | 'desc' = 'desc',
): Promise<MirrorTopicMessageRaw[]> {
  const url = `${getMirrorBaseUrl()}/topics/${encodeURIComponent(topicId.trim())}/messages?limit=${limit}&order=${order}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(6_500),
  });
  if (!res.ok) {
    if (res.status === 404) return [];
    throw new Error(`Mirror Node GET /topics/${topicId}/messages returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    messages?: Array<{
      consensus_timestamp: string;
      sequence_number: number;
      topic_id: string;
      message: string;
      running_hash?: string;
    }>;
  };
  return (data.messages ?? []).map((m) => ({
    consensusTimestamp: m.consensus_timestamp,
    sequenceNumber: Number(m.sequence_number),
    topicId: m.topic_id,
    messageUtf8: Buffer.from(m.message, 'base64').toString('utf8'),
    runningHash: m.running_hash,
  }));
}

/** Allocate a fresh Hedera testnet ECDSA account (used by evolutionary `scout-N` regrowth). */
export async function createReplacementAgentHederaAccount(
  operatorAccountId: string,
  operatorPrivateKeyHex: string,
  initialHbar = 2,
): Promise<{
  accountId: string;
  privateKeyHex: `0x${string}`;
  evmAddress: EvmAddress;
  createdTxId: string;
}> {
  const client = createHederaEcdsaClient(operatorAccountId, operatorPrivateKeyHex);
  try {
    const key = PrivateKey.generateECDSA();
    const txResp = await new AccountCreateTransaction()
      .setECDSAKeyWithAlias(key)
      .setInitialBalance(new Hbar(initialHbar))
      .execute(client);
    const receipt = await txResp.getReceipt(client);
    if (!receipt.accountId) {
      throw new Error('Hedera AccountCreateTransaction receipt missing accountId');
    }
    return {
      accountId: receipt.accountId.toString(),
      privateKeyHex: `0x${key.toStringRaw()}` as `0x${string}`,
      evmAddress: `0x${key.publicKey.toEvmAddress()}` as EvmAddress,
      createdTxId: txResp.transactionId.toString(),
    };
  } finally {
    client.close();
  }
}
