"""Original bounded TrueType advances + static CAD rich-text layout. No font engine dependency."""
from functools import lru_cache
import hashlib
import math
import os
from pathlib import Path
import re
import struct


class TrueType:
    def __init__(self, path):
        self.data = Path(path).read_bytes()
        if len(self.data) > 32*1024*1024:
            raise ValueError('Font size limit')
        n = struct.unpack_from('>H', self.data, 4)[0]
        self.tables = {}
        for i in range(n):
            tag, _, offset, size = struct.unpack_from('>4sIII', self.data, 12+16*i)
            if offset+size > len(self.data): raise ValueError('Font table outside file')
            self.tables[tag] = offset
        head, hhea, os2 = self.tables[b'head'], self.tables[b'hhea'], self.tables.get(b'OS/2')
        self.units = struct.unpack_from('>H', self.data, head+18)[0]
        self.ascent, self.descent = struct.unpack_from('>hh', self.data, hhea+4)
        self.cap = struct.unpack_from('>h', self.data, os2+88)[0] if os2 and struct.unpack_from('>H',self.data,os2)[0]>=2 else round(self.units*.7)
        if self.cap <= 0: self.cap = round(self.units*.7)
        self.embeddingFlags = struct.unpack_from('>H', self.data, os2+8)[0] if os2 else 2
        self.metrics = struct.unpack_from('>H', self.data, hhea+34)[0]
        base = self.tables[b'cmap']; candidates = []
        for i in range(struct.unpack_from('>H',self.data,base+2)[0]):
            platform, encoding, offset = struct.unpack_from('>HHI',self.data,base+4+8*i)
            start = base+offset; form = struct.unpack_from('>H',self.data,start)[0]
            if form in (4,12) and platform in (0,3): candidates.append((form,start))
        self.cmapFormat,self.cmap = max(candidates)
        self.kerningPairs={}
        if b'kern' in self.tables:
            p=self.tables[b'kern'];number=struct.unpack_from('>H',self.data,p+2)[0];p+=4
            for _ in range(number):
                _,length,coverage=struct.unpack_from('>HHH',self.data,p)
                if length<6 or p+length>len(self.data):raise ValueError('Invalid kerning table')
                if coverage>>8==0 and coverage&1:
                    n=struct.unpack_from('>H',self.data,p+6)[0]
                    if p+14+6*n>p+length:raise ValueError('Kerning pairs outside table')
                    for j in range(n):
                        left,right,value=struct.unpack_from('>HHh',self.data,p+14+6*j);self.kerningPairs[(left,right)]=value
                p+=length
        self.sha256 = hashlib.sha256(self.data).hexdigest()

    def glyph(self, code):
        d, p = self.data, self.cmap
        if self.cmapFormat == 12:
            lo,hi=0,struct.unpack_from('>I',d,p+12)[0]
            while lo<hi:
                middle=(lo+hi)//2; a,b,g=struct.unpack_from('>III',d,p+16+middle*12)
                if code<a: hi=middle
                elif code>b: lo=middle+1
                else:return g+code-a
            return 0
        if code>65535:return 0
        n=struct.unpack_from('>H',d,p+6)[0]//2
        for i in range(n):
            end=struct.unpack_from('>H',d,p+14+2*i)[0]
            if code>end:continue
            start=struct.unpack_from('>H',d,p+16+2*n+2*i)[0]
            if code<start:return 0
            delta=struct.unpack_from('>h',d,p+16+4*n+2*i)[0]
            where=p+16+6*n+2*i; offset=struct.unpack_from('>H',d,where)[0]
            if not offset:return (code+delta)&65535
            glyph=struct.unpack_from('>H',d,where+offset+2*(code-start))[0]
            return (glyph+delta)&65535 if glyph else 0
        return 0

    def advance(self, char):
        glyph=self.glyph(ord(char))
        return struct.unpack_from('>H',self.data,self.tables[b'hmtx']+4*min(glyph,self.metrics-1))[0]

    def bounds(self,char):
        glyph=self.glyph(ord(char));kind=struct.unpack_from('>h',self.data,self.tables[b'head']+50)[0]
        position=self.tables[b'loca']+glyph*(4 if kind else 2)
        a,b=struct.unpack_from('>II' if kind else '>HH',self.data,position)
        if a==b:return None
        offset=self.tables[b'glyf']+a*(1 if kind else 2)
        return struct.unpack_from('>hhhh',self.data,offset+2)


