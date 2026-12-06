import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  decodePaymentRequiredHeader,
  encodePaymentSignatureHeader,
} from '@x402/core/http';
import { x402Client } from '@x402/fetch';
import { HBAR_ASSET_ID, createClientHederaSigner } from '@x402/hedera';
import { ExactHederaScheme as ExactHederaClientScheme } from '@x402/hedera/exact/client';
import { HEDERA_TESTNET } from '@livery/shared';
import { buildApiServer } from '../index.js';
import { checkEnsSubnameAvailability, normalizeEnsLabel } from '../ens/creator.js';
import { getStrongroomStatus } from '../vault/bloxchain.js';
import { checkSelfPaymentFirewall } from '../hedera/x402.js';
import { parseEcdsaPrivateKey } from '../hedera/client.js';
import { loadManifest } from '../lib/manifest.js';

/**
 * Zero-mock live marketplace & anti-cheat integration suite across:
 *  - Ethereum Sepolia ENSv2 (`UniversalResolverProxy` + `atlas.livery.eth` ERC-8004 #12076)
 *  - Base Sepolia Bloxchain `LiverySettlementVault.totalSettlements()` (`>= 4`)
 *  - Hedera Testnet SaucerSwap pool quotes, Mirror Node balances, and x402 firewall
 */
