"""Original static TrueType outlines, compiled to vector fill/contour buffers.

Reference: https://learn.microsoft.com/en-us/typography/opentype/spec/glyf
Font instructions are not executed; these are unhinted, scale-independent paths.
"""
from functools import lru_cache
import math
import struct
from .polygon import area
from .text_layout import font, glyph_font


@lru_cache(maxsize=8192)
def glyph_points(face,glyph,depth=0):
    if depth>32:raise ValueError('Composite glyph recursion limit')
    d=face.data;long=struct.unpack_from('>h',d,face.tables[b'head']+50)[0]
    a,b=struct.unpack_from('>II' if long else '>HH',d,face.tables[b'loca']+glyph*(4 if long else 2))
    if a==b:return ()
    p=face.tables[b'glyf']+a*(1 if long else 2);end=face.tables[b'glyf']+b*(1 if long else 2)
    def read(fmt):
        nonlocal p
        n=struct.calcsize('>'+fmt)
        if p+n>end:raise ValueError('Glyph read outside bounds')
        values=struct.unpack_from('>'+fmt,d,p);p+=n
        return values[0] if len(values)==1 else values
    count=read('h');read('hhhh')
    if count>=0:
        if count>1024:raise ValueError('Glyph contour limit')
        if not count:return ()
        ends=[read('H') for _ in range(count)];n=ends[-1]+1
        if n>32768:raise ValueError('Glyph point limit')
        instructions=read('H');p+=instructions
        flags=[]
        while len(flags)<n:
            flag=read('B');flags.extend([flag]*(1+read('B') if flag&8 else 1))
        if len(flags)!=n:raise ValueError('Glyph flag repeat exceeds points')
        coords=[]
        for short,same in ((2,16),(4,32)):
            current=0;axis=[]
            for flag in flags:
                delta=read('B')*(1 if flag&same else -1) if flag&short else 0 if flag&same else read('h')
                current+=delta;axis.append(current)
            coords.append(axis)
        result=[];start=0
        for stop in ends:
            result.append(tuple((coords[0][i],coords[1][i],bool(flags[i]&1)) for i in range(start,stop+1)));start=stop+1
        return tuple(result)
    result=[]
    for _ in range(1024):
        flags,child=read('HH');signed=bool(flags&2)
        args=read(('hh' if signed else 'HH') if flags&1 else ('bb' if signed else 'BB'))
        xx=yy=1.;xy=yx=0.
        if flags&8:xx=yy=read('h')/16384
        elif flags&64:xx,yy=[v/16384 for v in read('hh')]
        elif flags&128:xx,yx,xy,yy=[v/16384 for v in read('hhhh')]
        contours=[[(xx*x+xy*y,yx*x+yy*y,on) for x,y,on in ring] for ring in glyph_points(face,child,depth+1)]
        if signed:
            dx,dy=args
            if flags&2048:dx,dy=xx*dx+xy*dy,yx*dx+yy*dy
        else:
            parent=[p for ring in result for p in ring];points=[p for ring in contours for p in ring]
            if args[0]>=len(parent) or args[1]>=len(points):raise ValueError('Composite glyph point attachment unavailable')
            dx,dy=parent[args[0]][0]-points[args[1]][0],parent[args[0]][1]-points[args[1]][1]
        result.extend(tuple((x+dx,y+dy,on) for x,y,on in ring) for ring in contours)
        if not flags&32:return tuple(result)
    raise ValueError('Composite glyph component limit')


def flatten(ring,tolerance):
    expanded=[]
    for i,p in enumerate(ring):
        expanded.append(p);q=ring[(i+1)%len(ring)]
        if not p[2] and not q[2]:expanded.append(((p[0]+q[0])/2,(p[1]+q[1])/2,True))
    start=next(i for i,p in enumerate(expanded) if p[2]);points=expanded[start:]+expanded[:start];points.append(points[0])
    output=[[points[0][0],points[0][1],0.]]
    def curve(a,b,c,depth=0):
        if depth>=12 or math.hypot(b[0]-(a[0]+c[0])/2,b[1]-(a[1]+c[1])/2)/2<=tolerance:
            output.append([c[0],c[1],0.]);return
        ab=[(a[k]+b[k])/2 for k in (0,1)];bc=[(b[k]+c[k])/2 for k in (0,1)];mid=[(ab[k]+bc[k])/2 for k in (0,1)]
        curve(a,ab,mid,depth+1);curve(mid,bc,c,depth+1)
    i=1
    while i<len(points):
        p=points[i]
        if p[2]:output.append([p[0],p[1],0.]);i+=1
        else:curve(output[-1],p,points[i+1]);i+=2
    return output[:-1] if output[-1]==output[0] else output


