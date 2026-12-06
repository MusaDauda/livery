import { describe, expect, it } from 'vitest';
import { computeNextHeirLabel } from '../ens/evolution.js';
import { parseZScoreThresholdFromCard } from '../ens/resolver.js';
import type { AgentLiveryCard } from '@livery/shared';

describe('@livery/api ENSv2 evolutionary helpers', () => {
  it('computes sequential multi-generation heir labels (scout-3, scout-4, ...)', () => {
    expect(computeNextHeirLabel(['desk', 'alpha', 'beta', 'skeptic'])).toBe('scout-3');
    expect(computeNextHeirLabel(['desk', 'alpha', 'beta', 'skeptic', 'scout-3'])).toBe('scout-4');
    expect(computeNextHeirLabel(['desk', 'alpha', 'scout-3', 'scout-7'])).toBe('scout-8');
  });

  it('extracts zScoreEntryThreshold from ENSIP-26 agent-context or defaults by generation', () => {
    const baseCard: AgentLiveryCard = {
      ensName: 'scout-3.livery.eth',
      label: 'scout-3',
      role: 'SCOUT_MEAN_REV',
      status: 'ACTIVE_LIVERY',
      erc8004AgentId: '11999',
      reputationScore: 85,
      hederaAccountId: '0.0.123456',
      evmAddress: '0x0000000000000000000000000000000000000001',
      ensip26Context: JSON.stringify({
        version: '1.1',
        guild: 'Livery',
        role: 'SCOUT_MEAN_REV',
        status: 'ACTIVE_LIVERY',
        generation: 2,
        hederaAccountId: '0.0.123456',
        constitution: {
          maxSlippageBps: 100,
          maxSpendTinybars: 1_000_000,
          minReputationFloor: 40,
          zScoreEntryThreshold: 2.2,
        },
      }),
      ensip26Endpoint: 'http://localhost:4020/api/x402/scout/scout-3',
      ensip31PaymentPref: '{}',
      maxSlippageBps: 100,
      earnedHbar: 0,
      spentHbar: 0,
      netPnlHbar: 0,
      skepticApprovalPct: 100,
      lineage: { generation: 2, predecessor: 'beta.livery.eth' },
    };
    expect(parseZScoreThresholdFromCard(baseCard)).toBe(2.2);
    expect(parseZScoreThresholdFromCard({ ...baseCard, ensip26Context: '' })).toBe(2.2);
    expect(
      parseZScoreThresholdFromCard({
        ...baseCard,
        ensip26Context: '',
        lineage: { generation: 1 },
      }),
    ).toBe(1.5);
  });
});