describe('@livery/api live marketplace, vault, and x402 anti-cheat verification', () => {
  let server: Awaited<ReturnType<typeof buildApiServer>> | null = null;

  beforeAll(async () => {
    server = await buildApiServer();
  }, 45_000);

  afterAll(async () => {
    if (server) {
      await server.app.close();
      server = null;
    }
  });

  it('normalizes ENSv2 subname labels and checks live Sepolia availability for atlas vs fresh handle', async () => {
    expect(normalizeEnsLabel('  ATLAS.livery.eth ', 'livery.eth')).toBe('atlas');
    expect(normalizeEnsLabel('Scout-3', 'livery.eth')).toBe('scout-3');

    const taken = await checkEnsSubnameAvailability('atlas');
    expect(taken.available).toBe(false);
    expect(taken.label).toBe('atlas');
    expect(taken.ensName).toBe('atlas.livery.eth');
    expect(taken.resolvedAddress?.toLowerCase()).toBe(
      '0x735d545c7b7f7e27aa28b1e2175618782f0c234e',
    );
    expect(BigInt(taken.resolvedAtBlock)).toBeGreaterThan(0n);

    const freshLabel = `probe-${Date.now().toString(36).slice(-8)}`;
    const fresh = await checkEnsSubnameAvailability(freshLabel);
    expect(fresh.available).toBe(true);
    expect(fresh.label).toBe(freshLabel);
    expect(fresh.resolvedAddress).toBeNull();
  }, 30_000);

  it('reads live Base Sepolia LiverySettlementVault.totalSettlements() >= 4 via getStrongroomStatus()', async () => {
    const status = await getStrongroomStatus();
    expect(status.chainId).toBe(84532);
    expect(status.recordedTradeCount).toBeGreaterThanOrEqual(4);
    expect(Number(status.governedBalanceEth)).toBeGreaterThan(0);
  }, 30_000);

  it('serves live skew-guarded SaucerSwap quotes with unitSaucePerHbar > 20 on GET /api/market/quote', async () => {
    const res = await server!.app.inject({
      method: 'GET',
      url: '/api/market/quote?amountHbar=25&maxSlippageBps=100',
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      amountInHbar: number;
      estimatedOutSauce: number;
      unitSaucePerHbar: number;
      amountInUsd: number;
      estimatedOutUsd: number;
      withinSlippageCap: boolean;
    };

    expect(body.amountInHbar).toBe(25);
    expect(body.estimatedOutSauce).toBeGreaterThan(500);
    expect(body.unitSaucePerHbar).toBeGreaterThan(20);
    expect(body.amountInUsd).toBeGreaterThan(0);
    const relDiff = Math.abs(body.estimatedOutUsd - body.amountInUsd) / body.amountInUsd;
    expect(relDiff).toBeLessThanOrEqual(0.25);
    expect(body.withinSlippageCap).toBe(true);
  }, 25_000);

  it('resolves live /api/agents/profiles and /api/agents/atlas.livery.eth with ERC-8004 #12076 and zero inflated earnings', async () => {
    const profRes = await server!.app.inject({
      method: 'GET',
      url: '/api/agents/profiles?refresh=1',
    });
    expect(profRes.statusCode).toBe(200);
    const profBody = profRes.json() as {
      resolvedAtBlock: string;
      cards: Array<{
        label: string;
        ensName: string;
        erc8004AgentId: string;
        hederaAccountId: string;
        earnedHbar: number;
        callsCount: number;
        royaltyEarnedHbar: number;
      }>;
    };
    expect(BigInt(profBody.resolvedAtBlock)).toBeGreaterThan(0n);

    const atlas = profBody.cards.find((c) => c.label === 'atlas');
    expect(atlas).toBeDefined();
    expect(atlas!.ensName).toBe('atlas.livery.eth');
    expect(atlas!.erc8004AgentId).toBe('12076');
    expect(atlas!.hederaAccountId).toBe('0.0.11763341');
    expect(atlas!.earnedHbar).toBe(0);
    expect(atlas!.callsCount).toBe(0);
    expect(atlas!.royaltyEarnedHbar).toBe(0);

    // Desk Master routes calls without double-crediting the winning scout's 85% creator royalty
    const desk = profBody.cards.find((c) => c.label === 'desk');
    expect(desk).toBeDefined();
    expect(desk!.royaltyEarnedHbar).toBe(0);

    const detailRes = await server!.app.inject({
      method: 'GET',
      url: '/api/agents/atlas.livery.eth',
    });
    expect(detailRes.statusCode).toBe(200);
    const detail = detailRes.json() as {
      agent: { ensName: string; erc8004AgentId: string };
      hederaBalanceHbar: number;
    };
    expect(detail.agent.ensName).toBe('atlas.livery.eth');
    expect(detail.agent.erc8004AgentId).toBe('12076');
    expect(detail.hederaBalanceHbar).toBeGreaterThan(0);
  }, 35_000);

  it('serves live /api/vaults, /api/portfolio, /embed/atlas.js, and rejects reverted walletTxHash on /api/vaults/deposit', async () => {
    const [vaultsRes, portRes, embedRes] = await Promise.all([
      server!.app.inject({ method: 'GET', url: '/api/vaults' }),
      server!.app.inject({ method: 'GET', url: '/api/portfolio' }),
      server!.app.inject({ method: 'GET', url: '/embed/atlas.js' }),
    ]);

    expect(vaultsRes.statusCode).toBe(200);
    const vaultsBody = vaultsRes.json() as {
      summary: { totalTvlUsd: number; recordedTradeCount: number; sauceUsd: number; hbarUsd: number };
      vaults: Array<{ id: string }>;
    };
    expect(vaultsBody.summary.totalTvlUsd).toBeGreaterThan(0);
    expect(vaultsBody.summary.recordedTradeCount).toBeGreaterThanOrEqual(4);
    expect(vaultsBody.summary.sauceUsd).toBeGreaterThan(0);
    expect(vaultsBody.summary.sauceUsd).toBeLessThan(vaultsBody.summary.hbarUsd);
    expect(vaultsBody.vaults.map((v) => v.id)).toEqual([
      'hbar-sauce-momentum',
      'base-eth-guarded',
      'delta-neutral-spread',
    ]);

    expect(portRes.statusCode).toBe(200);
    const portBody = portRes.json() as {
      accounts: { evmAddress: string | null };
      balances: { hbar: number; eth: number; sauceUsd: number; hbarUsd: number };
      creator: { creatorSharePct: number };
    };
    expect(portBody.accounts.evmAddress).toBeNull();
    expect(portBody.balances.hbar).toBeGreaterThan(0);
    expect(portBody.balances.eth).toBe(0);
    expect(portBody.balances.sauceUsd).toBeGreaterThan(0);
    expect(portBody.balances.sauceUsd).toBeLessThan(portBody.balances.hbarUsd);
    expect(portBody.creator.creatorSharePct).toBe(85);

    const manifest = loadManifest();
    if (manifest.vault.governedAccountAddress) {
      const evmPortRes = await server!.app.inject({
        method: 'GET',
        url: `/api/portfolio?evmAddress=${manifest.vault.governedAccountAddress}`,
      });
      expect(evmPortRes.statusCode).toBe(200);
      const evmPortBody = evmPortRes.json() as {
        accounts: { evmAddress: string | null };
        balances: { eth: number };
      };
      expect(evmPortBody.accounts.evmAddress?.toLowerCase()).toBe(
        manifest.vault.governedAccountAddress.toLowerCase(),
      );
      expect(evmPortBody.balances.eth).toBeGreaterThan(0);
    }

    expect(embedRes.statusCode).toBe(200);
    expect(String(embedRes.headers['content-type'])).toContain('application/javascript');
    expect(embedRes.body).toContain('atlas.livery.eth');

    const revertedHash = manifest.vault.latestBlockedRogueTx?.txHash;
    if (revertedHash) {
      const badDep = await server!.app.inject({
        method: 'POST',
        url: '/api/vaults/deposit',
        payload: {
          vaultId: 'base-eth-guarded',
          amount: 0.0001,
          asset: 'ETH',
          walletTxHash: revertedHash,
        },
      });
      expect(badDep.statusCode).toBe(400);
      expect((badDep.json() as { error: string }).error).toBe('TransactionReverted');
    }
  }, 35_000);

  it('challenges unauthenticated callers with 402 and blocks internal atlas account (0.0.11763341) with 403 SelfPaymentForbidden', async () => {
    const fw = checkSelfPaymentFirewall(['0.0.11763341']);
    expect(fw).toEqual({ allowed: false, matchedAccountId: '0.0.11763341' });

    const chalRes = await server!.app.inject({
      method: 'POST',
      url: '/api/x402/market-call',
      payload: { pair: 'WHBAR/SAUCE' },
    });
    expect(chalRes.statusCode).toBe(402);
    const rawPayReq = chalRes.headers['payment-required'];
    expect(typeof rawPayReq).toBe('string');

    const atlasPk = process.env.ATLAS_HEDERA_PRIVATE_KEY?.trim();
    if (atlasPk && typeof rawPayReq === 'string') {
      const paymentRequired = decodePaymentRequiredHeader(rawPayReq);
      const signer = createClientHederaSigner('0.0.11763341', parseEcdsaPrivateKey(atlasPk), {
        network: HEDERA_TESTNET.x402Network,
      });
      const client = new x402Client()
        .register(HEDERA_TESTNET.x402Network, new ExactHederaClientScheme(signer))
        .setSpendControls({
          allowedAssets: [
            {
              network: HEDERA_TESTNET.x402Network,
              asset: HBAR_ASSET_ID,
              maxAmountPerPayment: '10000000',
            },
          ],
        });

      const signedPayload = await client.createPaymentPayload(paymentRequired);
      const sigHeader = encodePaymentSignatureHeader(signedPayload);

      const blockedRes = await server!.app.inject({
        method: 'POST',
        url: '/api/x402/market-call',
        headers: { 'payment-signature': sigHeader },
        payload: { pair: 'WHBAR/SAUCE' },
      });
      expect(blockedRes.statusCode).toBe(403);
      const errBody = blockedRes.json() as { error: string; payerAccountId: string };
      expect(errBody.error).toBe('SelfPaymentForbidden');
      expect(errBody.payerAccountId).toBe('0.0.11763341');
    }
  }, 30_000);
});
