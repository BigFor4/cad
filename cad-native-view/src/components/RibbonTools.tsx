import type { EditorSnapshot, ThreeEditorHandle } from '../types/editor';
import { useTranslation } from '../i18n';
import { Icon, type IconName } from './Icon';

export type RibbonTab = 'home' | 'view' | 'manage' | 'output' | 'help';
export function RibbonTools({
  tab,
  snapshot,
  editor,
  disabled,
  onPanel,
  onExport,
  onHelp,
}: {
  tab: RibbonTab;
  snapshot: EditorSnapshot;
  editor: ThreeEditorHandle | null;
  disabled: boolean;
  onPanel: (panel: 'layers' | 'properties') => void;
  onExport: (format?: 'PDF') => void;
  onHelp: () => void;
}) {
  const { t } = useTranslation();
  const tools: { label: string; icon: IconName; run: () => void; disabled?: boolean }[] =
    tab === 'view'
      ? [
          { label: 'ribbon.zoomIn', icon: 'search', run: () => editor?.command('ZI') },
          { label: 'ribbon.zoomOut', icon: 'search', run: () => editor?.command('ZO') },
          { label: 'ribbon.previousView', icon: 'undo', run: () => editor?.command('ZP') },
          { label: 'workspace.fit', icon: 'fit', run: () => editor?.fit() },
        ]
      : tab === 'manage'
        ? [
            { label: 'workspace.layersPanel', icon: 'layers', run: () => onPanel('layers') },
            {
              label: 'workspace.propertiesPanel',
              icon: 'properties',
              run: () => onPanel('properties'),
            },
            {
              label: 'ribbon.restoreIsolation',
              icon: 'eye',
              run: () => editor?.action('UNISOLATEOBJECTS'),
              disabled: !snapshot.canRestoreVisibility,
            },
            { label: 'ribbon.showLayers', icon: 'eye', run: () => editor?.action('LAYON') },
          ]
        : tab === 'output'
          ? [
              {
                label: 'ribbon.export',
                icon: 'download',
                run: () => onExport(),
                disabled: snapshot.readOnlyDisplay,
              },
              {
                label: 'ribbon.exportPdf',
                icon: 'file',
                run: () => onExport('PDF'),
                disabled: snapshot.readOnlyDisplay,
              },
            ]
          : [{ label: 'workspace.tools', icon: 'info', run: onHelp }];
  return (
    <nav className="drawing-toolbar ribbon-tools" aria-label={t(`ribbon.${tab}`)}>
      {tools.map((tool) => (
        <button
          key={tool.label}
          className="tool-button fit-button"
          aria-label={t(tool.label)}
          title={t(tool.label)}
          disabled={disabled || tool.disabled}
          onClick={tool.run}
        >
          <Icon name={tool.icon} />
          <span>{t(tool.label)}</span>
        </button>
      ))}
    </nav>
  );
}
