import { tr } from './DrawingI18n.mjs';
export const DRAWING_COMMAND_GUIDE = [
 {category:'Modify',name:'Copy with base point',command:'COPYBASE',alias:'',syntax:'Select objects → COPYBASE → base point → Ctrl+V → insertion point.',description:'Keep an explicit clipboard base point.'},
 {category:'Modify',name:'Native properties',command:'PROPERTIES',alias:'CHPROP',syntax:'Select one native entity → PROPERTIES → Preview / Apply / Cancel.',description:'Edit exact supported native parameters.'},
 {category:'Modify',name:'Polyline edit',command:'PEDIT',alias:'',syntax:'Select a native polyline → PEDIT → choose a supported geometry operation.',description:'Move, insert or remove vertices and open or close the polyline.'},
 {category:'Modify',name:'Stretch geometry',command:'STRETCH',alias:'',syntax:'Select an entity → STRETCH → endpoint or segment operation in Properties.',description:'Change supported endpoints or straight segments.'},
 {category:'Modify',name:'Text edit',command:'TEXTEDIT',alias:'DDEDIT',syntax:'Select text → TEXTEDIT → Save / Cancel.',description:'Edit text explicitly.'},
 {category:'Drafting',name:'Dynamic input',command:'DYN',alias:'F12',syntax:'Toggle tooltip visibility independently of length entry.',description:'Show or hide dynamic entry.'},
        { category: 'Draw', name: 'Line', command: 'LINE', alias: 'L', syntax: 'Click two points per line; repeat for more lines, then Enter or Esc.', description: 'Draw multiple independent straight-line objects in one command.', tool: 'line' },
        { category: 'Draw', name: 'Polyline', command: 'PLINE', alias: 'PL', syntax: 'Click vertices; press Enter to finish.', description: 'Draw connected line segments as one editable object.', tool: 'polyline' },
        { category: 'Draw', name: 'Rectangle', command: 'RECTANGLE', alias: 'REC', syntax: 'Click two opposite corners.', description: 'Draw a closed rectangular outline.', tool: 'box' },
        { category: 'Draw', name: 'Circle', command: 'CIRCLE', alias: 'C', syntax: 'Click center, then radius.', description: 'Draw a circle from its center point.', tool: 'circle' },
        { category: 'Draw', name: 'Arc', command: 'ARC', alias: 'A', syntax: 'Click start, point on arc, and end.', description: 'Draw a three point arc.', tool: 'arc' },
        { category: 'Draw', name: 'Polygon', command: 'POLYGON', alias: 'POL', syntax: 'Click at least three vertices; press Enter.', description: 'Draw a closed editable outline.', tool: 'polygon' },
        { category: 'Draw', name: 'Spline', command: 'SPLINE', alias: 'SPL', syntax: 'Click fit points; press Enter.', description: 'Draw a smooth curve through the chosen points.', tool: 'spline' },
        { category: 'Draw', name: 'Pencil', command: 'PENCIL', alias: 'P', syntax: 'Drag across the drawing.', description: 'Sketch a freehand stroke.', tool: 'pencil' },
        { category: 'Draw', name: 'Arrow', command: 'ARROW', alias: 'AR', syntax: 'Click and drag from tail to arrow tip.', description: 'Draw a directional arrow.', tool: 'arrow' },
        { category: 'Draw', name: 'Leader', command: 'LEADER', alias: 'LE', syntax: 'Click arrow tip and leader vertices; double click to finish.', description: 'Draw an editable callout leader.', tool: 'leader' },
        { category: 'Draw', name: 'Revision cloud', command: 'REVCLOUD', alias: 'RC', syntax: 'Click and drag opposite corners.', description: 'Mark a rectangular area with a scalloped boundary.', tool: 'revision-cloud' },
        { category: 'Draw', name: 'Point marker', command: 'POINT', alias: 'PO', syntax: 'Click each point location.', description: 'Place a point object for visual reference and Node object snap.', tool: 'point' },
        { category: 'Apartment plan', name: 'Wall', command: 'WALL', alias: 'WA', syntax: 'Drag along the wall centerline.', description: 'Draw a double-line wall outline with a consistent thickness.', tool: 'wall' },
        { category: 'Apartment plan', name: 'Window', command: 'WINDOW', alias: 'WI', syntax: 'Drag the window width and wall depth.', description: 'Place a plan-view window with jambs and frame lines.', tool: 'window' },
        { category: 'Apartment plan', name: 'Door swing', command: 'DOOR', alias: 'DR', syntax: 'Drag from the hinge to the end of the door leaf.', description: 'Draw the door leaf and its 90° swing arc; draw walls separately.', tool: 'door' },
        { category: 'Apartment plan', name: 'Dimension', command: 'DIM', alias: 'DIMALIGNED', syntax: 'Pick two points to measure, then a third point to place the dimension line.', description: 'Preview the measured distance and offset while placing witness lines, the dimension line, and its value.', tool: 'dimension' },
        { category: 'Apartment plan', name: 'Bed', command: 'BED', alias: '', syntax: 'Drag the bed footprint.', description: 'Place a bed outline with headboard and pillows.', tool: 'bed' },
        { category: 'Apartment plan', name: 'Sofa', command: 'SOFA', alias: '', syntax: 'Drag the sofa footprint.', description: 'Place a sofa footprint with seat and arm divisions.', tool: 'sofa' },
        { category: 'Apartment plan', name: 'Table', command: 'TABLE', alias: '', syntax: 'Drag the table footprint.', description: 'Place a table footprint with center divisions.', tool: 'table' },
        { category: 'Apartment plan', name: 'Stairs', command: 'STAIRS', alias: 'ST', syntax: 'Drag the stair footprint.', description: 'Place a stair outline with evenly spaced tread lines.', tool: 'stairs' },
        { category: 'Apartment plan', name: 'Toilet', command: 'TOILET', alias: 'WC', syntax: 'Drag the fixture footprint.', description: 'Place a plan-view toilet tank and bowl symbol.', tool: 'toilet' },
        { category: 'Apartment plan', name: 'Sink', command: 'SINK', alias: '', syntax: 'Drag the fixture footprint.', description: 'Place a basin and counter outline.', tool: 'sink' },
        { category: 'Apartment plan', name: 'Bathtub', command: 'BATHTUB', alias: 'TUB', syntax: 'Drag the fixture footprint.', description: 'Place a tub outline and inner basin.', tool: 'bathtub' },
        { category: 'Draw', name: 'Ellipse', command: 'ELLIPSE', alias: 'EL', syntax: 'Click opposite corners of the bounding box.', description: 'Draw an ellipse.', tool: 'ellipse' },
        { category: 'Draw', name: 'Text', command: 'TEXT', alias: 'T / MTEXT', syntax: 'Click placement and size, then enter text.', description: 'Place an editable text label.', tool: 'text' },
        { category: 'Draw', name: 'Measure', command: 'MEASURE', alias: 'DIST', syntax: 'Click points; double click to finish.', description: 'Measure consecutive segments.', tool: 'measure' },
        { category: 'Modify', name: 'Trim', command: 'TRIM', alias: 'TR', syntax: 'Run, then click the segment to remove.', description: 'Cut linework at intersections.' },
        { category: 'Modify', name: 'Eraser', command: 'ERASER', alias: 'ER', syntax: 'Drag across linework; adjust the circular brush size in the ribbon.', description: 'Erase only the parts of linework inside the circular brush.', tool: 'eraser' },
        { category: 'Modify', name: 'Offset', command: 'OFFSET', alias: 'OF', syntax: 'Enter a distance, select linework, then pick the offset side.', description: 'Create a parallel offset of a line, polyline, arc, or circle.' },
        { category: 'Modify', name: 'Erase', command: 'ERASE', alias: 'E / DEL', syntax: 'Select an object, then run ERASE to delete it.', description: 'Delete the selected drawing object.' },
        { category: 'Modify', name: 'Copy', command: 'COPY', alias: 'CO', syntax: 'COPY → base point → destination; repeat destinations, S for Single, M for Multiple.', description: 'Copy from one fixed source snapshot to one or more destinations.' },
        { category: 'Modify', name: 'Array', command: 'ARRAY', alias: 'ARR', syntax: 'Select an object, then enter ARRAY count,dx,dy.', description: 'Create evenly spaced copies along a 2D direction.' },
        { category: 'Measure', name: 'Area', command: 'AREA', alias: 'AA', syntax: 'Select a closed shape or click boundary points; press Enter to finish.', description: 'Measure a closed shape or calculate area and perimeter from picked points.' },
        { category: 'Measure', name: 'Length', command: 'LENGTH', alias: 'PERIMETER', syntax: 'Select linework, then run LENGTH.', description: 'Calculate the selected linework length.' },
        { category: 'Modify', name: 'Move', command: 'MOVE', alias: 'M', syntax: 'MOVE → base point → second point, or MOVE dx,dy for a displacement.', description: 'Move a selection by a precise 2D displacement.' },
        { category: 'Modify', name: 'Rotate', command: 'ROTATE', alias: 'RO', syntax: 'ROTATE → base point → angle, or R → reference angle → new angle; C to copy.', description: 'Rotate precisely around a base point. Click selection center and press Space to rotate with a grip.' },
        { category: 'Modify', name: 'Scale', command: 'SCALE', alias: 'SC', syntax: 'SCALE → base point → factor or picked distance; R → original length (two points) → new length/point; C to copy.', description: 'Scale uniformly around a fixed base. Use Reference to match an existing length to the cursor. Click selection center and press Space twice for grip scale.' },
        { category: 'Modify', name: 'Mirror', command: 'MIRROR', alias: 'MI', syntax: 'Select an object; specify the mirror axis.', description: 'Mirror the selected object.' },
        { category: 'Modify', name: 'Extend', command: 'EXTEND', alias: 'EX', syntax: 'Run EXTEND, then click near the end of each line or polyline to extend.', description: 'Lengthen an open line or polyline to the next boundary edge beyond the picked end.', tool: 'extend' },
        { category: 'Modify', name: 'Fillet', command: 'FILLET', alias: 'F', syntax: 'FILLET [radius] → first line → second line; type a radius at any time. Radius 0 makes a sharp corner.', description: 'Trim or extend two lines to meet and round the corner with a tangent arc.', tool: 'fillet' },
        { category: 'Modify', name: 'Chamfer', command: 'CHAMFER', alias: 'CHA', syntax: 'CHAMFER [distance[,distance]] → first line → second line.', description: 'Trim or extend two lines and bevel the corner with a straight segment.', tool: 'chamfer' },
        { category: 'Modify', name: 'Break', command: 'BREAK', alias: 'BR', syntax: 'Click the object at the first break point, then the second point.', description: 'Remove the part of a line, polyline, arc or circle between two points.', tool: 'break' },
        { category: 'Modify', name: 'Break at point', command: 'BREAKATPOINT', alias: '', syntax: 'Click the point on a line, polyline, arc or circle where it is split.', description: 'Split one object into two without removing any length.', tool: 'breakatpoint' },
        { category: 'Modify', name: 'Join', command: 'JOIN', alias: 'J', syntax: 'Select lines and polylines whose ends touch, then run JOIN.', description: 'Combine connected linework into one polyline, closing it when the ends meet.' },
        { category: 'Modify', name: 'Lengthen', command: 'LENGTHEN', alias: '', syntax: 'LENGTHEN [delta] → click near the end to change; a negative delta shortens.', description: 'Change the length of a line or polyline at the picked end.', tool: 'lengthen' },
        { category: 'Modify', name: 'Rectangular array', command: 'ARRAYRECT', alias: '', syntax: 'Select objects, then ARRAYRECT rows,columns,row spacing,column spacing.', description: 'Copy the selection into a grid of rows and columns.' },
        { category: 'Modify', name: 'Polar array', command: 'ARRAYPOLAR', alias: '', syntax: 'Select objects → ARRAYPOLAR items[,fill angle] → click the center point.', description: 'Copy and rotate the selection evenly around a center point.', tool: 'arraypolar' },
        { category: 'Modify', name: 'Divide', command: 'DIVIDE', alias: 'DIV', syntax: 'Select linework, then DIVIDE number of segments.', description: 'Place point markers that divide each selected object into equal lengths.' },
        { category: 'Draw', name: 'Regular polygon', command: 'NGON', alias: '', syntax: 'NGON [sides] → click the center → click the radius; I or C switches inscribed/circumscribed.', description: 'Draw an equal-sided closed polygon.', tool: 'ngon' },
        { category: 'Measure', name: 'Angle', command: 'ANGLE', alias: 'ANG', syntax: 'Select the first line, then the second line.', description: 'Show the angle between two lines and its supplement.', tool: 'angle' },
        { category: 'Measure', name: 'Point coordinates', command: 'ID', alias: '', syntax: 'Click points; object snaps apply.', description: 'Show the drawing X and Y coordinates of a picked point.', tool: 'id' },
        { category: 'Modify', name: 'Edit selected drawing', command: 'EDIT', alias: '', syntax: 'Select a drawing object, then run EDIT.', description: 'Open the selected drawing in edit mode.' },
        { category: 'Layers', name: 'Layers panel', command: 'LAYERS', alias: 'LA', syntax: 'Open the layer list.', description: 'Search, select, zoom to, and toggle layer visibility.' },
        { category: 'Layers', name: 'Isolate layer', command: 'LAYISO', alias: '', syntax: 'Select an object on a layer, then run LAYISO.', description: 'Show only the selected object’s layer.' },
        { category: 'Layers', name: 'Restore layers', command: 'LAYUNISO', alias: '', syntax: 'Run after LAYISO.', description: 'Restore the previous visibility state.' },
        { category: 'Layers', name: 'Show all layers', command: 'LAYON', alias: '', syntax: 'Run LAYON.', description: 'Show all drawing objects and layers.' },
        { category: 'Layers', name: 'Hide selected layer', command: 'LAYOFF', alias: '', syntax: 'Select an object on a layer, then run LAYOFF.', description: 'Hide the selected object’s layer.' },
        { category: 'Layers', name: 'Isolate objects', command: 'ISOLATEOBJECTS', alias: 'ISOLATE', syntax: 'Select an object, then run ISOLATEOBJECTS.', description: 'Temporarily hide all other objects.' },
        { category: 'Layers', name: 'Restore isolated objects', command: 'UNISOLATEOBJECTS', alias: 'UNISOLATE', syntax: 'Run after ISOLATEOBJECTS.', description: 'Restore the previous object visibility.' },
        { category: 'Layers', name: 'Hide object', command: 'HIDE', alias: '', syntax: 'Select an object, then run HIDE.', description: 'Hide only the selected object.' },
        { category: 'Layers', name: 'Show hidden objects', command: 'UNHIDE', alias: 'UNHIDEALL', syntax: 'Run UNHIDE.', description: 'Restore objects hidden with HIDE.' },
        { category: 'Modify', name: 'Paint / solid fill', command: 'PAINT', alias: 'HATCH / H', syntax: 'Choose a color. Click an edge to recolor, or an internal point to fill a closed region. Esc exits.', description: 'Apply object color or create a solid fill.' },
        { category: 'View', name: 'Zoom extents', command: 'ZOOM EXTENTS', alias: 'Z / ZE / FIT', syntax: 'Fit all drawing content in view.', description: 'Show the full drawing.' },
        { category: 'View', name: 'Zoom in', command: 'ZOOM IN', alias: 'ZI', syntax: 'Run ZOOM IN or ZI.', description: 'Zoom toward the drawing center.' },
        { category: 'View', name: 'Zoom out', command: 'ZOOM OUT', alias: 'ZO', syntax: 'Run ZOOM OUT or ZO.', description: 'Zoom away from the drawing center.' },
        { category: 'View', name: 'Zoom object', command: 'ZOOM OBJECT', alias: 'ZOOBJECT', syntax: 'Select an object, then run ZOOM OBJECT.', description: 'Center the view on the selected object.' },
        { category: 'View', name: 'Zoom layer', command: 'ZOOM LAYER', alias: 'ZL', syntax: 'Select an object on a layer, then run ZOOM LAYER.', description: 'Center the view on that layer.' },
        { category: 'Drafting', name: 'Object snap', command: 'OSNAP', alias: 'OS / F3', syntax: 'Toggle snapping; use the arrow menu for snap points.', description: 'Snap to endpoints, midpoints, centers, and other geometry points.' },
        { category: 'Drafting', name: 'Ortho', command: 'ORTHO', alias: 'F8', syntax: 'Toggle Ortho mode.', description: 'Constrain drawing direction to horizontal or vertical.' },
        { category: 'Drafting', name: 'Polar tracking', command: 'POLAR', alias: 'F10', syntax: 'Toggle Polar; choose an angle from its menu.', description: 'Track cursor along set angle increments.' },
        { category: 'History', name: 'Undo', command: 'UNDO', alias: 'U / Ctrl+Z', syntax: 'Undo the last completed action.', description: 'Step backward through drawing history.' },
        { category: 'History', name: 'Redo', command: 'REDO', alias: 'Ctrl+Shift+Z', syntax: 'Redo the last undone action.', description: 'Step forward through drawing history.' },
        { category: 'History', name: 'Repeat last command', command: 'REPEAT', alias: 'Enter / Space', syntax: 'Press Enter or Space while idle, or run REPEAT.', description: 'Run the last completed command again.' },
        { category: 'General', name: 'Select mode', command: 'SELECT', alias: 'ESC / CANCEL', syntax: 'Run SELECT or press Escape.', description: 'Finish the active tool and return to selection.' },
        { category: 'General', name: 'Command guide', command: 'HELP', alias: '?', syntax: 'Run HELP or ?.', description: 'Open this searchable command and tool guide.' }
      ]

