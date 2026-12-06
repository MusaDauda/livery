import { z } from 'zod';

export const EvmAddressSchema = z
  .string()
  .regex(/^0x[a-fA-F0-9]{40}$/, 'Must be a valid 20-byte 0x EVM address') as z.ZodType<`0x${string}`>;

export const TxHashSchema = z
  .string()
  .regex(/^0x[a-fA-F0-9]{64}$/, 'Must be a valid 32-byte 0x transaction hash') as z.ZodType<`0x${string}`>;

export const HederaEntityIdSchema = z
  .string()
  .regex(/^\d+\.\d+\.\d+$/, 'Must be a valid Hedera entity ID (e.g. 0.0.123456)');

export const AgentRoleSchema = z.enum([
  'DESK_MASTER',
  'SCOUT_MOMENTUM',
  'SCOUT_MEAN_REV',
  'SKEPTIC_AUDITOR',
]);
export type AgentRole = z.infer<typeof AgentRoleSchema>;

export const LiveryStatusSchema = z.enum([
  'ACTIVE_LIVERY',
  'STRIPPED_INSOLVENT',
  'STRIPPED_SLASHED',
]);
export type LiveryStatus = z.infer<typeof LiveryStatusSchema>;

export const TradeActionSchema = z.enum(['SWAP_WHBAR_TO_SAUCE', 'HOLD_WHBAR']);
export type TradeAction = z.infer<typeof TradeActionSchema>;

export const RoundModeSchema = z.enum(['AUDITED_EXTERNAL', 'JUDGE_SANDBOX']);
export type RoundMode = z.infer<typeof RoundModeSchema>;

export const SkepticReasonCodeSchema = z.enum([
  'ALL_CHECKS_PASSED',
  'HALLUCINATED_METRIC',
  'SLIPPAGE_EXCEEDS_CONSTITUTION',
  'ORACLE_STALE_OR_DIVERGENT',
]);
export type SkepticReasonCode = z.infer<typeof SkepticReasonCodeSchema>;

export const AgentConstitutionSchema = z.object({
  maxSlippageBps: z.number().int().positive().max(5000),
  maxSpendTinybars: z.number().int().positive(),
  minReputationFloor: z.number().int().min(0).max(100),
  zScoreEntryThreshold: z.number().positive().optional(),
});
export type AgentConstitution = z.infer<typeof AgentConstitutionSchema>;

export const AgentContextRecordSchema = z.object({
  version: z.string(),
  guild: z.literal('Livery'),
  role: AgentRoleSchema,
  status: LiveryStatusSchema,
  generation: z.number().int().positive().default(1),
  hederaAccountId: HederaEntityIdSchema,
  constitution: AgentConstitutionSchema,
  replacedBy: z.string().optional(),
  revocationReason: z.string().optional(),
});
export type AgentContextRecord = z.infer<typeof AgentContextRecordSchema>;

export const AgentLiveryCardSchema = z.object({
  ensName: z.string().min(3),
  label: z.string().min(1),
  role: AgentRoleSchema,
  status: LiveryStatusSchema,
  erc8004AgentId: z.string(),
  reputationScore: z.number().min(0).max(100),
  hederaAccountId: HederaEntityIdSchema,
  evmAddress: EvmAddressSchema,
  ensip26Context: z.string(),
  ensip26Endpoint: z.string(),
  ensip26McpEndpoint: z.string().optional(),
  ensip26A2aEndpoint: z.string().optional(),
  ensip28ConsentSignature: z.string().optional(),
  ensip31PaymentPref: z.string(),
  maxSlippageBps: z.number().int().positive(),
  earnedHbar: z.number(),
  spentHbar: z.number(),
  netPnlHbar: z.number(),
  skepticApprovalPct: z.number().min(0).max(100).default(100),
  resolvedAtBlock: z.string().optional(),
  lineage: z
    .object({
      predecessor: z.string().optional(),
      replacedBy: z.string().optional(),
      generation: z.number().int().positive().default(1),
    })
    .optional(),
});
export type AgentLiveryCard = z.infer<typeof AgentLiveryCardSchema>;

