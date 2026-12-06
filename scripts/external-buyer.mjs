#!/usr/bin/env node
/**
 * Livery (*.livery.eth) — Standalone External Buyer CLI (x402 v2 on Hedera testnet)
 *
 * Self-contained script with zero build step. Run with ANY independent Hedera testnet
 * ECDSA account (NOT a Livery internal, operator, or sandbox wallet):
 *
 *   BUYER_ACCOUNT_ID=0.0.xxxxx BUYER_PRIVATE_KEY=0x... node scripts/external-buyer.mjs [API_URL]
 *
 * Example:
 *   BUYER_ACCOUNT_ID=0.0.9876543 BUYER_PRIVATE_KEY=0xabc... node scripts/external-buyer.mjs http://localhost:4020
 *
 * Hedera is a public, proof-of-stake distributed ledger using hashgraph consensus.
 */

import { PrivateKey } from '@hiero-ledger/sdk';
import { decodePaymentResponseHeader } from '@x402/core/http';
import { wrapFetchWithPayment, x402Client } from '@x402/fetch';
import { HBAR_ASSET_ID, createClientHederaSigner } from '@x402/hedera';
import { ExactHederaScheme } from '@x402/hedera/exact/client';

const apiBaseUrl = (process.argv[2] || process.env.LIVERY_API_URL || 'http://localhost:4020').replace(
  /\/+$/,
  '',
);
const endpoint = `${apiBaseUrl}/api/x402/market-call`;

const buyerAccountId = process.env.BUYER_ACCOUNT_ID?.trim();
const buyerPrivateKeyRaw = process.env.BUYER_PRIVATE_KEY?.trim();

if (!buyerAccountId || !buyerPrivateKeyRaw) {
  console.error('Usage:');
  console.error(
    '  BUYER_ACCOUNT_ID=0.0.xxxxx BUYER_PRIVATE_KEY=0x... node scripts/external-buyer.mjs [API_URL]',
  );
  console.error('');
  console.error('Need a free Hedera testnet ECDSA account? https://portal.hedera.com/');
  process.exit(1);
}

const cleanHex = buyerPrivateKeyRaw.startsWith('0x')
  ? buyerPrivateKeyRaw.slice(2)
  : buyerPrivateKeyRaw;
const privateKey = PrivateKey.fromStringECDSA(cleanHex);
const signer = createClientHederaSigner(buyerAccountId, privateKey, {
  network: 'hedera:testnet',
});

// Explicit @x402/core@2.33.0 spend controls opting into native HBAR ('0.0.0') capped at 0.1000 HBAR
const client = new x402Client()
  .register('hedera:testnet', new ExactHederaScheme(signer))
  .setSpendControls({
    allowedAssets: [
      {
        network: 'hedera:testnet',
        asset: HBAR_ASSET_ID,
        maxAmountPerPayment: '10000000', // 0.1000 HBAR max per call
      },
    ],
  });

const fetchWithPayment = wrapFetchWithPayment(fetch, client);

console.log(`[livery-buyer] Requesting live audited market call from ${endpoint}`);
console.log(`[livery-buyer] Payer Hedera testnet account: ${buyerAccountId}`);

const res = await fetchWithPayment(endpoint, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
  body: JSON.stringify({
    pair: 'WHBAR/SAUCE',
    requestedBy: buyerAccountId,
  }),
});

const rawBody = await res.text();
let parsed;
try {
  parsed = JSON.parse(rawBody);
} catch {
  parsed = { raw: rawBody };
}

if (!res.ok) {
  console.error(`[livery-buyer] Request rejected with HTTP ${res.status}:`);
  console.error(JSON.stringify(parsed, null, 2));
  process.exit(1);
}

const payRespHeader = res.headers.get('payment-response') || res.headers.get('x-payment-response');
let settledTxId = parsed?.x402Handshake?.settlementTxId || '';
if (payRespHeader) {
  try {
    const decoded = decodePaymentResponseHeader(payRespHeader);
    settledTxId = decoded.transaction || settledTxId;
  } catch {
    // Ignore decode errors if already in JSON payload
  }
}

console.log('');
console.log('=== LIVERY AUDITED MARKET CALL RECEIPT ===');
console.log(`Round ID:          ${parsed.roundId ?? 'n/a'}`);
console.log(`x402 Settlement:   ${settledTxId || 'n/a'}`);
if (settledTxId) {
  console.log(
    `HashScan Payment:  https://hashscan.io/testnet/transaction/${encodeURIComponent(settledTxId)}`,
  );
}
console.log(`Winning Scout:     ${parsed?.skepticVerdict?.winningScoutEns ?? 'n/a'}`);
console.log(
  `Skeptic Verdict:   ${parsed?.skepticVerdict?.decision ?? 'n/a'} (${parsed?.skepticVerdict?.reasonCode ?? 'n/a'})`,
);
console.log(`Final Action:      ${parsed?.execution?.finalAction ?? 'n/a'}`);
console.log(`Router Used:       ${parsed?.execution?.routerUsed ?? 'n/a'}`);
if (parsed?.execution?.saucerSwapTxUrl) {
  console.log(`SaucerSwap Proof:  ${parsed.execution.saucerSwapTxUrl}`);
}
if (parsed?.execution?.hcsLedgerUrl) {
  console.log(
    `HCS Ledger Proof:  ${parsed.execution.hcsLedgerUrl} (seq #${parsed.execution.hcsLedgerSeq})`,
  );
}
if (parsed?.vaultReceipt?.baseScanUrl) {
  console.log(`Bloxchain Vault:   ${parsed.vaultReceipt.baseScanUrl}`);
}