@lru_cache(maxsize=64)
def font(family='Arial', bold=False, italic=False):
    name=family.lower().replace('.ttf','').replace(' ','')
    fixed=any(v in name for v in ('courier','monospace','consolas'))
    serif=any(v in name for v in ('times','serif')) and 'sans' not in name
    stem='cour' if fixed else 'times' if serif else 'arial'
    suffix='bi' if bold and italic else 'bd' if bold else 'i' if italic else ''
    if stem=='times' and bold and italic:suffix='bi'
    candidates=[]
    if os.environ.get('CAD_FONT_DIR'):
        candidates.append(Path(os.environ['CAD_FONT_DIR'])/f'{stem}{suffix}.ttf')
    candidates.append(Path(os.environ.get('WINDIR','C:/Windows'))/'Fonts'/f'{stem}{suffix}.ttf')
    liberation='LiberationMono' if fixed else 'LiberationSerif' if serif else 'LiberationSans'
    style='BoldItalic' if bold and italic else 'Bold' if bold else 'Italic' if italic else 'Regular'
    candidates += [Path('/usr/share/fonts/truetype/liberation2')/f'{liberation}-{style}.ttf']
    if name.startswith('liberation'):candidates=candidates[-1:]+candidates[:-1]
    for path in candidates:
        if path.is_file():
            try:
                actual='Courier New' if fixed else 'Times New Roman' if serif else 'Arial'
                if path.name.startswith('Liberation'):actual=liberation
                known=name in ('arial','arialbd','ariali','arialbi','sans-serif','sansserif','timesnewroman','times','couriernew','courier','monospace','liberationsans','liberationserif','liberationmono')
                substituted=not known or (path.name.startswith('Liberation') and not name.startswith('liberation'))
                return TrueType(path),actual,substituted
            except (ValueError,KeyError,struct.error):continue
    return None,'sans-serif',True


def rich_characters(text, base):
    style=dict(base); stack=[]; out=[]; issues=set();i=0
    text=re.sub(r'%%([dpc])',lambda m:{'d':'°','p':'±','c':'⌀'}[m[1].lower()],text,flags=re.IGNORECASE)
    while i<len(text):
        if text[i:i+3].lower() in ('%%u','%%o','%%k'):
            issues.add('TEXT_DECORATION_NOT_RENDERED');i+=3;continue
        c=text[i];i+=1
        if c=='{':
            if len(stack)>=64:raise ValueError('Text formatting depth exceeded')
            stack.append(dict(style));continue
        if c=='}':
            if stack:style=stack.pop()
            continue
        if c!='\\':out.append((c,dict(style)));continue
        if i>=len(text):break
        command=text[i];i+=1
        if command in '\\{}':out.append((command,dict(style)));continue
        if command=='P':out.append(('\n',dict(style)));continue
        if command=='~':out.append(('\u00a0',dict(style)));continue
        if command=='U' and i<len(text) and text[i]=='+':
            code=text[i+1:i+5]
            if len(code)==4 and all(c in '0123456789abcdefABCDEF' for c in code):
                out.append((chr(int(code,16)),dict(style)));i+=5;continue
        if command in 'LlOoKk':issues.add('TEXT_DECORATION_NOT_RENDERED');continue
        end=text.find(';',i)
        if end<0:issues.add('UNKNOWN_TEXT_COMMAND');continue
        value=text[i:end];i=end+1
        try:
            if command in 'fF':
                fields=value.split('|');style['family']=fields[0]
                for field in fields[1:]:
                    if field.startswith('b'):style['bold']=field[1:]=='1'
                    if field.startswith('i'):style['italic']=field[1:]=='1'
            elif command=='H':style['height']=float(value.rstrip('x'))*(base['height'] if value.endswith('x') else 1)
            elif command=='W':style['widthFactor']=float(value.rstrip('x'))
            elif command=='T':style['tracking']=float(value.rstrip('x'))
            elif command=='Q':style['oblique']=math.radians(float(value))
            elif command in 'Cc':style['colorCommand']={'kind':command,'value':value};issues.add('INLINE_TEXT_COLOR_NOT_RENDERED')
            elif command=='S':
                issues.add('STACKED_TEXT_APPROXIMATED')
                out.extend((char,dict(style)) for char in value.replace('^','/').replace('#','/'))
            elif command not in 'Aa':issues.add('TEXT_PARAGRAPH_FEATURE_UNSUPPORTED')
        except ValueError:issues.add('INVALID_TEXT_FORMAT')
    return out,issues


