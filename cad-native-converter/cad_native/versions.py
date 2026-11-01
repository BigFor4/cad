"""Format recognition is deliberately distinct from native decoding coverage."""
VERSIONS = {
    'AC1002': 'Release 2.5', 'AC1003': 'Release 2.6', 'AC1004': 'Release 9',
    'AC1006': 'Release 10', 'AC1009': 'R11 / R12', 'AC1012': 'R13',
    'AC1014': 'R14', 'AC1015': '2000 / 2000i / 2002',
    'AC1018': '2004–2006', 'AC1021': '2007–2009', 'AC1024': '2010–2012',
    'AC1027': '2013–2017', 'AC1032': '2018–2027',
}
READABLE = frozenset(('AC1021', 'AC1024', 'AC1032'))


def capabilities():
    from .conversion import FORMATS,READERS,WRITERS
    return {
        'engine': 'original-python-reader-0.1', 'complete': False,
        'autocadComparisonVerified': False,
        'versions': [dict(header=code, autocad=release, recognized=True,
                          read='partial' if code in READABLE else 'not-implemented',
                          svg='partial' if code in READABLE else 'not-implemented',
                          write='geometry-subset' if code=='AC1032' else False) for code, release in VERSIONS.items()],
        'operations': {'uploadDwg': True, 'asyncRead': True, 'jsonArtifacts': True,
                       'svgPreview': True, 'strictExport': False, 'dwgWrite': True,
                       'dwgSourcePassthrough': True,
                       'svgToDwg': True, 'resourceUpload': False},
        'schemaVersion': 'reader-0.1',
        'formatPairApi':True,'formatKeys':list(FORMATS),'sourceReaders':list(READERS),'targetWriters':list(WRITERS),
        'conversionProfiles':{'DWG':'ac1032-edited-scene-geometry-v1','SVG':'static-2d-subset','DXF':'ascii-ac1024-geometry-subset','THREEJSVIEW':'diagnostic-analytic-0.1','PDF':'vector-pdf-2d-subset'},
        'displayReaders':{'DWF':'DWF6 ZIP/W2D 2D plot subset; no DWFx or 3D DWF',
                          'ACIS':'SAB v2 straight/elliptic edges and analytic sphere isocurves; no BRep tessellation'},
        'largeDrawingDisplay':{'profile':'large-vector-tiles-0.1','automaticDwgThresholdBytes':24*1024*1024,
                              'readOnly':False,'editing':'lazy-entity-overlays','maxTiles':2048,'maxExpandedPacketBytes':512*1024*1024,
                              'viewportDetailTileLimit':4,'nativeExport':'ac1032-geometry-subset','complete':False},
        'routes':[{'formatForm':a,'formatTo':b,'implemented':(a=='DWG' and b=='DWG') or (a in READERS and b in WRITERS),
                   'complete':a=='DWG' and b=='DWG'} for a in FORMATS for b in FORMATS if a!=b or (a,b)==('DWG','DWG')],
    }
