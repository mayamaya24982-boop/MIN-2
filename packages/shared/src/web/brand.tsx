import { useId } from 'react';

/** Original Thamburaan artwork: crown mark and a blocky night-castle scene. */
export function CrownLogo({ size = 40, glow = true }: { size?: number; glow?: boolean }) {
  // Ids must be unique: a gradient inside a hidden SVG cannot be referenced by another one.
  const gold = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" style={glow ? { filter: 'drop-shadow(0 0 10px rgba(168,85,247,.55))' } : undefined}>
      <defs>
        <linearGradient id={gold} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fde68a" />
          <stop offset=".55" stopColor="#f59e0b" />
          <stop offset="1" stopColor="#b45309" />
        </linearGradient>
      </defs>
      <path d="M8 46 4 16l15 12L32 8l13 20 15-12-4 30Z" fill={`url(#${gold})`} />
      <path d="M8 50h48v7H8z" fill={`url(#${gold})`} />
      <circle cx="4" cy="15" r="3.5" fill="#fde68a" />
      <circle cx="32" cy="8" r="3.8" fill="#fde68a" />
      <circle cx="60" cy="15" r="3.5" fill="#fde68a" />
      <path d="M32 30 38 38 32 46 26 38Z" fill="#7c3aed" />
    </svg>
  );
}

export function Wordmark({ brand = 'THAMBURAAN', sub = 'SMP', size = 40 }: { brand?: string; sub?: string; size?: number }) {
  return (
    <div className="wordmark">
      <CrownLogo size={size} />
      <span className="wordmark-name">{brand}</span>
      {sub && <span className="wordmark-sub">{sub}</span>}
    </div>
  );
}

/** Blocky castle under a purple night sky. `span` is the scene width in units (height is 100). */
export function CastleArt({ className, span = 320 }: { className?: string; span?: number }) {
  const sky = useId();
  const tile: [number, number, number, number][] = [[18, 52, 22, 48], [52, 66, 40, 34], [92, 38, 26, 62], [132, 60, 36, 40], [182, 46, 24, 54], [214, 70, 40, 30], [262, 56, 22, 44]];
  const towers = Array.from({ length: Math.ceil(span / 280) }, (_, n) => tile.map(([x, y, w, h]) => [x + n * 280, n % 2 ? y + 6 : y, w, h - (n % 2 ? 6 : 0)] as const)).flat().filter(([x]) => x < span - 20);
  const stars = Array.from({ length: Math.round(span / 30) }, (_, i) => [(i * 137) % span, 5 + ((i * 53) % 36)] as const);
  return (
    <svg className={className} viewBox={`0 0 ${span} 100`} preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1b1035" />
          <stop offset="1" stopColor="#4c1d95" />
        </linearGradient>
      </defs>
      <rect width={span} height="100" fill={`url(#${sky})`} />
      {stars.map(([x, y], i) => <rect key={i} x={x} y={y} width="2" height="2" fill="#f5f3ff" opacity=".8" />)}
      <rect x={span - 38} y="14" width="18" height="18" fill="#fef3c7" />
      {towers.map(([x, y, w, h]) => (
        <g key={x} fill="#0f0a1f">
          <rect x={x} y={y} width={w} height={h} />
          {Array.from({ length: Math.floor(w / 8) }, (_, i) => <rect key={i} x={x + i * 8} y={y - 5} width="4" height="5" />)}
          <rect x={x + w / 2 - 2} y={y + 8} width="4" height="7" fill="#fbbf24" opacity=".9" />
        </g>
      ))}
      <rect y="92" width={span} height="8" fill="#0b0716" />
    </svg>
  );
}
