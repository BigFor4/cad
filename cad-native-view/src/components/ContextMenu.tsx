import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '../i18n';
import type { EditorPoint, EditorSnapshot, SnapMode, ThreeEditorHandle } from '../types/editor';
import { Icon } from './Icon';
import { activeEditorCommand } from '../lib/editorActivity';
import '../styles/editorControls.scss';

interface ContextMenuProps {
  position: EditorPoint | null;
  snapshot: EditorSnapshot;
  editor: ThreeEditorHandle | null;
  onClose: () => void;
  onProperties: () => void;
  onPalette: () => void;
}

export function ContextMenu(props: ContextMenuProps) {
  if (!props.position) return null;
  return <OpenContextMenu {...props} position={props.position} />;
}

function OpenContextMenu({
  position,
  snapshot,
  editor,
  onClose,
  onProperties,
  onPalette,
}: ContextMenuProps & { position: EditorPoint }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLElement>(null);
  const [submenu, setSubmenu] = useState<'mirror' | 'isolate' | null>(null);
  const [submenuPosition, setSubmenuPosition] = useState({ left: 8, top: 8 });
  const selected = snapshot.selection.length > 0;
  const active = activeEditorCommand(snapshot);
  const x = Math.max(8, Math.min(position.x, window.innerWidth - 234));
  const y = Math.max(8, Math.min(position.y, window.innerHeight - (selected ? 420 : 230)));

  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    const dismiss = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    const close = () => onClose();
    window.addEventListener('keydown', dismiss);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('keydown', dismiss);
      window.removeEventListener('resize', close);
    };
  }, [onClose]);

  function action(value: string) {
    editor?.action(value, position);
    onClose();
  }

  function openSubmenu(value: 'mirror' | 'isolate', target: HTMLElement) {
    const bounds = target.getBoundingClientRect();
    const width = 196;
    const left =
      bounds.right + width <= window.innerWidth - 8
        ? bounds.right
        : Math.max(8, bounds.left - width);
    const top = Math.max(8, Math.min(bounds.top, window.innerHeight - 180));
    setSubmenuPosition({ left, top });
    setSubmenu(value);
  }

  function navigate(event: KeyboardEvent<HTMLElement>) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'ArrowLeft'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'ArrowLeft') {
      setSubmenu(null);
      return;
    }
    const menu = (event.target as HTMLElement).closest('[role="menu"]');
    const buttons = [
      ...(menu?.querySelectorAll<HTMLButtonElement>(
        ':scope > button:not(:disabled), :scope > .cad-menu-parent > button:not(:disabled)',
      ) || []),
    ];
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const index =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? buttons.length - 1
          : (current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[index]?.focus();
  }

  return createPortal(
    <div
      className="cad-context-overlay"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <nav
        ref={ref}
        role="menu"
        aria-label={t('menu.title')}
        className="cad-context-menu"
        style={{ left: x, top: y }}
        onKeyDown={navigate}
        onPointerDown={(event) => event.stopPropagation()}
      >
        {snapshot.lastCommand && (
          <button
            role="menuitem"
            onClick={() => {
              editor?.command(snapshot.lastCommand);
              onClose();
            }}
          >
            <Icon name="undo" size={15} />
            <span>{t('menu.repeat', { command: snapshot.lastCommand })}</span>
            <kbd>Enter</kbd>
          </button>
        )}
        {selected && (
          <>
            <button role="menuitem" onClick={() => action('CUT')}>
              <Icon name="trash" size={15} />
              <span>{t('menu.cut')}</span>
              <kbd>Ctrl X</kbd>
            </button>
            <button role="menuitem" onClick={() => action('COPY')}>
              <Icon name="copy" size={15} />
              <span>{t('menu.copy')}</span>
              <kbd>Ctrl C</kbd>
            </button>
          </>
        )}
        <button role="menuitem" disabled={!snapshot.clipboardReady} onClick={() => action('PASTE')}>
          <Icon name="file" size={15} />
          <span>{t('menu.paste')}</span>
          <kbd>Ctrl V</kbd>
        </button>
        {selected && (
          <>
            <div role="separator" />
            <button role="menuitem" className={active === 'MOVE' ? 'active' : ''} aria-current={active === 'MOVE' ? 'true' : undefined} onClick={() => action('MOVE')}>
              <Icon name="move" size={15} />
              <span>{t('menu.move')}</span>
            </button>
            <button role="menuitem" className={active === 'ROTATE' ? 'active' : ''} aria-current={active === 'ROTATE' ? 'true' : undefined} onClick={() => action('ROTATE')}>
              <Icon name="rotate" size={15} />
              <span>{t('menu.rotate')}</span>
            </button>
            <button role="menuitem" className={active === 'SCALE' ? 'active' : ''} aria-current={active === 'SCALE' ? 'true' : undefined} onClick={() => action('SCALE')}>
              <Icon name="fit" size={15} />
              <span>{t('menu.scale')}</span>
            </button>
            {snapshot.canExplode && (
              <button role="menuitem" onClick={() => action('EXPLODE')}>
                <Icon name="layers" size={15} />
                <span>{t('menu.explode')}</span>
              </button>
            )}
            <button role="menuitem" disabled={!snapshot.canGroup} onClick={() => action('GROUP')}>
              <Icon name="layers" size={15} />
              <span>{t('menu.group')}</span>
            </button>
            {!!snapshot.blockTexts?.length && (
              <button role="menuitem" onClick={() => action('BLOCK_TEXT')}>
                <Icon name="text" size={15} />
                <span>{t('menu.blockText')}</span>
              </button>
            )}
            {snapshot.text?.canResize && (
              <button
                role="menuitemcheckbox"
                aria-checked={snapshot.text.resizing}
                onClick={() => action('RESIZE_TEXT')}
              >
                <Icon name="properties" size={15} />
                <span>
                  {t(snapshot.text.resizing ? 'menu.resizeTextActive' : 'menu.resizeText')}
                </span>
              </button>
            )}
            <div
              className="cad-menu-parent"
              onMouseEnter={(event) => openSubmenu('mirror', event.currentTarget)}
            >
              <button
                role="menuitem"
                aria-haspopup="menu"
                aria-expanded={submenu === 'mirror'}
                onClick={(event) =>
                  openSubmenu('mirror', event.currentTarget.parentElement as HTMLElement)
                }
                onKeyDown={(event) => {
                  if (event.key === 'ArrowRight') {
                    event.preventDefault();
                    openSubmenu('mirror', event.currentTarget.parentElement as HTMLElement);
                  }
                }}
              >
                <Icon name="copy" size={15} />
                <span>{t('menu.mirror')}</span>
                <Icon name="chevron" size={13} />
              </button>
              {submenu === 'mirror' && (
                <div
                  role="menu"
                  aria-label={t('menu.mirror')}
                  className="cad-context-submenu"
                  style={submenuPosition}
                >
                  {(
                    [
                      ['mirror-x-positive', 'mirrorUp'],
                      ['mirror-x-negative', 'mirrorDown'],
                      ['mirror-z-negative', 'mirrorLeft'],
                      ['mirror-z-positive', 'mirrorRight'],
                    ] as const
                  ).map(([value, label]) => (
                    <button key={value} role="menuitem" onClick={() => action(value)}>
                      {t(`menu.${label}`)}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button role="menuitem" onClick={() => action('ERASE')}>
              <Icon name="trash" size={15} />
              <span>{t('menu.erase')}</span>
              <kbd>Del</kbd>
            </button>
          </>
        )}
        <div role="separator" />
        <div
          className="cad-menu-parent"
          onMouseEnter={(event) => openSubmenu('isolate', event.currentTarget)}
        >
          <button
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={submenu === 'isolate'}
            onClick={(event) =>
              openSubmenu('isolate', event.currentTarget.parentElement as HTMLElement)
            }
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight') {
                event.preventDefault();
                openSubmenu('isolate', event.currentTarget.parentElement as HTMLElement);
              }
            }}
          >
            <Icon name="eyeOff" size={15} />
            <span>{t('menu.isolate')}</span>
            <Icon name="chevron" size={13} />
          </button>
          {submenu === 'isolate' && (
            <div
              role="menu"
              aria-label={t('menu.isolate')}
              className="cad-context-submenu"
              style={submenuPosition}
            >
              <button role="menuitem" disabled={!selected} onClick={() => action('ISOLATEOBJECTS')}>
                {t('menu.isolateObjects')}
              </button>
              <button role="menuitem" disabled={!selected} onClick={() => action('HIDEOBJECTS')}>
                {t('menu.hideObjects')}
              </button>
              <button
                role="menuitem"
                disabled={!snapshot.canRestoreVisibility}
                onClick={() => action('UNISOLATEOBJECTS')}
              >
                {t('menu.endIsolation')}
              </button>
            </div>
          )}
        </div>
        {!selected && (
          <button
            role="menuitem"
            onClick={() => {
              onPalette();
              onClose();
            }}
          >
            <Icon name="search" size={15} />
            <span>{t('menu.commandPalette')}</span>
            <kbd>Ctrl K</kbd>
          </button>
        )}
        <button
          role="menuitem"
          onClick={() => {
            onProperties();
            onClose();
          }}
        >
          <Icon name="properties" size={15} />
          <span>{t('menu.properties')}</span>
        </button>
      </nav>
    </div>,
    document.body,
  );
}

const oneShotSnapModes: SnapMode[] = [
  'endpoint',
  'midpoint',
  'intersection',
  'apparentIntersection',
  'extension',
  'geometricCenter',
  'center',
  'tangent',
  'quadrant',
  'division',
  'perpendicular',
  'node',
  'nearest',
  'parallel',
  'insertion',
];

export function SnapContextMenu({
  position,
  editor,
  onClose,
}: {
  position: EditorPoint | null;
  editor: ThreeEditorHandle | null;
  onClose: () => void;
}) {
  if (!position) return null;
  return <OpenSnapContextMenu position={position} editor={editor} onClose={onClose} />;
}

function OpenSnapContextMenu({
  position,
  editor,
  onClose,
}: {
  position: EditorPoint;
  editor: ThreeEditorHandle | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLElement>(null);
  const x = Math.max(8, Math.min(position.x, window.innerWidth - 234));
  const y = Math.max(8, Math.min(position.y, window.innerHeight - 510));

  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    const dismiss = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', dismiss);
    window.addEventListener('resize', onClose);
    return () => {
      window.removeEventListener('keydown', dismiss);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose]);

  function choose(mode: SnapMode | 'none') {
    editor?.oneShotSnap(mode);
    onClose();
  }

  function navigate(event: KeyboardEvent<HTMLElement>) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const buttons = [
      ...(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') || []),
    ];
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const index =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? buttons.length - 1
          : (current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[index]?.focus();
  }

  return createPortal(
    <div
      className="cad-context-overlay"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <nav
        ref={ref}
        role="menu"
        aria-label={t('snap.menuTitle')}
        className="cad-context-menu snap-context-menu"
        style={{ left: x, top: y }}
        onKeyDown={navigate}
        onPointerDown={(event) => event.stopPropagation()}
      >
        {oneShotSnapModes.map((mode) => (
          <button key={mode} role="menuitem" onClick={() => choose(mode)}>
            {t(`snap.${mode}`)}
          </button>
        ))}
        <div role="separator" />
        <button role="menuitem" onClick={() => choose('none')}>
          {t('settings.noSnap')}
        </button>
      </nav>
    </div>,
    document.body,
  );
}
