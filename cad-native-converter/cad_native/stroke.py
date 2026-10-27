"""Stroke units are explicit: geometric width differs from paper lineweight."""
import math
WEIGHTS=(0,5,9,13,15,18,20,25,30,35,40,50,53,60,70,80,90,100,106,120,140,158,200,211)

def millimetres(style):
    value=style.get('resolvedLineweightMm',style.get('lineweightMm'))
    if value is None:
        code=style.get('lineweightCode',31);value=WEIGHTS[code]/100 if isinstance(code,int) and 0<=code<len(WEIGHTS) else .25
    return max(0.,float(value)) if math.isfinite(float(value)) else .25

def width(style):
    # strokeWidth is in current geometry units, mm is in paper units.
    return max(0.,float(style['strokeWidth'])) if 'strokeWidth' in style else max(.5,millimetres(style)*96/25.4)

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
