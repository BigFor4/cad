import { useMemo } from 'react';
import { qrModules, qrPath } from '../../lib/qrCode';

// Black on white with a quiet zone, whatever the page theme: phone cameras need the contrast.
export function QrCode({
  value,
  label,
  size = 184,
}: {
  value: string;
  label: string;
  size?: number;
}) {
  const { path, size: count } = useMemo(() => qrPath(qrModules(value)), [value]);
  return (
    <svg
      className="qr-code"
      role="img"
      aria-label={label}
      viewBox={`0 0 ${count} ${count}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
    >
      <rect width={count} height={count} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
