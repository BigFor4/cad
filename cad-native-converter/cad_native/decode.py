"""Native field decoders. Unsupported types stay in inventory; no guessed geometry."""

import hashlib
import math
from .binary import DwgError
from .hatch import hatch


def count(value, limit=1000000):
    if not 0 <= value <= limit:
        raise DwgError(f"Count outside resource budget: {value}")
    return value


def common(frame, modern=True):
    r = frame.bits
    result = frame.metadata()
    result['extendedData'] = []
    size = r.bs()
    while size:
        count(size, 65535)
        app = r.handle(frame.handle)
        payload = r.raw(size)
        result['extendedData'].append({'appHandle':f'{app:X}','rawHex':payload.hex()})
        size = r.bs()
    if frame.is_entity:
        if r.read(1):
            size = count(r.u32() if frame.version=='AC1021' else r.bll(), 64 * 1024 * 1024)
            payload = r.raw(size)
            result['proxyGraphics'] = {'size':size,'sha256':hashlib.sha256(payload).hexdigest(),'decoded':False}
            if frame.type=='MULTILEADER':
                from .proxy_display import read as read_proxy_display
                try:
                    result['proxyDisplay']=read_proxy_display(payload)
                except DwgError as error:
                    result['proxyGraphics']['displayError']=str(error)
        result['entityMode'] = r.read(2)
    reactors = count(r.bl())
    missing = r.read(1)
    result['hasDataStore'] = bool(r.read(1)) if modern else False
    if frame.is_entity:
        color = r.bs() & 65535
        style = {'aci':color & 511,'colorFlags':color & ~511}
        if color & 0x8000 and not color & 0x4000:
            style['rgb'] = r.bl() & 0xFFFFFF
        if color & 0x2000:
            style['transparency'] = r.bl() & 0xFFFFFFFF
        style['linetypeScale'] = r.bd()
        lt, plot, material = r.read(2), r.read(2), r.read(2)
        style.update(linetypeMode=lt,plotStyleMode=plot,materialMode=material,shadowFlags=r.u8())
        visual = [r.read(1) for _ in range(3)] if frame.version!='AC1021' else []
        result['invisible'] = bool(r.bs() & 1)
        style['lineweightCode'] = r.u8()
        result['style'] = style
    else:
        color, lt, plot, material, visual = 0, 0, 0, 0, []
    result['ownerHandle'] = frame.reference() if not frame.is_entity or result['entityMode'] == 0 else None
    result['reactorHandles'] = [frame.reference() for _ in range(reactors)]
    result['extensionDictionaryHandle'] = None if missing else frame.reference()
    if frame.is_entity:
        if color & 0x4000:
            result['style']['colorBookHandle'] = frame.reference()
        result['layerHandle'] = frame.reference()
        if lt == 3:
            result['style']['linetypeHandle'] = frame.reference()
        if material == 3:
            result['style']['materialHandle'] = frame.reference()
        if plot == 3:
            result['style']['plotStyleHandle'] = frame.reference()
        for enabled, name in zip(visual, ('fullVisualStyle','faceVisualStyle','edgeVisualStyle')):
            if enabled:
                result['style'][name] = frame.reference()
    return result


def cmc(frame):
    r = frame.bits
    aci, rgb, flags = r.bs(), r.bl() & 0xFFFFFFFF, r.u8()
    value = {'aci':aci,'encodedRgb':rgb,'rgb':rgb & 0xFFFFFF,'colorMethod':rgb >> 24}
    if flags & 1:
        value['colorName'] = frame.strings.tu()
    if flags & 2:
        value['bookName'] = frame.strings.tu()
    return value


