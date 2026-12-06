/**
 * Milestone M2 — Script 01: Hedera Testnet Guild Fleet & HCS Bootstrap
 *
 * Hedera is a public, proof-of-stake distributed ledger using hashgraph consensus.
 * This script is idempotent: already-created accounts and HCS topics in `.env` /
 * `deployments/testnet-manifest.json` are reused unless `--force` is passed.
 *
 * Usage:
 *   npm run bootstrap:hedera
 *   npx tsx scripts/01-bootstrap-hedera.ts --check
 */

import 'dotenv/config';
import {
  AccountCreateTransaction,
  AccountId,
  Client,
  Hbar,
  PrivateKey,
  TokenAssociateTransaction,
  TokenId,
  TopicCreateTransaction,
} from '@hiero-ledger/sdk';
import {
  HEDERA_TESTNET,
  hashScanAccountUrl,
  hashScanTopicUrl,
  parseEnvConfig,
} from '@livery/shared';
import { hasFlag, loadManifest, saveManifest, upsertEnvValues } from './lib/env-manifest.js';

interface RoleAllocation {
  key: 'desk' | 'alpha' | 'beta' | 'skeptic' | 'sandboxCaller' | 'sandboxDesk';
  label: string;
  envIdKey: string;
  envPkKey: string;
  initialHbar: number;
  associateDexTokens: boolean;
}

const ROLE_ALLOCATIONS: readonly RoleAllocation[] = [
  {
    key: 'desk',
    label: 'House Master (desk)',
    envIdKey: 'DESK_HEDERA_ACCOUNT_ID',
    envPkKey: 'DESK_HEDERA_PRIVATE_KEY',
    initialHbar: 8,
    associateDexTokens: true,
  },
  {
    key: 'alpha',
    label: 'Momentum Scout (alpha)',
    envIdKey: 'ALPHA_SCOUT_HEDERA_ACCOUNT_ID',
    envPkKey: 'ALPHA_SCOUT_HEDERA_PRIVATE_KEY',
    initialHbar: 3,
    associateDexTokens: false,
  },
  {
    key: 'beta',
    label: 'Mean-Reversion Scout (beta)',
    envIdKey: 'BETA_SCOUT_HEDERA_ACCOUNT_ID',
    envPkKey: 'BETA_SCOUT_HEDERA_PRIVATE_KEY',
    initialHbar: 3,
    associateDexTokens: false,
  },
  {
    key: 'skeptic',
    label: 'Skeptic Auditor (skeptic)',
    envIdKey: 'SKEPTIC_HEDERA_ACCOUNT_ID',
    envPkKey: 'SKEPTIC_HEDERA_PRIVATE_KEY',
    initialHbar: 3,
    associateDexTokens: false,
  },
  {
    key: 'sandboxCaller',
    label: 'Isolated Judge Sandbox Caller',
    envIdKey: 'SANDBOX_CALLER_HEDERA_ACCOUNT_ID',
    envPkKey: 'SANDBOX_CALLER_HEDERA_PRIVATE_KEY',
    initialHbar: 5,
    associateDexTokens: false,
  },
  {
    key: 'sandboxDesk',
    label: 'Isolated Judge Sandbox Desk',
    envIdKey: 'SANDBOX_DESK_HEDERA_ACCOUNT_ID',
    envPkKey: 'SANDBOX_DESK_HEDERA_PRIVATE_KEY',
    initialHbar: 5,
    associateDexTokens: true,
  },
] as const;

const DEX_TOKEN_IDS = [
  HEDERA_TESTNET.tokens.SAUCE.entityId,
  HEDERA_TESTNET.tokens.WHBAR.entityId,
] as const;

function createHederaClient(accountIdStr: string, ecdsaHexKey: string): Client {
  const cleanHex = ecdsaHexKey.trim().replace(/^0x/i, '');
  const privateKey = PrivateKey.fromStringECDSA(cleanHex);
  const client = Client.forTestnet();
  client.setOperator(AccountId.fromString(accountIdStr.trim()), privateKey);
  return client;
}

async function fetchHederaHbarBalance(mirrorNodeUrl: string, accountId: string): Promise<number> {
  const url = `${mirrorNodeUrl}/accounts/${encodeURIComponent(accountId)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(6_000) });
  if (!res.ok) {
    throw new Error(`Mirror Node balance lookup failed for ${accountId}: HTTP ${res.status}`);
  }
  const data = (await res.json()) as { balance?: { balance?: number | string } };
  return Number(data.balance?.balance ?? 0) / 100_000_000;
}

async function isTokenAssociated(
  mirrorNodeUrl: string,
  accountId: string,
  tokenId: string,
): Promise<boolean> {
  const url = `${mirrorNodeUrl}/accounts/${encodeURIComponent(accountId)}/tokens?token.id=${encodeURIComponent(tokenId)}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4_500) });
    if (!res.ok) return false;
    const data = (await res.json()) as { tokens?: Array<{ token_id: string }> };
    return Boolean(data.tokens?.some((t) => t.token_id === tokenId));
  } catch {
    return false;
  }
}

