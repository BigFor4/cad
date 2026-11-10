"""Rebuild BLOCK definitions and INSERT references from expanded block occurrences.

Scenes carry every block member as an expanded occurrence (world matrix plus the path of
INSERT handles that placed it) and, separately, the INSERT records themselves. Writers that
support blocks regroup members under their INSERT: a member's definition coordinates are the
INSERT's inverse world matrix applied to its world matrix. Instances whose content is
identical share one definition. An INSERT that cannot be expressed as OCS insertion,
rotation and scale (shear, singular, MINSERT arrays, dimension/leader blocks) is expanded
into its parent, so no geometry depends on an unverifiable reconstruction.
"""
import hashlib
import json
import math
import re
from .binary import DwgError
from .geometry import insert_matrix, inverse, multiply, normalize, ocs, transform


def close(a, b, tolerance=1e-9):
    scale = max(1., max(abs(v) for v in a[:12]))
    return all(abs(x - y) <= tolerance * scale for x, y in zip(a[:12], b[:12]))


def insert_parameters(local, insert):
    """OCS insertion/scale/rotation/normal whose INSERT matrix equals local, or None."""
    g = insert.get('geometry') or {}
    base = list(insert.get('basePoint') or [0., 0., 0.])
    original = {k: g[k] for k in ('insertion', 'scale', 'rotation', 'normal') if k in g}
    try:
        if len(original) == 4 and close(list(insert_matrix(original, base)), list(local)):
            return original  # unchanged reference: keep the source values exactly
        normal = normalize([local[2], local[6], local[10]])
        frame = ocs(normal); back = inverse(frame); m = multiply(back, local)
    except (DwgError, ZeroDivisionError, KeyError, TypeError):
        return None
    sx = math.hypot(m[0], m[4]); angle = math.atan2(m[4], m[0]); c, s = math.cos(angle), math.sin(angle)
    sy = -m[1] * s + m[5] * c; sz = m[10]
    if min(abs(sx), abs(sy), sz) <= 1e-12:
        return None
    t = transform(back, [local[3], local[7], local[11]], True)
    shift = [c * sx * base[0] - s * sy * base[1], s * sx * base[0] + c * sy * base[1], sz * base[2]]
    params = {'insertion': [t[0] + shift[0], t[1] + shift[1], t[2] + shift[2]], 'scale': [sx, sy, sz],
              'rotation': angle % (2 * math.pi), 'normal': normal}
    return params if close(list(insert_matrix(params, base)), list(local), 1e-7) else None


def block_name(name, used):
    name = re.sub(r'[<>/\\":;?*=|,`\x00-\x1f]', '_', str(name or 'BLOCK').lstrip('*'))[:200] or 'BLOCK'
    candidate, index = name, 1
    while candidate.casefold() in used:
        index += 1; candidate = f'{name}${index}'
    used.add(candidate.casefold())
    return candidate


def signature(value):
    def rounded(item):
        if isinstance(item, float):
            return round(item, 9) + 0.
        if isinstance(item, list):
            return [rounded(v) for v in item]
        if isinstance(item, dict):
            return {k: rounded(v) for k, v in item.items()}
        return item
    return hashlib.sha256(json.dumps(rounded(value), sort_keys=True, separators=(',', ':')).encode()).hexdigest()


MEMBER_KEYS = ('geometry', 'matrix', 'layerId', 'visible', 'style', 'textStyle', 'nativeType', 'blockMember')


def plan(scene):
    """Model-space entities, top-level INSERTs and definitions (children first)."""
    entities = scene['entities']
    records = scene.get('inserts')
    if records is None:
        records = [e for e in entities if (e.get('geometry') or {}).get('kind') == 'INSERT']
    layers = {layer['id'] for layer in scene['layers']}
    nodes = {}
    for record in records:
        g = record.get('geometry') or {}
        path = [str(p) for p in record.get('instancePath') or []]
        if g.get('kind') != 'INSERT' or any('[' in p or ':' in p for p in path):
            continue
        key = tuple(path + [str(record['handle'])])
        nodes[key] = {'key': key, 'insert': record, 'members': [], 'children': [], 'valid': True}

    def owner(path):
        for depth in range(len(path), 0, -1):
            node = nodes.get(tuple(path[:depth]))
            if node is not None and node['valid']:
                return node
        return None

    expanded = 0
    for key in sorted(nodes, key=len):
        node = nodes[key]; parent = owner(key[:-1])
        reference = parent['insert']['matrix'] if parent else None
        try:
            local = node['insert']['matrix'] if parent is None else multiply(inverse(reference), node['insert']['matrix'])
        except DwgError:
            local = None
        node['params'] = insert_parameters(local, node['insert']) if local is not None else None
        if node['params'] is None:
            node['valid'] = False; expanded += 1
            continue
        node['parent'] = parent
        if parent is not None:
            parent['children'].append(node)
    top, roots = [], [node for node in nodes.values() if node['valid'] and node.get('parent') is None]
    for entity in entities:
        g = entity.get('geometry') or {}
        path = tuple(str(p) for p in entity.get('instancePath') or [])
        if g.get('kind') in ('INSERT', 'MINSERT') and path + (str(entity.get('handle')),) in nodes and nodes[path + (str(entity.get('handle')),)]['valid']:
            continue  # written as an INSERT record
        node = owner(path)
        if node is None:
            top.append(entity); continue
        direct = node['key'] == path
        member = {**entity, 'blockMember': direct}
        if direct and entity.get('nativeLayerId') in layers:
            member['layerId'] = entity['nativeLayerId']  # layer 0 inside the definition
        member['matrix'] = list(multiply(inverse(node['insert']['matrix']), entity.get('matrix', [1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1.])))
        node['members'].append(member)

    definitions = {}
    order = []
    used = set()

    def define(node):
        children = [(define(child), child) for child in node['children']]
        insert = node['insert']
        content = {'name': insert.get('blockName'), 'base': insert.get('basePoint') or [0., 0., 0.], 'units': units(insert),
                   'members': sorted(signature({k: m.get(k) for k in MEMBER_KEYS}) for m in node['members']),
                   'children': sorted(signature([key, child['params'], child_style(child), child_layer(child, layers)]) for key, child in children)}
        key = signature(content)
        if key not in definitions:
            name = insert.get('blockName') or 'BLOCK'
            definitions[key] = {'key': key, 'name': block_name(name, used), 'anonymous': False,
                                'base': list(content['base']), 'insertUnits': content['units'], 'members': node['members'],
                                'inserts': [(child_key, child) for child_key, child in children]}
            order.append(key)
        node['definition'] = key
        return key

    for root in roots:
        define(root)
    return {'top': top, 'roots': [(root['definition'], root) for root in roots],
            'definitions': [definitions[key] for key in order], 'expanded': expanded}


def units(insert):
    value = insert.get('blockInsertUnits', 0)
    return value if type(value) is int and 0 <= value <= 24 else 0


def child_style(node):
    """An INSERT keeps its source ink: ByLayer/ByBlock resolve exactly as in the source."""
    return {k: v for k, v in (node['insert'].get('style') or {}).items() if k not in ('resolvedAci', 'resolvedRgb')}


def child_layer(node, layers):
    insert = node['insert']
    if node.get('parent') is not None and insert.get('nativeLayerId') in layers:
        return insert['nativeLayerId']
    return insert.get('layerId')
