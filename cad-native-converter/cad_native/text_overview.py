"""Persistent vector lettering for tiled drawings, with shared glyph instances.

Text is independent of geometry detail residency. One glyph outline is stored
once, rather than repeating its triangles for every character occurrence.
"""
from array import array
import gzip
import json
import math
import struct
from .geometry import IDENTITY, multiply, transform
from .text_layout import layout, font
from .text_vectors import glyph_mesh
from .svg import color
from .view import encode_compressed


def read_manifest(stream):
    header = stream.read(12)
    if header[:8] == b'CADVIEWZ':
        stream = gzip.GzipFile(fileobj=stream)
        header = stream.read(12)
    if header[:8] != b'CADVIEW1':
        raise ValueError('Invalid text source packet')
    size = struct.unpack('<I', header[8:])[0]
    if size > 96 * 1024 * 1024:
        raise ValueError('Text source manifest limit')
    return json.loads(stream.read(size))


class TextOverview:
    def __init__(self, origin, layers, source):
        self.origin = origin
        self.layers = layers
        self.source = source
        self.prototypes = {}
        self.groups = {}
        self.characters = 0
        self.labels = 0
        self.records = []
        self.label_ids = {}

    def add_packet(self, packet):
        entities={item['id']:item for item in packet.get('scene',{}).get('entities',[])}
        for item in packet.get('textSources',packet.get('texts',[])):
            source=entities.get(item.get('entityId'),{})
            self.add({**item,'handle':source.get('handle',item.get('handle',item.get('entityId',''))),'instancePath':source.get('instancePath',item.get('instancePath',[]))})

    def add(self, item):
        if not item.get('visible', True):
            return
        metrics = item.get('layout', {})
        if 'lines' not in metrics:
            metrics = layout(item['geometry'], item.get('textStyle', {}))
        label_id=len(self.records)
        bounds=metrics.get('inkBounds') or [0,0,0,0]
        corners=[transform(item['matrix'],[x,y,0.]) for x,y in ((bounds[0],bounds[1]),(bounds[2],bounds[1]),(bounds[2],bounds[3]),(bounds[0],bounds[3]))]
        self.records.append({'id':item.get('entityId',str(label_id)), 'handle':item.get('handle',item.get('entityId','')), 'instancePath':item.get('instancePath',[]), 'layerId':item['layerId'],
            'text':item.get('displayText',metrics.get('plainText','')), 'entityType':item['geometry']['kind'], 'geometry':item['geometry'], 'color':color(item.get('style',{}),False),
            'corners':[[point[k]-self.origin[k] for k in range(3)] for point in corners]})
        base = int(color(item.get('style', {}), False).lstrip('#'), 16)
        for line in metrics['lines']:
            for run in line:
                if run['char'].isspace():
                    continue
                face, _, _ = font(run['family'], run['bold'], run['italic'])
                if not face:
                    raise ValueError('Text overview font unavailable')
                prototype = (face.sha256, run['char'])
                if prototype not in self.prototypes:
                    triangles, _ = glyph_mesh(face, run['char'])
                    self.prototypes[prototype] = [v for tri in triangles for p in tri for v in (p[0] / face.units, p[1] / face.units, 0.)]
                if not self.prototypes[prototype]:
                    continue
                h = run['fontSize']
                local = list(IDENTITY)
                local[0], local[1], local[5] = h * run['widthFactor'], h * math.tan(run.get('oblique', 0.)), h
                local[3], local[7] = run['x'], run['y']
                world = list(multiply(item['matrix'], local))
                for axis in range(3):
                    world[axis * 4 + 3] -= self.origin[axis]
                key = (prototype, item['layerId'])
                matrices, colors = self.groups.setdefault(key, (array('f'), array('f')))
                self.label_ids.setdefault(key,array('f')).append(label_id)
                matrices.extend(world[c * 4 + r] for r in range(4) for c in range(4))
                rgb = run.get('rgb')
                rgb = base if rgb is None else rgb
                # THREE.Color inputs are sRGB; instanceColor is linear.
                for shift in (16, 8, 0):
                    v = ((rgb >> shift) & 255) / 255
                    colors.append(v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4)
                self.characters += 1
        self.labels += 1

    def write(self, destination):
        import sys
        parts = []
        offset = 0
        def buffer(values):
            nonlocal offset
            values = array('f', values)
            if sys.byteorder != 'little': values.byteswap()
            raw = values.tobytes()
            result = {'offset': offset, 'length': len(values), 'type': 'Float32Array', 'itemSize': 3}
            parts.append(raw)
            offset += len(raw)
            return result
        prototypes = {key: buffer(points) for key, points in self.prototypes.items()}
        instances = []
        for (prototype, layer), (matrices, colors) in self.groups.items():
            # Keep every descriptor below the ordinary packet bounds limit.
            for first in range(0, len(colors) // 3, 100000):
                count = min(100000, len(colors) // 3 - first)
                instances.append({'positions': prototypes[prototype], 'matrices': buffer(matrices[first * 16:(first + count) * 16]),
                    'colors': buffer(colors[first * 3:(first + count) * 3]), 'labelIds':buffer(self.label_ids[(prototype,layer)][first:first+count]), 'count': count, 'layerId': layer})
        manifest = {'schemaVersion': 'threejsview-v1', 'coordinates': {'origin': self.origin, 'viewToWcs': list(IDENTITY)},
            'scene': {'source': {**self.source, 'largeDetailTile': 'persistent-text'}, 'layers': self.layers, 'entities': []},
            'objects': [], 'texts': [], 'fonts': [], 'textInstances': instances, 'textLabels':self.records,
            'textOverview': {'version': 1, 'labels': self.labels, 'characters': self.characters, 'alwaysVisible': True}}
        encode_compressed(destination, manifest, parts)
        return manifest
