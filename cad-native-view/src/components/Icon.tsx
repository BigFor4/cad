import { PaintBucket } from 'lucide-react';
import type { CSSProperties } from 'react';

const paths = {
  save: 'M4 3h14l3 3v15H3V3h1m3 0v6h10V3M7 21v-9h10v9',
  paint: 'm5 3 13 11-7 7L1 12l7-7m-4 9h14m2 0s3 4 3 6a3 3 0 0 1-6 0c0-2 3-6 3-6',
  logo: 'M3 20 12 3l9 17H3m5-5h8',
  open: 'M3 7h6l2 2h10l-3 10H3V5h6l2 2h7v2',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5',
  download: 'M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4',
  layers: 'm12 3 10 6-10 6L2 9l10-6M2 13l10 6 10-6M2 17l10 6 10-6',
  properties: 'M4 4h16v16H4V4m5 0v16m4-11h4m-4 6h4',
  search: 'm20 20-5-5m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12m13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  eyeOff:
    'm3 3 18 18M9 5c1-.4 2-.5 3-.5 6 0 10 7.5 10 7.5a20 20 0 0 1-4 4M6 6a20 20 0 0 0-4 6s4 7 10 7c2 0 3-.5 4-1',
  undo: 'm8 4-5 5 5 5M3 9h11a6 6 0 0 1 0 12',
  redo: 'm16 4 5 5-5 5m5-5H10a6 6 0 0 0 0 12',
  fit: 'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M8 8h8v8H8V8',
  cursor: 'm5 3 14 9-7 1-3 7L5 3',
  line: 'M4 20 20 4M2 18h4v4H2v-4M18 2h4v4h-4V2',
  polyline: 'm3 18 5-12 7 9 6-11',
  rectangle: 'M3 5h18v14H3V5',
  circle: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  arc: 'M3 19a11 11 0 0 1 18 0M3 17v4h4m10 0h4v-4',
  text: 'M4 5h16M12 5v15m-4 0h8',
  move: 'M12 2v20M2 12h20M8 6l4-4 4 4M8 18l4 4 4-4M6 8l-4 4 4 4m12-8 4 4-4 4',
  rotate: 'M20 9a8 8 0 1 0 0 7m0-12v5h-5',
  copy: 'M8 8h13v13H8V8M4 16H2V2h14v2',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  chevron: 'm9 5 7 7-7 7',
  close: 'm6 6 12 12M6 18 18 6',
  check: 'm4 12 5 5L20 6',
  file: 'M5 2h9l5 5v15H5V2m9 0v6h5M9 13h6m-6 4h6',
  terminal: 'm4 6 6 6-6 6m9 0h7',
  info: 'M12 11v6m0-10v.1M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  grid: 'M3 3h18v18H3V3m6 0v18m6-18v18M3 9h18M3 15h18',
  compass: 'm16 8-3 5-5 3 3-5 5-3m6 4a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  warning: 'm12 3 10 18H2L12 3m0 6v5m0 3v.1',
} as const;

export type IconName = keyof typeof paths;

export function Icon({
  name,
  size = 18,
  className,
  style,
}: {
  name: IconName;
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  if (name === 'paint')
    return (
      <PaintBucket
        size={size}
        strokeWidth={1.7}
        className={className}
        style={style}
        aria-hidden="true"
      />
    );
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      style={style}
    >
      <path d={paths[name]} />
    </svg>
  );
}
