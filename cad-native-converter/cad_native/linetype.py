"""Original bounded dash/text placement along decoded local polylines."""
import bisect
import math
from .binary import DwgError


def stroke(paths, pattern, scale):
    dashes=pattern.get('dashes',[])
    period=sum(abs(d['length']) for d in dashes)*scale
    if not math.isfinite(period) or period<=1e-12:
        return paths,[]
    output,texts=[],[]
    for path in paths:
        if len(path)<2:continue
        distances=[0.]
        for a,b in zip(path,path[1:]):distances.append(distances[-1]+math.dist(a,b))
        length=distances[-1]
        if not length:continue
        cycles=math.ceil(length/period)
        if cycles*len(dashes)>100000:raise DwgError('LINETYPE_OUTPUT_LIMIT')
        def point(s):
            i=min(len(path)-2,max(0,bisect.bisect_right(distances,s)-1))
            while i<len(path)-2 and distances[i+1]-distances[i]<1e-12:i+=1
            span=distances[i+1]-distances[i]
            t=(s-distances[i])/span if span else 0.
            return [path[i][k]+t*(path[i+1][k]-path[i][k]) for k in range(3)],i
        for cycle in range(cycles):
            cursor=cycle*period
            for dash in dashes:
                stop=cursor+abs(dash['length'])*scale
                if cursor>length:break
                if dash['length']>=0:
                    finish=min(length,stop if stop>cursor else cursor+scale*.01)
                    a,first=point(cursor);b,last=point(finish)
                    output.append([a,*path[first+1:last+1],b])
                if dash.get('text') and stop<=length:
                    anchor,index=point(stop)
                    delta=[path[index+1][k]-path[index][k] for k in range(3)]
                    angle=0. if dash['flags']&1 else math.atan2(delta[1],delta[0])
                    # Offset is in line coordinates, independently of the text rotation.
                    theta=math.atan2(delta[1],delta[0]);x,y=dash['offset']
                    anchor[0]+=scale*(x*math.cos(theta)-y*math.sin(theta))
                    anchor[1]+=scale*(x*math.sin(theta)+y*math.cos(theta))
                    texts.append({'kind':'TEXT','text':dash['text'],'insertion':anchor,'normal':[0,0,1],
                        'rotation':angle+dash.get('rotation',0.),'height':dash['scale']*scale,
                        'widthFactor':dash.get('widthFactor',1.),'fontName':dash.get('fontName','Arial'),
                        'coordinateSpace':'OCS','horizontalAlign':0,'verticalAlign':0})
                cursor=stop
    return output,texts
