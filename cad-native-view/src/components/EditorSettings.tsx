import { ColorPicker } from './ColorPicker';
import { useState } from 'react';
import { useTranslation } from '../i18n';
import type { EditorDraftingSettings, EditorSnapshot, SnapMode, ThreeEditorHandle } from '../types/editor';
import { Icon } from './Icon';
import '../styles/editorControls.scss';

const snapModes: SnapMode[] = ['endpoint', 'midpoint', 'intersection', 'apparentIntersection', 'extension', 'geometricCenter', 'center', 'tangent', 'quadrant', 'division', 'perpendicular', 'node', 'nearest', 'parallel', 'insertion'];
const defaults = Object.fromEntries(snapModes.map((mode) => [mode, ['endpoint', 'midpoint', 'intersection', 'apparentIntersection', 'extension', 'center', 'division'].includes(mode)])) as Record<SnapMode, boolean>;
const arcMethods = ['3p', 'sce', 'sca', 'scl', 'sea', 'sed', 'ser', 'cse', 'csa', 'csl'];
const fonts = ['Arial', 'Times New Roman', 'Courier New', 'Dancing Script', 'Pacifico', 'Great Vibes', 'Patrick Hand', 'Lobster', 'Liberation Sans', 'Liberation Serif', 'Liberation Mono', 'Noto Sans', 'Noto Serif', 'DejaVu Sans Mono', 'Ubuntu', 'Ubuntu Mono', 'Roboto', 'Open Sans', 'Lato', 'Montserrat', 'Lora', 'Be Vietnam Pro', 'Mulish', 'Exo 2', 'Nunito', 'Work Sans', 'Fira Sans', 'Source Sans 3', 'Source Serif 4', 'IBM Plex Sans', 'IBM Plex Serif', 'IBM Plex Mono', 'Fira Sans Condensed', 'Fira Sans Extra Condensed', 'JetBrains Mono', 'Space Mono', 'Arimo', 'Cousine', 'Asap', 'Carlito', 'Josefin Sans', 'Barlow', 'Barlow Condensed', 'Crimson Text', 'Alegreya', 'Alegreya Sans', 'Bai Jamjuree', 'Sarabun', 'Bitter', 'Cabin'];