export const LiveMarketSnapshotSchema = z.object({
  fetchedAtIso: z.string().datetime(),
  hbarUsd: z.number().positive(),
  sauceUsd: z.number().positive(),
  /** SAUCE units per 1 WHBAR based on token feed ratio (hbarUsd / sauceUsd) */
  hbarSauceRatio: z.number().positive(),
  /** On-chain router quoted SAUCE output for 0.2000 WHBAR when available */
  quotedSauceOutForDefaultSwap: z.number().nonnegative().optional(),
  quotedRouterUsed: z.enum(['SAUCERSWAP_V2', 'SAUCERSWAP_V1', 'API_FALLBACK']).optional(),
  /** Live Supra push oracle S-Value on Hedera testnet (e.g. HBAR/USDT) */
  supraPairId: z.number().int().nonnegative().optional(),
  supraPairLabel: z.string().optional(),
  supraPriceUsdt: z.number().positive().optional(),
  supraUpdatedAtUnixSec: z.number().int().nonnegative().optional(),
  supraReferenceRaw: z.string().optional(),
  supraContractVerified: z.boolean().default(false),
  rollingMomentumBps: z.number(),
  zScoreDeviation: z.number().default(0),
  estimatedSlippageBps: z.number().nonnegative(),
  sourceUrl: z.string().url(),
  isCachedFallback: z.boolean().default(false),
});
export type LiveMarketSnapshot = z.infer<typeof LiveMarketSnapshotSchema>;

export const ScoutProposalSchema = z.object({
  scoutEns: z.string(),
  strategy: z.enum(['MOMENTUM', 'MEAN_REVERSION']),
  action: TradeActionSchema,
  recommendedAmountHbar: z.number().nonnegative(),
  confidenceBps: z.number().int().min(0).max(10000),
  reputationScore: z.number().min(0).max(100),
  effectiveRankScore: z.number().nonnegative(),
  snapshot: LiveMarketSnapshotSchema,
  rationale: z.string(),
  thesisSource: z
    .enum([
      'TOKENROUTER_OPENAI',
      'TOKENROUTER_ANTHROPIC',
      'OPENAI',
      'ANTHROPIC',
      'DETERMINISTIC_QUANT_FALLBACK',
    ])
    .default('DETERMINISTIC_QUANT_FALLBACK'),
  baseRfpTxId: z.string(),
  winnerBountyTxId: z.string().nullable().default(null),
  dataFeedCostTxId: z.string(),
});
export type ScoutProposal = z.infer<typeof ScoutProposalSchema>;

export const SkepticAuditVerdictSchema = z.object({
  skepticEns: z.string(),
  winningScoutEns: z.string(),
  decision: z.enum(['APPROVED', 'VETOED']),
  reasonCode: SkepticReasonCodeSchema,
  checks: z.object({
    numbersMatchLiveFeed: z.boolean(),
    slippageWithinConstitution: z.boolean(),
    feedFreshUnder120s: z.boolean(),
  }),
  appliedMaxSlippageBps: z.number().int().positive(),
  observedSlippageBps: z.number().nonnegative(),
  critique: z.string(),
  x402AuditFeeTxId: z.string(),
  hcsTopicId: HederaEntityIdSchema,
  hcsSequenceNumber: z.number().int().nonnegative(),
  consensusStatus: z.enum(['CONSENSUS_FINALIZED', 'MIRROR_INDEXED']).default('CONSENSUS_FINALIZED'),
  hashScanTopicUrl: z.string().url(),
  hashScanTxUrl: z.string().url().optional(),
});
export type SkepticAuditVerdict = z.infer<typeof SkepticAuditVerdictSchema>;

export const VaultPolicyCheckSchema = z.object({
  rule: z.enum(['RBAC_CALLER_ROLE', 'TARGET_AND_SELECTOR_ALLOWLIST', 'VALUE_CAP_LIMIT']),
  label: z.string(),
  expected: z.string(),
  actual: z.string(),
  passed: z.boolean(),
  failureReason: z.string().optional(),
});
export type VaultPolicyCheck = z.infer<typeof VaultPolicyCheckSchema>;

export const VaultGuardrailReceiptSchema = z.object({
  mode: z.enum(['ALLOWED_SETTLEMENT', 'BLOCKED_ROGUE_DRAIN']),
  chainId: z.literal(84532),
  governedAccount: EvmAddressSchema,
  callerAddress: EvmAddressSchema.optional(),
  targetAddress: EvmAddressSchema,
  requestedValueWei: z.string(),
  maxValueCapWei: z.string().default('1000000000000000'),
  preFlightChecks: z.array(VaultPolicyCheckSchema).default([]),
  decodedRevertReason: z.string().nullable().default(null),
  onChainOutcome: z.enum(['EXECUTED', 'REVERTED_BY_GUARD_CONTROLLER']),
  txHash: TxHashSchema,
  blockNumber: z.string().optional(),
  baseScanUrl: z.string().url(),
  timestampIso: z.string().datetime(),
});
export type VaultGuardrailReceipt = z.infer<typeof VaultGuardrailReceiptSchema>;

