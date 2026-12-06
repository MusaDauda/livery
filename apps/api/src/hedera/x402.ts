/**
 * Blocky402 x402 v2 Resource Server, Pre-Settle Anti-Self-Payment Firewall,
 * and @x402/hedera@2.33.0 Buyer Client helpers for native HBAR ('0.0.0').
 */

import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  decodePaymentResponseHeader,
  decodePaymentSignatureHeader,
  encodePaymentRequiredHeader,
  encodePaymentResponseHeader,
} from '@x402/core/http';
import { HTTPFacilitatorClient, x402ResourceServer } from '@x402/core/server';
import type { PaymentPayload, PaymentRequired, PaymentRequirements } from '@x402/core/types';
import { wrapFetchWithPayment, x402Client } from '@x402/fetch';
import {
  HBAR_ASSET_ID,
  createClientHederaSigner,
  extractTransactionFromPayload,
  hederaAccountIdsEqual,
  inspectHederaTransaction,
  isCryptoTransferPayload,
  isTransferExecutorPayload,
  normalizeHederaAccountIdentifier,
} from '@x402/hedera';
import { ExactHederaScheme as ExactHederaClientScheme } from '@x402/hedera/exact/client';
import { ExactHederaScheme as ExactHederaServerScheme } from '@x402/hedera/exact/server';
import { HEDERA_TESTNET, hashScanTxUrl, parseEnvConfig, type X402HandshakeWire } from '@livery/shared';
import { AsyncMutex, getInternalHederaWalletSet } from '../lib/manifest.js';
import { parseEcdsaPrivateKey } from './client.js';

const settleMutex = new AsyncMutex();
const BLOCKY402_STAGGER_MS = 150;

let serverSingleton: x402ResourceServer | null = null;
let serverInitPromise: Promise<void> | null = null;
let cachedFeePayer: string = HEDERA_TESTNET.defaultBlocky402FeePayer;

export function getFacilitatorUrl(): string {
  return parseEnvConfig().blocky402FacilitatorUrl || HEDERA_TESTNET.blocky402FacilitatorUrl;
}

export function getCachedFacilitatorFeePayer(): string {
  return cachedFeePayer;
}

export async function getInitializedX402ResourceServer(): Promise<x402ResourceServer> {
  if (!serverSingleton) {
    const facilitator = new HTTPFacilitatorClient({ url: getFacilitatorUrl() });
    serverSingleton = new x402ResourceServer(facilitator).register(
      HEDERA_TESTNET.x402Network,
      new ExactHederaServerScheme(),
    );
  }
  if (!serverInitPromise) {
    serverInitPromise = serverSingleton
      .initialize()
      .then(() => {
        const supported = serverSingleton?.getSupportedKind(
          2,
          HEDERA_TESTNET.x402Network,
          'exact',
        );
        const fp = supported?.extra?.feePayer;
        if (typeof fp === 'string' && /^\d+\.\d+\.\d+$/.test(fp)) {
          cachedFeePayer = fp;
        }
      })
      .catch((err) => {
        serverInitPromise = null;
        throw err;
      });
  }
  await serverInitPromise;
  return serverSingleton;
}

/**
 * Inspect a decoded x402 PaymentPayload BEFORE calling Blocky402 /verify or /settle
 * so internal/operator/sandbox accounts can be rejected with HTTP 403 without moving HBAR.
 */
export function extractCandidatePayersFromPayload(paymentPayload: PaymentPayload): string[] {
  const candidates: string[] = [];
  const inner: unknown = paymentPayload.payload;

  if (isCryptoTransferPayload(inner)) {
    const txBase64 = extractTransactionFromPayload(inner);
    const inspected = inspectHederaTransaction(txBase64);
    for (const transfer of inspected.hbarTransfers) {
      try {
        if (BigInt(transfer.amount) < 0n) {
          candidates.push(normalizeHederaAccountIdentifier(transfer.accountId));
        }
      } catch {
        // Ignore unparseable entry
      }
    }
    if (inspected.transactionIdAccountId && !candidates.length) {
      candidates.push(normalizeHederaAccountIdentifier(inspected.transactionIdAccountId));
    }
  } else if (isTransferExecutorPayload(inner)) {
    candidates.push(normalizeHederaAccountIdentifier(inner.payer));
  }

  return Array.from(new Set(candidates));
}

export function checkSelfPaymentFirewall(
  candidatePayers: readonly string[],
  blockedAccounts: Iterable<string> = getInternalHederaWalletSet(),
): { allowed: boolean; matchedAccountId: string | null } {
  const blockedList = Array.from(blockedAccounts);
  for (const payer of candidatePayers) {
    for (const blocked of blockedList) {
      if (hederaAccountIdsEqual(payer, blocked)) {
        return { allowed: false, matchedAccountId: blocked };
      }
    }
  }
  return { allowed: true, matchedAccountId: null };
}

export interface X402ProtectionOptions {
  payTo: string;
  amountTinybars: bigint;
  resourceUrl: string;
  description: string;
  enforceExternalFirewall: boolean;
  onChallenge?: (info: {
    paymentRequired: PaymentRequired;
    paymentRequiredHeader: string;
    payTo: string;
    amountTinybars: bigint;
  }) => void;
}

