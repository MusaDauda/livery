'use client';

import { useId, useMemo } from 'react';
import {
  LIVERY_MARK_PATHS,
  SOLAR_ICON_BODIES,
  UUI_ICON_BODIES,
  WEB3_BRAND_SVGS,
  type IconSlug,
  type Web3BrandName,
} from './icons-data';

export type { IconSlug, Web3BrandName };

function joinClass(base: string, extra?: string): string {
  return extra ? `${base} ${extra}` : base;
}

/**
 * Rewrites internal SVG id definitions and url(#...) / href="#..." references
 * with a per-instance prefix so multiple icons on the same page never collide.
 */
function scopeSvgIds(svgInner: string, prefix: string): string {
  const idMatches = svgInner.matchAll(/\bid=(["'])([^"']+)\1/g);
  const declared = new Set<string>();
  for (const match of idMatches) {
    const idVal = match[2];
    if (idVal) declared.add(idVal);
  }
  if (declared.size === 0) return svgInner;

  let scoped = svgInner.replace(
    /\bid=(["'])([^"']+)\1/g,
    (full, quote: string, idVal: string) =>
      declared.has(idVal) ? `id=${quote}${prefix}_${idVal}${quote}` : full,
  );

  scoped = scoped.replace(
    /url\(\s*(["']?)#([^)"'\s]+)\1\s*\)/g,
    (full, quote: string, idVal: string) =>
      declared.has(idVal) ? `url(${quote}#${prefix}_${idVal}${quote})` : full,
  );

  scoped = scoped.replace(
    /((?:xlink:)?href)=(["'])#([^"']+)\2/g,
    (full, attr: string, quote: string, idVal: string) =>
      declared.has(idVal) ? `${attr}=${quote}#${prefix}_${idVal}${quote}` : full,
  );

  return scoped;
}

export interface UuiIconProps {
  name: IconSlug;
  size?: number;
  className?: string;
}

export function UuiIcon({ name, size = 16, className }: UuiIconProps) {
  const body = UUI_ICON_BODIES[name];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
      className={joinClass('inline-block shrink-0', className)}
      dangerouslySetInnerHTML={{ __html: body }}
    />
  );
}

export interface SolarIconProps {
  name: IconSlug;
  size?: number;
  className?: string;
}

export function SolarIcon({ name, size = 22, className }: SolarIconProps) {
  const body = SOLAR_ICON_BODIES[name];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
      className={joinClass('inline-block shrink-0', className)}
      dangerouslySetInnerHTML={{ __html: body }}
    />
  );
}

export interface Web3IconProps {
  name: Web3BrandName;
  size?: number;
  className?: string;
}

export function Web3Icon({ name, size = 20, className }: Web3IconProps) {
  const rawId = useId();
  const entry = WEB3_BRAND_SVGS[name];

  const scopedInner = useMemo(() => {
    const safePrefix = `w3_${rawId.replace(/[^a-zA-Z0-9_]/g, '')}`;
    return scopeSvgIds(entry.inner, safePrefix);
  }, [entry.inner, rawId]);

  return (
    <svg
      width={size}
      height={size}
      viewBox={entry.viewBox}
      fill={entry.fill}
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
      className={joinClass('inline-block shrink-0', className)}
      dangerouslySetInnerHTML={{ __html: scopedInner }}
    />
  );
}

export interface LiveryLogoProps {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}

export function LiveryLogo({
  size = 28,
  showWordmark = true,
  className,
}: LiveryLogoProps) {
  const wordmarkSize = Math.max(13, Math.round(size * 0.78));
  const gap = Math.max(6, Math.round(size * 0.34));

  return (
    <span
      className={joinClass('inline-flex items-center select-none', className)}
      style={{ gap }}
      aria-label="Livery"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 256 256"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        focusable="false"
        className="shrink-0"
      >
        <path d={LIVERY_MARK_PATHS.container} fill="var(--logo-mark-bg, #0A0B0D)" />
        <path d={LIVERY_MARK_PATHS.letterL} fill="#FFFFFF" />
        <path d={LIVERY_MARK_PATHS.dot} fill="var(--logo-dot, #0052FF)" />
      </svg>
      {showWordmark ? (
        <span
          aria-hidden="true"
          className="font-sans font-bold leading-none"
          style={{
            fontSize: wordmarkSize,
            letterSpacing: '-0.035em',
            lineHeight: 1.05,
          }}
        >
          <span>L</span>
          <span className="relative inline-block">
            {'\u0131'}
            <span
              style={{
                position: 'absolute',
                left: '50%',
                top: '0.115em',
                width: '0.155em',
                height: '0.155em',
                transform: 'translateX(-50%)',
                borderRadius: '9999px',
                backgroundColor: '#0052FF',
              }}
            />
          </span>
          <span>very</span>
        </span>
      ) : null}
    </span>
  );
}
