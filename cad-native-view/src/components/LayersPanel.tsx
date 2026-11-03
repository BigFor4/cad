import { useMemo, useState } from 'react';
import { useTranslation } from '../i18n';
import type { EditorLayerNode, EditorSnapshot, ThreeEditorHandle } from '../types/editor';
import { Icon } from './Icon';
import { PanelResizeHandle } from './PanelResizeHandle';

function LayerTree({
  nodes,
  editor,
}: {
  nodes: EditorLayerNode[];
  editor: ThreeEditorHandle | null;
}) {
  const [page, setPage] = useState(0);
  const { t } = useTranslation();
  const actions = (node: EditorLayerNode) => (
    <>
      <button
        className="icon-button"
        aria-label={t(node.visible ? 'layers.hideNode' : 'layers.showNode', { name: node.name })}
        aria-pressed={node.mixed ? 'mixed' : Boolean(node.visible)}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          editor?.setLayerNodeVisible(node.id, !node.visible || Boolean(node.mixed));
        }}
      >
        <Icon name={node.visible ? 'eye' : 'eyeOff'} size={14} />
      </button>
      <button
        className="layer-name-button"
        title={node.name}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          editor?.selectLayerNode(node.id);
        }}
      >
        {node.name}
      </button>
      <button
        className="icon-button"
        aria-label={t('layers.zoomNode', { name: node.name })}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          editor?.zoomLayerNode(node.id);
        }}
      >
        <Icon name="fit" size={14} />
      </button>
    </>
  );
  return (
    <div className="layer-tree" role="group">
      {nodes.slice(page * 100, (page + 1) * 100).map((node) =>
        node.children ? (
          <details key={node.id}>
            <summary>
              {actions(node)} <span>{node.children.length}</span>
            </summary>
            <LayerTree nodes={node.children} editor={editor} />
          </details>
        ) : (
          <div className="layer-tree-entity" key={node.id} title={node.name}>
            {actions(node)}
          </div>
        ),
      )}
      {nodes.length > 100 && (
        <div className="layer-tree-pages">
          <button disabled={!page} onClick={() => setPage(page - 1)}>
            ‹
          </button>{' '}
          {page + 1} / {Math.ceil(nodes.length / 100)}{' '}
          <button disabled={(page + 1) * 100 >= nodes.length} onClick={() => setPage(page + 1)}>
            ›
          </button>
        </div>
      )}
    </div>
  );
}