export const ResolverDiffEntrySchema = z.object({
  key: z.string(),
  before: z.string(),
  after: z.string(),
});
export type ResolverDiffEntry = z.infer<typeof ResolverDiffEntrySchema>;

export const EvolutionPruningReceiptSchema = z.object({
  generation: z.number().int().positive(),
  firedScoutEns: z.string(),
  reason: z.string(),
  revokeSepoliaTxHash: TxHashSchema,
  spawnedHeirEns: z.string(),
  spawnedHeirHederaAccountId: HederaEntityIdSchema.optional(),
  spawnedHeirErc8004Id: z.string().optional(),
  spawnSepoliaTxHash: TxHashSchema,
  erc8004FeedbackTxHash: TxHashSchema,
  sepoliaExplorerUrls: z.array(z.string().url()),
  resolverDiff: z.array(ResolverDiffEntrySchema).default([]),
  timestampIso: z.string().datetime(),
});
export type EvolutionPruningReceipt = z.infer<typeof EvolutionPruningReceiptSchema>;

export const X402HandshakeWireSchema = z.object({
  challengeStatus: z.literal(402),
  x402Version: z.literal(2).default(2),
  network: z.literal('hedera:testnet'),
  scheme: z.literal('exact'),
  asset: z.literal('0.0.0'),
  payerAccountId: HederaEntityIdSchema,
  payToAccountId: HederaEntityIdSchema,
  settledTinybars: z.string(),
  facilitatorUrl: z.string().url(),
  facilitatorFeePayer: HederaEntityIdSchema,
  selfPaymentFirewallStatus: z.enum(['PASSED_EXTERNAL', 'SANDBOX_ISOLATED']),
  settlementTxId: z.string(),
  hashScanSettlementUrl: z.string().url(),
  rawChallengeHeaders: z.record(z.string()).optional(),
});
export type X402HandshakeWire = z.infer<typeof X402HandshakeWireSchema>;

/**
 * Unified canonical `livery.audit-bundle.v1` schema merging Specs 03, 04, 07, and 10.
 * Drives Overview timeline, Trading Floor round replay, Counting House wire drawer,
 * and 1-click `.json` audit export.
 */
export const RoundAuditBundleSchema = z.object({
  schema: z.literal('livery.audit-bundle.v1'),
  roundId: z.string(),
  roundNumber: z.number().int().positive(),
  mode: RoundModeSchema,
  startedAtIso: z.string().datetime(),
  completedAtIso: z.string().datetime(),
  ensParentDomain: z.string(),
  sepoliaResolvedAtBlock: z.string(),
  x402Handshake: X402HandshakeWireSchema,
  snapshot: LiveMarketSnapshotSchema,
  proposals: z.array(ScoutProposalSchema).min(1),
  skepticVerdict: SkepticAuditVerdictSchema,
  cashflow: z.object({
    grossRevenueTinybars: z.string(),
    totalScoutPayoutsTinybars: z.string(),
    skepticFeeTinybars: z.string(),
    grossOperatingProfitTinybars: z.string(),
    grossMarginPct: z.number(),
    networkFeeTinybars: z.string(),
    netOperatingProfitTinybars: z.string(),
    netMarginPct: z.number(),
  }),
  execution: z.object({
    finalAction: TradeActionSchema,
    routerUsed: z.enum(['SAUCERSWAP_V2', 'SAUCERSWAP_V1', 'NONE_CIRCUIT_BREAKER']),
    amountInHbar: z.number().nonnegative(),
    amountOutSauce: z.number().nonnegative(),
    swapTxId: z.string().nullable(),
    saucerSwapTxUrl: z.string().url().nullable(),
    hcsLedgerTopicId: HederaEntityIdSchema,
    hcsLedgerSeq: z.number().int().nonnegative(),
    hcsLedgerUrl: z.string().url(),
    bloxchainVaultTxHash: TxHashSchema.nullable(),
    erc8004FeedbackTxHash: TxHashSchema.nullable(),
  }),
  vaultReceipt: VaultGuardrailReceiptSchema.nullable().default(null),
  stageTimestamps: z.record(z.string(), z.string()).default({}),
});
export type RoundAuditBundle = z.infer<typeof RoundAuditBundleSchema>;

export const ManifestAgentRecordSchema = z.object({
  label: z.string(),
  ensName: z.string(),
  role: AgentRoleSchema,
  hederaAccountId: HederaEntityIdSchema.optional(),
  evmAddress: EvmAddressSchema,
  erc8004AgentId: z.string().optional(),
  status: LiveryStatusSchema.default('ACTIVE_LIVERY'),
  generation: z.number().int().positive().default(1),
  subnameTxHash: TxHashSchema.optional(),
  erc8004MintTxHash: TxHashSchema.optional(),
  recordsTxHash: TxHashSchema.optional(),
});
export type ManifestAgentRecord = z.infer<typeof ManifestAgentRecordSchema>;

