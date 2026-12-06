import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BASE_SEPOLIA,
  ERC8004_TESTNET,
  ETHEREUM_SEPOLIA,
  TestnetManifestSchema,
  type TestnetManifest,
} from '@livery/shared';

function resolveRepoRoot(): string {
  const fromCwd = process.cwd();
  if (existsSync(path.resolve(fromCwd, 'deployments/testnet-manifest.json'))) {
    return fromCwd;
  }
  const upTwo = path.resolve(fromCwd, '../..');
  if (existsSync(path.resolve(upTwo, 'deployments/testnet-manifest.json'))) {
    return upTwo;
  }
  const moduleDir = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(moduleDir, '../../../..');
}

export const REPO_ROOT = resolveRepoRoot();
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

export function saveManifest(manifest: TestnetManifest): void {
  manifest.updatedAtIso = new Date().toISOString();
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

  manifest.status =
    hasHedera && hasEns && hasVault
      ? 'READY'
      : hasHedera || hasEns || hasVault
        ? 'PARTIAL_BOOTSTRAP'
        : 'AWAITING_BOOTSTRAP';

  const validated = TestnetManifestSchema.parse(manifest);
  mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(validated, null, 2)}\n`, 'utf8');
}

/**
 * Idempotently upsert key=value pairs in local gitignored `.env` and also reflect
 * them in `process.env` so dynamically spawned `scout-N` agents work immediately.
 */
export function upsertEnvValues(updates: Record<string, string>): void {
  for (const [k, v] of Object.entries(updates)) {
    process.env[k] = v;
  }

  let content = '';
  if (existsSync(ENV_PATH)) {
    content = readFileSync(ENV_PATH, 'utf8');
  } else if (existsSync(ENV_EXAMPLE_PATH)) {
    content = readFileSync(ENV_EXAMPLE_PATH, 'utf8');
  } else {
    return;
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

/** Return env var key pair for any agent label (`desk`, `alpha`, `beta`, `skeptic`, `scout-3`, ...). */
export function getAgentHederaEnvKeys(label: string): { idKey: string; pkKey: string } {
  const norm = label.trim().toLowerCase();
  if (norm === 'desk') {
    return { idKey: 'DESK_HEDERA_ACCOUNT_ID', pkKey: 'DESK_HEDERA_PRIVATE_KEY' };
  }
  if (norm === 'alpha') {
    return { idKey: 'ALPHA_SCOUT_HEDERA_ACCOUNT_ID', pkKey: 'ALPHA_SCOUT_HEDERA_PRIVATE_KEY' };
  }
  if (norm === 'beta') {
    return { idKey: 'BETA_SCOUT_HEDERA_ACCOUNT_ID', pkKey: 'BETA_SCOUT_HEDERA_PRIVATE_KEY' };
  }
  if (norm === 'skeptic') {
    return { idKey: 'SKEPTIC_HEDERA_ACCOUNT_ID', pkKey: 'SKEPTIC_HEDERA_PRIVATE_KEY' };
  }
  const upper = norm.replace(/[^a-z0-9]+/g, '_').toUpperCase();
  return {
    idKey: `${upper}_HEDERA_ACCOUNT_ID`,
    pkKey: `${upper}_HEDERA_PRIVATE_KEY`,
  };
}

/**
 * Collect the complete set of internal/operator/sandbox/spawned Hedera account IDs
 * that MUST be blocked (`403 SelfPaymentForbidden`) on the audited external route.
 */
export function getInternalHederaWalletSet(extraIds: Iterable<string> = []): Set<string> {
  const blocked = new Set<string>();
  const envKeys = [
    'HEDERA_OPERATOR_ACCOUNT_ID',
    'HEDERA_ACCOUNT_ID',
    'DESK_HEDERA_ACCOUNT_ID',
    'ALPHA_SCOUT_HEDERA_ACCOUNT_ID',
    'BETA_SCOUT_HEDERA_ACCOUNT_ID',
    'SKEPTIC_HEDERA_ACCOUNT_ID',
    'SANDBOX_CALLER_HEDERA_ACCOUNT_ID',
    'SANDBOX_HEDERA_ACCOUNT_ID',
    'SANDBOX_DESK_HEDERA_ACCOUNT_ID',
  ];

  for (const key of envKeys) {
    const val = process.env[key]?.trim();
    if (val && /^\d+\.\d+\.\d+$/.test(val)) blocked.add(val);
  }

  for (const [key, val] of Object.entries(process.env)) {
    if (key.endsWith('_HEDERA_ACCOUNT_ID') && val && /^\d+\.\d+\.\d+$/.test(val.trim())) {
      blocked.add(val.trim());
    }
  }

  try {
    const manifest = loadManifest();
    if (manifest.hedera.operatorAccountId) blocked.add(manifest.hedera.operatorAccountId);
    for (const acct of Object.values(manifest.hedera.accounts)) {
      blocked.add(acct.accountId);
    }
    for (const agent of Object.values(manifest.ens.agents)) {
      if (agent.hederaAccountId) blocked.add(agent.hederaAccountId);
    }
    for (const evo of manifest.evolutionHistory) {
      if (evo.spawnedHeirHederaAccountId) blocked.add(evo.spawnedHeirHederaAccountId);
    }
  } catch {
    // Manifest absent during isolated unit test
  }

  for (const id of extraIds) {
    if (/^\d+\.\d+\.\d+$/.test(id.trim())) blocked.add(id.trim());
  }

  return blocked;
}

/** Simple FIFO async mutex for serializing blockchain/facilitator nonce-sensitive operations. */
export class AsyncMutex {
  private tail: Promise<void> = Promise.resolve();

  async run<T>(fn: () => Promise<T>, postDelayMs = 0): Promise<T> {
    const prev = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    try {
      return await fn();
    } finally {
      if (postDelayMs > 0) {
        await new Promise((r) => setTimeout(r, postDelayMs));
      }
      release();
    }
  }
}
