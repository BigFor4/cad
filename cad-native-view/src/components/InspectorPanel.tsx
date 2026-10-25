import { useState, type ChangeEvent, type FocusEvent, type KeyboardEvent } from 'react';
import type { DrawingDocument } from '../state/workspace';
import type { EditorProperty, EditorSnapshot, ThreeEditorHandle } from '../types/editor';
import { useTranslation } from '../i18n';
import { Icon } from './Icon';

interface NativeGeometryDraft {
  operation: string;
  index: number;
  x: number;
  y: number;
  value: number;
  angle: number;
  closed: boolean;
}

const nativeGeometryOperations: Record<string, string[]> = {
  line: ['endpoint', 'move', 'lengthAngle'],
  circle: ['center', 'radius', 'diameter'],
  polyline: ['moveVertex', 'moveSegment', 'insertVertex', 'removeVertex', 'setClosed'],
};

function coordinate(value: unknown, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function createGeometryDraft(
  geometry: Record<string, unknown> | null,
  operations: string[],
): NativeGeometryDraft {
  if (!geometry) {
    return { operation: '', index: 1, x: 0, y: 0, value: 1, angle: 0, closed: false };
  }
  const vertices = Array.isArray(geometry.vertices) ? geometry.vertices : [];
  const point = (geometry.start || geometry.center || vertices[0] || {}) as Record<string, unknown>;
  const end = (geometry.end || {}) as Record<string, unknown>;
  return {
    operation: operations[0] || '',
    index: 1,
    x: coordinate(point.x),
    y: coordinate(point.y),
    value:
      coordinate(geometry.radius, 1) ||
      Math.hypot(
        coordinate(end.x) - coordinate(point.x),
        coordinate(end.y) - coordinate(point.y),
      ) ||
      1,
    angle:
      (Math.atan2(
        coordinate(end.y) - coordinate(point.y),
        coordinate(end.x) - coordinate(point.x),
      ) *
        180) /
      Math.PI,
    closed: Boolean(geometry.closed),
  };
}

export function InspectorPanel({
  snapshot,
  document,
  editor,
  disabled,
  onReport,
  onClose,
}: {
  snapshot: EditorSnapshot;
  document: DrawingDocument | null;
  editor: ThreeEditorHandle | null;
  disabled: boolean;
  onReport: () => void;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const geometry = snapshot.nativeGeometry.geometry;
  const geometryKind = String(geometry?.kind || '').toLowerCase();
  const supportedOperations = snapshot.nativeGeometry.operations.filter((operation) =>
    nativeGeometryOperations[geometryKind]?.includes(operation),
  );
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [editError, setEditError] = useState('');
  const [geometryDraft, setGeometryDraft] = useState(() =>
    createGeometryDraft(geometry, supportedOperations),
  );
  const [geometryMessage, setGeometryMessage] = useState('');
  const formatNumber = (value: number) =>
    new Intl.NumberFormat(i18n.resolvedLanguage || i18n.language).format(value);

  function updateProperty(property: EditorProperty, value: string | number | boolean) {
    if (!editor) return;
    try {
      editor.setSelectionProperty(property.key, value);
      setDrafts((current) => {
        const next = { ...current };
        delete next[property.key];
        return next;
      });
      setEditError('');
    } catch (error) {
      setEditError(error instanceof Error ? error.message : String(error));
    }
  }

  function applyGeometry(preview: boolean) {
    if (!editor || !geometryDraft.operation) return;
    const change = {
      operation: geometryDraft.operation,
      index: Math.max(
        0,
        Math.floor(Number.isFinite(geometryDraft.index) ? geometryDraft.index : 1) - 1,
      ),
      point: { x: geometryDraft.x, y: geometryDraft.y },
      delta: { x: geometryDraft.x, y: geometryDraft.y },
      length: geometryDraft.value,
      angleDegrees: geometryDraft.angle,
      value: geometryDraft.value,
      closed: geometryDraft.closed,
    };
    try {
      editor.applyNativeGeometry(change, preview);
      setGeometryMessage(t(preview ? 'nativeGeometry.previewed' : 'nativeGeometry.applied'));
      setEditError('');
    } catch (error) {
      setEditError(error instanceof Error ? error.message : String(error));
      setGeometryMessage('');
    }
  }

  function cancelGeometry() {
    editor?.cancelNativeGeometry();
    setGeometryMessage(t('nativeGeometry.cancelled'));
    setEditError('');
  }

  function propertyLabel(property: EditorProperty) {
    const sharedKeys: Record<string, string> = {
      name: 'common.name',
      entityType: 'properties.entityType',
      handle: 'common.handle',
      layer: 'common.layer',
      fontWeight: 'properties.bold',
      fontStyle: 'properties.italic',
      fontUnderline: 'properties.fontUnderline',
    };
    return t(sharedKeys[property.key] || `properties.${property.key}`, {
      defaultValue: property.label,
    });
  }

  function propertyInput(property: EditorProperty) {
    const rawValue = drafts[property.key] ?? String(property.value);
    if (property.kind === 'boolean') {
      return (
        <input
          type="checkbox"
          aria-label={propertyLabel(property)}
          checked={Boolean(property.value)}
          disabled={disabled || !property.editable}
          onChange={(event) => updateProperty(property, event.target.checked)}
        />
      );
    }
    if (disabled || !property.editable) return <strong title={rawValue}>{rawValue}</strong>;

    const common = {
      'aria-label': propertyLabel(property),
      value: rawValue === '*VARIES*' ? '' : rawValue,
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
        setDrafts((current) => ({ ...current, [property.key]: event.target.value })),
      onBlur: (event: FocusEvent<HTMLInputElement | HTMLSelectElement>) => {
        const value = event.currentTarget.value;
        if (value !== '' && value !== String(property.value)) {
          updateProperty(property, property.kind === 'number' ? Number(value) : value);
        }
      },
      onKeyDown: (event: KeyboardEvent<HTMLInputElement | HTMLSelectElement>) => {
        event.stopPropagation();
        if (event.key === 'Enter') event.currentTarget.blur();
      },
    };

    if (property.kind === 'color') {
      return (
        <input
          type="color"
          aria-label={propertyLabel(property)}
          value={rawValue === '*VARIES*' ? '#ffffff' : rawValue}
          onChange={(event) => updateProperty(property, event.target.value)}
          onKeyDown={(event) => event.stopPropagation()}
        />
      );
    }
    if (property.key === 'textAlign') {
      return (
        <select {...common}>
          {(['left', 'center', 'right', 'justify'] as const).map((value) => (
            <option key={value} value={value}>
              {t(`properties.${value === 'center' ? 'centerAlign' : value}`)}
            </option>
          ))}
        </select>
      );
    }
    if (property.key === 'fontWeight' || property.key === 'fontStyle') {
      const options = property.key === 'fontWeight' ? ['normal', 'bold'] : ['normal', 'italic'];
      return (
        <select {...common}>
          {options.map((value) => (
            <option key={value} value={value}>
              {t(`properties.${value}`)}
            </option>
          ))}
        </select>
      );
    }
    return (
      <input
        type={property.kind === 'number' ? 'number' : 'text'}
        step={property.kind === 'number' ? 'any' : undefined}
        {...common}
      />
    );
  }

  return (
    <aside className="inspector-panel side-panel" aria-label={t('workspace.propertiesPanel')}>
      <div className="panel-heading">
        <span>
          <Icon name="properties" /> {t('properties.title')}
        </span>
        {snapshot.selection.length > 0 && (
          <div className="inspector-actions">
            <button
              className="icon-button"
              aria-label={t(
                snapshot.selection.every((object) => object.visible)
                  ? 'properties.hideSelected'
                  : 'properties.showSelected',
              )}
              title={t(
                snapshot.selection.every((object) => object.visible)
                  ? 'properties.hideSelected'
                  : 'properties.showSelected',
              )}
              disabled={disabled || !editor}
              onClick={() =>
                editor?.setSelectionVisible(!snapshot.selection.every((object) => object.visible))
              }
            >
              <Icon
                name={snapshot.selection.every((object) => object.visible) ? 'eyeOff' : 'eye'}
                size={15}
              />
            </button>
            <button
              className="icon-button"
              aria-label={t('properties.zoomSelected')}
              title={t('properties.zoomSelected')}
              disabled={disabled || !editor}
              onClick={() => editor?.zoomSelection()}
            >
              <Icon name="fit" size={15} />
            </button>
          </div>
        )}
        <button
          className="icon-button panel-close-button"
          aria-label={t('common.close')}
          onClick={onClose}
        >
          <Icon name="close" size={15} />
        </button>
      </div>
      <div className="inspector-body">
        <div className="eyebrow">{t('properties.selected')}</div>
        {snapshot.selection.length ? (
          <>
            <div className="selection-title">
              {t('common.objects', { count: snapshot.selection.length })}
            </div>
            {snapshot.selection.length > 1 && (
              <p className="muted">{t('properties.multiEditHint')}</p>
            )}
            <dl className="property-list">
              {snapshot.properties.map((property) => (
                <div key={property.key}>
                  <dt>{propertyLabel(property)}</dt>
                  <dd className={property.key === 'handle' ? 'mono' : undefined}>
                    {propertyInput(property)}
                  </dd>
                </div>
              ))}
            </dl>
            {editError && (
              <p className="native-geometry-error" role="alert">
                {editError}
              </p>
            )}
            {snapshot.selection.length === 1 && geometry && supportedOperations.length > 0 && (
              <section className="native-geometry-form" aria-label={t('nativeGeometry.title')}>
                <strong>
                  {t('nativeGeometry.title')} · {geometryKind.toUpperCase()}
                </strong>
                <label>
                  {t('nativeGeometry.operation')}
                  <select
                    value={geometryDraft.operation}
                    disabled={disabled || !editor}
                    onChange={(event) => {
                      setGeometryDraft((current) => ({
                        ...current,
                        operation: event.target.value,
                      }));
                      editor?.cancelNativeGeometry();
                      setGeometryMessage('');
                    }}
                  >
                    {supportedOperations.map((operation) => (
                      <option key={operation} value={operation}>
                        {t(`nativeGeometry.${operation}`)}
                      </option>
                    ))}
                  </select>
                </label>
                {['endpoint', 'moveVertex', 'insertVertex', 'removeVertex', 'moveSegment'].includes(
                  geometryDraft.operation,
                ) && (
                  <label>
                    {t('nativeGeometry.index')}
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={geometryDraft.index}
                      disabled={disabled || !editor}
                      onChange={(event) =>
                        setGeometryDraft((current) => ({
                          ...current,
                          index: Number(event.target.value),
                        }))
                      }
                    />
                  </label>
                )}
                {[
                  'endpoint',
                  'center',
                  'moveVertex',
                  'insertVertex',
                  'move',
                  'moveSegment',
                ].includes(geometryDraft.operation) && (
                  <>
                    <label>
                      {t(
                        ['move', 'moveSegment'].includes(geometryDraft.operation)
                          ? 'nativeGeometry.displacementX'
                          : 'nativeGeometry.x',
                      )}
                      <input
                        type="number"
                        step="any"
                        value={geometryDraft.x}
                        disabled={disabled || !editor}
                        onChange={(event) =>
                          setGeometryDraft((current) => ({
                            ...current,
                            x: Number(event.target.value),
                          }))
                        }
                      />
                    </label>
                    <label>
                      {t(
                        ['move', 'moveSegment'].includes(geometryDraft.operation)
                          ? 'nativeGeometry.displacementY'
                          : 'nativeGeometry.y',
                      )}
                      <input
                        type="number"
                        step="any"
                        value={geometryDraft.y}
                        disabled={disabled || !editor}
                        onChange={(event) =>
                          setGeometryDraft((current) => ({
                            ...current,
                            y: Number(event.target.value),
                          }))
                        }
                      />
                    </label>
                  </>
                )}
                {['lengthAngle', 'radius', 'diameter'].includes(geometryDraft.operation) && (
                  <label>
                    {t(
                      geometryDraft.operation === 'lengthAngle'
                        ? 'nativeGeometry.lengthFixed'
                        : `nativeGeometry.${geometryDraft.operation}`,
                    )}
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={geometryDraft.value}
                      disabled={disabled || !editor}
                      onChange={(event) =>
                        setGeometryDraft((current) => ({
                          ...current,
                          value: Number(event.target.value),
                        }))
                      }
                    />
                  </label>
                )}
                {geometryDraft.operation === 'lengthAngle' && (
                  <label>
                    {t('nativeGeometry.angle')}
                    <input
                      type="number"
                      step="any"
                      value={geometryDraft.angle}
                      disabled={disabled || !editor}
                      onChange={(event) =>
                        setGeometryDraft((current) => ({
                          ...current,
                          angle: Number(event.target.value),
                        }))
                      }
                    />
                  </label>
                )}
                {geometryDraft.operation === 'setClosed' && (
                  <label className="geometry-checkbox">
                    <input
                      type="checkbox"
                      checked={geometryDraft.closed}
                      disabled={disabled || !editor}
                      onChange={(event) =>
                        setGeometryDraft((current) => ({
                          ...current,
                          closed: event.target.checked,
                        }))
                      }
                    />
                    {t('nativeGeometry.closed')}
                  </label>
                )}
                {geometryMessage && (
                  <p className="muted" role="status">
                    {geometryMessage}
                  </p>
                )}
                <div className="native-geometry-actions">
                  <button
                    type="button"
                    disabled={disabled || !editor || !geometryDraft.operation}
                    onClick={() => applyGeometry(true)}
                  >
                    {t('nativeGeometry.preview')}
                  </button>
                  <button
                    type="button"
                    disabled={disabled || !editor || !geometryDraft.operation}
                    onClick={() => applyGeometry(false)}
                  >
                    {t('nativeGeometry.apply')}
                  </button>
                  <button type="button" disabled={disabled || !editor} onClick={cancelGeometry}>
                    {t('nativeGeometry.cancel')}
                  </button>
                </div>
              </section>
            )}
          </>
        ) : (
          <div className="selection-empty">
            <Icon name="cursor" size={26} />
            <p>{t('properties.empty')}</p>
          </div>
        )}
        <div className="eyebrow document-label">{t('properties.drawing')}</div>
        <dl className="property-list">
          <div>
            <dt>{t('properties.objectCount')}</dt>
            <dd>{formatNumber(snapshot.objectCount)}</dd>
          </div>
          <div>
            <dt>{t('common.layers')}</dt>
            <dd>{formatNumber(snapshot.layers.length)}</dd>
          </div>
          <div>
            <dt>{t('properties.format')}</dt>
            <dd>{document?.source.formatForm || '—'}</dd>
          </div>
          <div>
            <dt>{t('common.units')}</dt>
            <dd>{document?.metrics.units.unit || t('common.unknown')}</dd>
          </div>
        </dl>
        {document && (
          <div className="fidelity-note">
            <Icon name="info" size={17} />
            <strong>{t('properties.subset')}</strong>
            <p>{t('properties.subsetDescription')}</p>
            <button className="text-link" onClick={onReport}>
              {t('workspace.report')} <Icon name="chevron" size={13} />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
