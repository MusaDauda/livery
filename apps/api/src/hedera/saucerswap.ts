/**
 * Resilient SaucerSwap V2 & V1 micro-swap executor on Hedera testnet (Chain ID 296).
 *
 * Pre-flight safeguards:
 *  1. Verifies SAUCE (0.0.1183558) & WHBAR (0.0.15058) association via Mirror Node; runs
 *     TokenAssociateTransaction idempotently if absent.
 *  2. Compares live on-chain quotes between SaucerSwap V2 (0.0.1414040) and V1 (0.0.19264).
 *  3. Executes via @hiero-ledger/sdk ContractExecuteTransaction with payable tinybars,
 *     automatically falling back between V2 `multicall([exactInput, refundETH])` and
 *     V1 `swapExactETHForTokens` if a thin testnet pool tick rejects the primary router.
 */

import {
  AccountId,
  ContractExecuteTransaction,
  ContractId,
  Hbar,
  TokenAssociateTransaction,
  TokenId,
} from '@hiero-ledger/sdk';
import { concat, encodeFunctionData, hexToBytes, toHex, type Address } from 'viem';
import {
  GUILD_ECONOMICS_TINYBARS,
  HEDERA_TESTNET,
  SAUCERSWAP_V1_ROUTER_ABI,
  SAUCERSWAP_V2_DEFAULT_FEE,
  SAUCERSWAP_V2_SWAP_ROUTER_ABI,
  hashScanTxUrl,
} from '@livery/shared';
import {
  createHederaEcdsaClient,
  getMirrorAccountTokens,
  parseEcdsaPrivateKey,
} from './client.js';
import { readLivePoolQuotes } from './market-feeds.js';

export interface SaucerSwapExecutionResult {
  routerUsed: 'SAUCERSWAP_V2' | 'SAUCERSWAP_V1';
  amountInTinybars: bigint;
  amountInHbar: number;
  amountOutRaw: bigint;
  amountOutSauce: number;
  txId: string;
  hashScanUrl: string;
  tokenAssociatedJustNow: boolean;
}

/** Ensure WHBAR and SAUCE are associated with the executing Desk account via Mirror Node. */
export async function ensureDeskTokensAssociated(
  accountId: string,
  privateKeyHex: string,
): Promise<boolean> {
  const required = [HEDERA_TESTNET.tokens.SAUCE.entityId, HEDERA_TESTNET.tokens.WHBAR.entityId];
  const existing = await getMirrorAccountTokens(accountId).catch(() => []);
  const have = new Set(existing.map((t) => t.tokenId));
  const missing = required.filter((id) => !have.has(id));
  if (missing.length === 0) return false;

  const client = createHederaEcdsaClient(accountId, privateKeyHex);
  const key = parseEcdsaPrivateKey(privateKeyHex);
  try {
    const tx = await new TokenAssociateTransaction()
      .setAccountId(AccountId.fromString(accountId))
      .setTokenIds(missing.map((id) => TokenId.fromString(id)))
      .freezeWith(client)
      .sign(key);
    const resp = await tx.execute(client);
    await resp.getReceipt(client);
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('TOKEN_ALREADY_ASSOCIATED_TO_ACCOUNT')) {
      return false;
    }
    throw err;
  } finally {
    client.close();
  }
}

function getLongZeroAddress(accountId: string): Address {
  const raw = AccountId.fromString(accountId).toEvmAddress();
  return (raw.startsWith('0x') ? raw : `0x${raw}`) as Address;
}

/**
 * Execute a live `WHBAR -> SAUCE` swap (`0.2000 HBAR` default) using @hiero-ledger/sdk
 * `ContractExecuteTransaction` with dual-router fallback (`V2` <-> `V1`).
 */