def decode(frame, modern=True):
    value = common(frame, modern)
    r, s, kind = frame.bits, frame.strings, frame.type
    value['decodeStatus'] = 'decoded'
    if kind=='DICTIONARYVAR':
        value.update(schemaNumber=r.u8(),value=s.tu())
    elif kind=='SCALE':
        value.update(scaleFlags=r.bs(),name=s.tu(),paperUnits=r.bd(),drawingUnits=r.bd(),unitScale=bool(r.read(1)))
    elif kind=='ACDB_BLKREFOBJECTCONTEXTDATA_CLASS':
        version=r.bs()
        if version!=4:
            value.update(decodeStatus='unsupported',unsupportedReason='Annotation context version unsupported')
        else:
            value.update(contextVersion=version,defaultContext=bool(r.read(1)),rotation=r.bd(),insertion=r.point(),scale=[r.bd() for _ in range(3)],scaleHandle=frame.reference())
            if not all(math.isfinite(x) for x in [value['rotation'],*value['insertion'],*value['scale']]) or any(abs(x)<1e-12 for x in value['scale']):raise DwgError('Invalid annotation placement')
    elif kind in ('3DSOLID','BODY','REGION','PLANESURFACE'):
        from .acis_display import read_entity
        try:
            geometry,coverage=read_entity(frame)
            value.update(geometry=geometry,acisDisplay=coverage,displayOnly=True,decodeStatus='partial',
                unsupportedReason='ACIS native edge display; BRep surfaces/editing not implemented')
        except DwgError as error:
            if 'UNSUPPORTED' not in str(error):raise
            value.update(decodeStatus='unsupported',unsupportedReason=str(error))
    elif kind == 'LINE':
        zzero = r.read(1)
        x = r.double(); ex = r.dd(x)
        y = r.double(); ey = r.dd(y)
        z = 0.0 if zzero else r.double()
        ez = 0.0 if zzero else r.dd(z)
        value['geometry'] = {'kind':kind,'start':[x,y,z],'end':[ex,ey,ez],'thickness':r.thickness(),'normal':r.extrusion(),'coordinateSpace':'WCS'}
    elif kind in ('CIRCLE','ARC'):
        g = {'kind':kind,'center':r.point(),'radius':r.bd(),'thickness':r.thickness(),'normal':r.extrusion(),'coordinateSpace':'OCS'}
        if kind == 'ARC':
            g.update(startAngle=r.bd(),endAngle=r.bd())
        if g['radius'] <= 0:
            raise DwgError("Non-positive circle radius")
        value['geometry'] = g
    elif kind == 'ELLIPSE':
        value['geometry'] = {'kind':kind,'center':r.point(),'majorAxis':r.point(),'normal':r.point(),'ratio':r.bd(),'startParameter':r.bd(),'endParameter':r.bd(),'coordinateSpace':'WCS'}
    elif kind == 'POINT':
        value['geometry'] = {'kind':kind,'point':r.point(),'thickness':r.thickness(),'normal':r.extrusion(),'xAxisAngle':r.bd(),'coordinateSpace':'WCS'}
    elif kind in ('INSERT','MINSERT') or (kind=='ACAD_TABLE' and frame.version=='AC1021'):
        p = r.point()
        flags = r.read(2)
        if flags == 3:
            scale = [1.0,1.0,1.0]
        elif flags == 1:
            scale = [1.0,r.dd(1.0),r.dd(1.0)]
        elif flags == 2:
            scale = [r.double()] * 3
        else:
            x = r.double(); scale = [x,r.dd(x),r.dd(x)]
        g = {'kind':'INSERT' if kind=='ACAD_TABLE' else kind,'insertion':p,'scale':scale,'rotation':r.bd(),'normal':r.point(),'coordinateSpace':'OCS'}
        attributes = r.read(1)
        number = count(r.bl()) if attributes else 0
        if kind == 'MINSERT':
            g.update(columns=r.bs(),rows=r.bs(),columnSpacing=r.bd(),rowSpacing=r.bd())
        value['geometry'] = g
        value['blockHandle'] = frame.reference()
        value['attributeHandles'] = [frame.reference() for _ in range(number)]
        if attributes:
            value['sequenceEndHandle'] = frame.reference()
        if kind=='ACAD_TABLE':
            # R21 tables inherit INSERT. Only the documented placement and
            # generated *T display block are read; cell data remains native.
            value.update(displayOnly=True,decodeStatus='partial',
                unsupportedReason='Table display block only; native cell editing/writing is not implemented')
    elif kind == 'LWPOLYLINE':
        flags = r.bs()
        width = r.bd() if flags & 4 else 0.0
        elevation = r.bd() if flags & 8 else 0.0
        thickness = r.bd() if flags & 2 else 0.0
        normal = r.point() if flags & 1 else [0.0,0.0,1.0]
        n = count(r.bl())
        nb = count(r.bl()) if flags & 16 else 0
        ni = count(r.bl()) if flags & 1024 else 0
        nw = count(r.bl()) if flags & 32 else 0
        if any(k > n for k in (nb,ni,nw)):
            raise DwgError("Polyline attribute count exceeds vertices")
        points = [[r.double(),r.double(),elevation]] if n else []
        for _ in range(max(0,n-1)):
            points.append([r.dd(points[-1][0]),r.dd(points[-1][1]),elevation])
        bulges = [r.bd() for _ in range(nb)]
        ids = [r.bl() for _ in range(ni)]
        widths = [[r.bd(),r.bd()] for _ in range(nw)]
        value['geometry'] = {'kind':kind,'vertices':points,'bulges':bulges,'vertexIds':ids,'widths':widths,'constantWidth':width,'closed':bool(flags & 512),'plinegen':bool(flags & 256),'normal':normal,'thickness':thickness,'coordinateSpace':'OCS','nativeFlags':flags}
    elif kind=='VERTEX_2D':
        flags=r.u8();point=r.point();start_width=r.bd()
        end_width=abs(start_width) if start_width<0 else r.bd()
        g={'kind':kind,'flags':flags,'point':point,'startWidth':abs(start_width),'endWidth':end_width,'bulge':r.bd(),'coordinateSpace':'BLOCK_LOCAL'}
        if frame.version!='AC1021':g['vertexId']=r.bl()
        g['tangentAngle']=r.bd();value['geometry']=g
    elif kind=='POLYLINE_2D':
        g={'kind':kind,'flags':r.bs(),'curveType':r.bs(),'startWidth':r.bd(),'endWidth':r.bd(),'thickness':r.thickness(),'elevation':r.bd(),'normal':r.extrusion(),'coordinateSpace':'OCS'}
        value['vertexHandles']=[frame.reference() for _ in range(count(r.bl()))]
        value['sequenceEndHandle']=frame.reference();value['geometry']=g
    elif kind=='WIPEOUTVARIABLES':
        value['frame']=r.bs()
        if value['frame'] not in (0,1,2):raise DwgError('Invalid WIPEOUT frame setting')
    elif kind=='WIPEOUT':
        from .wipeout import read as read_wipeout
        value.update(geometry=read_wipeout(frame),displayOnly=True,decodeStatus='partial',
                     unsupportedReason='WIPEOUT boundary display only; draw-order masking not implemented')
        value['imageDefinitionHandle']=frame.reference()
        value['imageReactorHandle']=frame.reference()
    elif kind=='HATCH':
        value['geometry']=hatch(frame,count)
    elif kind in ('BLOCK','ENDBLK','SEQEND'):
        if kind == 'BLOCK':
            value['name'] = s.tu()
    elif kind == 'APPID':
        # Registered xdata application (e.g. AcDbDynamicBlockTrueName).
        value['name'] = s.tu()
        value['nativeXrefFlags'] = r.bs()
        value['unknownFlag'] = r.u8()
        value['xrefBlockHandle'] = frame.reference()
    elif kind == 'LAYER':
        value['name'] = s.tu()
        value['nativeXrefFlags'] = r.bs()
        flags = r.bs() & 65535
        value['flags'] = {'frozen':bool(flags & 1),'off':bool(flags & 2),'frozenInNewViewport':bool(flags & 4),'locked':bool(flags & 8),'plot':bool(flags & 16),'lineweightCode':(flags >> 5) & 31}
        value['color'] = cmc(frame)
        for field in ('xrefBlockHandle','plotStyleHandle','materialHandle','linetypeHandle'):
            value[field] = frame.reference()
        if frame.handles.end - frame.handles.position >= 8:
            value['unknownHandle'] = frame.reference()
    elif kind == 'BLOCK_HEADER':
        value['name'] = s.tu()
        value['nativeXrefFlags'] = r.bs()
        for field in ('anonymous','hasAttributeDefinitions','isXref','xrefOverlaid','xrefUnloaded'):
            value[field] = bool(r.read(1))
        owned = count(r.bl()) if not value['isXref'] and not value['xrefOverlaid'] else 0
        value['basePoint'] = r.point()
        value['xrefPath'] = s.tu()
        inserts = 0
        while r.u8():
            inserts += 1
            count(inserts)
        value['description'] = s.tu()
        preview = count(r.bl(), 64*1024*1024)
        r.raw(preview)
        value.update(insertUnits=r.bs(),explodable=bool(r.read(1)),scalingMode=r.u8())
        value['xrefBlockHandle'] = frame.reference()
        value['blockBeginHandle'] = frame.reference()
        value['entityHandles'] = [frame.reference() for _ in range(owned)]
        value['blockEndHandle'] = frame.reference()
        value['insertHandles'] = [frame.reference() for _ in range(inserts)]
        value['layoutHandle'] = frame.reference()
    elif kind in ('BLOCK_CONTROL','LAYER_CONTROL','STYLE_CONTROL'):
        n = count(r.bl())
        value['entryHandles'] = [frame.reference() for _ in range(n)]
        if kind == 'BLOCK_CONTROL':
            value['modelSpaceHandle'], value['paperSpaceHandle'] = frame.reference(), frame.reference()
    elif kind == 'SORTENTSTABLE':
        n = count(r.bl())
        keys = [f'{r.handle():X}' for _ in range(n)]
        value['blockHandle'] = frame.reference()
        value['entries'] = [{'entityHandle':frame.reference(),'sortHandle':key} for key in keys]
    elif kind in ('DICTIONARY','ACDBDICTIONARYWDFLT'):
        n = count(r.bl())
        value['cloningFlag'], value['hardOwner'] = r.bs(), bool(r.u8())
        value['entries'] = [{'name':s.tu(),'handle':frame.reference()} for _ in range(n)]
        if kind == 'ACDBDICTIONARYWDFLT':
            value['defaultHandle'] = frame.reference()
    elif kind in ('SOLID','TRACE'):
        thickness, elevation = r.thickness(), r.bd()
        points = [[r.double(),r.double(),elevation] for _ in range(4)]
        value['geometry'] = {'kind':kind,'vertices':points,'thickness':thickness,'normal':r.extrusion(),'coordinateSpace':'OCS'}
    elif kind=='LTYPE':
        value.update(name=s.tu(),nativeXrefFlags=r.bs(),description=s.tu(),patternLength=r.bd(),alignment=r.u8())
        n=count(r.u8(),255);dashes=[]
        for _ in range(n):
            dashes.append({'length':r.bd(),'shapeCode':r.bs(),'offset':[r.double(),r.double()],
                           'scale':r.bd(),'rotation':r.bd(),'flags':r.bs()})
        area=r.raw(512) if any(d['flags']&2 for d in dashes) else b''
        value['xrefBlockHandle']=frame.reference()
        for dash in dashes:
            dash['styleHandle']=frame.reference()
            if dash['flags']&2:
                offset=dash['shapeCode']*2
                if not 0<=offset<len(area):raise DwgError('LTYPE_TEXT_OFFSET_INVALID')
                text=area[offset:].decode('utf-16-le')
                dash['text']=text.split('\0',1)[0]
        value['dashes']=dashes
    elif kind=='DIMSTYLE':
        value.update(name=s.tu(),nativeXrefFlags=r.bs(),dimensionPost=s.tu(),alternatePost=s.tu())
        # Read the independently addressed display prefix, retain partial status for the rest.
        value['displayStyle']={'scale':r.bd(),'arrowSize':r.bd()}
        fields=('xrefBlockHandle','textStyleHandle','leaderBlockHandle','arrowBlockHandle','arrowBlock1Handle','arrowBlock2Handle','linetypeHandle','extensionLinetype1Handle','extensionLinetype2Handle')
        for field in fields:value[field]=frame.reference()
    elif kind=='STYLE':
        value.update(name=s.tu(),nativeXrefFlags=r.bs(),vertical=bool(r.read(1)),isShapeFile=bool(r.read(1)),fixedHeight=r.bd(),widthFactor=r.bd(),obliqueAngle=r.bd(),generationFlags=r.u8(),lastHeight=r.bd(),fontName=s.tu(),bigFontName=s.tu(),xrefBlockHandle=frame.reference())
    elif kind=='LEADER':
        g={'kind':kind,'unknownFlag':bool(r.read(1)),'annotationType':r.bs(),'pathType':r.bs(),'coordinateSpace':'WCS'}
        g['vertices']=[r.point() for _ in range(count(r.bl()))]
        g.update(origin=r.point(),normal=r.point(),xAxis=r.point(),blockOffset=r.point(),annotationProjectionOffset=r.point(),hookLine=bool(r.read(1)),arrowHead=bool(r.read(1)),unknownShort=r.bs(),unknownFlag1=bool(r.read(1)),unknownFlag2=bool(r.read(1)))
        value.update(geometry=g,annotationHandle=frame.reference(),dimensionStyleHandle=frame.reference())
    elif kind in ('DIMENSION_LINEAR','DIMENSION_ALIGNED'):
        g={'kind':kind,'coordinateSpace':'MIXED'}
        if frame.version!='AC1021':g['dimensionVersion']=r.u8()
        g.update(normal=r.point(),textMidpointOcs=[r.double(),r.double()],elevation=r.bd(),nativeFlags=r.u8(),userText=s.tu(),textRotation=r.bd(),horizontalDirection=r.bd(),blockScale=r.point(),blockRotation=r.bd(),attachment=r.bs(),lineSpacingStyle=r.bs(),lineSpacingFactor=r.bd(),actualMeasurement=r.bd(),unknownFlag=bool(r.read(1)),flipArrow1=bool(r.read(1)),flipArrow2=bool(r.read(1)),insertionOcs=[r.double(),r.double()],extensionPoint1Wcs=r.point(),extensionPoint2Wcs=r.point(),definitionPointWcs=r.point(),extensionRotation=r.bd())
        if kind=='DIMENSION_LINEAR':g['dimensionRotation']=r.bd()
        value.update(geometry=g,dimensionStyleHandle=frame.reference(),dimensionBlockHandle=frame.reference())
    elif kind == 'GROUP':
        value.update(description=s.tu(),unnamed=bool(r.bs()),selectable=bool(r.bs()))
        value['memberHandles'] = [frame.reference() for _ in range(count(r.bl()))]
    elif kind in ('TEXT','ATTRIB','ATTDEF'):
        flags = r.u8()
        elevation = r.double() if not flags & 1 else 0.0
        x,y = r.double(),r.double()
        alignment = [r.dd(x),r.dd(y),elevation] if not flags & 2 else [x,y,elevation]
        normal, thickness = r.extrusion(), r.thickness()
        oblique = r.double() if not flags & 4 else 0.0
        rotation = r.double() if not flags & 8 else 0.0
        height = r.double()
        width = r.double() if not flags & 16 else 1.0
        text = s.tu()
        generation = r.bs() if not flags & 32 else 0
        horizontal = r.bs() if not flags & 64 else 0
        vertical = r.bs() if not flags & 128 else 0
        value['geometry'] = {'kind':kind,'insertion':[x,y,elevation],'alignmentPoint':alignment,'normal':normal,'thickness':thickness,'oblique':oblique,'rotation':rotation,'height':height,'widthFactor':width,'text':text,'generationFlags':generation,'horizontalAlign':horizontal,'verticalAlign':vertical,'coordinateSpace':'OCS'}
        value['styleHandle'] = frame.reference()
        if kind != 'TEXT':
            if frame.version!='AC1021':
                value['attributeVersion'] = r.u8()
            attribute_type = r.u8() if modern else 1
            value['attributeType'] = attribute_type
            if attribute_type == 1:
                value.update(tag=s.tu(),fieldLength=r.bs(),attributeFlags=r.u8(),lockPosition=bool(r.read(1)))
                if kind == 'ATTDEF':
                    if frame.version!='AC1021':
                        value['definitionVersion']=r.u8()
                    value['prompt']=s.tu()
            else:
                value['decodeStatus'] = 'partial'
                value['unsupportedReason'] = 'Multiline attribute extension fields not yet decoded'
    elif kind == 'MTEXT':
        g = {'kind':kind,'insertion':r.point(),'normal':r.point(),'xAxis':r.point(),'coordinateSpace':'WCS'}
        g.update(rectangleWidth=r.bd(),rectangleHeight=r.bd(),height=r.bd(),attachment=r.bs(),drawingDirection=r.bs(),extentsHeight=r.bd(),extentsWidth=r.bd(),text=s.tu())
        value['geometry'] = g
        value['styleHandle'] = frame.reference()
        g.update(lineSpacingStyle=r.bs(),lineSpacingFactor=r.bd(),unknownFlag=bool(r.read(1)))
        background = r.bl()
        g['backgroundFlags'] = background
        if background & (17 if modern else 1):
            g['backgroundScale'] = r.bd()
            g['backgroundColor'] = cmc(frame)
            g['backgroundTransparency'] = r.bl()
        if modern:
            not_annotative = r.read(1)
            g['notAnnotative'] = bool(not_annotative)
            if not_annotative:
                g.update(contextVersion=r.bs(),contextDefault=bool(r.read(1)),contextAppHandle=frame.reference(),contextAttachment=r.bl(),contextXAxis=r.point(),contextInsertion=r.point(),contextRectangleWidth=r.bd(),contextRectangleHeight=r.bd(),contextExtentsWidth=r.bd(),contextExtentsHeight=r.bd())
                column_type = r.bs()
                g['columnType'] = column_type
                if column_type:
                    n = count(r.bl())
                    g['columnCount'] = n
                    g.update(columnWidth=r.bd(),columnGutter=r.bd(),columnAutoHeight=bool(r.read(1)),columnFlowReversed=bool(r.read(1)))
                    if not g['columnAutoHeight'] and column_type == 2:
                        g['columnHeights'] = [r.bd() for _ in range(n)]
    elif kind == 'SPLINE':
        scenario = r.bl()
        g = {'kind':kind,'scenario':scenario,'coordinateSpace':'WCS'}
        if modern:
            g.update(splineFlags=r.bl(),knotParameter=r.bl())
            scenario=1 if g['knotParameter']==15 or not g['splineFlags']&1 else 2
            g['resolvedScenario']=scenario
        g['degree'] = r.bl()
        if scenario == 2:
            g.update(fitTolerance=r.bd(),startTangent=r.point(),endTangent=r.point())
            g['fitPoints'] = [r.point() for _ in range(count(r.bl()))]
        elif scenario == 1:
            g.update(rational=bool(r.read(1)),closed=bool(r.read(1)),periodic=bool(r.read(1)),knotTolerance=r.bd(),controlTolerance=r.bd())
            nk, nc, weighted = count(r.bl()),count(r.bl()),r.read(1)
            g['knots'] = [r.bd() for _ in range(nk)]
            controls, weights = [], []
            for _ in range(nc):
                controls.append(r.point())
                weights.append(r.double() if weighted else 1.0)
            g.update(controlPoints=controls,weights=weights)
        else:
            raise DwgError(f'Unsupported spline scenario {scenario}')
        value['geometry'] = g
    else:
        value['decodeStatus'] = 'unsupported'
        value['unsupportedReason'] = f'Native codec not implemented: {kind}'
    value['remainingDataBits'] = r.end-r.position
    value['remainingStringBits'] = s.end-s.position
    value['remainingHandleBits'] = frame.handles.end-frame.handles.position
    if value['decodeStatus'] == 'decoded' and (value['remainingDataBits'] or value['remainingStringBits'] or value['remainingHandleBits'] > 7):
        value['decodeStatus'] = 'partial'
        value['unsupportedReason'] = 'Native fields remain unread; not declared fully decoded'
    return value