export interface X402SettlementResult {
  wire: X402HandshakeWire;
  paymentResponseHeader: string;
  payerAccountId: string;
  settlementTxId: string;
  settledTinybars: string;
}

function readPaymentHeader(req: FastifyRequest): string | null {
  const sig = req.headers['payment-signature'];
  if (typeof sig === 'string' && sig.trim().length > 0) return sig.trim();
  const legacy = req.headers['x-payment'];
  if (typeof legacy === 'string' && legacy.trim().length > 0) return legacy.trim();
  return null;
}

/**
 * Enforce an HTTP 402 x402 v2 payment challenge & Blocky402 settlement on a Fastify route.
 * Returns `null` when it has already sent the HTTP response (402, 403, or 400/502).
 */
export async function enforceX402Payment(
  req: FastifyRequest,
  reply: FastifyReply,
  options: X402ProtectionOptions,
): Promise<X402SettlementResult | null> {
  const resourceServer = await getInitializedX402ResourceServer();

  const requirementsList: PaymentRequirements[] = await resourceServer.buildPaymentRequirements({
    scheme: 'exact',
    network: HEDERA_TESTNET.x402Network,
    payTo: options.payTo,
    price: {
      asset: HBAR_ASSET_ID,
      amount: options.amountTinybars.toString(),
    },
    maxTimeoutSeconds: 120,
  });

  const resourceInfo = {
    url: options.resourceUrl,
    description: options.description,
    mimeType: 'application/json',
  };

  const paymentHeader = readPaymentHeader(req);
  if (!paymentHeader) {
    const paymentRequired = await resourceServer.createPaymentRequiredResponse(
      requirementsList,
      resourceInfo,
    );
    const encodedHeader = encodePaymentRequiredHeader(paymentRequired);
    options.onChallenge?.({
      paymentRequired,
      paymentRequiredHeader: encodedHeader,
      payTo: options.payTo,
      amountTinybars: options.amountTinybars,
    });
    reply
      .code(402)
      .header('PAYMENT-REQUIRED', encodedHeader)
      .header('Cache-Control', 'no-store')
      .send({
        ...paymentRequired,
        liveryMeta: {
          assetSymbol: 'HBAR',
          amountTinybars: options.amountTinybars.toString(),
          facilitatorUrl: getFacilitatorUrl(),
          facilitatorFeePayer: cachedFeePayer,
          externalFirewallActive: options.enforceExternalFirewall,
        },
      });
    return null;
  }

  let paymentPayload: PaymentPayload;
  try {
    paymentPayload = decodePaymentSignatureHeader(paymentHeader);
  } catch (err) {
    reply.code(400).send({
      error: 'InvalidPaymentSignatureHeader',
      message: err instanceof Error ? err.message : 'Malformed PAYMENT-SIGNATURE header',
    });
    return null;
  }

  let candidatePayers: string[] = [];
  try {
    candidatePayers = extractCandidatePayersFromPayload(paymentPayload);
  } catch (err) {
    reply.code(400).send({
      error: 'UnparseableHederaTransaction',
      message: err instanceof Error ? err.message : 'Could not inspect signed Hedera transaction',
    });
    return null;
  }

  if (options.enforceExternalFirewall) {
    const fw = checkSelfPaymentFirewall(candidatePayers);
    if (!fw.allowed) {
      reply.code(403).send({
        error: 'SelfPaymentForbidden',
        payerAccountId: fw.matchedAccountId ?? candidatePayers[0] ?? 'unknown',
        message:
          'Internal, operator, and sandbox wallets are blocked on /api/x402/market-call to preserve 100% genuine external counterparty revenue. Use POST /api/sandbox/demo-round for isolated judge sandbox rounds.',
      });
      return null;
    }
  }

  const matchedReq =
    resourceServer.findMatchingRequirements(requirementsList, paymentPayload) ??
    requirementsList[0];
  if (!matchedReq) {
    reply.code(402).send({ error: 'NoMatchingPaymentRequirement' });
    return null;
  }

  const settleOutcome = await settleMutex.run(async () => {
    const verifyRes = await resourceServer.verifyPayment(paymentPayload, matchedReq);
    if (!verifyRes.isValid) {
      return { ok: false as const, phase: 'verify' as const, verifyRes };
    }
    const settleRes = await resourceServer.settlePayment(paymentPayload, matchedReq);
    if (!settleRes.success) {
      return { ok: false as const, phase: 'settle' as const, settleRes };
    }
    return { ok: true as const, verifyRes, settleRes };
  }, BLOCKY402_STAGGER_MS);

  if (!settleOutcome.ok) {
    const reason =
      settleOutcome.phase === 'verify'
        ? (settleOutcome.verifyRes.invalidReason ?? 'verification_failed')
        : (settleOutcome.settleRes.errorReason ?? 'settlement_failed');
    const message =
      settleOutcome.phase === 'verify'
        ? settleOutcome.verifyRes.invalidMessage
        : settleOutcome.settleRes.errorMessage;
    const paymentRequired = await resourceServer.createPaymentRequiredResponse(
      requirementsList,
      resourceInfo,
      message ?? reason,
    );
    reply
      .code(402)
      .header('PAYMENT-REQUIRED', encodePaymentRequiredHeader(paymentRequired))
      .send({
        error: settleOutcome.phase === 'verify' ? 'PaymentVerificationFailed' : 'PaymentSettlementFailed',
        reason,
        message: message ?? reason,
        paymentRequired,
      });
    return null;
  }

  const { settleRes } = settleOutcome;
  const payerAccountId =
    settleRes.payer && /^\d+\.\d+\.\d+$/.test(settleRes.payer)
      ? settleRes.payer
      : (candidatePayers[0] ?? '0.0.0');
  const settlementTxId = settleRes.transaction;
  const paymentResponseHeader = encodePaymentResponseHeader(settleRes);

  reply.header('PAYMENT-RESPONSE', paymentResponseHeader);
  reply.header('X-PAYMENT-RESPONSE', paymentResponseHeader);

  const wire: X402HandshakeWire = {
    challengeStatus: 402,
    x402Version: 2,
    network: HEDERA_TESTNET.x402Network,
    scheme: 'exact',
    asset: HBAR_ASSET_ID,
    payerAccountId,
    payToAccountId: options.payTo,
    settledTinybars: options.amountTinybars.toString(),
    facilitatorUrl: getFacilitatorUrl(),
    facilitatorFeePayer: cachedFeePayer,
    selfPaymentFirewallStatus: options.enforceExternalFirewall
      ? 'PASSED_EXTERNAL'
      : 'SANDBOX_ISOLATED',
    settlementTxId,
    hashScanSettlementUrl: hashScanTxUrl(settlementTxId),
  };

  return {
    wire,
    paymentResponseHeader,
    payerAccountId,
    settlementTxId,
    settledTinybars: options.amountTinybars.toString(),
  };
}