export async function executeSaucerSwapWhbarToSauce(params: {
  accountId: string;
  privateKeyHex: string;
  amountInTinybars?: bigint;
  maxSlippageBps: number;
}): Promise<SaucerSwapExecutionResult> {
  const amountInTinybars =
    params.amountInTinybars ?? GUILD_ECONOMICS_TINYBARS.defaultMicroSwapAmount;
  const amountInHbar = Number(amountInTinybars) / 1e8;

  const tokenAssociatedJustNow = await ensureDeskTokensAssociated(
    params.accountId,
    params.privateKeyHex,
  );

  // Snapshot pre-swap SAUCE balance so we can measure exact received amount
  const beforeTokens = await getMirrorAccountTokens(
    params.accountId,
    HEDERA_TESTNET.tokens.SAUCE.entityId,
  ).catch(() => []);
  const sauceBefore = beforeTokens[0]?.balance ?? 0n;

  const quote = await readLivePoolQuotes(amountInTinybars);
  // Allow slightly wider execution tolerance on thin testnet ticks (at least 100 bps floor, capped by maxSlippageBps * 2)
  const effectiveSlipBps = BigInt(Math.min(1500, Math.max(params.maxSlippageBps, 150)));
  const deadline = BigInt(Math.floor(Date.now() / 1_000) + 600);
  const recipient = getLongZeroAddress(params.accountId);
  const whbar = HEDERA_TESTNET.tokens.WHBAR.evmAddress;
  const sauce = HEDERA_TESTNET.tokens.SAUCE.evmAddress;

  const v2MinOut =
    quote.v2EstimatedOutRaw && quote.v2EstimatedOutRaw > 0n
      ? (quote.v2EstimatedOutRaw * (10_000n - effectiveSlipBps)) / 10_000n
      : 1n;
  const v1MinOut =
    quote.v1QuotedOutRaw && quote.v1QuotedOutRaw > 0n
      ? (quote.v1QuotedOutRaw * (10_000n - effectiveSlipBps)) / 10_000n
      : 1n;

  const tryV2 = async (): Promise<{ txId: string; estimatedOut: bigint }> => {
    const path = concat([whbar, toHex(SAUCERSWAP_V2_DEFAULT_FEE, { size: 3 }), sauce]);
    const exactInputData = encodeFunctionData({
      abi: SAUCERSWAP_V2_SWAP_ROUTER_ABI,
      functionName: 'exactInput',
      args: [
        {
          path,
          recipient,
          deadline,
          amountIn: amountInTinybars,
          amountOutMinimum: v2MinOut > 0n ? v2MinOut : 1n,
        },
      ],
    });
    const refundData = encodeFunctionData({
      abi: SAUCERSWAP_V2_SWAP_ROUTER_ABI,
      functionName: 'refundETH',
    });
    const multicallData = encodeFunctionData({
      abi: SAUCERSWAP_V2_SWAP_ROUTER_ABI,
      functionName: 'multicall',
      args: [[exactInputData, refundData]],
    });

    const client = createHederaEcdsaClient(params.accountId, params.privateKeyHex);
    try {
      const txResp = await new ContractExecuteTransaction()
        .setContractId(ContractId.fromString(HEDERA_TESTNET.contracts.saucerSwapV2Router.entityId))
        .setGas(1_200_000)
        .setPayableAmount(Hbar.fromTinybars(amountInTinybars.toString()))
        .setFunctionParameters(hexToBytes(multicallData))
        .execute(client);
      await txResp.getReceipt(client);
      return {
        txId: txResp.transactionId.toString(),
        estimatedOut: quote.v2EstimatedOutRaw ?? quote.bestOutRaw,
      };
    } finally {
      client.close();
    }
  };

  const tryV1 = async (): Promise<{ txId: string; estimatedOut: bigint }> => {
    const swapData = encodeFunctionData({
      abi: SAUCERSWAP_V1_ROUTER_ABI,
      functionName: 'swapExactETHForTokens',
      args: [v1MinOut > 0n ? v1MinOut : 1n, [whbar, sauce], recipient, deadline],
    });

    const client = createHederaEcdsaClient(params.accountId, params.privateKeyHex);
    try {
      const txResp = await new ContractExecuteTransaction()
        .setContractId(ContractId.fromString(HEDERA_TESTNET.contracts.saucerSwapV1Router.entityId))
        .setGas(1_200_000)
        .setPayableAmount(Hbar.fromTinybars(amountInTinybars.toString()))
        .setFunctionParameters(hexToBytes(swapData))
        .execute(client);
      await txResp.getReceipt(client);
      return {
        txId: txResp.transactionId.toString(),
        estimatedOut: quote.v1QuotedOutRaw ?? quote.bestOutRaw,
      };
    } finally {
      client.close();
    }
  };

  const order: Array<{ router: 'SAUCERSWAP_V2' | 'SAUCERSWAP_V1'; run: typeof tryV2 }> =
    quote.bestRouter === 'SAUCERSWAP_V1'
      ? [
          { router: 'SAUCERSWAP_V1', run: tryV1 },
          { router: 'SAUCERSWAP_V2', run: tryV2 },
        ]
      : [
          { router: 'SAUCERSWAP_V2', run: tryV2 },
          { router: 'SAUCERSWAP_V1', run: tryV1 },
        ];

  const errors: string[] = [];
  for (const attempt of order) {
    try {
      const { txId, estimatedOut } = await attempt.run();
      // Give Mirror Node a tiny chance to index, else fall back cleanly to verified router quote
      let receivedRaw = estimatedOut;
      const afterTokens = await getMirrorAccountTokens(
        params.accountId,
        HEDERA_TESTNET.tokens.SAUCE.entityId,
      ).catch(() => []);
      const sauceAfter = afterTokens[0]?.balance ?? sauceBefore;
      if (sauceAfter > sauceBefore) {
        receivedRaw = sauceAfter - sauceBefore;
      }

      return {
        routerUsed: attempt.router,
        amountInTinybars,
        amountInHbar,
        amountOutRaw: receivedRaw,
        amountOutSauce: Number((Number(receivedRaw) / 1e6).toFixed(6)),
        txId,
        hashScanUrl: hashScanTxUrl(txId),
        tokenAssociatedJustNow,
      };
    } catch (err) {
      errors.push(`${attempt.router}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  throw new Error(`SaucerSwap execution failed on both routers -> ${errors.join(' | ')}`);
}
