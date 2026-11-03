import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '../i18n';
import type { ThreeEditorHandle } from '../types/editor';

const drawTools = [
  ['ESC', 'Select', 'cursor'],
  ['LINE', 'Line', 'line-segment'],
  ['PLINE', 'Polyline', 'chart-line'],
  ['ARC', 'Arc', 'bezier-curve'],
  ['CIRCLE', 'Circle', 'circle'],
  ['RECTANGLE', 'Box', 'rectangle'],
  ['POLYGON', 'Polygon', 'polygon'],
  ['ELLIPSE', 'Ellipse', 'circle'],
  ['SPLINE', 'Spline', 'wave-sine'],
  ['ARROW', 'Arrow', 'arrow-up-right'],
  ['LEADER', 'Leader', 'arrow-bend-up-right'],
  ['REVCLOUD', 'Revision cloud', 'cloud'],
  ['PENCIL', 'Pencil', 'pencil'],
  ['TEXT', 'Text', 'text-t'],
] as const;

const planSymbols = [
  ['WALL', 'Wall', 'wall'],
  ['WINDOW', 'Window', 'frame-corners'],
  ['DOOR', 'Door swing', 'door-open'],
  ['DIM', 'Dimension', 'ruler'],
  ['BED', 'Bed', 'bed'],
  ['SOFA', 'Sofa', 'couch'],
  ['TABLE', 'Table', 'table'],
  ['STAIRS', 'Stairs', 'stairs'],
  ['TOILET', 'Toilet', 'toilet'],
  ['SINK', 'Sink', 'drop'],
  ['BATHTUB', 'Bathtub', 'bathtub'],
] as const;

const arcMethods = [
  { value: '3p', label: '3 points', points: [[4, 23], [16, 8], [28, 23]] },
  { value: 'sce', label: 'Start, center, end', points: [[4, 23], [16, 18], [28, 23]] },
  { value: 'sca', label: 'Start, center, angle', points: [[4, 23], [16, 18]] },
  { value: 'scl', label: 'Start, center, length', points: [[4, 23], [16, 18]] },
  { value: 'sea', label: 'Start, end, angle', points: [[4, 23], [28, 23]] },
  { value: 'sed', label: 'Start, end, direction', points: [[4, 23], [28, 23], [9, 14]] },
  { value: 'ser', label: 'Start, end, radius', points: [[4, 23], [28, 23], [16, 8]] },
  { value: 'cse', label: 'Center, start, end', points: [[16, 18], [4, 23], [28, 23]] },
  { value: 'csa', label: 'Center, start, angle', points: [[16, 18], [4, 23]] },
  { value: 'csl', label: 'Center, start, length', points: [[16, 18], [4, 23]] },
] as const;

interface DrawingToolsMenuProps {
  editor: ThreeEditorHandle | null;
  activeCommand?: string;
  disabled: boolean;
  onCommand: (command: string) => void;
}