export const DRAWING_COMMANDS = DRAWING_COMMAND_GUIDE.map(item => Object.freeze({...item,id:item.command,aliases:[...new Set([item.command,...item.alias.split('/').map(a=>a.trim().toUpperCase()).filter(Boolean)])],adapterId:item.tool?'draw': ['MOVE','ROTATE','SCALE','COPY'].includes(item.command)?'transform':'editor'}))
const shortcutAlias = /^(?:F\d{1,2}|CTRL(?:\+[A-Z0-9]+)+|ALT(?:\+[A-Z0-9]+)+|SHIFT(?:\+[A-Z0-9]+)+|ESC|ESCAPE|ENTER|RETURN|SPACE(?:BAR)?|TAB|DELETE|BACKSPACE|ARROW(?:UP|DOWN|LEFT|RIGHT))$/i
const normalizeSearch = value => String(value || '').trim().toLocaleLowerCase()
const withoutShortcutText = value => String(value || '').replace(/\b(?:F\d{1,2}|(?:Ctrl|Alt|Shift)(?:\s*\+\s*[\w]+)+|Esc(?:ape)?|Enter|Return|Space(?:bar)?|Tab|Arrow(?:Up|Down|Left|Right))\b/gi, ' ')
const searchableCommandAliases = item => [...new Set([item.command, ...String(item.alias || '').split('/').map(value => value.trim())])]
  .filter(value => value && !shortcutAlias.test(value.replace(/\s+/g, '')))

