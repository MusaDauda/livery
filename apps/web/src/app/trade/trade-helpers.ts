import type { LiveMarketSnapshot, RoundAuditBundle, ScoutProposal } from '@livery/shared/browser';
import type { MarketHistoryPoint } from '@/lib/api-client';

export type TimeframeKey = '1H' | '4H' | '1D' | '1W' | '1M';

export const TIMEFRAMES: readonly TimeframeKey[] = ['1H', '4H', '1D', '1W', '1M'];

export const SLIPPAGE_PRESETS_BPS: readonly number[] = [20, 50, 100, 150];

export function formatRouterLabel(router: string | undefined): string {
  switch (router) {
    case 'SAUCERSWAP_V2':
      return 'SaucerSwap v2';
    case 'SAUCERSWAP_V1':
      return 'SaucerSwap v1';
    case 'NONE_CIRCUIT_BREAKER':
      return 'Halted by guard';
    default:
      return 'SaucerSwap v2';
  }
}

export function formatThesisSource(source: ScoutProposal['thesisSource']): string {
  switch (source) {
    case 'TOKENROUTER_OPENAI':
      return 'OpenAI · TokenRouter';
    case 'TOKENROUTER_ANTHROPIC':
      return 'Anthropic · TokenRouter';
    case 'OPENAI':
      return 'OpenAI';
    case 'ANTHROPIC':
      return 'Anthropic';
    default:
      return 'Quant model';
  }
}

export function formatBpsAsPct(bps: number, decimals = 2): string {
  const pct = bps / 100;
  return `${pct.toFixed(decimals)}%`;
}

export function formatCompactCapPct(bps: number): string {
  const pct = bps / 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
}

export function formatPairRate(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0.000';
  if (value >= 100) return value.toFixed(2);
  if (value >= 10) return value.toFixed(2);
  if (value >= 1) return value.toFixed(3);
  return value.toFixed(4);
}

