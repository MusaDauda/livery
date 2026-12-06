import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  BASE_SEPOLIA,
  ERC8004_TESTNET,
  ETHEREUM_SEPOLIA,
  TestnetManifestSchema,
  type TestnetManifest,
} from '@livery/shared';

export const REPO_ROOT = process.cwd();
export const MANIFEST_PATH = path.resolve(REPO_ROOT, 'deployments/testnet-manifest.json');
export const ENV_PATH = path.resolve(REPO_ROOT, '.env');
export const ENV_EXAMPLE_PATH = path.resolve(REPO_ROOT, '.env.example');

export function createEmptyManifest(): TestnetManifest {
  return {
    schema: 'livery.testnet-manifest.v1',
    updatedAtIso: new Date().toISOString(),
    status: 'AWAITING_BOOTSTRAP',
    hedera: {
      network: 'testnet',
      chainId: 296,
      accounts: {},
      topics: {},
      tokenAssociations: [],
    },
    ens: {
      network: 'sepolia',
      chainId: 11155111,
      universalResolver: ETHEREUM_SEPOLIA.ensv2.universalResolverProxy,
      identityRegistry: ERC8004_TESTNET.identityRegistry,
      reputationRegistry: ERC8004_TESTNET.reputationRegistry,
      roster: [],
      agents: {},
      txHashes: {},
    },
    vault: {
      partnerSlot3: 'BLOXCHAIN',
      network: 'base-sepolia',
      chainId: 84532,
      basicFactory: BASE_SEPOLIA.bloxchain.basicFactory,
      maxValueCapWei: BASE_SEPOLIA.maxValueCapWei.toString(),
      txHashes: {},
    },
    evolutionHistory: [],
    latestRounds: [],
  };
}

export function loadManifest(): TestnetManifest {
  if (!existsSync(MANIFEST_PATH)) {
    return createEmptyManifest();
  }
  const raw = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as unknown;
  return TestnetManifestSchema.parse(raw);
}

export function recomputeManifestStatus(manifest: TestnetManifest): TestnetManifest['status'] {
  const hasHedera =
    Boolean(manifest.hedera.accounts.desk?.accountId) &&
    Boolean(manifest.hedera.topics.auditedLedger) &&
    Boolean(manifest.hedera.topics.auditedDebate) &&
    Boolean(manifest.hedera.topics.sandbox);
  const hasEns =
    Boolean(manifest.ens.parentDomain) &&
    Boolean(manifest.ens.subregistryAddress) &&
    Boolean(manifest.ens.resolverAddress) &&
    Object.keys(manifest.ens.agents).length >= 4;
  const hasVault =
    Boolean(manifest.vault.governedAccountAddress) &&
    Boolean(manifest.vault.latestAllowedVaultTx?.txHash) &&
    Boolean(manifest.vault.latestBlockedRogueTx?.txHash);

  if (hasHedera && hasEns && hasVault) return 'READY';
  if (hasHedera || hasEns || hasVault) return 'PARTIAL_BOOTSTRAP';
  return 'AWAITING_BOOTSTRAP';
}

/**
 * Persist ONLY public addresses, entity IDs, HCS topics, and tx hashes.
 * Private keys must NEVER be written to deployments/testnet-manifest.json.
 */
export function saveManifest(manifest: TestnetManifest): void {
  manifest.updatedAtIso = new Date().toISOString();
  manifest.status = recomputeManifestStatus(manifest);
  const validated = TestnetManifestSchema.parse(manifest);
  mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(validated, null, 2)}\n`, 'utf8');
}

/**
 * Idempotently upsert key=value pairs in local gitignored `.env`, preserving
 * existing comments, spacing, and unrelated keys.
 */
export function upsertEnvValues(updates: Record<string, string>): void {
  let content = '';
  if (existsSync(ENV_PATH)) {
    content = readFileSync(ENV_PATH, 'utf8');
  } else if (existsSync(ENV_EXAMPLE_PATH)) {
    content = readFileSync(ENV_EXAMPLE_PATH, 'utf8');
  }

  const lines = content.split(/\r?\n/);
  const remaining = new Map(Object.entries(updates));

  const nextLines = lines.map((line) => {
    const match = /^([A-Z0-9_]+)=/.exec(line);
    if (!match?.[1]) return line;
    const key = match[1];
    if (!remaining.has(key)) return line;
    const val = remaining.get(key) ?? '';
    remaining.delete(key);
    return `${key}=${val}`;
  });

  if (remaining.size > 0) {
    if (nextLines.length > 0 && nextLines[nextLines.length - 1] !== '') {
      nextLines.push('');
    }
    for (const [k, v] of remaining.entries()) {
      nextLines.push(`${k}=${v}`);
    }
  }

  writeFileSync(ENV_PATH, `${nextLines.join('\n').replace(/\n+$/, '')}\n`, 'utf8');
}

export function hasFlag(flag: string): boolean {
  return process.argv.includes(flag);
}
