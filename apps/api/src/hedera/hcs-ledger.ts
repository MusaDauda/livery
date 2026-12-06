/**
 * Hedera Consensus Service (HCS) ledger & debate publisher, Mirror Node startup rehydrator,
 * and @hashgraph/hedera-agent-kit@4.2.0 HcsAuditTrailHook + custom AbstractPolicy integration.
 *
 * Hedera is a public, proof-of-stake distributed ledger using hashgraph consensus.
 */

import {
  AbstractPolicy,
  AgentMode,
  HederaAgentAPI,
  type PostParamsNormalizationParams,
} from '@hashgraph/hedera-agent-kit';
import { HcsAuditTrailHook } from '@hashgraph/hedera-agent-kit/hooks';
import { Client, TopicId, TopicMessageSubmitTransaction } from '@hiero-ledger/sdk';
import {
  GUILD_ECONOMICS_TINYBARS,
  hashScanTopicUrl,
  hashScanTxUrl,
} from '@livery/shared';
import { getMirrorTopicMessages } from './client.js';

/**
 * Custom blocking policy extending @hashgraph/hedera-agent-kit v4 AbstractPolicy.
 * Enforces an autonomous per-tool transfer cap (default 0.5000 HBAR) across all tool runs.
 */
export class TinybarTransferCapPolicy extends AbstractPolicy {
  readonly name = 'Livery Tinybar Transfer Cap Policy';
  readonly description =
    'Blocks autonomous HBAR transfer tools exceeding the guild per-transaction safety cap.';
  readonly relevantTools = ['transfer_hbar_tool', 'transfer_hbar_with_allowance_tool'];
  readonly maxTinybars: bigint;

  constructor(maxTinybars: bigint = 50_000_000n) {
    super();
    this.maxTinybars = maxTinybars;
  }

  protected override shouldBlockPostParamsNormalization(
    params: PostParamsNormalizationParams,
    _method: string,
  ): boolean {
    const rawParams = params.normalisedParams as
      | { hbarTransfers?: Array<{ amount?: unknown }> }
      | undefined;
    if (!rawParams?.hbarTransfers?.length) return false;

    for (const entry of rawParams.hbarTransfers) {
      const tiny = this.extractTinybars(entry.amount);
      if (tiny > this.maxTinybars) {
        return true;
      }
    }
    return false;
  }

  private extractTinybars(amt: unknown): bigint {
    if (amt == null) return 0n;
    if (typeof amt === 'bigint') return amt < 0n ? -amt : amt;
    if (typeof amt === 'number') return BigInt(Math.abs(Math.round(amt * 1e8)));
    if (typeof amt === 'string') {
      const parsed = Number(amt);
      return Number.isFinite(parsed) ? BigInt(Math.abs(Math.round(parsed * 1e8))) : 0n;
    }
    if (typeof amt === 'object') {
      const maybe = amt as { toTinybars?: () => { toString(): string }; toString(): string };
      if (typeof maybe.toTinybars === 'function') {
        const val = BigInt(maybe.toTinybars().toString());
        return val < 0n ? -val : val;
      }
      const num = Number(maybe.toString());
      return Number.isFinite(num) ? BigInt(Math.abs(Math.round(num * 1e8))) : 0n;
    }
    return 0n;
  }
}

export interface AgentKitGovernanceHandle {
  api: HederaAgentAPI;
  auditHook: HcsAuditTrailHook;
  spendPolicy: TinybarTransferCapPolicy;
  hcsTopicId: string;
}

/**
 * Instantiate the @hashgraph/hedera-agent-kit@4.2.0 runtime wired with HcsAuditTrailHook
 * and TinybarTransferCapPolicy for transparent audit trails & spend governance.
 */
export function createGuildAgentKitGovernance(
  client: Client,
  hcsTopicId: string,
  maxTinybars: bigint = GUILD_ECONOMICS_TINYBARS.defaultMicroSwapAmount * 2n,
): AgentKitGovernanceHandle {
  const auditHook = new HcsAuditTrailHook(
    ['transfer_hbar_tool', 'submit_topic_message_tool', 'associate_token_tool'],
    hcsTopicId,
    client,
  );
  const spendPolicy = new TinybarTransferCapPolicy(maxTinybars);
  const api = new HederaAgentAPI(
    client,
    {
      mode: AgentMode.AUTONOMOUS,
      hooks: [spendPolicy, auditHook],
    },
    [],
  );
  return { api, auditHook, spendPolicy, hcsTopicId };
}

export interface HcsLedgerRecord {
  topicId: string;
  sequenceNumber: number;
  transactionId?: string;
  consensusTimestamp?: string;
  consensusStatus: 'CONSENSUS_FINALIZED' | 'MIRROR_INDEXED';
  hashScanTopicUrl: string;
  hashScanTxUrl?: string;
  envelope: Record<string, unknown>;
}

const optimisticStore = new Map<string, HcsLedgerRecord>();

function recordKey(topicId: string, sequenceNumber: number): string {
  return `${topicId}:${sequenceNumber}`;
}

export function clearOptimisticHcsStore(): void {
  optimisticStore.clear();
}