def layout(geometry, native_style=None):
    native_style=native_style or {}
    base={'family':native_style.get('fontName','Arial'),'bold':False,'italic':False,
          'height':geometry.get('height',1.),'widthFactor':geometry.get('widthFactor',native_style.get('widthFactor',1.)),
          'tracking':1.,'oblique':geometry.get('oblique',native_style.get('obliqueAngle',0.))}
    if not math.isfinite(base['height']) or base['height']<=0:raise ValueError('Invalid text height')
    chars,issues=rich_characters(geometry.get('text',''),base)
    if geometry.get('columnType') or geometry.get('columns'):issues.add('TEXT_COLUMNS_NOT_RENDERED')
    if len(chars)>100000:raise ValueError('Text character limit')
    measured=[]
    for char,style in chars:
        face,family,substituted=font(style['family'],style['bold'],style['italic'])
        if substituted:issues.add('FONT_SUBSTITUTED')
        if style['height']<=0 or style['widthFactor']<=0 or style['tracking']<=0 or not all(math.isfinite(v) for v in (style['height'],style['widthFactor'],style['tracking'])):raise ValueError('Invalid text run metrics')
        if style['oblique']:issues.add('TEXT_OBLIQUE_NOT_RENDERED')
        size=style['height']*(face.units/face.cap if face else 1.4)
        advance=(face.advance(char)/face.units if face else .6)*size*style['widthFactor']*style['tracking']
        if face and not face.glyph(ord(char)) and char not in '\n\r':issues.add('MISSING_GLYPH')
        measured.append({'char':char,**style,'family':family,'fontSize':size,'advance':advance,'fontHash':face.sha256 if face else None})
    for i,char in enumerate(measured):
        char['glyphAdvance']=char['advance']
        if i+1<len(measured):
            following=measured[i+1]
            if all(char[k]==following[k] for k in ('family','bold','italic','height','widthFactor')):
                face,_,_=font(char['family'],char['bold'],char['italic'])
                if face:char['advance']+=face.kerningPairs.get((face.glyph(ord(char['char'])),face.glyph(ord(following['char']))),0)/face.units*char['fontSize']*char['widthFactor']
    width=geometry.get('rectangleWidth',0.) if geometry.get('kind')=='MTEXT' else 0.
    lines=[[]];x=0.
    tokens=[]
    for run in measured:
        if run['char']=='\r':continue
        if run['char']=='\n':tokens.append([run]);continue
        if tokens and tokens[-1][-1]['char'] not in ' \n' and run['char']!=' ':tokens[-1].append(run)
        else:tokens.append([run])
    for token in tokens:
        if token[0]['char']=='\n':lines.append([]);x=0.;continue
        token_width=sum(c['advance'] for c in token)
        if width>0 and x>0 and x+token_width>width and token[0]['char']!=' ':
            lines.append([]);x=0.
        for c in token:
            if not lines[-1] and c['char']==' ':continue
            if width>0 and x>0 and x+c['advance']>width:
                lines.append([]);x=0.
            lines[-1].append({**c,'x':x});x+=c['advance']
    for line in lines:
        while line and line[-1]['char']==' ':line.pop()
    spacing=geometry.get('lineSpacingFactor',1.)
    if not math.isfinite(spacing) or spacing<=0:raise ValueError('Invalid text line spacing')
    line_height=base['height']*5/3*spacing
    if geometry.get('lineSpacingStyle',1)==1:line_height=max(line_height,max((c['height'] for c in measured),default=base['height'])*5/3*spacing)
    total_height=base['height']+line_height*(len(lines)-1)
    is_mtext=geometry.get('kind')=='MTEXT'
    attachment=geometry.get('attachment',1)
    vertical=(attachment-1)//3 if is_mtext else 0
    top_offset=total_height*(.5 if vertical==1 else 1 if vertical==2 else 0)
    actual_width=max((sum(c['advance'] for c in line) for line in lines),default=0.)
    for index,line in enumerate(lines):
        align=(attachment-1)%3 if is_mtext else geometry.get('horizontalAlign',0)
        reference=width if is_mtext and width>0 else actual_width
        offset=-reference*(.5 if align in (1,4) else 1 if align==2 else 0)
        vertical_align=geometry.get('verticalAlign',0)
        baseline=top_offset-base['height']-line_height*index if is_mtext else -line_height*index-base['height']*(.5 if align==4 else {2:.5,3:1}.get(vertical_align,0))
        for c in line:c['x']+=offset;c['y']=baseline
    boxes=[]
    for line in lines:
        for char in line:
            face,_,_=font(char['family'],char['bold'],char['italic'])
            bounds=face.bounds(char['char']) if face else None
            if bounds:
                factor=char['fontSize']/face.units
                boxes.append([char['x']+bounds[0]*factor*char['widthFactor'],char['y']+bounds[1]*factor,
                              char['x']+bounds[2]*factor*char['widthFactor'],char['y']+bounds[3]*factor])
    ink=[min(b[0] for b in boxes),min(b[1] for b in boxes),max(b[2] for b in boxes),max(b[3] for b in boxes)] if boxes else [0.,0.,0.,0.]
    return {'lines':lines,'plainText':''.join(char for char,_ in chars).replace('\r',''),'width':actual_width,'inkBounds':ink,'inkWidth':ink[2]-ink[0],'height':total_height,'lineHeight':line_height,
            'fontStatus':'substituted' if 'FONT_SUBSTITUTED' in issues else 'resolved-system-font',
            'issues':sorted(issues),'status':'font-metrics-positioned; advanced shaping not implemented'}


