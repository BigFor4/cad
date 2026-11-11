import { Fragment, useState } from 'react';
import { useTranslation } from '../i18n';
import type {
  EditorDraftingSettings,
  EditorSnapshot,
  SnapMode,
  ThreeEditorHandle,
} from '../types/editor';

const snapModes: SnapMode[] = [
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
const polarAngles = [90, 45, 30, 22.5, 18, 15, 10, 5];

export function DraftingStatusControls({
  snapshot,
  editor,
  disabled,
}: {
  snapshot: EditorSnapshot;
  editor: ThreeEditorHandle | null;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const [openMenu, setOpenMenu] = useState<'osnap' | 'polar' | null>(null);
  const settings = snapshot.drafting;
  const update = (patch: Partial<EditorDraftingSettings>) => editor?.setSettings(patch);

  return (
    <div className="drafting-status-controls">
      <button
        className={settings.grid ? 'enabled' : ''}
        aria-pressed={settings.grid}
        onClick={() => update({ grid: !settings.grid })}
        disabled={disabled}
        title={t('settings.grid')}
      >
        GRID
      </button>
      <button
        className={settings.ortho ? 'enabled' : ''}
        aria-pressed={settings.ortho}
        onClick={() => update({ ortho: !settings.ortho })}
        disabled={disabled}
        title={t('drafting.ortho')}
      >
        ORTHO
      </button>
      <div className="status-tool-control">
        <button
          className={settings.snap ? 'enabled' : ''}
          aria-pressed={settings.snap}
          onClick={() => update({ snap: !settings.snap })}
          disabled={disabled}
          title={t('drafting.objectSnap')}
        >
          OSNAP
        </button>
        <button
          type="button"
          className="status-menu-toggle"
          aria-label={t('drafting.snapSettings')}
          aria-expanded={openMenu === 'osnap'}
          onClick={() => setOpenMenu(openMenu === 'osnap' ? null : 'osnap')}
          disabled={disabled}
        >
          ⌃
        </button>
        {openMenu === 'osnap' && (
          <div
            className="status-popover snap-status-popover"
            role="menu"
            aria-label={t('drafting.snapModes')}
          >
            {snapModes.map((mode, index) => (
              <Fragment key={mode}>
                {[5, 10].includes(index) && <div className="status-popover-separator" />}
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={settings.snapModes[mode]}
                  onClick={() =>
                    update({
                      snapModes: { ...settings.snapModes, [mode]: !settings.snapModes[mode] },
                    })
                  }
                >
                  <span>{settings.snapModes[mode] ? '✓' : ''}</span>
                  {t(`snap.${mode}`)}
                </button>
              </Fragment>
            ))}
            <label className="status-aperture">
              <span>{t('drafting.snapAperture')}</span>
              <input
                type="range"
                min={6}
                max={30}
                value={settings.snapTolerance}
                onChange={(event) => update({ snapTolerance: Number(event.target.value) })}
              />
              <output>{settings.snapTolerance} px</output>
            </label>
          </div>
        )}
      </div>
      <button
        className={settings.tracking ? 'enabled' : ''}
        aria-pressed={settings.tracking}
        onClick={() => update({ tracking: !settings.tracking })}
        disabled={disabled}
        title={t('drafting.tracking')}
      >
        OTRACK
      </button>
      <button
        className={settings.dynamicInput ? 'enabled' : ''}
        aria-pressed={settings.dynamicInput}
        onClick={() => update({ dynamicInput: !settings.dynamicInput })}
        disabled={disabled}
        title={t('drafting.dynamicInput')}
      >
        DYN
      </button>
      <button
        className={settings.lengthInput ? 'enabled' : ''}
        aria-pressed={settings.lengthInput}
        onClick={() => update({ lengthInput: !settings.lengthInput })}
        disabled={disabled}
        title={t('drafting.lengthInput')}
      >
        LEN
      </button>
      <button
        className={settings.navigation === 'pan' ? 'enabled' : ''}
        aria-pressed={settings.navigation === 'pan'}
        onClick={() => editor?.setNavigation('pan')}
        disabled={disabled}
        title={t('drafting.panNavigation')}
      >
        PAN
      </button>
      <button
        className={settings.navigation === 'orbit' ? 'enabled' : ''}
        aria-pressed={settings.navigation === 'orbit'}
        onClick={() => editor?.setNavigation('orbit')}
        disabled={disabled}
        title={t('drafting.orbitNavigation')}
      >
        ORBIT
      </button>
      <div className="status-tool-control">
        <button
          className={settings.polar ? 'enabled' : ''}
          aria-pressed={settings.polar}
          onClick={() => update({ polar: !settings.polar })}
          disabled={disabled}
          title={t('drafting.polar')}
        >
          POLAR {settings.polarAngle}°
        </button>
        <button
          type="button"
          className="status-menu-toggle"
          aria-label={t('drafting.polarSettings')}
          aria-expanded={openMenu === 'polar'}
          onClick={() => setOpenMenu(openMenu === 'polar' ? null : 'polar')}
          disabled={disabled}
        >
          ⌃
        </button>
        {openMenu === 'polar' && (
          <div
            className="status-popover polar-status-popover"
            role="menu"
            aria-label={t('drafting.polarIncrement')}
          >
            {polarAngles.map((angle) => (
              <button
                key={angle}
                role="menuitemradio"
                aria-checked={settings.polarAngle === angle}
                onClick={() => {
                  update({ polarAngle: angle, polar: true, ortho: false });
                  setOpenMenu(null);
                }}
              >
                <span>{settings.polarAngle === angle ? '✓' : ''}</span>
                {angle}°
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
