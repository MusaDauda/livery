'use client';

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';

export interface SmoothAreaChartProps {
  data: number[];
  labels?: string[];
  height?: number;
  color?: 'blue' | 'green' | 'red';
  showGrid?: boolean;
  showAxes?: boolean;
  thresholdValue?: number;
  thresholdLabel?: string;
  valuePrefix?: string;
  valueSuffix?: string;
  animate?: boolean;
  interactive?: boolean;
  className?: string;
}

interface ChartPoint {
  x: number;
  y: number;
  value: number;
  index: number;
}

const PALETTE: Record<
  NonNullable<SmoothAreaChartProps['color']>,
  { stroke: string; halo: string; topOpacity: number }
> = {
  blue: {
    stroke: '#0052FF',
    halo: 'rgba(0, 82, 255, 0.22)',
    topOpacity: 0.18,
  },
  green: {
    stroke: '#16A34A',
    halo: 'rgba(22, 163, 74, 0.20)',
    topOpacity: 0.16,
  },
  red: {
    stroke: '#DC2626',
    halo: 'rgba(220, 38, 38, 0.20)',
    topOpacity: 0.16,
  },
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function formatNumeric(val: number): string {
  const abs = Math.abs(val);
  if (abs === 0) return '0';
  if (abs >= 1000) {
    return val.toLocaleString('en-US', {
      minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    });
  }
  if (abs >= 10) return val.toFixed(abs % 1 === 0 ? 0 : 1);
  if (abs >= 1) return val.toFixed(2);
  if (abs >= 0.01) return val.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  return val.toFixed(4);
}

function formatAxisTick(val: number, prefix: string, suffix: string): string {
  const abs = Math.abs(val);
  let core: string;
  if (abs >= 1_000_000) core = `${(val / 1_000_000).toFixed(1)}M`;
  else if (abs >= 10_000) core = `${(val / 1_000).toFixed(1)}k`;
  else if (abs >= 100) core = Math.round(val).toString();
  else if (abs >= 1) core = val.toFixed(1).replace(/\.0$/, '');
  else core = val.toFixed(3).replace(/0+$/, '').replace(/\.$/, '') || '0';
  return `${prefix}${core}${suffix}`;
}

/**
 * Converts ordered points into a smooth Catmull-Rom cubic-bezier SVG path.
 * Control points are clamped vertically to the plot bounds to prevent overshoot.
 */
function buildCatmullRomPath(
  points: readonly ChartPoint[],
  minY: number,
  maxY: number,
): string {
  const first = points[0];
  if (!first) return '';
  if (points.length === 1) {
    return `M ${first.x.toFixed(2)} ${first.y.toFixed(2)}`;
  }
  if (points.length === 2) {
    const second = points[1];
    if (!second) return `M ${first.x.toFixed(2)} ${first.y.toFixed(2)}`;
    return `M ${first.x.toFixed(2)} ${first.y.toFixed(2)} L ${second.x.toFixed(2)} ${second.y.toFixed(2)}`;
  }

  let d = `M ${first.x.toFixed(2)} ${first.y.toFixed(2)}`;
  const lastIdx = points.length - 1;

  for (let i = 0; i < lastIdx; i++) {
    const p0 = points[Math.max(0, i - 1)] ?? first;
    const p1 = points[i] ?? first;
    const p2 = points[i + 1] ?? p1;
    const p3 = points[Math.min(lastIdx, i + 2)] ?? p2;

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clamp(p1.y + (p2.y - p0.y) / 6, minY, maxY);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clamp(p2.y - (p3.y - p1.y) / 6, minY, maxY);

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }

  return d;
}

export function SmoothAreaChart({
  data,
  labels,
  height = 180,
  color = 'blue',
  showGrid = false,
  showAxes = false,
  thresholdValue,
  thresholdLabel,
  valuePrefix = '',
  valueSuffix = '',
  animate = true,
  interactive = true,
  className,
}: SmoothAreaChartProps) {
  const rawId = useId();
  const gradId = useMemo(
    () => `livery_chart_${rawId.replace(/[^a-zA-Z0-9_]/g, '')}`,
    [rawId],
  );

  const isSparkline = height <= 48 && !showAxes && !showGrid;
  const fallbackWidth = isSparkline ? 120 : 480;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [measuredWidth, setMeasuredWidth] = useState<number>(fallbackWidth);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [drawn, setDrawn] = useState<boolean>(!animate);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 12) setMeasuredWidth(Math.round(w));
    };
    update();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = entry.contentRect.width;
      if (w > 12) setMeasuredWidth(Math.round(w));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!animate) {
      setDrawn(true);
      return;
    }
    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setDrawn(true);
      return;
    }
    setDrawn(false);
    const frame = window.requestAnimationFrame(() => {
      setDrawn(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [animate, data.length]);

  const safeData = useMemo(
    () => data.filter((n) => typeof n === 'number' && Number.isFinite(n)),
    [data],
  );

  const palette = PALETTE[color];
  const width = Math.max(48, measuredWidth);

  const padLeft = showAxes ? 46 : isSparkline ? 4 : 8;
  const padRight = isSparkline ? 6 : 12;
  const padTop = isSparkline ? 5 : thresholdLabel ? 22 : 12;
  const padBottom = showAxes ? 24 : isSparkline ? 4 : 8;

  const plotW = Math.max(16, width - padLeft - padRight);
  const plotH = Math.max(12, height - padTop - padBottom);
  const plotBottom = padTop + plotH;

  const geometry = useMemo(() => {
    if (safeData.length === 0) {
      const midY = padTop + plotH / 2;
      return {
        points: [] as ChartPoint[],
        linePath: `M ${padLeft} ${midY} L ${padLeft + plotW} ${midY}`,
        areaPath: '',
        minDomain: 0,
        maxDomain: 1,
        yTicks: [] as { y: number; value: number }[],
        thresholdY: null as number | null,
      };
    }

    let rawMin = safeData[0] ?? 0;
    let rawMax = rawMin;
    for (const v of safeData) {
      if (v < rawMin) rawMin = v;
      if (v > rawMax) rawMax = v;
    }

    if (typeof thresholdValue === 'number' && Number.isFinite(thresholdValue)) {
      if (thresholdValue < rawMin) rawMin = thresholdValue;
      if (thresholdValue > rawMax) rawMax = thresholdValue;
    }

    const span = rawMax - rawMin;
    const padSpan = span > 0 ? span * 0.12 : Math.max(1, Math.abs(rawMax) * 0.15);
    const minDomain = rawMin - padSpan;
    const maxDomain = rawMax + padSpan;
    const domainRange = maxDomain - minDomain || 1;

    const toY = (v: number) =>
      padTop + (1 - (v - minDomain) / domainRange) * plotH;

    let points: ChartPoint[];
    if (safeData.length === 1) {
      const only = safeData[0] ?? 0;
      const y = toY(only);
      points = [
        { x: padLeft, y, value: only, index: 0 },
        { x: padLeft + plotW, y, value: only, index: 0 },
      ];
    } else {
      const stepX = plotW / (safeData.length - 1);
      points = safeData.map((value, index) => ({
        x: padLeft + index * stepX,
        y: toY(value),
        value,
        index,
      }));
    }

    const linePath = buildCatmullRomPath(points, padTop, plotBottom);
    const firstPt = points[0];
    const lastPt = points[points.length - 1];
    const areaPath =
      firstPt && lastPt
        ? `${linePath} L ${lastPt.x.toFixed(2)} ${plotBottom.toFixed(2)} L ${firstPt.x.toFixed(2)} ${plotBottom.toFixed(2)} Z`
        : '';

    const tickCount = showGrid || showAxes ? 4 : 0;
    const yTicks: { y: number; value: number }[] = [];
    for (let i = 0; i < tickCount; i++) {
      const ratio = i / (tickCount - 1);
      const val = maxDomain - ratio * domainRange;
      yTicks.push({ y: padTop + ratio * plotH, value: val });
    }

    const thresholdY =
      typeof thresholdValue === 'number' && Number.isFinite(thresholdValue)
        ? clamp(toY(thresholdValue), padTop, plotBottom)
        : null;

    return {
      points,
      linePath,
      areaPath,
      minDomain,
      maxDomain,
      yTicks,
      thresholdY,
    };
  }, [safeData, thresholdValue, padLeft, padTop, plotW, plotH, plotBottom, showGrid, showAxes]);

  const xAxisLabels = useMemo<
    Array<{ x: number; text: string; anchor: 'start' | 'middle' | 'end' }>
  >(() => {
    if (!showAxes || !labels || labels.length === 0 || safeData.length === 0) {
      return [];
    }
    const maxLabels = width < 320 ? 3 : width < 520 ? 4 : 5;
    const count = Math.min(maxLabels, labels.length);
    if (count === 1) {
      return [{ x: padLeft, text: labels[0] ?? '', anchor: 'start' }];
    }
    const out: Array<{ x: number; text: string; anchor: 'start' | 'middle' | 'end' }> = [];
    const lastIdx = labels.length - 1;
    for (let i = 0; i < count; i++) {
      const idx = Math.round((i / (count - 1)) * lastIdx);
      const ratio = lastIdx > 0 ? idx / lastIdx : 0;
      const anchor: 'start' | 'middle' | 'end' =
        i === 0 ? 'start' : i === count - 1 ? 'end' : 'middle';
      out.push({
        x: padLeft + ratio * plotW,
        text: labels[idx] ?? '',
        anchor,
      });
    }
    return out;
  }, [showAxes, labels, safeData.length, width, padLeft, plotW]);

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (!interactive || safeData.length === 0) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const relX = clamp(e.clientX - rect.left - padLeft, 0, plotW);
      if (safeData.length === 1) {
        setHoverIdx(0);
        return;
      }
      const nearest = Math.round((relX / plotW) * (safeData.length - 1));
      setHoverIdx(clamp(nearest, 0, safeData.length - 1));
    },
    [interactive, safeData.length, padLeft, plotW],
  );

  const handlePointerLeave = useCallback(() => {
    setHoverIdx(null);
  }, []);

  const terminalPoint = geometry.points[geometry.points.length - 1] ?? null;
  const activePoint =
    hoverIdx !== null
      ? geometry.points[Math.min(hoverIdx, geometry.points.length - 1)] ?? null
      : null;

  const activeLabel =
    activePoint && labels ? labels[activePoint.index] : undefined;

  const strokeWidth = isSparkline ? 1.75 : 2;
  const dotRadius = isSparkline ? 2.6 : 3.5;

  const tooltipLeftPct = activePoint
    ? clamp((activePoint.x / width) * 100, 10, 90)
    : 50;
  const tooltipAlign =
    activePoint && activePoint.x > width * 0.76
      ? 'translate(-100%, -100%)'
      : activePoint && activePoint.x < width * 0.24
        ? 'translate(0%, -100%)'
        : 'translate(-50%, -100%)';

  const outerClass = className ? `relative w-full select-none ${className}` : 'relative w-full select-none';

  return (
    <div
      ref={containerRef}
      className={outerClass}
      style={{ height }}
    >
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label={
          terminalPoint
            ? `Performance trend ending at ${valuePrefix}${formatNumeric(terminalPoint.value)}${valueSuffix}`
            : 'Performance trend chart'
        }
        className={interactive && safeData.length > 0 ? 'block h-full w-full cursor-crosshair overflow-visible' : 'block h-full w-full overflow-visible'}
        onPointerMove={interactive ? handlePointerMove : undefined}
        onPointerDown={interactive ? handlePointerMove : undefined}
        onPointerLeave={interactive ? handlePointerLeave : undefined}
      >
        <defs>
          <linearGradient
            id={gradId}
            x1="0"
            y1={padTop}
            x2="0"
            y2={plotBottom}
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor={palette.stroke} stopOpacity={palette.topOpacity} />
            <stop offset="100%" stopColor={palette.stroke} stopOpacity="0" />
          </linearGradient>
        </defs>

        {showGrid
          ? geometry.yTicks.map((tick, idx) => (
              <line
                key={idx}
                x1={padLeft}
                y1={tick.y}
                x2={padLeft + plotW}
                y2={tick.y}
                stroke="currentColor"
                strokeOpacity="0.09"
                strokeWidth="1"
              />
            ))
          : null}

        {showAxes
          ? geometry.yTicks.map((tick, idx) => (
              <text
                key={idx}
                x={padLeft - 8}
                y={tick.y + 3.5}
                textAnchor="end"
                fill="currentColor"
                fillOpacity="0.48"
                fontSize="10.5"
                className="font-mono"
              >
                {formatAxisTick(tick.value, valuePrefix, valueSuffix)}
              </text>
            ))
          : null}

        {xAxisLabels.map((lbl, idx) => (
          <text
            key={idx}
            x={lbl.x}
            y={height - 5}
            textAnchor={lbl.anchor}
            fill="currentColor"
            fillOpacity="0.48"
            fontSize="10.5"
            className="font-mono"
          >
            {lbl.text}
          </text>
        ))}

        {geometry.thresholdY !== null ? (
          <g>
            <line
              x1={padLeft}
              y1={geometry.thresholdY}
              x2={padLeft + plotW}
              y2={geometry.thresholdY}
              stroke="#DC2626"
              strokeOpacity="0.6"
              strokeWidth="1.25"
              strokeDasharray="4 4"
            />
            {thresholdLabel ? (
              <text
                x={padLeft + plotW}
                y={Math.max(11, geometry.thresholdY - 6)}
                textAnchor="end"
                fill="#DC2626"
                fontSize="10.5"
                fontWeight="600"
                className="font-mono"
              >
                {thresholdLabel}
              </text>
            ) : null}
          </g>
        ) : null}

        {geometry.areaPath ? (
          <path
            d={geometry.areaPath}
            fill={`url(#${gradId})`}
            style={{
              opacity: drawn ? 1 : 0,
              transition: animate
                ? 'opacity 480ms cubic-bezier(0.32, 0.72, 0, 1) 120ms'
                : 'none',
            }}
          />
        ) : null}

        <path
          d={geometry.linePath}
          stroke={safeData.length > 0 ? palette.stroke : 'currentColor'}
          strokeOpacity={safeData.length > 0 ? 1 : 0.16}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
          strokeDasharray={animate ? '1' : undefined}
          strokeDashoffset={animate ? (drawn ? 0 : 1) : undefined}
          style={{
            transition: animate
              ? 'stroke-dashoffset 720ms cubic-bezier(0.32, 0.72, 0, 1)'
              : 'none',
          }}
        />

        {activePoint ? (
          <g>
            <line
              x1={activePoint.x}
              y1={padTop}
              x2={activePoint.x}
              y2={plotBottom}
              stroke="currentColor"
              strokeOpacity="0.18"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            <circle cx={activePoint.x} cy={activePoint.y} r={dotRadius + 4.5} fill={palette.halo} />
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r={dotRadius + 0.5}
              fill={palette.stroke}
              stroke="#FFFFFF"
              strokeWidth="1.75"
            />
          </g>
        ) : terminalPoint && safeData.length > 0 ? (
          <g
            style={{
              opacity: drawn ? 1 : 0,
              transition: animate
                ? 'opacity 280ms cubic-bezier(0.32, 0.72, 0, 1) 460ms'
                : 'none',
            }}
          >
            {!isSparkline ? (
              <circle
                cx={terminalPoint.x}
                cy={terminalPoint.y}
                r={dotRadius + 3.5}
                fill={palette.halo}
              />
            ) : null}
            <circle
              cx={terminalPoint.x}
              cy={terminalPoint.y}
              r={dotRadius}
              fill={palette.stroke}
            />
          </g>
        ) : null}
      </svg>

      {interactive && activePoint && (!isSparkline || Boolean(activeLabel)) ? (
        <div
          className="pointer-events-none absolute z-20 rounded-lg border border-white/10 bg-[#0A0B0D] px-2.5 py-1 text-[11px] font-medium text-white shadow-lg whitespace-nowrap"
          style={{
            left: `${tooltipLeftPct}%`,
            top: Math.max(30, activePoint.y - 10),
            transform: tooltipAlign,
          }}
        >
          <span className="font-mono tabular-nums font-semibold">
            {valuePrefix}
            {formatNumeric(activePoint.value)}
            {valueSuffix}
          </span>
          {activeLabel ? (
            <span className="ml-1.5 text-white/65">{activeLabel}</span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
