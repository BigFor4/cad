import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { RgbaColorPicker } from 'react-colorful';
import { colorWithAlpha } from '../lib/color';
import './ColorPicker.scss';

export function ColorPicker({
  value,
  alpha = 1,
  label,
  disabled,
  onChange,
}: {
  value: string;
  alpha?: number;
  label: string;
  disabled?: boolean;
  onChange: (color: string, alpha: number) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value.slice(0, 7));
  const safeAlpha = Number.isFinite(alpha) ? Math.max(0, Math.min(1, alpha)) : 1;
  const [opacity, setOpacity] = useState(safeAlpha);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (
        !panel.current?.contains(event.target as Node) &&
        !trigger.current?.contains(event.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  const hex = /^#[\da-f]{6}$/i.test(draft) ? draft : '#ffffff';
  const rgb = {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
    a: opacity,
  };
  return (
    <span className="cad-color-picker">
      <button
        ref={trigger}
        type="button"
        className="cad-color-trigger"
        aria-label={label}
        aria-expanded={open}
        disabled={disabled}
        onClick={() => {
          const rect = trigger.current!.getBoundingClientRect();
          setDraft(value.slice(0, 7));
          setOpacity(safeAlpha);
          setPosition({
            left: Math.max(8, Math.min(rect.left, window.innerWidth - 272)),
            top: Math.max(8, Math.min(rect.bottom + 8, window.innerHeight - 372)),
          });
          setOpen(!open);
        }}
      >
        <span style={{ background: colorWithAlpha(value, alpha) }} />
        <span className="cad-color-chevron">⌄</span>
      </button>
      {open &&
        createPortal(
          <div
            ref={panel}
            className="cad-color-popover"
            role="dialog"
            aria-label={label + ' picker'}
            style={position}
            onPointerDown={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === 'Escape') setOpen(false);
            }}
          >
            <div className="cad-color-title">
              {label}
              <span>{Math.round(opacity * 100)}%</span>
            </div>
            <RgbaColorPicker
              color={rgb}
              onChange={(next) => {
                setDraft(
                  '#' +
                    [next.r, next.g, next.b].map((v) => v.toString(16).padStart(2, '0')).join(''),
                );
                setOpacity(next.a);
              }}
            />
            <div className="cad-color-values">
              <label>
                HEX
                <input
                  aria-label={label + ' hex'}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
              </label>
              <label>
                Alpha %
                <input
                  aria-label={label + ' alpha'}
                  type="number"
                  min="0"
                  max="100"
                  value={Math.round(opacity * 100)}
                  onChange={(e) =>
                    setOpacity(Math.max(0, Math.min(100, Number(e.target.value))) / 100)
                  }
                />
              </label>
            </div>
            <div className="cad-color-presets">
              {[
                '#ffffff',
                '#a8e58c',
                '#ff8a32',
                '#ef5275',
                '#32bfc4',
                '#528ef0',
                '#ad7be9',
                '#222b35',
              ].map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={'Color ' + color}
                  style={{ background: color }}
                  onClick={() => setDraft(color)}
                />
              ))}
            </div>
            <button
              type="button"
              className="cad-color-apply"
              disabled={!/^#[\da-f]{6}$/i.test(draft)}
              onClick={() => {
                onChange(draft, opacity);
                setOpen(false);
              }}
            >
              Apply color
            </button>
          </div>,
          document.body,
        )}
    </span>
  );
}
