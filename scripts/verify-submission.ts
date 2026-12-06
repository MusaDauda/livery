/**
 * Milestone M8 — Automated Anti-Disqualification & Live Multi-Chain Submission Verifier
 *
 * Usage:
 *   npm run verify:submission
 *
 * Enforces all 8 programmatic gates from specs/08-BUILD_ORDER_TESTS_VIDEO_AND_SUBMISSION.md
 * and exits with code 1 on any violation.
 */

import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { createPublicClient, defineChain, fallback, http } from 'viem';
import { sepolia } from 'viem/chains';
import {
  BASE_SEPOLIA,
  ETHEREUM_SEPOLIA,
  HEDERA_TESTNET,
  TestnetManifestSchema,
  parseEnvConfig,
} from '@livery/shared';

const ROOT = process.cwd();

interface GateResult {
  gate: number;
  name: string;
  passed: boolean;
  detail: string;
}

function runGit(args: string[]): string {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
}

function walkFiles(dir: string, exts: Set<string>, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '.next' || entry === 'dist' || entry === '.git') {
      continue;
    }
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      walkFiles(full, exts, out);
    } else if (exts.has(path.extname(entry).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

async function main(): Promise<void> {
  const cfg = parseEnvConfig();
  const results: GateResult[] = [];

  const record = (gate: number, name: string, passed: boolean, detail: string) => {
    results.push({ gate, name, passed, detail });
    const badge = passed ? 'PASS' : 'FAIL';
    console.log(`[Gate ${gate}/8] [${badge}] ${name} — ${detail}`);
  };

  // Load manifest up front
  const manifestPath = path.resolve(ROOT, 'deployments/testnet-manifest.json');
  const manifest = TestnetManifestSchema.parse(
    JSON.parse(readFileSync(manifestPath, 'utf8')) as unknown,
  );

  // Gate 1: Zero Secret Leak Check
  try {
    const ignored = runGit(['check-ignore', '-v', '.env']);
    const trackedEnv = runGit(['ls-files', '.env']);
    const trackedFiles = runGit(['ls-files']).split(/\r?\n/).filter(Boolean);

    // Collect actual secret values from process.env / .env to verify none appear in tracked files
    const secretsToCheck: Array<{ key: string; val: string }> = [];
    for (const [k, v] of Object.entries(process.env)) {
      if (!v) continue;
      const trimmed = v.trim();
      if (trimmed.length < 24) continue;
      if (
        k.includes('PRIVATE_KEY') ||
        k === 'TOKENROUTER_API_KEY' ||
        k === 'OPENAI_API_KEY' ||
        k === 'ANTHROPIC_API_KEY'
      ) {
        secretsToCheck.push({ key: k, val: trimmed });
        if (trimmed.startsWith('0x') && trimmed.length === 66) {
          secretsToCheck.push({ key: `${k}(raw)`, val: trimmed.slice(2) });
        }
      }
    }

    const leaks: string[] = [];
    for (const rel of trackedFiles) {
      if (rel === 'package-lock.json') continue;
      const full = path.resolve(ROOT, rel);
      if (!existsSync(full) || statSync(full).isDirectory()) continue;
      const content = readFileSync(full, 'utf8');
      for (const s of secretsToCheck) {
        if (content.includes(s.val)) {
          leaks.push(`${rel} contains ${s.key}`);
        }
      }
    }

    const ok = Boolean(ignored) && trackedEnv === '' && leaks.length === 0;
    record(
      1,
      'Zero Secret Leak Check',
      ok,
      ok
        ? `.env ignored (${ignored.split('\t')[0]}), 0 of ${secretsToCheck.length} secret values found across ${trackedFiles.length} tracked files`
        : `trackedEnv="${trackedEnv}" leaks=[${leaks.join(', ')}]`,
    );
  } catch (err) {
    record(1, 'Zero Secret Leak Check', false, err instanceof Error ? err.message : String(err));
  }

  // Gate 2: Granular Commit Count Check (>= 20)
  try {
    const count = Number(runGit(['rev-list', '--count', 'HEAD']));
    const ok = Number.isInteger(count) && count >= 20;
    record(2, 'Granular Commit Count (>= 20)', ok, `${count} non-squashed commits on HEAD`);
  } catch (err) {
    record(2, 'Granular Commit Count (>= 20)', false, err instanceof Error ? err.message : String(err));
  }

  // Gate 3: Zero Mock / Placeholder / Forbidden Package Scan
  try {
    const codeExts = new Set(['.ts', '.tsx', '.js', '.mjs', '.json']);
    const targets = [
      ...walkFiles(path.resolve(ROOT, 'apps'), codeExts),
      ...walkFiles(path.resolve(ROOT, 'packages'), codeExts),
      path.resolve(ROOT, 'package.json'),
    ];
    // Build patterns dynamically so this file never triggers self-matches
    const commentMarker = new RegExp(`(?://|/\\*)\\s*(?:${'TO'}${'DO'}|${'FIX'}${'ME'}|${'TB'}${'D'})\\b`);
    const forbiddenLiterals = [
      '0x1234' + '56',
      'mock' + 'TxHash',
      'sepolia.' + 'drpc.org',
      'hermes.pyth.network/v2/updates/price/' + 'latest',
      '@hashgraph/' + 'sdk',
    ];
    const hits: string[] = [];
    for (const file of targets) {
      const rel = path.relative(ROOT, file).replace(/\\/g, '/');
      if (rel.endsWith('next-env.d.ts')) continue;
      // Unit test asserting sepolia.drpc.org is excluded is legitimate
      const isSharedExclusionTest = rel === 'packages/shared/src/__tests__/shared.test.ts';
      const content = readFileSync(file, 'utf8');
      if (commentMarker.test(content)) {
        hits.push(`${rel}: placeholder comment marker`);
      }
      for (const lit of forbiddenLiterals) {
        if (isSharedExclusionTest && lit.includes('drpc')) continue;
        if (content.includes(lit)) {
          hits.push(`${rel}: contains "${lit}"`);
        }
      }
    }
    record(
      3,
      'Zero Mock / Placeholder / Forbidden SDK Scan',
      hits.length === 0,
      hits.length === 0
        ? `Scanned ${targets.length} source/config files — 0 violations`
        : hits.join('; '),
    );
  } catch (err) {
    record(3, 'Zero Mock / Placeholder / Forbidden SDK Scan', false, String(err));
  }

  // Gate 4: Hedera Terminology Linter (README.md + apps/web/src)
  try {
    const webFiles = walkFiles(
      path.resolve(ROOT, 'apps/web/src'),
      new Set(['.ts', '.tsx', '.css']),
    );
    const filesToLint = [path.resolve(ROOT, 'README.md'), ...webFiles];
    const violations: string[] = [];
    let hashgraphMentions = 0;

    for (const file of filesToLint) {
      const rel = path.relative(ROOT, file).replace(/\\/g, '/');
      const text = readFileSync(file, 'utf8');
      const bcMatch = text.match(/\bblockchain\b/i);
      if (bcMatch) {
        violations.push(`${rel}: contains forbidden term "${bcMatch[0]}"`);
      }
      const pluralHbar = text.match(/\bHBARs\b/i);
      if (pluralHbar) {
        violations.push(`${rel}: contains pluralized "${pluralHbar[0]}"`);
      }
      const hgMatches = text.match(/\bhashgraph\b/gi);
      if (hgMatches) hashgraphMentions += hgMatches.length;
    }

    const ok = violations.length === 0 && hashgraphMentions >= 2;
    record(
      4,
      'Hedera Terminology Linter',
      ok,
      ok
        ? `0 forbidden terms, 0 plural HBAR, ${hashgraphMentions} "hashgraph" references across ${filesToLint.length} files`
        : `${violations.join('; ')} (hashgraph mentions: ${hashgraphMentions})`,
    );
  } catch (err) {
    record(4, 'Hedera Terminology Linter', false, String(err));
  }

  // Gate 5: Live Sepolia ENSv2 Resolution Probe
  try {
    const parent = manifest.ens.parentDomain;
    if (!parent) throw new Error('manifest.ens.parentDomain missing');
    const sepoliaV2 = {
      ...sepolia,
      contracts: {
        ...sepolia.contracts,
        ensUniversalResolver: { address: ETHEREUM_SEPOLIA.ensv2.universalResolverProxy },
      },
    };
    const client = createPublicClient({
      chain: sepoliaV2,
      transport: fallback([
        http(cfg.sepoliaRpcUrl || ETHEREUM_SEPOLIA.rpcUrl, { timeout: 10_000 }),
        http('https://rpc.sepolia.org', { timeout: 10_000 }),
      ]),
    });

    const [blockNum, deskCtx, deskWeb, rosterCsv] = await Promise.all([
      client.getBlockNumber(),
      client.getEnsText({ name: `desk.${parent}`, key: 'agent-context' }),
      client.getEnsText({ name: `desk.${parent}`, key: 'agent-endpoint[web]' }),
      client.getEnsText({ name: parent, key: 'livery.roster' }),
    ]);

    const ok = Boolean(deskCtx && deskCtx.length > 20 && deskWeb && deskWeb.includes('/api/x402/'));
    let extraNote = `roster=[${rosterCsv ?? ''}]`;
    if (manifest.evolutionHistory.length > 0) {
      const latestEvo = manifest.evolutionHistory[manifest.evolutionHistory.length - 1]!;
      const [firedCtx, heirWeb] = await Promise.all([
        client.getEnsText({ name: latestEvo.firedScoutEns, key: 'agent-context' }),
        client.getEnsText({ name: latestEvo.spawnedHeirEns, key: 'agent-endpoint[web]' }),
      ]);
      const firedOk = Boolean(firedCtx?.includes('STRIPPED_INSOLVENT'));
      const heirOk = Boolean(heirWeb && heirWeb.includes('/api/x402/'));
      extraNote += `, ${latestEvo.firedScoutEns}=${firedOk ? 'STRIPPED_INSOLVENT' : 'UNEXPECTED'}, ${latestEvo.spawnedHeirEns}=${heirOk ? 'ACTIVE' : 'MISSING'}`;
      record(
        5,
        'Live Sepolia ENSv2 Resolution Probe',
        ok && firedOk && heirOk,
        `block #${blockNum}, desk.${parent} verified (${extraNote})`,
      );
    } else {
      record(
        5,
        'Live Sepolia ENSv2 Resolution Probe',
        ok,
        `block #${blockNum}, desk.${parent} verified (${extraNote})`,
      );
    }
  } catch (err) {
    record(5, 'Live Sepolia ENSv2 Resolution Probe', false, err instanceof Error ? err.message : String(err));
  }

  // Gate 6: Live Hedera Mirror Node & Self-Payment Isolation Probe
  try {
    const topicId = manifest.hedera.topics.auditedLedger;
    if (!topicId) throw new Error('auditedLedger HCS topic missing');
    const url = `${HEDERA_TESTNET.mirrorNodeUrl}/topics/${encodeURIComponent(topicId)}/messages?limit=100`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
    if (!res.ok) throw new Error(`Mirror Node returned HTTP ${res.status}`);
    const body = (await res.json()) as {
      messages?: Array<{ message: string; sequence_number: number }>;
    };

    const internalIds = new Set<string>();
    if (manifest.hedera.operatorAccountId) internalIds.add(manifest.hedera.operatorAccountId);
    for (const a of Object.values(manifest.hedera.accounts)) internalIds.add(a.accountId);
    for (const evo of manifest.evolutionHistory) {
      if (evo.spawnedHeirHederaAccountId) internalIds.add(evo.spawnedHeirHederaAccountId);
    }

    const selfPayHits: string[] = [];
    for (const m of body.messages ?? []) {
      try {
        const decoded = JSON.parse(Buffer.from(m.message, 'base64').toString('utf8')) as {
          payer?: string;
        };
        if (decoded.payer && internalIds.has(decoded.payer)) {
          selfPayHits.push(`seq#${m.sequence_number}:${decoded.payer}`);
        }
      } catch {
        // Ignore non-JSON
      }
    }

    record(
      6,
      'Live Hedera Mirror Node & Self-Pay Isolation',
      selfPayHits.length === 0,
      selfPayHits.length === 0
        ? `Topic ${topicId} reachable (${body.messages?.length ?? 0} audited messages, 0 internal self-payments across ${internalIds.size} blocked accounts)`
        : `Self-payments detected: ${selfPayHits.join(', ')}`,
    );
  } catch (err) {
    record(6, 'Live Hedera Mirror Node & Self-Pay Isolation', false, err instanceof Error ? err.message : String(err));
  }

  // Gate 7: Live Base Sepolia Bloxchain Dual-Proof Probe
  try {
    const allowedHash = manifest.vault.latestAllowedVaultTx?.txHash;
    const rogueHash = manifest.vault.latestBlockedRogueTx?.txHash;
    if (!allowedHash || !rogueHash) throw new Error('Missing allowed or rogue txHash in manifest');

    const baseSepolia = defineChain({
      id: BASE_SEPOLIA.chainId,
      name: 'Base Sepolia',
      nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
      rpcUrls: { default: { http: [cfg.baseSepoliaRpcUrl] } },
      testnet: true,
    });
    const baseClient = createPublicClient({
      chain: baseSepolia,
      transport: http(cfg.baseSepoliaRpcUrl || BASE_SEPOLIA.rpcUrl, { timeout: 10_000 }),
    });
    const [allowedRec, rogueRec] = await Promise.all([
      baseClient.getTransactionReceipt({ hash: allowedHash }),
      baseClient.getTransactionReceipt({ hash: rogueHash }),
    ]);
    const ok = allowedRec.status === 'success' && rogueRec.status === 'reverted';
    record(
      7,
      'Live Base Sepolia Bloxchain Dual-Proof Probe',
      ok,
      `Allowed ${allowedHash.slice(0, 10)}...=${allowedRec.status} (blk #${allowedRec.blockNumber}), Blocked ${rogueHash.slice(0, 10)}...=${rogueRec.status} (blk #${rogueRec.blockNumber})`,
    );
  } catch (err) {
    record(7, 'Live Base Sepolia Bloxchain Dual-Proof Probe', false, err instanceof Error ? err.message : String(err));
  }

  // Gate 8: Mandatory Files & Pre-Warmed Live Manifest Check
  try {
    const requiredFiles = [
      'README.md',
      'AI_ATTRIBUTION.md',
      'FEEDBACK.md',
      'specs/README.md',
      'specs/07-OBSERVATORY_UI_AND_UX_SPEC.md',
      'specs/09-MOBBIN_UI_RESEARCH_AND_DESIGN_SYSTEM.md',
      'specs/10-END_TO_END_USER_FLOWS_AND_CORE_UX.md',
      'scripts/external-buyer.mjs',
      'deployments/testnet-manifest.json',
    ];
    const missing = requiredFiles.filter((rel) => {
      const full = path.resolve(ROOT, rel);
      return !existsSync(full) || statSync(full).size === 0;
    });
    const hasRounds = manifest.latestRounds.length >= 2;
    const hasEvo = manifest.evolutionHistory.length >= 1;
    const ok = missing.length === 0 && manifest.status === 'READY' && hasRounds && hasEvo;
    record(
      8,
      'Mandatory Files & Live Manifest Readiness',
      ok,
      ok
        ? `All ${requiredFiles.length} required files present; manifest=READY, latestRounds=${manifest.latestRounds.length}, evolutionHistory=${manifest.evolutionHistory.length}`
        : `missing=[${missing.join(', ')}] status=${manifest.status} rounds=${manifest.latestRounds.length} evo=${manifest.evolutionHistory.length}`,
    );
  } catch (err) {
    record(8, 'Mandatory Files & Live Manifest Readiness', false, String(err));
  }

  const passedCount = results.filter((r) => r.passed).length;
  console.log('');
  console.log(`=== VERIFICATION SUMMARY: ${passedCount}/${results.length} GATES PASSED ===`);
  if (passedCount !== results.length) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Verifier crashed:', err);
  process.exit(1);
});
