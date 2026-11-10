"""CAD scene data carried inside our own SVG/PDF exports.

A plot is only display geometry: re-reading it yields polylines and glyph runs on one
layer. Our writers also store the source entities (analytic geometry, text, layers,
styles, block paths) and tag every painted element with its entity id. The readers keep
an embedded entity only while its painted element is still present and, for SVG, still
has the fingerprint it was written with. Anything added, removed or edited by another
application falls back to ordinary geometry parsing, so embedded data never hides edits.
"""
import gzip
import hashlib
import json
import zlib
from .binary import DwgError

SCHEMA = 'cad-native-embedded-scene-v1'
MAX_EXPANDED = 256 * 1024 * 1024
SCENE_KEYS = ('units', 'display', 'linetypes', 'layers', 'entities', 'groups', 'inserts')


def fingerprint(signatures):
    """Stable digest of the painted elements of one entity, in document order."""
    digest = hashlib.sha256()
    for signature in signatures:
        digest.update(signature.encode('utf-8'))
        digest.update(b'\x1f')
    return digest.hexdigest()[:24]


def pack(scene, emitted):
    """Gzip JSON of the scene plus {entityId: fingerprint or None} for painted entities."""
    document = {'schemaVersion': SCHEMA, 'sourceFormat': scene.get('source', {}).get('format'),
                **{key: scene[key] for key in SCENE_KEYS if key in scene}, 'emitted': emitted}
    data = json.dumps(document, ensure_ascii=False, allow_nan=False, separators=(',', ':')).encode('utf-8')
    return gzip.compress(data, compresslevel=6, mtime=0)


def unpack(raw):
    """Decode embedded data with bounded expansion; None when absent or not ours."""
    from .view import strict_json, validate_scene
    if raw[:1] == b'{':
        data = raw  # a PDF stream already removed its own FlateDecode
        if len(data) > MAX_EXPANDED:
            raise DwgError('EMBEDDED_SCENE_LIMIT')
    else:
        try:
            decoder = zlib.decompressobj(31 if raw[:2] == b'\x1f\x8b' else 15)
            data = decoder.decompress(raw, MAX_EXPANDED + 1)
        except zlib.error:
            return None
        if len(data) > MAX_EXPANDED or not decoder.eof:
            raise DwgError('EMBEDDED_SCENE_LIMIT')
    try:
        document = strict_json(data)
    except (ValueError, UnicodeError, DwgError):
        return None
    if not isinstance(document, dict) or document.get('schemaVersion') != SCHEMA or not isinstance(document.get('emitted'), dict):
        return None
    validate_scene({'layers': document.get('layers', []), 'entities': document.get('entities', [])})
    return document


def merge(document, present, parsed, source_format):
    """Embedded entities still painted (and unchanged) plus everything parsed around them.

    present maps entity id -> fingerprint (SVG) or True (PDF) for tagged elements found.
    parsed is the reader's scene of untagged or changed content.
    """
    emitted = document['emitted']
    def kept(entity):
        mark = emitted.get(entity['id'], False)
        if mark is False:
            return True  # never painted (hidden, container, unsupported): nothing to compare
        found = present.get(entity['id'])
        return found is not None and (mark is None or found is True or found == mark)
    entities = [entity for entity in document.get('entities', []) if kept(entity)]
    restored = len(entities)
    used = {entity['layerId'] for entity in parsed['entities']}
    layers = list(document.get('layers', []))
    known = {layer['id'] for layer in layers}
    layers += [layer for layer in parsed['layers'] if layer['id'] in used and layer['id'] not in known]
    dropped = sum(1 for key in emitted if key not in present)
    changed = sum(1 for key, value in present.items() if key in emitted and value is not True and emitted[key] is not None and value != emitted[key])
    issues = [{'code': f'{source_format}_EMBEDDED_CAD_SCENE_RESTORED', 'entities': restored,
               'details': 'Entities, layers and block paths restored from data embedded by the CAD Native writer.'}]
    if dropped or changed:
        issues.append({'code': f'{source_format}_EMBEDDED_CAD_SCENE_EDITED', 'removed': dropped, 'changed': changed,
                       'details': 'Elements removed or changed outside CAD Native are read from the file geometry.'})
    scene = {**parsed, 'layers': layers, 'entities': entities + parsed['entities'],
             'issues': parsed.get('issues', []) + issues}
    for key in ('units', 'display', 'linetypes', 'groups', 'inserts'):
        if key in document:
            scene[key] = document[key] if key != 'linetypes' else document[key] + parsed.get('linetypes', [])
    return scene
