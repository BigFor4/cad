export function colorWithAlpha(color: string, alpha: number) {
  return (
    color.slice(0, 7) +
    Math.round(Math.min(1, Math.max(0, Number.isFinite(alpha) ? alpha : 1)) * 255)
      .toString(16)
      .padStart(2, '0')
  );
}
