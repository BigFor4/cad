import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '../i18n';
import type { ThreeEditorHandle } from '../types/editor';

const drawTools = [
  ['ESC', 'drawTool.select', 'cursor'],
  ['LINE', 'drawTool.line', 'line-segment'],
  ['PLINE', 'drawTool.polyline', 'chart-line'],
  ['ARC', 'drawTool.arc', 'bezier-curve'],
  ['CIRCLE', 'drawTool.circle', 'circle'],
  ['RECTANGLE', 'drawTool.box', 'rectangle'],
  ['POLYGON', 'drawTool.polygon', 'polygon'],
  ['NGON', 'commandGuide.NGON.name', 'hexagon'],
  ['ELLIPSE', 'drawTool.ellipse', 'circle'],
  ['SPLINE', 'drawTool.spline', 'wave-sine'],
  ['ARROW', 'drawTool.arrow', 'arrow-up-right'],
  ['LEADER', 'drawTool.leader', 'arrow-bend-up-right'],
  ['REVCLOUD', 'drawTool.revisionCloud', 'cloud'],
  ['PENCIL', 'drawTool.pencil', 'pencil'],
  ['TEXT', 'drawTool.text', 'text-t'],
] as const;

const planSymbols = [
  ['WALL', 'drawTool.wall', 'wall'],
  ['WINDOW', 'drawTool.window', 'frame-corners'],
  ['DOOR', 'drawTool.door', 'door-open'],
  ['DIM', 'drawTool.dimension', 'ruler'],
  ['BED', 'drawTool.bed', 'bed'],
  ['SOFA', 'drawTool.sofa', 'couch'],
  ['TABLE', 'drawTool.table', 'table'],
  ['STAIRS', 'drawTool.stairs', 'stairs'],
  ['TOILET', 'drawTool.toilet', 'toilet'],
  ['SINK', 'drawTool.sink', 'drop'],
  ['BATHTUB', 'drawTool.bathtub', 'bathtub'],
] as const;

// Pick-based and selection-based modify / inquiry commands (DrawingModifyTools.mjs).
const modifyTools = [
  ['EXTEND', 'arrow-line-right'],
  ['FILLET', 'bezier-curve'],
  ['CHAMFER', 'corners-in'],
  ['BREAK', 'scissors'],
  ['BREAKATPOINT', 'split-horizontal'],
  ['JOIN', 'link'],
  ['LENGTHEN', 'arrows-horizontal'],
  ['ARRAYRECT', 'grid-four'],
  ['ARRAYPOLAR', 'circles-three'],
  ['DIVIDE', 'dots-three'],
  ['ANGLE', 'angle'],
  ['ID', 'crosshair'],
] as const;

const arcMethods = [
  { value: '3p', label: 'arcMethod.3p', points: [[4, 23], [16, 8], [28, 23]] },
  { value: 'sce', label: 'arcMethod.sce', points: [[4, 23], [16, 18], [28, 23]] },
  { value: 'sca', label: 'arcMethod.sca', points: [[4, 23], [16, 18]] },
  { value: 'scl', label: 'arcMethod.scl', points: [[4, 23], [16, 18]] },
  { value: 'sea', label: 'arcMethod.sea', points: [[4, 23], [28, 23]] },
  { value: 'sed', label: 'arcMethod.sed', points: [[4, 23], [28, 23], [9, 14]] },
  { value: 'ser', label: 'arcMethod.ser', points: [[4, 23], [28, 23], [16, 8]] },
  { value: 'cse', label: 'arcMethod.cse', points: [[16, 18], [4, 23], [28, 23]] },
  { value: 'csa', label: 'arcMethod.csa', points: [[16, 18], [4, 23]] },
  { value: 'csl', label: 'arcMethod.csl', points: [[16, 18], [4, 23]] },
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
  const [submenu, setSubmenu] = useState<'arc' | 'symbols' | 'modify' | null>(null);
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

  function openSubmenu(value: 'arc' | 'symbols' | 'modify') {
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
        title={t('drawMenu.title')}
        onClick={toggleMenu}
      >
        <i className="ph ph-shapes drawing-tool-icon" aria-hidden="true" />
        <span>{t('drawMenu.draw')}</span>
        <i className="ph ph-caret-down drawing-tool-icon" aria-hidden="true" />
      </button>
      {open &&
        createPortal(
          <div ref={menu} className="drawing-tools-popup" style={rootPosition}>
            <nav className="drawing-tools-list" role="menu" aria-label={t('drawMenu.title')}>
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
                    <span>{t(label)}</span>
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
                    <span>{t(label)}</span>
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
                <span>{t('drawMenu.planSymbols')}</span>
                <i className="ph ph-caret-right drawing-tool-icon menu-chevron" aria-hidden="true" />
              </button>
              <button
                type="button"
                role="menuitem"
                className={submenu === 'modify' || modifyTools.some(([command]) => command === activeCommand) ? 'active' : ''}
                aria-haspopup="menu"
                aria-expanded={submenu === 'modify'}
                onMouseEnter={() => openSubmenu('modify')}
                onClick={() => openSubmenu('modify')}
              >
                <i className="ph ph-wrench drawing-tool-icon" aria-hidden="true" />
                <span>{t('drawMenu.modify')}</span>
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
                aria-label={t(
                  submenu === 'arc'
                    ? 'drawMenu.arcMethods'
                    : submenu === 'modify'
                      ? 'drawMenu.modify'
                      : 'drawMenu.planSymbols',
                )}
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
                        {t(label)}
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
                ) : submenu === 'modify' ? (
                  modifyTools.map(([command, icon]) => (
                    <button
                      key={command}
                      type="button"
                      role="menuitem"
                      title={command}
                      onClick={() => chooseCommand(command)}
                      className={activeCommand === command ? 'active' : ''}
                      aria-current={activeCommand === command ? 'true' : undefined}
                    >
                      <i className={`ph ph-${icon} drawing-tool-icon`} aria-hidden="true" />
                      <span>{t(`commandGuide.${command}.name`)}</span>
                    </button>
                  ))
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
                      <span>{t(label)}</span>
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