// CMD suggestions follow the product's explicit alias/code-first rule. This
// does not change command execution or the keyboard-shortcut help entries.
export function rankDrawingCommandMatches (items, query, { includeDescription = true } = {}) {
  const normalized = normalizeSearch(query)
  if (!normalized) return items.slice()
  const ranked = []
  items.forEach((item, order) => {
    const aliases = searchableCommandAliases(item).map(normalizeSearch)
    const command = normalizeSearch(item.command)
    const name = normalizeSearch(item.name)
    const broad = normalizeSearch(withoutShortcutText(`${item.description || ''} ${item.syntax || ''} ${item.category || ''}`))
    let rank = Infinity
    if (aliases.includes(normalized)) rank = 0
    else if (aliases.some(alias => alias.startsWith(normalized))) rank = 1
    else if (command === normalized) rank = 2
    else if (name.startsWith(normalized) || command.startsWith(normalized)) rank = 3
    else if (name.includes(normalized) || command.includes(normalized)) rank = 4
    else if (includeDescription && `${aliases.join(' ')} ${broad}`.includes(normalized)) rank = 5
    if (Number.isFinite(rank)) ranked.push({ item, order, rank })
  })
  return ranked.sort((a, b) => a.rank - b.rank || a.order - b.order).map(entry => entry.item)
}

