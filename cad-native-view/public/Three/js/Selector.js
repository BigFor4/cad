import * as THREE from '../build/three.module.js';

const mouse = new THREE.Vector2();
const raycaster = new THREE.Raycaster();

class Selector {

	constructor( editor ) {

		const signals = editor.signals;

		this.editor = editor;
		this.signals = signals;

	}

	getIntersects( raycaster ) {

		const objects = [];

		this.editor.scene.traverseVisible( function ( child ) {

			objects.push( child );

		} );

		this.editor.sceneHelpers.traverseVisible( function ( child ) {

			if ( child.name === 'picker' ) objects.push( child );

		} );

		return raycaster.intersectObjects( objects, false );

	}

	getPointerIntersects( point, camera ) {

		mouse.set( ( point.x * 2 ) - 1, - ( point.y * 2 ) + 1 );

		raycaster.setFromCamera( mouse, camera );

		const intersects = this.getIntersects( raycaster );
		const getXZDistance = intersection => {

			if ( ! intersection.point ) return Number.POSITIVE_INFINITY;

			const direction = raycaster.ray.direction;
			const directionLength = Math.hypot( direction.x, direction.z );
			if ( directionLength === 0 ) {
				return Math.hypot( intersection.point.x - raycaster.ray.origin.x, intersection.point.z - raycaster.ray.origin.z );
			}

			const offsetX = intersection.point.x - raycaster.ray.origin.x;
			const offsetZ = intersection.point.z - raycaster.ray.origin.z;
			return Math.abs( offsetX * direction.z - offsetZ * direction.x ) / directionLength;

		};
		const selectionToleranceXZ = 0.05;
		intersects.splice( 0, intersects.length, ...intersects.filter( intersection => getXZDistance( intersection ) < selectionToleranceXZ ) );
		intersects.sort( ( first, second ) => getXZDistance( first ) - getXZDistance( second ) || first.distance - second.distance );

		return intersects;

	}

	select( object ) {

		// During a compound undo a child can be restored before its detached
		// parent. Select it only after the hierarchy belongs to this editor.
		if ( object && this.editor.scene && object !== this.editor.camera ) {
			let root = object;
			while ( root.parent ) root = root.parent;
			if ( root !== this.editor.scene && root !== this.editor.sceneHelpers ) object = null;
		}

		if ( this.editor.selectionBatchDepth > 0 ) {
			this.editor.selected = object;
			return;
		}
		if ( this.editor.selected === object ) return;
		const continueEditing = this.editor.drawingEditMode && object !== this.editor.selected;
		if ( continueEditing ) this.signals.selectionChanging?.dispatch( this.editor.selected, object );

		let uuid = null;

		if ( object !== null ) {

			uuid = object.uuid;

		}

		this.editor.selected = object;
		this.editor.config.setKey( 'selected', uuid );

		this.signals.objectSelected.dispatch( object );
		if ( continueEditing && object !== null ) this.editor.setDrawingEditMode( true );

	}

	deselect() {

		this.select( null );

	}

}

export { Selector };