def triangulate_glyph(rings):
    # Integrate nonzero winding across exact linear-edge slabs. Glyph holes
    # remain empty; no bridge can cut across H/T junctions or accent islands.
    edges=[(a,b) for ring in rings for a,b in zip(ring,ring[1:]+ring[:1]) if a[1]!=b[1]]
    levels=sorted({p[1] for ring in rings for p in ring});triangles=[]
    def x_at(edge,y):
        a,b=edge;return a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1])
    def slab(low,high,depth=0):
        mid=(low+high)/2
        active=sorted((edge for edge in edges if min(edge[0][1],edge[1][1])<mid<max(edge[0][1],edge[1][1])),key=lambda edge:x_at(edge,mid))
        for a,b in zip(active,active[1:]):
            d0=x_at(b,low)-x_at(a,low);d1=x_at(b,high)-x_at(a,high)
            if d0*d1 < -1e-8 and depth<16:
                cut=low+(high-low)*d0/(d0-d1);slab(low,cut,depth+1);slab(cut,high,depth+1);return
        winding=0;left=None
        for edge in active:
            before=winding;winding+=1 if edge[1][1]>edge[0][1] else -1
            if not before and winding:left=edge
            if before and not winding and left is not None:
                quad=[[x_at(left,low),low,0.],[x_at(edge,low),low,0.],[x_at(edge,high),high,0.],[x_at(left,high),high,0.]]
                for ids in ((0,1,2),(0,2,3)):
                    tri=[quad[i] for i in ids]
                    if abs(area(tri))>1e-9:triangles.append(tri)
    for low,high in zip(levels,levels[1:]):
        if high-low>1e-10:slab(low,high)
    return triangles


@lru_cache(maxsize=8192)
def glyph_mesh(face,char):
    rings=[flatten(list(ring),face.units/1024) for ring in glyph_points(face,face.glyph(ord(char)))]
    triangles=triangulate_glyph(rings) if rings else []
    contours=[p for ring in rings for a,b in zip(ring,ring[1:]+ring[:1]) for p in (a,b)]
    return triangles,contours


def compile_rows(layout,add_buffer,origins=None):
    result=[];origins=origins or {}
    for index,line in enumerate(layout['lines']):
        if not line:continue
        ox,oy=origins.get(index,[0.,0.]);positions=[];contours=[];groups=[]
        for c in line:
            face,_,_=font(c['family'],c['bold'],c['italic'])
            if not face:raise ValueError('Vector text font is unavailable')
            face=glyph_font(face,c['char'],c['bold'],c['italic'])
            triangles,edges=glyph_mesh(face,c['char']) if not c['char'].isspace() else ([],[])
            factor=c['fontSize']/face.units;w=c['widthFactor'];shear=math.tan(c.get('oblique',0.))
            def point(p):return [(p[0]*w+p[1]*shear)*factor+c['x']-ox,p[1]*factor+c['y']-oy,0.]
            start=len(positions)//3
            for tri in triangles:
                for p in tri:positions.extend(point(p))
            for p in edges:contours.extend(point(p))
            if c.get('underline'):
                left=c['x']-ox;right=left+c['advance'];top=c['y']-oy-c['fontSize']*.12;bottom=top-c['fontSize']*.045
                quad=[[left,bottom,0.],[right,bottom,0.],[right,top,0.],[left,top,0.]]
                for k in (0,1,2,0,2,3):positions.extend(quad[k])
                for a,b in zip(quad,quad[1:]+quad[:1]):contours.extend(a);contours.extend(b)
            count=len(positions)//3-start;color=c.get('rgb')
            if count:
                if groups and groups[-1]['rgb']==color:groups[-1]['count']+=count
                else:groups.append({'start':start,'count':count,'rgb':color})
        if len(positions)>6000000 or len(contours)>6000000:raise ValueError('Vector text row limit')
        if positions:result.append({'index':index,'origin':[ox,oy],'positions':add_buffer(positions),'contours':add_buffer(contours),'groups':groups})
    return result