const commands = new Map()
for(const definition of DRAWING_COMMANDS)for(const alias of definition.aliases) {
 if(commands.has(alias)&&commands.get(alias).id!==definition.id)throw new Error(`Duplicate CAD alias: ${alias}`)
 commands.set(alias,definition)
}
export function resolveCommand(token) {const text=String(token).trim().toUpperCase();return commands.get(text)||commands.get(text.split(/\s+/)[0])||null}
export function getTransformPrompt(state) {
 if(!state)return null
 const options=[]
 if(state.phase==='base') {if(state.mode==='move')options.push({id:'D',label:tr('transform.displacement','Displacement')})}
 else if(state.phase!=='selecting') {
  options.push({id:'B',label:tr('transform.basePoint','Base point')})
  if(!state.copy)options.push({id:'C',label:tr('transform.copy','Copy')})
  if(state.mode!=='move')options.push({id:'R',label:tr('transform.reference','Reference')})
  if(state.phase==='referenceTarget')options.push({id:'P',label:tr('transform.points','Points')})
  if(state.copy&&state.mode==='move')options.push({id:state.multiple?'S':'M',label:state.multiple?tr('transform.single','Single'):tr('transform.multiple','Multiple')})
 }
 return {commandId:state.copy&&state.mode==='move'?'COPY':state.mode.toUpperCase(),step:state.phase,options,accepts:state.phase==='selecting'?'selection':state.mode==='move'||state.phase==='base'?'point':'number'}
}
export function dispatchCommandInput(raw,{active,start}) {
 if(active?.(raw))return {handled:true}
 const command=resolveCommand(raw)
 if(!command)return {handled:false,command:null}
 return {handled:Boolean(start?.(command)),command}
}