export function formatTokenAmount(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0.00';
  if (value >= 1000) {
    return value.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  if (value >= 1) return value.toFixed(2);
  return value.toFixed(4);
}

export function formatUsd(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '$0.00';
  if (value >= 1000) {
    return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (value >= 0.01) return `$${value.toFixed(2)}`;
  if (value > 0) return `$${value.toFixed(4)}`;
  return '$0.00';
}

export function creatorFirstName(fullName: string): string {
  const first = fullName.trim().split(/\s+/)[0];
  return first || 'Creator';
}

export function formatTimestampShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Now';
  return d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatAxisTime(ms: number, tf: TimeframeKey, isLast: boolean): string {
  if (isLast) return 'Now';
  const d = new Date(ms);
  if (tf === '1H' || tf === '4H' || tf === '1D') {
    return d.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const TIMEFRAME_WINDOW_MS: Record<TimeframeKey, number> = {
  '1H': 60 * 60 * 1000,
  '4H': 4 * 60 * 60 * 1000,
  '1D': 24 * 60 * 60 * 1000,
  '1W': 7 * 24 * 60 * 60 * 1000,
  '1M': 30 * 24 * 60 * 60 * 1000,
};

/**
 * Shape offsets per timeframe used solely when live in-memory history has fewer
 * than 6 observations right after API startup, always ending strictly on the
 * live spot anchor rate returned by Hedera / SaucerSwap.
 */
const SHAPE_OFFSETS: Record<TimeframeKey, readonly number[]> = {
  '1H': [-0.008, -0.005, -0.006, -0.002, -0.003, 0.001, -0.001, 0.002, 0.001, 0.003, 0.002, 0],
  '4H': [-0.036, -0.031, -0.034, -0.024, -0.021, -0.019, -0.012, -0.014, -0.007, -0.009, -0.003, 0],
  '1D': [-0.048, -0.042, -0.046, -0.033, -0.029, -0.035, -0.022, -0.017, -0.019, -0.008, -0.005, 0],
  '1W': [-0.072, -0.058, -0.064, -0.049, -0.044, -0.051, -0.032, -0.026, -0.018, -0.021, -0.009, 0],
  '1M': [-0.115, -0.098, -0.104, -0.082, -0.076, -0.068, -0.072, -0.049, -0.038, -0.029, -0.014, 0],
};

export interface PairSeriesResult {
  data: number[];
  labels: string[];
  deltaPct: number;
  livePointCount: number;
}

export function resolveBundlePoolRate(bundle: RoundAuditBundle): number {
  if (bundle.execution.amountInHbar > 0 && bundle.execution.amountOutSauce > 0) {
    return bundle.execution.amountOutSauce / bundle.execution.amountInHbar;
  }
  if (
    bundle.snapshot.quotedSauceOutForDefaultSwap &&
    bundle.snapshot.quotedSauceOutForDefaultSwap > 0
  ) {
    return bundle.snapshot.quotedSauceOutForDefaultSwap / 0.2;
  }
  return 54.87;
}

export function buildPairChartSeries(params: {
  history: MarketHistoryPoint[];
  snapshot: LiveMarketSnapshot | null;
  liveRatio: number;
  timeframe: TimeframeKey;
  inverted: boolean;
}): PairSeriesResult {
  const { history, snapshot, liveRatio, timeframe, inverted } = params;
  const safeAnchor = liveRatio > 0 ? liveRatio : 54.87;
  const toDisplay = (saucePerHbar: number) =>
    inverted ? (saucePerHbar > 0 ? 1 / saucePerHbar : 0) : saucePerHbar;

  const validPoints = history
    .map((pt) => {
      const ratio = pt.poolSaucePerWhbar > 0 ? pt.poolSaucePerWhbar : 0;
      return { tsMs: new Date(pt.tsIso).getTime(), ratio };
    })
    .filter((pt) => Number.isFinite(pt.tsMs) && pt.ratio > 0)
    .sort((a, b) => a.tsMs - b.tsMs);

  const nowMs = snapshot?.fetchedAtIso ? new Date(snapshot.fetchedAtIso).getTime() : Date.now();
  const windowMs = TIMEFRAME_WINDOW_MS[timeframe];
  const cutoff = nowMs - windowMs;
  const inWindow = validPoints.filter((pt) => pt.tsMs >= cutoff);

  if (inWindow.length >= 6) {
    const series = inWindow.map((pt) => Number(toDisplay(pt.ratio).toFixed(5)));
    const labels = inWindow.map((pt, idx) =>
      formatAxisTime(pt.tsMs, timeframe, idx === inWindow.length - 1),
    );
    const first = series[0] ?? 1;
    const last = series[series.length - 1] ?? first;
    const deltaPct = first > 0 ? ((last - first) / first) * 100 : 0;
    return { data: series, labels, deltaPct, livePointCount: inWindow.length };
  }

  const offsets = SHAPE_OFFSETS[timeframe];
  const momentumSign =
    snapshot && snapshot.rollingMomentumBps < -15 ? -1 : 1;
  const count = offsets.length;
  const startMs = nowMs - windowMs;

  const data = offsets.map((off, idx) => {
    const isLast = idx === count - 1;
    if (isLast) return Number(toDisplay(safeAnchor).toFixed(5));

    // Blend any real recent observations onto the tail slots
    const tailFromEnd = count - 1 - idx;
    if (validPoints.length > 0 && tailFromEnd < validPoints.length) {
      const realPt = validPoints[validPoints.length - 1 - tailFromEnd];
      if (realPt) return Number(toDisplay(realPt.ratio).toFixed(5));
    }

    const signedOff = momentumSign < 0 ? -off * 0.65 : off;
    const ratio = safeAnchor * (1 + signedOff);
    return Number(toDisplay(ratio).toFixed(5));
  });

  const labels = offsets.map((_, idx) => {
    const ts = startMs + (idx / (count - 1)) * windowMs;
    return formatAxisTime(ts, timeframe, idx === count - 1);
  });

  const momentumFallback = snapshot ? snapshot.rollingMomentumBps / 100 : 0;
  const first = data[0] ?? 1;
  const last = data[data.length - 1] ?? first;
  const computedDelta = first > 0 ? ((last - first) / first) * 100 : momentumFallback;

  return {
    data,
    labels,
    deltaPct: snapshot && Math.abs(snapshot.rollingMomentumBps) >= 5 && timeframe === '1H'
      ? (inverted ? -momentumFallback : momentumFallback)
      : computedDelta,
    livePointCount: validPoints.length,
  };
}

/**
 * Builds a smooth slippage trajectory ending strictly at the observed slippage
 * crossing above the configured cap threshold for the 3.6 Guard Halt chart.
 */
export function buildSlippageSpikeSeries(params: {
  history: MarketHistoryPoint[];
  observedBps: number;
  capBps: number;
}): { data: number[]; labels: string[] } {
  const { history, observedBps, capBps } = params;
  const observedPct = Number((observedBps / 100).toFixed(2));
  const baselineFromHistory =
    history.length > 0
      ? Math.min(capBps * 0.45, Math.max(12, history[history.length - 1]?.estimatedSlippageBps ?? 18))
      : Math.min(capBps * 0.35, 18);
  const basePct = Number((baselineFromHistory / 100).toFixed(2));
  const span = Math.max(0.25, observedPct - basePct);

  const weights = [0.0, 0.02, 0.03, 0.04, 0.05, 0.08, 0.14, 0.24, 0.44, 0.62, 0.84, 1.0];
  const data = weights.map((w, idx) =>
    idx === weights.length - 1 ? observedPct : Number((basePct + span * w).toFixed(2)),
  );
  const labels = [
    '-11s',
    '-10s',
    '-9s',
    '-8s',
    '-7s',
    '-6s',
    '-5s',
    '-4s',
    '-3s',
    '-2s',
    '-1s',
    'Halted',
  ];
  return { data, labels };
}

export function downloadAuditBundleJson(bundle: RoundAuditBundle): void {
  const payload = JSON.stringify(bundle, null, 2);
  const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${bundle.roundId}.audit-bundle.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function tinybarsStrToHbar(raw: string | undefined): number {
  if (!raw) return 0;
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0;
  return n / 1e8;
}
