import { tr } from './DrawingI18n.mjs';
import {
	angleBetween,
	breakPolyline,
	chamferPolylines,
	dividePolyline,
	editorToCadXY,
	extendPolylineEnd,
	filletPolylines,
	joinPolylines,
	lengthenPolylineEnd,
	polarArrayAngles,
	rectangularArrayOffsets,
	regularPolygonPoints,
	segmentAngle
} from './DrawingModifyGeometry.mjs';

// Interactive CAD modify / inquiry tools layered on the viewport. The viewport
// supplies picking, snapping, undoable scene edits and previews through `api`;
// this module owns each command's prompts, options and click sequence.
export const MODIFY_TOOL_MODES = Object.freeze( [ 'extend', 'fillet', 'chamfer', 'break', 'breakatpoint', 'lengthen', 'arraypolar', 'ngon', 'angle', 'id' ] );

const format = value => String( Number( Number( value ).toFixed( 4 ) ) );
const number = text => {
	const value = Number( String( text ).trim().replace( ',', '.' ) );
	return Number.isFinite( value ) ? value : null;
};
const numberList = text => String( text ).trim().split( /[\s,;]+/ ).filter( Boolean ).map( Number );

const ERRORS = {
	closed: [ 'modifyTool.error.closed', 'Closed shapes are not supported here; pick an open line or polyline.' ],
	degenerate: [ 'modifyTool.error.degenerate', 'The picked object has no usable length.' ],
	noBoundary: [ 'modifyTool.error.noBoundary', 'No boundary edge lies beyond that end.' ],
	parallel: [ 'modifyTool.error.parallel', 'The lines are parallel and cannot meet.' ],
	radiusTooLarge: [ 'modifyTool.error.radiusTooLarge', 'The radius is too large for these lines.' ],
	distanceTooLarge: [ 'modifyTool.error.distanceTooLarge', 'The chamfer distance is longer than the line.' ],
	notEndSegment: [ 'modifyTool.error.notEndSegment', 'Pick the first or last segment of a polyline.' ],
	atEnd: [ 'modifyTool.error.atEnd', 'Pick a point inside the object, not at its end.' ],
	nothingLeft: [ 'modifyTool.error.nothingLeft', 'Nothing would remain of the object.' ],
	tooShort: [ 'modifyTool.error.tooShort', 'The object would become shorter than zero.' ],
	invalid: [ 'modifyTool.error.invalid', 'The value is not valid.' ],
	sameObject: [ 'modifyTool.error.sameObject', 'Pick two different objects.' ],
	noObject: [ 'modifyTool.error.noObject', 'No line, polyline, arc or circle was found there.' ],
	noSelection: [ 'modifyTool.error.noSelection', 'Select objects first.' ],
	locked: [ 'modifyTool.error.locked', 'This drawing is read-only.' ]
};
const errorText = code => tr( ...( ERRORS[ code ] || ERRORS.invalid ) );