export const TestnetManifestSchema = z.object({
  schema: z.literal('livery.testnet-manifest.v1'),
  updatedAtIso: z.string().datetime(),
  status: z.enum(['AWAITING_BOOTSTRAP', 'PARTIAL_BOOTSTRAP', 'READY']),
  hedera: z.object({
    network: z.literal('testnet'),
    chainId: z.literal(296),
    operatorAccountId: HederaEntityIdSchema.optional(),
    accounts: z.record(
      z.string(),
      z.object({
        accountId: HederaEntityIdSchema,
        evmAddress: EvmAddressSchema,
        createdTxId: z.string().optional(),
        associatedTokens: z.array(HederaEntityIdSchema).default([]),
      }),
    ),
    topics: z.object({
      auditedLedger: HederaEntityIdSchema.optional(),
      auditedDebate: HederaEntityIdSchema.optional(),
      sandbox: HederaEntityIdSchema.optional(),
    }),
    tokenAssociations: z.array(
      z.object({
        accountId: HederaEntityIdSchema,
        tokenIds: z.array(HederaEntityIdSchema),
        txId: z.string(),
      }),
    ),
  }),
  ens: z.object({
    network: z.literal('sepolia'),
    chainId: z.literal(11155111),
    universalResolver: EvmAddressSchema,
    identityRegistry: EvmAddressSchema,
    reputationRegistry: EvmAddressSchema,
    parentLabel: z.string().optional(),
    parentDomain: z.string().optional(),
    subregistryAddress: EvmAddressSchema.optional(),
    resolverAddress: EvmAddressSchema.optional(),
    roster: z.array(z.string()).default([]),
    agents: z.record(z.string(), ManifestAgentRecordSchema),
    txHashes: z.record(z.string(), TxHashSchema),
  }),
  vault: z.object({
    partnerSlot3: z.enum(['BLOXCHAIN', 'UNISWAP']).default('BLOXCHAIN'),
    network: z.enum(['base-sepolia', 'unichain-sepolia']).default('base-sepolia'),
    chainId: z.number().int().default(84532),
    basicFactory: EvmAddressSchema,
    ownerAddress: EvmAddressSchema.optional(),
    deskBroadcasterAddress: EvmAddressSchema.optional(),
    governedAccountAddress: EvmAddressSchema.optional(),
    settlementVaultAddress: EvmAddressSchema.optional(),
    maxValueCapWei: z.string(),
    latestAllowedVaultTx: VaultGuardrailReceiptSchema.optional(),
    latestBlockedRogueTx: VaultGuardrailReceiptSchema.optional(),
    txHashes: z.record(z.string(), TxHashSchema),
  }),
  evolutionHistory: z.array(EvolutionPruningReceiptSchema).default([]),
  latestRounds: z.array(RoundAuditBundleSchema).default([]),
});
export type TestnetManifest = z.infer<typeof TestnetManifestSchema>;

export const SseEventTypeSchema = z.enum([
  'HEARTBEAT',
  'X402_CHALLENGE',
  'X402_SETTLED',
  'ENS_ROSTER_RESOLVED',
  'SCOUT_PROPOSAL',
  'SKEPTIC_VERDICT',
  'SAUCERSWAP_EXECUTED',
  'CIRCUIT_BREAKER_HOLD',
  'HCS_LEDGER_STAMPED',
  'VAULT_GUARDRAIL',
  'ERC8004_CONFIRMED',
  'ROUND_COMPLETED',
  'LIVERY_EVOLUTION',
]);
export type SseEventType = z.infer<typeof SseEventTypeSchema>;

export interface SseEvent<T = unknown> {
  id: string;
  type: SseEventType;
  roundId?: string;
  mode?: RoundMode;
  stage?: number;
  timestampIso: string;
  payload: T;
}

export interface ResolvedOperatorEnv {
  hederaOperatorAccountId: string | null;
  hederaOperatorPrivateKey: string | null;
  evmDeployerPrivateKey: `0x${string}` | null;
  sandboxCallerAccountId: string | null;
  sandboxDeskAccountId: string | null;
  publicApiBaseUrl: string;
  sepoliaRpcUrl: string;
  baseSepoliaRpcUrl: string;
  hederaRpcUrl: string;
  hederaMirrorNodeUrl: string;
  blocky402FacilitatorUrl: string;
  tokenRouterApiKey: string | null;
  tokenRouterBaseUrl: string;
  tokenRouterOpenAiModel: string;
  tokenRouterAnthropicModel: string;
  openAiApiKey: string | null;
  anthropicApiKey: string | null;
  preferredEnsLabel: string;
  partnerSlot3: 'BLOXCHAIN' | 'UNISWAP';
}