async function ensureDexTokenAssociation(
  mirrorNodeUrl: string,
  accountId: string,
  privateKeyHex: string,
): Promise<{ txId: string | null; associated: string[] }> {
  const missing: string[] = [];
  for (const tokenId of DEX_TOKEN_IDS) {
    const already = await isTokenAssociated(mirrorNodeUrl, accountId, tokenId);
    if (!already) missing.push(tokenId);
  }
  if (missing.length === 0) {
    return { txId: null, associated: [...DEX_TOKEN_IDS] };
  }

  const cleanHex = privateKeyHex.replace(/^0x/i, '');
  const accountKey = PrivateKey.fromStringECDSA(cleanHex);
  const agentClient = createHederaClient(accountId, cleanHex);
  try {
    const frozen = await new TokenAssociateTransaction()
      .setAccountId(AccountId.fromString(accountId))
      .setTokenIds(missing.map((id) => TokenId.fromString(id)))
      .freezeWith(agentClient);
    const signed = await frozen.sign(accountKey);
    const resp = await signed.execute(agentClient);
    await resp.getReceipt(agentClient);
    return { txId: resp.transactionId.toString(), associated: [...DEX_TOKEN_IDS] };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('TOKEN_ALREADY_ASSOCIATED_TO_ACCOUNT')) {
      return { txId: null, associated: [...DEX_TOKEN_IDS] };
    }
    throw err;
  } finally {
    agentClient.close();
  }
}