export function createModifyTools( api ) {
	const settings = { filletRadius: 0, chamferA: 0, chamferB: 0, lengthenDelta: null, polygonSides: 6, inscribed: true, arrayCount: null, arrayAngle: 360 };
	let mode = null;
	let state = {};

	const prompt = text => api.prompt( text );
	const fail = code => { prompt( errorText( code ) ); return false; };

	function intro() {
		switch ( mode ) {
			case 'extend': return tr( 'modifyTool.extend.pick', 'EXTEND: click near the end of a line or polyline to extend it to the next boundary · Esc exits' );
			case 'fillet': return state.first
				? tr( 'modifyTool.fillet.second', 'FILLET (radius {{radius}}): select the second line', { radius: format( settings.filletRadius ) } )
				: tr( 'modifyTool.fillet.first', 'FILLET (radius {{radius}}): select the first line or type a radius', { radius: format( settings.filletRadius ) } );
			case 'chamfer': return state.first
				? tr( 'modifyTool.chamfer.second', 'CHAMFER (distances {{first}}, {{second}}): select the second line', { first: format( settings.chamferA ), second: format( settings.chamferB ) } )
				: tr( 'modifyTool.chamfer.first', 'CHAMFER (distances {{first}}, {{second}}): select the first line or type distance[,distance]', { first: format( settings.chamferA ), second: format( settings.chamferB ) } );
			case 'break': return state.first
				? tr( 'modifyTool.break.second', 'BREAK: specify the second break point' )
				: tr( 'modifyTool.break.first', 'BREAK: select the object at the first break point' );
			case 'breakatpoint': return tr( 'modifyTool.breakAtPoint.pick', 'BREAKATPOINT: click the point where the object is split' );
			case 'lengthen': return settings.lengthenDelta === null
				? tr( 'modifyTool.lengthen.delta', 'LENGTHEN: type the change in length (negative shortens)' )
				: tr( 'modifyTool.lengthen.pick', 'LENGTHEN ({{delta}}): click near the end to change · type a new value · Esc exits', { delta: format( settings.lengthenDelta ) } );
			case 'arraypolar': return settings.arrayCount === null
				? tr( 'modifyTool.arrayPolar.count', 'ARRAYPOLAR: type the number of items[,fill angle]' )
				: tr( 'modifyTool.arrayPolar.center', 'ARRAYPOLAR ({{count}} items, {{angle}}°): click the center point', { count: settings.arrayCount, angle: format( settings.arrayAngle ) } );
			case 'ngon': return state.center
				? tr( 'modifyTool.ngon.radius', 'POLYGON {{sides}} sides ({{mode}}): click the radius point', { sides: settings.polygonSides, mode: settings.inscribed ? tr( 'modifyTool.ngon.inscribed', 'inscribed' ) : tr( 'modifyTool.ngon.circumscribed', 'circumscribed' ) } )
				: tr( 'modifyTool.ngon.center', 'POLYGON {{sides}} sides ({{mode}}): click the center · type a side count · I/C switches inscribed/circumscribed', { sides: settings.polygonSides, mode: settings.inscribed ? tr( 'modifyTool.ngon.inscribed', 'inscribed' ) : tr( 'modifyTool.ngon.circumscribed', 'circumscribed' ) } );
			case 'angle': return state.first
				? tr( 'modifyTool.angle.second', 'ANGLE: select the second line' )
				: tr( 'modifyTool.angle.first', 'ANGLE: select the first line' );
			case 'id': return tr( 'modifyTool.id.pick', 'ID: click a point to show its coordinates · Esc exits' );
			default: return '';
		}
	}

	// `selection` is captured by the caller before the drawing mode clears it.
	function begin( nextMode, args = '', selection = [] ) {
		if ( ! MODIFY_TOOL_MODES.includes( nextMode ) ) return false;
		mode = nextMode;
		state = {};
		if ( mode === 'arraypolar' ) {
			state.targets = selection.slice();
			if ( ! state.targets.length ) { mode = null; api.finish(); return fail( 'noSelection' ); }
			settings.arrayCount = null;
			settings.arrayAngle = 360;
		}
		api.clearPreview();
		if ( args && String( args ).trim() ) {
			if ( ! input( args ) ) prompt( intro() );
		} else prompt( intro() );
		return true;
	}

	function reset() {
		mode = null;
		state = {};
	}

	// Typed values at the command line while a tool is active. Returns true when consumed.
	function input( raw ) {
		if ( ! mode ) return false;
		const text = String( raw ?? '' ).trim();
		const upper = text.toUpperCase();
		if ( ! text ) {
			// Enter finishes the tool, like CAD commands that repeat until Enter.
			api.finish();
			return true;
		}
		// Only numbers and this tool's option letters are consumed; any other word
		// (another command, ESC) falls through to the normal command line, and a
		// typed coordinate reaches typedPoint() through the viewport.
		const options = { fillet: /^R(?:ADIUS)?\b/, chamfer: /^D(?:ISTANCE)?\b/, lengthen: /^DE(?:LTA)?\b/, ngon: /^[IC]$/ }[ mode ];
		if ( ! /^[-+]?[\d.]/.test( upper ) && ! options?.test( upper ) ) return false;
		if ( /^[@#]|[<,]/.test( upper ) && acceptsTypedPoint() ) return false;
		if ( mode === 'fillet' ) {
			const value = number( upper.replace( /^R(?:ADIUS)?\s*/, '' ) );
			if ( value === null || value < 0 ) return fail( 'invalid' );
			settings.filletRadius = value;
			prompt( intro() );
			return true;
		}
		if ( mode === 'chamfer' ) {
			const values = numberList( upper.replace( /^D(?:ISTANCE)?\s*/, '' ) );
			if ( ! values.length || values.length > 2 || values.some( value => ! Number.isFinite( value ) || value < 0 ) ) return fail( 'invalid' );
			settings.chamferA = values[ 0 ];
			settings.chamferB = values[ 1 ] ?? values[ 0 ];
			prompt( intro() );
			return true;
		}
		if ( mode === 'lengthen' ) {
			const value = number( upper.replace( /^DE(?:LTA)?\s*/, '' ) );
			if ( value === null || value === 0 ) return fail( 'invalid' );
			settings.lengthenDelta = value;
			prompt( intro() );
			return true;
		}
		if ( mode === 'ngon' ) {
			if ( upper === 'I' || upper === 'C' ) { settings.inscribed = upper === 'I'; prompt( intro() ); return true; }
			const value = number( upper );
			if ( value === null || value < 3 || value > 1024 || ! Number.isInteger( value ) ) return fail( 'invalid' );
			settings.polygonSides = value;
			prompt( intro() );
			return true;
		}
		if ( mode === 'arraypolar' ) {
			const values = numberList( upper );
			if ( ! values.length || values.length > 2 || ! polarArrayAngles( values[ 0 ], values[ 1 ] ?? 360 ) || ! Number.isInteger( values[ 0 ] ) ) return fail( 'invalid' );
			settings.arrayCount = values[ 0 ];
			settings.arrayAngle = values[ 1 ] ?? 360;
			prompt( intro() );
			return true;
		}
		// Other tools accept only picks; leave coordinates to the default handler.
		return false;
	}

	// Steps that need only a point (no object) also accept typed coordinates.
	function acceptsTypedPoint() {
		return mode === 'ngon' || mode === 'id' || ( mode === 'arraypolar' && settings.arrayCount !== null ) || ( mode === 'break' && Boolean( state.first ) );
	}

	function anchor() {
		if ( mode === 'ngon' ) return state.center || null;
		if ( mode === 'break' ) return state.first?.point || null;
		return null;
	}

	function pointStep( point ) {
		if ( ! point ) return true;
		switch ( mode ) {
			case 'break': {
				const first = state.first;
				state = {};
				api.highlight?.( [] );
				const result = breakPolyline( first.pick.path, first.point, point, first.pick.closed );
				if ( result.error ) { fail( result.error ); prompt( intro() ); return true; }
				if ( api.replace( [ { pick: first.pick, paths: result.pieces } ] ) ) prompt( tr( 'modifyTool.break.done', 'BREAK: done · select the next object or press Esc' ) );
				return true;
			}
			case 'arraypolar': {
				const angles = polarArrayAngles( settings.arrayCount, settings.arrayAngle );
				if ( ! angles ) return true;
				const count = api.arrayPolar( state.targets, point, angles );
				const targets = state.targets;
				reset();
				api.finish();
				if ( count ) api.select?.( targets );
				prompt( tr( 'modifyTool.arrayPolar.done', 'ARRAYPOLAR: created {{count}} object(s)', { count } ) );
				return true;
			}
			case 'ngon': {
				if ( ! state.center ) { state.center = point; prompt( intro() ); return true; }
				const vertices = regularPolygonPoints( state.center, point, settings.polygonSides, settings.inscribed );
				state = {};
				api.clearPreview();
				if ( ! vertices ) { fail( 'degenerate' ); prompt( intro() ); return true; }
				api.addPolylines( [ { points: vertices, closed: true, name: 'Polygon' } ] );
				prompt( intro() );
				return true;
			}
			case 'id': {
				const cad = api.toCad ? api.toCad( point ) : editorToCadXY( point );
				prompt( tr( 'modifyTool.id.result', 'ID: X = {{x}}  Y = {{y}}', { x: format( cad.x ), y: format( cad.y ) } ) );
				return true;
			}
		}
		return false;
	}

	function typedPoint( point ) {
		if ( ! mode ) return false;
		if ( ! acceptsTypedPoint() ) { prompt( intro() ); return true; }
		if ( api.readOnly?.() && mode === 'break' ) { fail( 'locked' ); return true; }
		return pointStep( point );
	}

	function pickOrFail( event ) {
		const pick = api.pick( event );
		if ( ! pick ) fail( 'noObject' );
		return pick;
	}

	function click( event ) {
		if ( ! mode ) return false;
		if ( api.readOnly?.() && ! [ 'angle', 'id' ].includes( mode ) ) { fail( 'locked' ); return true; }
		const cursor = api.cursor( event );
		switch ( mode ) {
			case 'extend': {
				const pick = pickOrFail( event );
				if ( ! pick || ! cursor ) return true;
				const result = extendPolylineEnd( pick.path, cursor, api.boundaries( pick ) );
				if ( result.error ) return fail( result.error ) || true;
				if ( api.replace( [ { pick, paths: [ result.points ] } ] ) ) prompt( tr( 'modifyTool.extend.done', 'EXTEND: extended by {{distance}} · pick another end or press Esc', { distance: format( result.distance ) } ) );
				return true;
			}
			case 'fillet':
			case 'chamfer':
			case 'angle': {
				const pick = pickOrFail( event );
				if ( ! pick || ! cursor ) return true;
				if ( ! state.first ) {
					state.first = { pick, cursor };
					api.highlight?.( [ pick ] );
					prompt( intro() );
					return true;
				}
				const first = state.first;
				state = {};
				api.highlight?.( [] );
				if ( mode === 'angle' ) {
					const result = segmentAngle( first.pick.path, first.cursor, pick.path, cursor );
					if ( ! result ) return fail( 'degenerate' ) || true;
					prompt( tr( 'modifyTool.angle.result', 'ANGLE: {{degrees}}° (supplement {{supplement}}°)', { degrees: format( result.degrees ), supplement: format( 180 - result.degrees ) } ) );
					return true;
				}
				if ( first.pick.object === pick.object && first.pick.pair === pick.pair ) { fail( 'sameObject' ); prompt( intro() ); return true; }
				const result = mode === 'fillet'
					? filletPolylines( first.pick.path, first.cursor, pick.path, cursor, settings.filletRadius )
					: chamferPolylines( first.pick.path, first.cursor, pick.path, cursor, settings.chamferA, settings.chamferB );
				if ( result.error ) { fail( result.error ); return true; }
				const extra = mode === 'fillet' ? result.arc : result.bevel;
				const additions = extra ? [ { points: extra, like: first.pick, name: mode === 'fillet' ? 'Fillet arc' : 'Chamfer' } ] : [];
				if ( api.replace( [ { pick: first.pick, paths: [ result.first ] }, { pick, paths: [ result.second ] } ], additions ) ) {
					prompt( mode === 'fillet'
						? tr( 'modifyTool.fillet.done', 'FILLET: done (radius {{radius}}) · select the next first line or press Esc', { radius: format( settings.filletRadius ) } )
						: tr( 'modifyTool.chamfer.done', 'CHAMFER: done · select the next first line or press Esc' ) );
				}
				return true;
			}
			case 'break': {
				if ( ! state.first ) {
					const pick = pickOrFail( event );
					if ( ! pick ) return true;
					state.first = { pick, point: api.point( event ) || cursor };
					api.highlight?.( [ pick ] );
					prompt( intro() );
					return true;
				}
				return pointStep( api.point( event ) || cursor );
			}
			case 'breakatpoint': {
				const pick = pickOrFail( event );
				const point = api.point( event ) || cursor;
				if ( ! pick || ! point ) return true;
				const result = breakPolyline( pick.path, point, point, pick.closed );
				if ( result.error ) return fail( result.error ) || true;
				if ( api.replace( [ { pick, paths: result.pieces } ] ) ) prompt( tr( 'modifyTool.breakAtPoint.done', 'BREAKATPOINT: split into {{count}} part(s) · click another point or press Esc', { count: result.pieces.length } ) );
				return true;
			}
			case 'lengthen': {
				if ( settings.lengthenDelta === null ) { prompt( intro() ); return true; }
				const pick = pickOrFail( event );
				if ( ! pick || ! cursor ) return true;
				const result = lengthenPolylineEnd( pick.path, cursor, settings.lengthenDelta );
				if ( result.error ) return fail( result.error ) || true;
				if ( api.replace( [ { pick, paths: [ result.points ] } ] ) ) prompt( tr( 'modifyTool.lengthen.done', 'LENGTHEN: new length {{length}} · pick another end or press Esc', { length: format( result.length ) } ) );
				return true;
			}
			case 'arraypolar':
				if ( settings.arrayCount === null ) { prompt( intro() ); return true; }
				return pointStep( api.point( event ) );
			case 'ngon':
			case 'id':
				return pointStep( api.point( event ) );
		}
		return false;
	}

	function move( event ) {
		if ( mode === 'ngon' && state.center ) {
			const point = api.point( event );
			const vertices = point && regularPolygonPoints( state.center, point, settings.polygonSides, settings.inscribed );
			if ( vertices ) api.previewPaths( [ vertices.concat( [ vertices[ 0 ] ] ) ] );
			else api.clearPreview();
			return true;
		}
		api.point( event );
		return Boolean( mode );
	}

	return {
		handles: value => MODIFY_TOOL_MODES.includes( value ),
		get mode() { return mode; },
		get settings() { return { ...settings }; },
		begin,
		reset,
		input,
		click,
		move,
		typedPoint,
		anchor,
		prompt: intro
	};
}

// Selection commands that run immediately (no picking). Each returns a message.
export function joinSelection( api ) {
	const items = api.selection().map( object => api.pathOf( object ) ).filter( item => item && ! item.closed && item.pair === null );
	if ( items.length < 2 ) return errorText( items.length ? 'invalid' : 'noSelection' );
	const tolerance = Math.max( 1e-6, api.joinTolerance?.() || 0 );
	const chains = joinPolylines( items.map( item => item.path ), tolerance );
	const used = new Set();
	const edits = [];
	const additions = [];
	for ( const chain of chains ) {
		if ( chain.members.length < 2 ) continue;
		const members = chain.members.map( index => items[ index ] );
		for ( const member of members ) used.add( member );
		edits.push( ...members.map( member => ( { pick: member, paths: [] } ) ) );
		additions.push( { points: chain.closed ? chain.points.slice( 0, - 1 ) : chain.points, closed: chain.closed, like: members[ 0 ], name: 'Polyline' } );
	}
	if ( ! additions.length ) return tr( 'modifyTool.join.none', 'JOIN: no selected ends touch; nothing was joined.' );
	api.replace( edits, additions );
	return tr( 'modifyTool.join.done', 'JOIN: {{sources}} object(s) joined into {{count}} polyline(s)', { sources: used.size, count: additions.length } );
}

export function divideSelection( api, segments ) {
	const items = api.selection().map( object => api.pathOf( object ) ).filter( Boolean );
	if ( ! items.length ) return errorText( 'noSelection' );
	if ( ! Number.isInteger( segments ) || segments < 2 || segments > 1000 ) return errorText( 'invalid' );
	const markers = [];
	for ( const item of items ) {
		const result = dividePolyline( item.path, segments, item.closed );
		if ( result.error ) return errorText( result.error );
		markers.push( ...result.points );
	}
	api.addPoints( markers );
	return tr( 'modifyTool.divide.done', 'DIVIDE: placed {{count}} point marker(s)', { count: markers.length } );
}

export function rectangularArraySelection( api, rows, columns, rowSpacing, columnSpacing ) {
	const targets = api.selection();
	if ( ! targets.length ) return errorText( 'noSelection' );
	const offsets = rectangularArrayOffsets( rows, columns, rowSpacing, columnSpacing );
	if ( ! offsets ) return errorText( 'invalid' );
	const count = api.arrayRect( targets, offsets );
	return tr( 'modifyTool.arrayRect.done', 'ARRAYRECT: created {{count}} object(s)', { count } );
}

export { angleBetween };