export function LayersPanel({
  snapshot,
  drawingName,
  editor,
  disabled,
  onClose,
  width,
  minWidth,
  maxWidth,
  onWidthChange,
  onWidthReset,
}: {
  snapshot: EditorSnapshot;
  drawingName?: string;
  editor: ThreeEditorHandle | null;
  disabled: boolean;
  onClose: () => void;
  width: number;
  minWidth: number;
  maxWidth: number;
  onWidthChange: (width: number) => void;
  onWidthReset: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const filtered = snapshot.layers.filter((layer) =>
    layer.name
      .toLocaleLowerCase(i18n.resolvedLanguage)
      .includes(query.toLocaleLowerCase(i18n.resolvedLanguage)),
  );
  const visibleCount = snapshot.layers.filter((layer) => layer.visible).length;
  // One pass over the selection instead of scanning it once per layer row
  // (layers × selected objects on every snapshot of a bulk selection).
  const selectedLayers = useMemo(
    () => new Set(snapshot.selection.map((object) => object.layer)),
    [snapshot.selection],
  );

  return (
    <aside className="layers-panel side-panel" aria-label={t('common.layers')} style={{ width }}>
      <div className="panel-heading">
        <span>
          <Icon name="layers" /> {t('common.layers')}
        </span>
        <span className="count-badge">{snapshot.layers.length}</span>
        <button
          className="icon-button panel-close-button"
          aria-label={t('common.close')}
          onClick={onClose}
        >
          <Icon name="close" size={15} />
        </button>
      </div>
      <label className="search-field">
        <Icon name="search" size={15} />
        <input
          aria-label={t('layers.search')}
          placeholder={t('layers.searchPlaceholder')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {query && (
          <button
            title={t('layers.clearSearch')}
            aria-label={t('layers.clearSearch')}
            onClick={() => setQuery('')}
          >
            <Icon name="close" size={13} />
          </button>
        )}
      </label>
      <div className="layer-controls">
        <span>{t('layers.visibleCount', { count: visibleCount })}</span>
        <button
          disabled={disabled || !snapshot.layers.length}
          aria-label={
            visibleCount === snapshot.layers.length && snapshot.layers.length
              ? t('layers.hideAll')
              : t('layers.showAll')
          }
          onClick={() =>
            snapshot.layers.forEach((layer) =>
              editor?.setLayerVisible(layer.id, visibleCount !== snapshot.layers.length),
            )
          }
        >
          {visibleCount === snapshot.layers.length && snapshot.layers.length
            ? t('layers.hideAll')
            : t('layers.showAll')}
        </button>
      </div>
      <div className="layer-list">
        <details className="layer-drawing-root" open>
          <summary
            style={{
              padding: '8px 12px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
            title={drawingName}
          >
            {drawingName || 'CAD'} <span className="count-badge">{snapshot.layers.length}</span>
          </summary>
          {filtered.map((layer) => (
            <div key={layer.id}>
              <div
                className={`layer-row ${layer.visible ? '' : 'is-hidden'} ${
                  selectedLayers.has(layer.name) ? 'is-selected' : ''
                }`}
                key={layer.id}
              >
                <button
                  className="layer-visibility icon-button"
                  aria-label={t(layer.visible ? 'layers.hide' : 'layers.show', {
                    name: layer.name,
                  })}
                  aria-pressed={layer.visible}
                  disabled={disabled}
                  onClick={() => editor?.setLayerVisible(layer.id, !layer.visible)}
                >
                  <Icon name={layer.visible ? 'eye' : 'eyeOff'} size={15} />
                </button>
                <span className="layer-swatch" style={{ background: layer.color }} />
                <button
                  className="layer-name-button layer-name"
                  title={layer.name}
                  aria-label={`${t('layers.selectLayer', { name: layer.name })} · ${layer.count}`}
                  onClick={() => editor?.selectLayer(layer.id)}
                >
                  {layer.name}
                </button>
                {!!layer.children?.length && (
                  <button
                    className="icon-button layer-tree-toggle"
                    aria-label={layer.name}
                    aria-expanded={expanded.has(layer.id)}
                    onClick={() =>
                      setExpanded((previous) => {
                        const next = new Set(previous);
                        if (next.has(layer.id)) next.delete(layer.id);
                        else next.add(layer.id);
                        return next;
                      })
                    }
                  >
                    <Icon
                      name="chevron"
                      size={12}
                      style={{ transform: expanded.has(layer.id) ? 'rotate(90deg)' : undefined }}
                    />
                  </button>
                )}
                <span className="layer-count">
                  {layer.count.toLocaleString(i18n.resolvedLanguage)}
                </span>
                <button
                  className="layer-visibility icon-button"
                  aria-label={t('layers.zoomTo', { name: layer.name })}
                  title={t('layers.zoomTo', { name: layer.name })}
                  disabled={disabled || layer.count === 0}
                  onClick={() => editor?.zoomLayer(layer.id)}
                >
                  <Icon name="fit" size={15} />
                </button>
              </div>
              {expanded.has(layer.id) && <LayerTree nodes={layer.children || []} editor={editor} />}
            </div>
          ))}
          {!filtered.length && (
            <div className="panel-empty">
              <Icon name={query ? 'search' : 'layers'} size={28} />
              <p>{query ? t('layers.noResults') : t('layers.empty')}</p>
            </div>
          )}
        </details>
      </div>
      <div className="panel-footnote">
        <span className="tiny-dot" /> {t('layers.preserveEmpty')}
      </div>
      <PanelResizeHandle
        side="left"
        width={width}
        min={minWidth}
        max={maxWidth}
        label={t('common.layers')}
        onChange={onWidthChange}
        onReset={onWidthReset}
      />
    </aside>
  );
}
