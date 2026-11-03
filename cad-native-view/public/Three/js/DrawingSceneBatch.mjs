// Bulk child-list edits for large drawings. Object3D.remove/add-at-index cost
// an indexOf plus a splice each, so removing or restoring thousands of
// siblings one by one is quadratic. These helpers rewrite each parent's
// children array once and keep three.js' parent/event semantics.

const removedEvent = { type: 'removed' };
const addedEvent = { type: 'added' };

function dispatchChildEvent( parent, type, child ) {
	parent.dispatchEvent?.( { type, child } );
}

// Detaches every listed direct child of `parent` in one pass. Returns the
// detached children with their original indices, in ascending index order.
export function removeChildren( parent, objects ) {
	const removing = objects instanceof Set ? objects : new Set( objects );
	const removed = [];
	if ( ! parent || removing.size === 0 ) return removed;
	const kept = [];
	const children = parent.children;
	for ( let index = 0; index < children.length; index ++ ) {
		const child = children[ index ];
		if ( removing.has( child ) ) removed.push( { object: child, index } );
		else kept.push( child );
	}
	if ( removed.length === 0 ) return removed;
	parent.children = kept;
	for ( const { object } of removed ) {
		object.parent = null;
		object.dispatchEvent?.( removedEvent );
		dispatchChildEvent( parent, 'childremoved', object );
	}
	return removed;
}

// Restores children at the indices recorded by removeChildren. `entries` may
// be in any order; indices refer to the parent's child list before removal,
// so restoring a removeChildren() result reproduces the original order exactly.
export function insertChildren( parent, entries ) {
	if ( ! parent || ! entries?.length ) return;
	const sorted = entries.slice().sort( ( a, b ) => a.index - b.index );
	for ( const { object } of sorted ) {
		if ( object.parent && object.parent !== parent ) object.removeFromParent();
	}
	const inserting = new Set( sorted.map( entry => entry.object ) );
	const existing = parent.children.filter( child => ! inserting.has( child ) );
	const merged = new Array( existing.length + sorted.length );
	let read = 0, next = 0;
	for ( let write = 0; write < merged.length; write ++ ) {
		if ( next < sorted.length && ( sorted[ next ].index <= write || read >= existing.length ) ) merged[ write ] = sorted[ next ++ ].object;
		else merged[ write ] = existing[ read ++ ];
	}
	parent.children = merged;
	for ( const { object } of sorted ) {
		object.parent = parent;
		object.dispatchEvent?.( addedEvent );
		dispatchChildEvent( parent, 'childadded', object );
	}
}

// Removes all children of `parent` at once (Object3D.clear() splices from the
// front, which is quadratic for long child lists) and returns them in order.
export function clearChildren( parent ) {
	if ( ! parent?.children.length ) return [];
	return removeChildren( parent, parent.children.slice() ).map( entry => entry.object );
}