async function main(): Promise<void> {
  const checkOnly = hasFlag('--check');
  const force = hasFlag('--force');
  const cfg = parseEnvConfig();

  if (!cfg.hederaOperatorAccountId || !cfg.hederaOperatorPrivateKey) {
    console.error(
      [
        'Missing funded Hedera testnet operator credentials in .env:',
        '  - HEDERA_OPERATOR_ACCOUNT_ID=0.0.XXXXXX',
        '  - HEDERA_OPERATOR_ECDSA_PRIVATE_KEY=0x... (alias HEDERA_OPERATOR_KEY also accepted)',
        'Grab a free Hedera testnet ECDSA account at https://portal.hedera.com/ (~30+ HBAR recommended).',
      ].join('\n'),
    );
    process.exit(1);
  }

  const operatorClient = createHederaClient(
    cfg.hederaOperatorAccountId,
    cfg.hederaOperatorPrivateKey,
  );

  try {
    const balanceHbar = await fetchHederaHbarBalance(
      cfg.hederaMirrorNodeUrl,
      cfg.hederaOperatorAccountId,
    );
    const totalNeeded = ROLE_ALLOCATIONS.reduce((sum, r) => sum + r.initialHbar, 0);
    console.log(
      `[hedera] Operator ${cfg.hederaOperatorAccountId} balance: ${balanceHbar.toFixed(4)} HBAR (fresh fleet requires ${totalNeeded} HBAR + fees)`,
    );

    if (checkOnly) {
      console.log('[hedera] --check mode passed; exiting without submitting transactions.');
      return;
    }

    const manifest = loadManifest();
    manifest.hedera.operatorAccountId = cfg.hederaOperatorAccountId;
    const envUpdates: Record<string, string> = {};

    for (const role of ROLE_ALLOCATIONS) {
      const existingId = process.env[role.envIdKey]?.trim();
      const existingPk = process.env[role.envPkKey]?.trim();

      if (!force && existingId && /^\d+\.\d+\.\d+$/.test(existingId) && existingPk) {
        const cleanHex = existingPk.replace(/^0x/i, '');
        const key = PrivateKey.fromStringECDSA(cleanHex);
        const evmAddress = `0x${key.publicKey.toEvmAddress()}` as `0x${string}`;
        console.log(`[hedera] Reusing ${role.label}: ${existingId} (${evmAddress})`);

        let associated = manifest.hedera.accounts[role.key]?.associatedTokens ?? [];
        if (role.associateDexTokens) {
          const assocRes = await ensureDexTokenAssociation(
            cfg.hederaMirrorNodeUrl,
            existingId,
            existingPk,
          );
          associated = assocRes.associated;
          if (assocRes.txId) {
            manifest.hedera.tokenAssociations.push({
              accountId: existingId,
              tokenIds: [...DEX_TOKEN_IDS],
              txId: assocRes.txId,
            });
            console.log(`[hedera]   Associated SAUCE + WHBAR tx=${assocRes.txId}`);
          }
        }

        manifest.hedera.accounts[role.key] = {
          accountId: existingId,
          evmAddress,
          createdTxId: manifest.hedera.accounts[role.key]?.createdTxId,
          associatedTokens: associated,
        };
        continue;
      }

      console.log(`[hedera] Creating ${role.label} with ${role.initialHbar} HBAR...`);
      const agentKey = PrivateKey.generateECDSA();
      const createResp = await new AccountCreateTransaction()
        .setECDSAKeyWithAlias(agentKey)
        .setInitialBalance(new Hbar(role.initialHbar))
        .setAccountMemo(`Livery guild: ${role.key}`)
        .execute(operatorClient);
      const createReceipt = await createResp.getReceipt(operatorClient);
      const accountId = createReceipt.accountId?.toString();
      if (!accountId) {
        throw new Error(`AccountCreateTransaction did not return accountId for ${role.key}`);
      }
      const evmAddress = `0x${agentKey.publicKey.toEvmAddress()}` as `0x${string}`;
      const pkHex = `0x${agentKey.toStringRaw()}`;
      const createdTxId = createResp.transactionId.toString();

      envUpdates[role.envIdKey] = accountId;
      envUpdates[role.envPkKey] = pkHex;
      let associated: string[] = [];

      if (role.associateDexTokens) {
        const assocRes = await ensureDexTokenAssociation(cfg.hederaMirrorNodeUrl, accountId, pkHex);
        associated = assocRes.associated;
        if (assocRes.txId) {
          manifest.hedera.tokenAssociations.push({
            accountId,
            tokenIds: [...DEX_TOKEN_IDS],
            txId: assocRes.txId,
          });
          console.log(`[hedera]   Associated SAUCE + WHBAR tx=${assocRes.txId}`);
        }
      }

      manifest.hedera.accounts[role.key] = {
        accountId,
        evmAddress,
        createdTxId,
        associatedTokens: associated,
      };
      console.log(`[hedera]   Created ${accountId} -> ${hashScanAccountUrl(accountId)}`);
    }

    const topicSpecs = [
      {
        manifestKey: 'auditedLedger' as const,
        envKey: 'AUDITED_HCS_LEDGER_TOPIC_ID',
        memo: 'Livery Audited External P&L Ledger (livery.hcs.v1)',
      },
      {
        manifestKey: 'auditedDebate' as const,
        envKey: 'AUDITED_HCS_DEBATE_TOPIC_ID',
        memo: 'Livery Adversarial Scout vs Skeptic Debate Log (livery.hcs.v1)',
      },
      {
        manifestKey: 'sandbox' as const,
        envKey: 'SANDBOX_HCS_TOPIC_ID',
        memo: 'Livery Isolated Judge Sandbox Log (EXCLUDED FROM AUDITED P&L)',
      },
    ];

    for (const spec of topicSpecs) {
      const existingTopic = process.env[spec.envKey]?.trim() || manifest.hedera.topics[spec.manifestKey];
      if (!force && existingTopic && /^\d+\.\d+\.\d+$/.test(existingTopic)) {
        manifest.hedera.topics[spec.manifestKey] = existingTopic;
        console.log(`[hedera] Reusing HCS topic ${spec.manifestKey}: ${existingTopic}`);
        continue;
      }

      const txResp = await new TopicCreateTransaction()
        .setTopicMemo(spec.memo)
        .execute(operatorClient);
      const receipt = await txResp.getReceipt(operatorClient);
      const topicId = receipt.topicId?.toString();
      if (!topicId) {
        throw new Error(`TopicCreateTransaction failed for ${spec.manifestKey}`);
      }
      manifest.hedera.topics[spec.manifestKey] = topicId;
      envUpdates[spec.envKey] = topicId;
      console.log(`[hedera] Created HCS topic ${spec.manifestKey}: ${topicId} -> ${hashScanTopicUrl(topicId)}`);
    }

    if (Object.keys(envUpdates).length > 0) {
      upsertEnvValues(envUpdates);
      console.log(`[hedera] Saved ${Object.keys(envUpdates).length} generated entries to local gitignored .env`);
    }
    saveManifest(manifest);
    console.log('[hedera] Updated deployments/testnet-manifest.json successfully.');
  } finally {
    operatorClient.close();
  }
}

main().catch((err) => {
  console.error('[hedera] Bootstrap failed:', err);
  process.exit(1);
});
