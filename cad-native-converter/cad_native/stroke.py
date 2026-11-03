"""Stroke units are explicit: geometric width differs from paper lineweight.

Lineweight is paper ink in millimetres (plotted absolute, as AutoCAD model-space
plots with object lineweights on). strokeWidth/polyline widths are drawing units
and follow the geometry transform. 0 mm is a device hairline, never 'no ink'."""
import math
WEIGHTS=(0,5,9,13,15,18,20,25,30,35,40,50,53,60,70,80,90,100,106,120,140,158,200,211)
DEFAULT_MM=.25  # LWDEFAULT registry default; the drawing does not store it.
BYLAYER,BYBLOCK,DEFAULT=-1,-2,-3  # DXF 370 enums; DWG index 29/30/31.
POINT_MM=72/25.4

def millimetres(style):
    value=style.get('resolvedLineweightMm',style.get('lineweightMm'))
    if value is None:
        code=style.get('lineweightCode');value=WEIGHTS[code]/100 if type(code)==int and 0<=code<len(WEIGHTS) else DEFAULT_MM
    try:value=float(value)
    except (TypeError,ValueError):return DEFAULT_MM
    return max(0.,value) if math.isfinite(value) else DEFAULT_MM

def geometric_scale(matrix):
    """Top-view linear scale of an entity matrix (row-major); geometric widths follow it."""
    if not matrix:return 1.
    value=math.sqrt(abs(matrix[0]*matrix[5]-matrix[1]*matrix[4]))
    return value if math.isfinite(value) else 1.

def paper_points(style,scale,matrix=None):
    """Plotted width in points: lineweight is absolute paper mm; strokeWidth is drawing units."""
    if 'strokeWidth' in style:
        try:value=float(style['strokeWidth'])
        except (TypeError,ValueError):value=0.
        return max(0.,value)*geometric_scale(matrix)*scale if math.isfinite(value) else 0.
    return millimetres(style)*POINT_MM

def cap_join(style):
    """CAD lineweights plot with round caps/joins; PDF/SVG sources keep their own."""
    cap=style.get('linecap','round');join=style.get('linejoin','round')
    return (cap if cap in ('butt','round','square') else 'round'),(join if join in ('miter','round','bevel') else 'round')

def enumerated(mm):
    """Nearest standard lineweight in 1/100 mm: DXF 370 and DWG lineweight index values."""
    hundredths=max(0.,float(mm))*100 if math.isfinite(float(mm)) else DEFAULT_MM*100
    return min(WEIGHTS,key=lambda w:(abs(w-hundredths),w))

def layer_code(layer):
    """DXF 370 of a LAYER record from DWG flags or a DXF-read lineweight."""
    flags=layer.get('flags');code=flags.get('lineweightCode') if isinstance(flags,dict) else layer.get('lineweightCode')
    if type(code)==int and 0<=code<len(WEIGHTS):return WEIGHTS[code]
    if code in (29,30,31) or layer.get('lineweightMm') is None:return DEFAULT
    return enumerated(layer['lineweightMm'])

def layer_millimetres(layer):
    code=layer_code(layer);return DEFAULT_MM if code<0 else code/100

def dxf_code(style,layer=None):
    """DXF group 370: keep ByLayer/Default when they reproduce the resolved width; ByBlock
    is resolved because expanded output has no block. Geometric strokes are not lineweights."""
    code=style.get('lineweightCode');mm=millimetres(style)
    native=any(k in style for k in ('lineweightCode','lineweightMm','resolvedLineweightMm'))
    if not native and 'strokeWidth' in style:return 0 if paper_points(style,1.)<=0 else DEFAULT
    if code==29 and layer is not None and abs(layer_millimetres(layer)-mm)<1e-9:return BYLAYER
    if code==31 and abs(mm-DEFAULT_MM)<1e-9:return DEFAULT
    return enumerated(mm) if native else DEFAULT

def index(value):
    """DWG lineweight index (0-23, 29 ByLayer, 30 ByBlock, 31 Default) for a DXF 370 value."""
    return {BYLAYER:29,BYBLOCK:30,DEFAULT:31}.get(value,WEIGHTS.index(enumerated(value/100)) if value>=0 else 31)

def width(style):
    # Legacy screen-pixel width (96 dpi); exports use paper_points with a plot scale.
    return max(0.,float(style['strokeWidth'])) if 'strokeWidth' in style else millimetres(style)*96/25.4

def ribbon(points,start,end):
    """Local OCS polyline strip; preserve variable endpoint widths."""
    quads=[]
    for i,(a,b) in enumerate(zip(points,points[1:])):
        dx,dy=b[0]-a[0],b[1]-a[1];length=math.hypot(dx,dy)
        if length<1e-12:continue
        wa=(start+(end-start)*i/(len(points)-1))/2;wb=(start+(end-start)*(i+1)/(len(points)-1))/2
        nx,ny=-dy/length,dx/length
        quads.append([[a[0]+nx*wa,a[1]+ny*wa,a[2]],[a[0]-nx*wa,a[1]-ny*wa,a[2]],[b[0]-nx*wb,b[1]-ny*wb,b[2]],[b[0]+nx*wb,b[1]+ny*wb,b[2]]])
    return quads


def arc_ribbon(frame,start,end,segments):
    """Radial arc offsets share vertices; a collapsed inner edge becomes a sector."""
    radius=math.hypot(*frame['axisX']);center=frame['center'];rings=[]
    for i in range(segments+1):
        t=i/segments;angle=frame['start']+frame['sweep']*t;half=(start+(end-start)*t)/2
        direction=[(frame['axisX'][k]*math.cos(angle)+frame['axisY'][k]*math.sin(angle))/radius for k in range(3)]
        rings.append([[center[k]+direction[k]*max(0.,r) for k in range(3)] for r in (radius+half,radius-half)])
    return [[a[0],a[1],b[1],b[0]] for a,b in zip(rings,rings[1:])]