/**
 * Create a native-HBAR ('0.0.0') x402 v2 fetch wrapper for internal guild agents and tests.
 * Explicitly opts into `0.0.0` via `x402Client.setSpendControls` as required by @x402/core@2.33.0.
 */
export function createHederaX402Fetch(
  accountId: string,
  privateKeyHex: string,
  maxTinybarsPerCall = 10_000_000n,
): typeof globalThis.fetch {
  const privateKey = parseEcdsaPrivateKey(privateKeyHex);
  const signer = createClientHederaSigner(accountId.trim(), privateKey, {
    network: HEDERA_TESTNET.x402Network,
  });
  const scheme = new ExactHederaClientScheme(signer);
  const client = new x402Client()
    .register(HEDERA_TESTNET.x402Network, scheme)
    .setSpendControls({
      allowedAssets: [
        {
          network: HEDERA_TESTNET.x402Network,
          asset: HBAR_ASSET_ID,
          maxAmountPerPayment: maxTinybarsPerCall.toString(),
        },
      ],
    });
  return wrapFetchWithPayment(fetch, client);
}

/**
 * Execute an x402-paid HTTP request and decode the returned `PAYMENT-RESPONSE` receipt.
 */
export async function payAndFetchJson<T>(params: {
  accountId: string;
  privateKeyHex: string;
  url: string;
  method?: 'GET' | 'POST';
  body?: unknown;
  maxTinybarsPerCall?: bigint;
  timeoutMs?: number;
}): Promise<{
  status: number;
  data: T;
  settlementTxId: string;
  payerAccountId: string;
  rawPaymentResponseHeader: string | null;
}> {
  const fetchWithPay = createHederaX402Fetch(
    params.accountId,
    params.privateKeyHex,
    params.maxTinybarsPerCall ?? 10_000_000n,
  );
  const res = await fetchWithPay(params.url, {
    method: params.method ?? 'POST',
    headers: {
      Accept: 'application/json',
      ...(params.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: params.body !== undefined ? JSON.stringify(params.body) : undefined,
    signal: AbortSignal.timeout(params.timeoutMs ?? 30_000),
  });

  const text = await res.text();
  let parsed: unknown = {};
  try {
    parsed = text ? (JSON.parse(text) as unknown) : {};
  } catch {
    parsed = { raw: text };
  }

  if (!res.ok) {
    throw new Error(
      `x402 request to ${params.url} failed with HTTP ${res.status}: ${text.slice(0, 300)}`,
    );
  }

  const rawRespHeader =
    res.headers.get('payment-response') ?? res.headers.get('x-payment-response');
  let settlementTxId = '';
  let payerAccountId = params.accountId;

  if (rawRespHeader) {
    try {
      const decoded = decodePaymentResponseHeader(rawRespHeader);
      settlementTxId = decoded.transaction ?? '';
      if (decoded.payer) payerAccountId = decoded.payer;
    } catch {
      // Fallback to response payload if header encoding differs
    }
  }

  return {
    status: res.status,
    data: parsed as T,
    settlementTxId,
    payerAccountId,
    rawPaymentResponseHeader: rawRespHeader,
  };
}