function cleanPlaceholder(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (
    trimmed.includes('YOUR_') ||
    trimmed === '0.0.XXXXXX' ||
    trimmed === '0x...' ||
    trimmed === '0x0000000000000000000000000000000000000000000000000000000000000000'
  ) {
    return null;
  }
  return trimmed;
}

function normalizeHexKey(raw: string | null): `0x${string}` | null {
  if (!raw) return null;
  const normalized = raw.startsWith('0x') ? raw : `0x${raw}`;
  return /^0x[a-fA-F0-9]{64}$/.test(normalized) ? (normalized as `0x${string}`) : null;
}

/**
 * Resolve runtime env vars supporting documented alias keys from both
 * Spec 02 (.env.example) and AI_AGENT_MASTER_PROMPT.md.
 */
export function parseEnvConfig(env: NodeJS.ProcessEnv = process.env): ResolvedOperatorEnv {
  const hederaOpId = cleanPlaceholder(env.HEDERA_OPERATOR_ACCOUNT_ID ?? env.HEDERA_ACCOUNT_ID);
  const hederaOpKeyRaw = cleanPlaceholder(
    env.HEDERA_OPERATOR_ECDSA_PRIVATE_KEY ?? env.HEDERA_OPERATOR_KEY,
  );
  const evmKeyRaw = cleanPlaceholder(env.EVM_DEPLOYER_PRIVATE_KEY);
  const partnerRaw = (env.PARTNER_SLOT_3 ?? 'BLOXCHAIN').toUpperCase();

  return {
    hederaOperatorAccountId: hederaOpId && /^\d+\.\d+\.\d+$/.test(hederaOpId) ? hederaOpId : null,
    hederaOperatorPrivateKey: hederaOpKeyRaw,
    evmDeployerPrivateKey: normalizeHexKey(evmKeyRaw),
    sandboxCallerAccountId: cleanPlaceholder(
      env.SANDBOX_CALLER_HEDERA_ACCOUNT_ID ?? env.SANDBOX_HEDERA_ACCOUNT_ID,
    ),
    sandboxDeskAccountId: cleanPlaceholder(env.SANDBOX_DESK_HEDERA_ACCOUNT_ID),
    publicApiBaseUrl: (env.PUBLIC_API_BASE_URL ?? 'http://localhost:4020').replace(/\/+$/, ''),
    sepoliaRpcUrl: env.SEPOLIA_RPC_URL ?? 'https://ethereum-sepolia-rpc.publicnode.com',
    baseSepoliaRpcUrl: env.BASE_SEPOLIA_RPC_URL ?? 'https://sepolia.base.org',
    hederaRpcUrl: env.HEDERA_RPC_URL ?? 'https://testnet.hashio.io/api',
    hederaMirrorNodeUrl: (
      env.HEDERA_MIRROR_NODE_URL ?? 'https://testnet.mirrornode.hedera.com/api/v1'
    ).replace(/\/+$/, ''),
    blocky402FacilitatorUrl: (
      env.BLOCKY402_FACILITATOR_URL ?? 'https://api.testnet.blocky402.com'
    ).replace(/\/+$/, ''),
    tokenRouterApiKey: cleanPlaceholder(env.TOKENROUTER_API_KEY),
    tokenRouterBaseUrl: (
      env.TOKENROUTER_BASE_URL ?? 'https://api.tokenrouter.com/v1'
    ).replace(/\/+$/, ''),
    tokenRouterOpenAiModel: (env.TOKENROUTER_OPENAI_MODEL ?? 'openai/gpt-5.4-mini').trim(),
    tokenRouterAnthropicModel: (
      env.TOKENROUTER_ANTHROPIC_MODEL ?? 'anthropic/claude-haiku-4.5'
    ).trim(),
    openAiApiKey: cleanPlaceholder(env.OPENAI_API_KEY),
    anthropicApiKey: cleanPlaceholder(env.ANTHROPIC_API_KEY),
    preferredEnsLabel: (env.ENS_PREFERRED_LABEL ?? 'livery').trim().toLowerCase(),
    partnerSlot3: partnerRaw === 'UNISWAP' ? 'UNISWAP' : 'BLOXCHAIN',
  };
}