export function getOptimisticHcsRecords(topicId: string): HcsLedgerRecord[] {
  const rows: HcsLedgerRecord[] = [];
  for (const row of optimisticStore.values()) {
    if (row.topicId === topicId) rows.push(row);
  }
  return rows.sort((a, b) => b.sequenceNumber - a.sequenceNumber);
}

/**
 * Deduplicate optimistic CONSENSUS_FINALIZED rows with Mirror Node MIRROR_INDEXED rows
 * by `(topicId, sequenceNumber)` so Mirror Node 1.5s–4s lag never drops or double-counts entries.
 */
export function mergeOptimisticAndMirrorRecords(
  optimistic: readonly HcsLedgerRecord[],
  mirror: readonly HcsLedgerRecord[],
): HcsLedgerRecord[] {
  const bySeq = new Map<number, HcsLedgerRecord>();
  for (const row of optimistic) {
    bySeq.set(row.sequenceNumber, row);
  }
  for (const mRow of mirror) {
    const existing = bySeq.get(mRow.sequenceNumber);
    bySeq.set(mRow.sequenceNumber, {
      ...mRow,
      transactionId: mRow.transactionId ?? existing?.transactionId,
      hashScanTxUrl: mRow.hashScanTxUrl ?? existing?.hashScanTxUrl,
      consensusStatus: 'MIRROR_INDEXED',
    });
  }
  return Array.from(bySeq.values()).sort((a, b) => b.sequenceNumber - a.sequenceNumber);
}

/**
 * Publish a compact `livery.hcs.v1` JSON envelope onto an HCS topic (staying comfortably
 * under Hedera's 1024-byte single-chunk limit for deterministic consensus speed).
 */
export async function appendHcsJsonEnvelope(
  client: Client,
  topicIdStr: string,
  envelope: Record<string, unknown>,
): Promise<{
  topicId: string;
  sequenceNumber: number;
  transactionId: string;
  consensusStatus: 'CONSENSUS_FINALIZED';
  hashScanTopicUrl: string;
  hashScanTxUrl: string;
}> {
  const fullEnvelope: Record<string, unknown> = {
    schema: 'livery.hcs.v1',
    ts: new Date().toISOString(),
    ...envelope,
  };
  let payload = JSON.stringify(fullEnvelope);
  if (Buffer.byteLength(payload, 'utf8') > 980) {
    const trimmed = { ...fullEnvelope };
    if (typeof trimmed.critique === 'string') {
      trimmed.critique = trimmed.critique.slice(0, 160);
    }
    if (typeof trimmed.rationale === 'string') {
      trimmed.rationale = trimmed.rationale.slice(0, 160);
    }
    payload = JSON.stringify(trimmed);
  }

  const txResp = await new TopicMessageSubmitTransaction()
    .setTopicId(TopicId.fromString(topicIdStr.trim()))
    .setMessage(payload)
    .execute(client);

  const receipt = await txResp.getReceipt(client);
  const seq = Number(receipt.topicSequenceNumber?.toString() ?? '0');
  const txId = txResp.transactionId.toString();
  const topicUrl = hashScanTopicUrl(topicIdStr);
  const txUrl = hashScanTxUrl(txId);

  const entry: HcsLedgerRecord = {
    topicId: topicIdStr,
    sequenceNumber: seq,
    transactionId: txId,
    consensusStatus: 'CONSENSUS_FINALIZED',
    hashScanTopicUrl: topicUrl,
    hashScanTxUrl: txUrl,
    envelope: fullEnvelope,
  };
  optimisticStore.set(recordKey(topicIdStr, seq), entry);

  return {
    topicId: topicIdStr,
    sequenceNumber: seq,
    transactionId: txId,
    consensusStatus: 'CONSENSUS_FINALIZED',
    hashScanTopicUrl: topicUrl,
    hashScanTxUrl: txUrl,
  };
}

/**
 * Fetch and parse HCS topic messages from Hedera Mirror Node, merged with any newly
 * finalized optimistic consensus receipts.
 */
export async function fetchMergedHcsTopicRecords(
  topicId: string,
  limit = 50,
): Promise<HcsLedgerRecord[]> {
  const optimistic = getOptimisticHcsRecords(topicId);
  try {
    const rawRows = await getMirrorTopicMessages(topicId, limit, 'desc');
    const mirrorRecords: HcsLedgerRecord[] = rawRows.map((m) => {
      let envelope: Record<string, unknown> = { raw: m.messageUtf8 };
      try {
        const parsed = JSON.parse(m.messageUtf8) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          envelope = parsed as Record<string, unknown>;
        }
      } catch {
        // Keep raw payload string
      }
      return {
        topicId: m.topicId || topicId,
        sequenceNumber: m.sequenceNumber,
        consensusTimestamp: m.consensusTimestamp,
        consensusStatus: 'MIRROR_INDEXED',
        hashScanTopicUrl: hashScanTopicUrl(topicId),
        envelope,
      };
    });
    const merged = mergeOptimisticAndMirrorRecords(optimistic, mirrorRecords);
    for (const row of merged) {
      optimisticStore.set(recordKey(topicId, row.sequenceNumber), row);
    }
    return merged;
  } catch {
    return optimistic;
  }
}
