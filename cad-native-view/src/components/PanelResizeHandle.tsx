import {
  useEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type KeyboardEvent,
} from 'react';
import { useTranslation } from '../i18n';

export function PanelResizeHandle({
  side,
  width,
  min,
  max,
  label,
  onChange,
  onReset,
}: {
  side: 'left' | 'right';
  width: number;
  min: number;
  max: number;
  label: string;
  onChange: (width: number) => void;
  onReset: () => void;
}) {
  const { t } = useTranslation();
  const cleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => cleanup.current?.(), []);
  const clamp = (value: number) => Math.max(min, Math.min(max, Math.round(value)));

  function pointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    cleanup.current?.();
    const handle = event.currentTarget,
      pointerId = event.pointerId;
    handle.setPointerCapture?.(pointerId);
    const startX = event.clientX;
    const startWidth = width;
    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      const delta = side === 'left' ? moveEvent.clientX - startX : startX - moveEvent.clientX;
      onChange(clamp(startWidth + delta));
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      handle.removeEventListener('lostpointercapture', end);
      cleanup.current = null;
      if (handle.hasPointerCapture?.(pointerId)) handle.releasePointerCapture(pointerId);
    };
    cleanup.current = end;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end, { once: true });
    window.addEventListener('pointercancel', end, { once: true });
    handle.addEventListener('lostpointercapture', end, { once: true });
  }

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Home') {
      onReset();
      return;
    }
    if (event.key === 'End') {
      onChange(max);
      return;
    }
    const increase = side === 'left' ? event.key === 'ArrowRight' : event.key === 'ArrowLeft';
    const step = event.shiftKey ? 40 : 12;
    onChange(clamp(width + (increase ? step : -step)));
  }

  return (
    <div
      className={`panel-resize-handle panel-resize-${side}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={t('panel.resize', { panel: label })}
      aria-valuenow={Math.round(width)}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      title={t('panel.resize', { panel: label })}
      onPointerDown={pointerDown}
      onKeyDown={keyDown}
      onDoubleClick={onReset}
    />
  );
}