def display_text(layout_result):
    """Visible text derived from the laid-out glyphs; never the raw MTEXT controls."""
    # Soft wraps are layout, not hard paragraph breaks in editable contents.
    return layout_result.get('plainText','\n'.join(''.join(char['char'] for char in line) for line in layout_result.get('lines',[])))


def text_format(geometry,layout_result):
    """Capability hint for the editor, not a claim that every control is editable."""
    if geometry.get('kind')!='MTEXT':return 'plain' if not layout_result.get('issues') else 'unsupported'
    blocking={'UNKNOWN_TEXT_COMMAND','TEXT_PARAGRAPH_FEATURE_UNSUPPORTED','INVALID_TEXT_FORMAT','TEXT_COLUMNS_NOT_RENDERED'}
    return 'unsupported' if blocking.intersection(layout_result.get('issues',[])) else 'rich'


def text_matrix(entity):
    from .geometry import multiply,translate,normalize,cross
    g=entity['geometry'];insertion=g['insertion']
    if g['kind']!='MTEXT' and (g.get('horizontalAlign',0) or g.get('verticalAlign',0)):insertion=g.get('alignmentPoint',insertion)
    if g['kind']=='MTEXT':
        x=normalize(g.get('xAxis',[1,0,0]));n=normalize(g.get('normal',[0,0,1]));y=normalize(cross(n,x))
        orientation=(x[0],y[0],n[0],0.,x[1],y[1],n[1],0.,x[2],y[2],n[2],0.,0.,0.,0.,1.)
    else:
        c,s=math.cos(g.get('rotation',0.)),math.sin(g.get('rotation',0.))
        orientation=(c,-s,0.,0.,s,c,0.,0.,0.,0.,1.,0.,0.,0.,0.,1.)
    return multiply(multiply(entity['matrix'],translate(insertion)),orientation)