export function DrawingToolsMenu({ editor, disabled, onCommand, activeCommand = 'SELECT' }: DrawingToolsMenuProps) {
  const {t}=useTranslation();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [submenu, setSubmenu] = useState<'arc' | 'symbols' | null>(null);
  const [rootPosition, setRootPosition] = useState({ left: 8, top: 8 });
  const [submenuPosition, setSubmenuPosition] = useState({ left: 8, top: 8 });

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Node &&
        !menu.current?.contains(target) &&
        !trigger.current?.contains(target)
      ) {
        setOpen(false);
        setSubmenu(null);
      }
    };
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setSubmenu(null);
      }
    };
    const closeOnResize = () => setOpen(false);
    window.addEventListener('pointerdown', closeOutside);
    window.addEventListener('keydown', dismiss);
    window.addEventListener('resize', closeOnResize);
    return () => {
      window.removeEventListener('pointerdown', closeOutside);
      window.removeEventListener('keydown', dismiss);
      window.removeEventListener('resize', closeOnResize);
    };
  }, [open]);

  function toggleMenu() {
    if (open) {
      setOpen(false);
      setSubmenu(null);
      return;
    }
    const rect = trigger.current?.getBoundingClientRect();
    if (!rect) return;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - 246));
    const top =
      rect.bottom + 6 + 430 > window.innerHeight ? Math.max(8, rect.top - 436) : rect.bottom + 6;
    setRootPosition({ left, top });
    setOpen(true);
  }

  function openSubmenu(value: 'arc' | 'symbols') {
    if (submenu === value) return;
    const rootWidth = 238;
    const submenuWidth = 248;
    const left =
      rootPosition.left + rootWidth + submenuWidth <= window.innerWidth - 8
        ? rootPosition.left + rootWidth
        : Math.max(8, rootPosition.left - submenuWidth);
    setSubmenuPosition({ left, top: rootPosition.top });
    setSubmenu(value);
  }

  function chooseCommand(command: string) {
    setOpen(false);
    setSubmenu(null);
    onCommand(command);
  }

  function chooseArcMethod(method: string) {
    editor?.setSettings({ arcMethod: method });
    chooseCommand('ARC');
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={`tool-button draw-tools-trigger ${open || drawTools.some(([command]) => command === activeCommand) ? 'active' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        title="Drawing tools"
        onClick={toggleMenu}
      >
        <i className="ph ph-shapes drawing-tool-icon" aria-hidden="true" />
        <span>Draw</span>
        <i className="ph ph-caret-down drawing-tool-icon" aria-hidden="true" />
      </button>
      {open &&
        createPortal(
          <div ref={menu} className="drawing-tools-popup" style={rootPosition}>
            <nav className="drawing-tools-list" role="menu" aria-label="Drawing tools">
              {drawTools.map(([command, label, icon]) =>
                command === 'ARC' ? (
                  <button
                    key={command}
                    type="button"
                    role="menuitem"
                    className={submenu === 'arc' || activeCommand === 'ARC' ? 'active' : ''}
                    aria-current={activeCommand === 'ARC' ? 'true' : undefined}
                    aria-haspopup="menu"
                    aria-expanded={submenu === 'arc'}
                    onMouseEnter={() => openSubmenu('arc')}
                    onClick={() => openSubmenu('arc')}
                  >
                    <i className={`ph ph-${icon} drawing-tool-icon`} aria-hidden="true" />
                    <span>{label}</span>
                    <i className="ph ph-caret-right drawing-tool-icon menu-chevron" aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    key={command}
                    type="button"
                    role="menuitem"
                    className={activeCommand === (command === 'ESC' ? 'SELECT' : command) ? 'active' : ''}
                    aria-current={activeCommand === (command === 'ESC' ? 'SELECT' : command) ? 'true' : undefined}
                    onMouseEnter={() => setSubmenu(null)}
                    onClick={() => chooseCommand(command)}
                  >
                    <i className={`ph ph-${icon} drawing-tool-icon`} aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                ),
              )}
              <button
                type="button"
                role="menuitem"
                className={submenu === 'symbols' || planSymbols.some(([command]) => command === activeCommand) ? 'active' : ''}
                aria-haspopup="menu"
                aria-expanded={submenu === 'symbols'}
                onMouseEnter={() => openSubmenu('symbols')}
                onClick={() => openSubmenu('symbols')}
              >
                <i className="ph ph-shapes drawing-tool-icon" aria-hidden="true" />
                <span>Plan symbols</span>
                <i className="ph ph-caret-right drawing-tool-icon menu-chevron" aria-hidden="true" />
              </button>
              <button
                type="button"
                role="menuitem"
                onMouseEnter={() => setSubmenu(null)}
                onClick={() => chooseCommand('DIST')}
                className={activeCommand === 'DIST' ? 'active' : ''}
                aria-current={activeCommand === 'DIST' ? 'true' : undefined}
              >
                <i className="ph ph-ruler drawing-tool-icon" aria-hidden="true" />
                <span>{t('menu.distance')}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onMouseEnter={() => setSubmenu(null)}
                onClick={() => chooseCommand('AREA')}
                className={activeCommand === 'AREA' ? 'active' : ''}
                aria-current={activeCommand === 'AREA' ? 'true' : undefined}
              >
                <i className="ph ph-selection drawing-tool-icon" aria-hidden="true" />
                <span>{t('menu.area')}</span>
              </button>
            </nav>
            {submenu && (
              <nav
                className="drawing-tools-submenu"
                role="menu"
                aria-label={submenu === 'arc' ? 'Arc construction methods' : 'Plan symbols'}
                style={submenuPosition}
              >
                {submenu === 'arc' ? (
                  <>
                    {arcMethods.map(({ value, label, points }) => (
                      <button
                        key={value}
                        type="button"
                        role="menuitem"
                        onClick={() => chooseArcMethod(value)}
                      >
                        <svg className="arc-method-icon" viewBox="0 0 32 28" aria-hidden="true">
                          <path d="M4 23 Q16 2 28 23" />
                          {points.map(([x, y], index) => (
                            <circle key={index} cx={x} cy={y} r="2.2" />
                          ))}
                        </svg>
                        {label}
                      </button>
                    ))}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        editor?.action('ARC_CONTINUE');
                        setOpen(false);
                        setSubmenu(null);
                      }}
                    >
                      <svg className="arc-method-icon" viewBox="0 0 32 28" aria-hidden="true">
                        <path d="M5 22 C5 8 26 8 26 20" />
                        <path d="m21 17 5 3 2-6" />
                      </svg>
                      Continue
                    </button>
                  </>
                ) : (
                  planSymbols.map(([command, label, icon]) => (
                    <button
                      key={command}
                      type="button"
                      role="menuitem"
                      onClick={() => chooseCommand(command)}
                      className={activeCommand === command ? 'active' : ''}
                      aria-current={activeCommand === command ? 'true' : undefined}
                    >
                      <i className={`ph ph-${icon} drawing-tool-icon`} aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  ))
                )}
              </nav>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