export function EditorSettings({ snapshot, editor, disabled = false }: { snapshot: EditorSnapshot; editor: ThreeEditorHandle | null; disabled?: boolean }) {
  const { t } = useTranslation();
  const [style, setStyle] = useState({ lineColor: '#ffffff', textColor: '#ffffff', textSize: 2, textOpacity: 100, fontFamily: 'Arial', fontWeight: 'normal', fontStyle: 'normal', fontUnderline: false, textAlign: 'left', textRotation: 0 });
  const settings = snapshot.drafting;
  function update(patch: Partial<EditorDraftingSettings>) { editor?.setSettings(patch); }
  function appearance(patch: Partial<typeof style>) {
    setStyle((current) => ({ ...current, ...patch }));
    editor?.setStyle(patch);
  }
  function toggle(key: 'grid' | 'snap' | 'ortho' | 'polar' | 'tracking' | 'dynamicInput' | 'lengthInput') {
    update({ [key]: !settings[key] });
  }
  const scriptFont = ['Pacifico', 'Great Vibes', 'Patrick Hand', 'Lobster', 'Dancing Script'].includes(style.fontFamily);

  return <details className="editor-settings">
    <summary title={t('settings.title')}><Icon name="compass" size={15} /><span>{t('settings.title')}</span></summary>
    <div className="editor-settings-popover">
      <strong>{t('settings.title')}</strong>
      <fieldset disabled={disabled || !editor}>
        <label className="settings-field settings-background-color"><span>{t('settings.backgroundColor')}</span><input type="color" aria-label={t('settings.backgroundColor')} value={settings.backgroundColor} onChange={(event) => update({backgroundColor:event.target.value})} /></label>
        <div className="drafting-toggle-grid">
          {([['grid', 'grid', 'GRID'], ['snap', 'snap', 'F3'], ['ortho', 'ortho', 'F8'], ['polar', 'polar', 'F10'], ['tracking', 'tracking', 'F11'], ['dynamicInput', 'dynamic', 'F12'], ['lengthInput', 'length', 'LEN']] as const).map(([key, label, shortcut]) => <label key={key}><input type="checkbox" checked={settings[key]} onChange={() => toggle(key)} /><span>{t(`settings.${label}`)}</span><kbd>{shortcut}</kbd></label>)}
        </div>
        <label className="settings-field">{t('settings.angle')}<select value={settings.polarAngle} onChange={(event) => update({ polarAngle: Number(event.target.value), polar: true, ortho: false })}>{[90, 45, 30, 22.5, 18, 15, 10, 5].map((angle) => <option key={angle} value={angle}>{angle}°</option>)}</select></label>
        <label className="settings-field">{t('settings.tolerance')}<input type="range" min={6} max={30} value={settings.snapTolerance} onChange={(event) => update({ snapTolerance: Number(event.target.value) })} /><output>{settings.snapTolerance} px</output></label>
        <div className="settings-section-title">{t('settings.snapModes')}</div>
        <div className="snap-mode-grid">{snapModes.map((mode) => <label key={mode}><input type="checkbox" checked={settings.snapModes[mode]} onChange={() => update({ snapModes: { ...settings.snapModes, [mode]: !settings.snapModes[mode] } })} />{t(`snap.${mode}`)}</label>)}</div>
        <button className="text-link" type="button" onClick={() => update({ snapModes: { ...defaults }, snapTolerance: 13 })}>{t('settings.reset')}</button>
        <label className="settings-field">{t('settings.oneShot')}<select defaultValue="" onChange={(event) => { if (event.target.value) editor?.oneShotSnap(event.target.value as SnapMode | 'none'); event.target.value = ''; }}><option value="">—</option>{snapModes.map((mode) => <option key={mode} value={mode}>{t(`snap.${mode}`)}</option>)}<option value="none">{t('settings.noSnap')}</option></select></label>
        <div className="settings-navigation"><button type="button" aria-pressed={settings.navigation === 'pan'} onClick={() => editor?.setNavigation('pan')}>{t('settings.pan')}</button><button type="button" aria-pressed={settings.navigation === 'orbit'} onClick={() => editor?.setNavigation('orbit')}>{t('settings.orbit')}</button></div>
        <label className="settings-field">{t('settings.crosshair')}<input type="range" min={0} max={100} value={settings.crosshair} onChange={(event) => update({ crosshair: Number(event.target.value) })} /><output>{settings.crosshair}%</output></label>
        <label className="settings-field">{t('settings.eraserSize')}<input type="range" min={4} max={128} step={2} value={settings.eraserSize} onChange={(event) => update({ eraserSize: Number(event.target.value) })} /><output>{settings.eraserSize} px</output></label>
        <label className="settings-field">{t('settings.arcMethod')}<select value={settings.arcMethod} onChange={(event) => update({ arcMethod: event.target.value })}>{arcMethods.map((method) => <option key={method} value={method}>{t(`arc.${method}`)}</option>)}</select></label>
        <button className="text-link" type="button" onClick={() => editor?.action('ARC_CONTINUE')}>{t('settings.arcContinue')}</button>
        <div className="settings-section-title">{t('settings.style')}</div>
        <div className="drawing-style-fields">
          <label>{t('properties.lineColor')}<ColorPicker label={t('properties.lineColor')} value={style.lineColor} alpha={style.textOpacity/100} onChange={(color,alpha)=>{appearance({lineColor:color,textOpacity:alpha*100});editor?.setStyle({opacity:alpha});}} /></label>
          <label>{t('properties.textColor')}<ColorPicker label={t('properties.textColor')} value={style.textColor} alpha={style.textOpacity/100} onChange={(color,alpha)=>appearance({textColor:color,textOpacity:alpha*100})} /></label>
          <label>{t('properties.textSize')}<input type="number" min={0.01} step="any" value={style.textSize} onChange={(event) => { const value = Number(event.target.value); if (value > 0) appearance({ textSize: value }); }} /></label>
          <label>{t('properties.textOpacity')}<input type="number" min={0} max={100} value={style.textOpacity} onChange={(event) => appearance({ textOpacity: Math.max(0, Math.min(100, Number(event.target.value))) })} /></label>
          <label className="wide">{t('properties.fontFamily')}<select value={style.fontFamily} onChange={(event) => appearance({ fontFamily: event.target.value })}>{fonts.map((font) => <option key={font}>{font}</option>)}</select></label>
          <label>{t('properties.textAlign')}<select value={style.textAlign} onChange={(event) => appearance({ textAlign: event.target.value })}>{(['left', 'centerAlign', 'right', 'justify'] as const).map((value) => <option key={value} value={value === 'centerAlign' ? 'center' : value}>{t(`properties.${value}`)}</option>)}</select></label>
          <label>{t('properties.textRotation')}<input type="number" step="any" value={style.textRotation} onChange={(event) => appearance({ textRotation: Number(event.target.value) })} /></label>
        </div>
        <div className="settings-font-toggles">
          <button type="button" disabled={scriptFont && style.fontFamily !== 'Dancing Script'} aria-label={t('properties.bold')} aria-pressed={style.fontWeight === 'bold'} onClick={() => appearance({ fontWeight: style.fontWeight === 'bold' ? 'normal' : 'bold' })}><b>B</b></button>
          <button type="button" disabled={scriptFont} aria-label={t('properties.italic')} aria-pressed={style.fontStyle === 'italic'} onClick={() => appearance({ fontStyle: style.fontStyle === 'italic' ? 'normal' : 'italic' })}><i>I</i></button>
          <button type="button" aria-label={t('properties.fontUnderline')} aria-pressed={style.fontUnderline} onClick={() => appearance({ fontUnderline: !style.fontUnderline })}><u>U</u></button>
        </div>
      </fieldset>
    </div>
  </details>;
}
