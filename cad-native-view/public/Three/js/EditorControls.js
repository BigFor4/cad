import * as THREE from '../build/three.module.js';

class EditorControls extends THREE.EventDispatcher {

	constructor( object, domElement ) {

		super();

		// API

		this.enabled = true;
		this.center = new THREE.Vector3();
		this.panSpeed = 0.002;
		this.zoomSpeed = 0.1;
		this.rotationSpeed = 0.005;
		this.enableRotate = false;
		// CAD navigation anchors zoom on the same plane as point input.
		this.zoomPlane = null;

		// internals

		var scope = this;
		var vector = new THREE.Vector3();
		var delta = new THREE.Vector3();
		var box = new THREE.Box3();

		var STATE = { NONE: - 1, ROTATE: 0, ZOOM: 1, PAN: 2 };
		var state = STATE.NONE;

		var center = this.center;
		var normalMatrix = new THREE.Matrix3();
		var pointer = new THREE.Vector2();
		var pointerOld = new THREE.Vector2();
		var spherical = new THREE.Spherical();
		var sphere = new THREE.Sphere();

		var pointers = [];
		var pointerPositions = {};
		var objectBounds = new THREE.Box3();
		var previousView = null;

		function rememberView() {
			previousView = {
				position: object.position.clone(),
				quaternion: object.quaternion.clone(),
				up: object.up.clone(),
				zoom: object.zoom,
				center: center.clone()
			};
		}

		function setFromVisibleObject( target ) {

			box.makeEmpty();
			target.updateWorldMatrix( true, false );
			const includeObject = child => {
				if ( ! child.geometry ) return;
				child.updateWorldMatrix( true, false );
				const geometry = child.geometry;
				if ( child.isInstancedMesh ) {
					if ( child.boundingBox === null || child.boundingBox === undefined ) child.computeBoundingBox();
					if ( child.boundingBox ) box.union( objectBounds.copy( child.boundingBox ).applyMatrix4( child.matrixWorld ) );
					return;
				}
				if ( geometry.boundingBox === null ) geometry.computeBoundingBox();
				if ( geometry.boundingBox ) box.union( objectBounds.copy( geometry.boundingBox ).applyMatrix4( child.matrixWorld ) );
			};
			// Layer rows can focus a source object hidden behind its merged render
			// batch. Include that requested subtree, while scene-wide focus skips
			// hidden CAD sources and uses the visible merged bounds.
			if ( target.visible ) target.traverseVisible( includeObject );
			else target.traverse( includeObject );

		}

		function updateCameraRange( distance ) {

			if ( object.isPerspectiveCamera !== true ) return;

			const near = Math.max( 0.01, distance / 10000 );
			const far = Math.max( 1000, distance * 8 );
			if ( Math.abs( object.near - near ) < 0.0001 && Math.abs( object.far - far ) < 0.1 ) return;

			object.near = near;
			object.far = far;
			object.updateProjectionMatrix();

		}

		// events

		var changeEvent = { type: 'change' };
		// start/end bracket one pan/orbit/touch gesture so the viewport can pause snaps.
		var navigating = false;
		function startNavigation() {
			if ( navigating ) return;
			navigating = true;
			scope.dispatchEvent( { type: 'start' } );
		}
		function endNavigation() {
			if ( ! navigating ) return;
			navigating = false;
			scope.dispatchEvent( { type: 'end' } );
		}

		this.focus = function ( target ) {

			var distance;

			rememberView();
			setFromVisibleObject( target );

			if ( box.isEmpty() === false ) {

				box.getCenter( center );
				distance = box.getBoundingSphere( sphere ).radius;

			} else {

				// Focusing on an Group, AmbientLight, etc

				center.setFromMatrixPosition( target.matrixWorld );
				distance = 0.1;

			}

			delta.set( 0, 0, 1 );
			delta.applyQuaternion( object.quaternion );
			delta.multiplyScalar( distance * 4 );

			object.position.copy( center ).add( delta );
			updateCameraRange( object.position.distanceTo( center ) );

			scope.dispatchEvent( changeEvent );

		};

		this.focusTop = function ( target ) {
			scope.focusView( target, new THREE.Vector3( 0, 1, 0 ), new THREE.Vector3( 0, 0, 1 ) );

		};

		this.focusView = function ( target, direction, up ) {
			var distance;

			rememberView();
			setFromVisibleObject( target );
			box.getCenter( center );
			distance = box.isEmpty() ? 0.1 : box.getBoundingSphere( sphere ).radius;

			object.position.copy( center ).add( direction.clone().normalize().multiplyScalar( distance * 4 ) );
			object.up.copy( up ).normalize();
			object.lookAt( center );
			updateCameraRange( object.position.distanceTo( center ) );
			scope.dispatchEvent( changeEvent );

		};

		this.fit = function ( target ) {
			const direction = object.position.clone().sub( center ).normalize();
			if ( direction.lengthSq() === 0 ) direction.set( 0, 1, 0 );
			scope.focusView( target, direction, object.up );

		};

		this.previous = function () {
			if ( ! previousView ) return false;
			const view = previousView;
			rememberView();
			object.position.copy( view.position );
			object.quaternion.copy( view.quaternion );
			object.up.copy( view.up );
			object.zoom = view.zoom;
			object.updateProjectionMatrix();
			center.copy( view.center );
			updateCameraRange( object.position.distanceTo( center ) );
			scope.dispatchEvent( changeEvent );
			return true;
		};

		this.remember = rememberView;

		this.pan = function ( delta ) {
			rememberView();

			var distance = object.position.distanceTo( center );

			delta.multiplyScalar( distance * scope.panSpeed );
			delta.applyMatrix3( normalMatrix.getNormalMatrix( object.matrix ) );

			object.position.add( delta );
			updateCameraRange( object.position.distanceTo( center ) );
			center.add( delta );

			scope.dispatchEvent( changeEvent );

		};

		this.zoom = function ( delta, notify = true ) {
			rememberView();

			var distance = object.position.distanceTo( center );

			delta.multiplyScalar( distance * scope.zoomSpeed );

			if ( delta.length() > distance ) return;

			delta.applyMatrix3( normalMatrix.getNormalMatrix( object.matrix ) );

			object.position.add( delta );
			updateCameraRange( object.position.distanceTo( center ) );

			if ( notify ) scope.dispatchEvent( changeEvent );

		};

		this.rotate = function ( delta ) {
			rememberView();

			vector.copy( object.position ).sub( center );

			spherical.setFromVector3( vector );

			spherical.theta += delta.x * scope.rotationSpeed;
			spherical.phi += delta.y * scope.rotationSpeed;

			spherical.makeSafe();

			vector.setFromSpherical( spherical );

			object.position.copy( center ).add( vector );

			object.lookAt( center );
			updateCameraRange( object.position.distanceTo( center ) );

			scope.dispatchEvent( changeEvent );

		};

		//

		function onPointerDown( event ) {

			if ( scope.enabled === false ) return;

			if ( pointers.length === 0 ) {

				domElement.setPointerCapture( event.pointerId );

				domElement.ownerDocument.addEventListener( 'pointermove', onPointerMove );
				domElement.ownerDocument.addEventListener( 'pointerup', onPointerUp );

			}

			//

			if ( isTrackingPointer( event ) ) return;

			//

			addPointer( event );

			if ( event.pointerType === 'touch' ) {

				onTouchStart( event );

			} else {

				onMouseDown( event );

			}

		}

		function onPointerMove( event ) {

			if ( scope.enabled === false ) return;

			if ( event.pointerType === 'touch' ) {

				onTouchMove( event );

			} else {

				onMouseMove( event );

			}

		}

		function onPointerUp( event ) {

			removePointer( event );

			switch ( pointers.length ) {

				case 0:

					endNavigation();
					domElement.releasePointerCapture( event.pointerId );

					domElement.ownerDocument.removeEventListener( 'pointermove', onPointerMove );
					domElement.ownerDocument.removeEventListener( 'pointerup', onPointerUp );

					break;

				case 1:

					var pointerId = pointers[ 0 ];
					var position = pointerPositions[ pointerId ];

					// minimal placeholder event - allows state correction on pointer-up
					onTouchStart( { pointerId: pointerId, pageX: position.x, pageY: position.y } );

					break;

			}

		}

		// mouse

		function onMouseDown( event ) {

			state = event.button === 1 ? ( scope.enableRotate && event.shiftKey ? STATE.ROTATE : STATE.PAN ) : STATE.NONE;
			if ( state !== STATE.NONE ) startNavigation();

			pointerOld.set( event.clientX, event.clientY );

		}

		function onMouseMove( event ) {

			pointer.set( event.clientX, event.clientY );

			var movementX = pointer.x - pointerOld.x;
			var movementY = pointer.y - pointerOld.y;

			if ( state === STATE.ROTATE ) {

				scope.rotate( delta.set( - movementX, - movementY, 0 ) );

			} else if ( state === STATE.ZOOM ) {

				scope.zoom( delta.set( 0, 0, movementY ) );

			} else if ( state === STATE.PAN ) {

				scope.pan( delta.set( - movementX, movementY, 0 ) );

			}

			pointerOld.set( event.clientX, event.clientY );

		}

		function onMouseUp() {

			state = STATE.NONE;
			endNavigation();

		}

		function onMouseWheel( event ) {

			if ( scope.enabled === false ) return;

			event.preventDefault();

			// Normalize deltaY due to https://bugzilla.mozilla.org/show_bug.cgi?id=1392460
			const rect = domElement.getBoundingClientRect();
			const pointer = new THREE.Vector2( ( event.clientX - rect.left ) / rect.width * 2 - 1, 1 - ( event.clientY - rect.top ) / rect.height * 2 );
			const ray = new THREE.Raycaster(), normal = object.getWorldDirection( new THREE.Vector3() );
			const plane = scope.zoomPlane && ! scope.enableRotate ? scope.zoomPlane : new THREE.Plane().setFromNormalAndCoplanarPoint( normal, center );
			object.updateMatrixWorld( true ); ray.setFromCamera( pointer, object );
			const before = ray.ray.intersectPlane( plane, new THREE.Vector3() );
			// Publish only the final camera, after compensating the cursor anchor.
			scope.zoom( delta.set( 0, 0, event.deltaY > 0 ? 1 : - 1 ), false );
			object.updateMatrixWorld( true ); ray.setFromCamera( pointer, object );
			const after = ray.ray.intersectPlane( plane, new THREE.Vector3() );
			if ( before && after ) { const shift = before.sub( after ); object.position.add( shift ); center.add( shift ); }
			object.updateMatrixWorld( true );
			scope.dispatchEvent( changeEvent );

		}

		function contextmenu( event ) {

			event.preventDefault();

		}

		this.dispose = function () {

			domElement.removeEventListener( 'contextmenu', contextmenu );
			domElement.removeEventListener( 'dblclick', onMouseUp );
			domElement.removeEventListener( 'wheel', onMouseWheel );

			domElement.removeEventListener( 'pointerdown', onPointerDown );

		};

		domElement.addEventListener( 'contextmenu', contextmenu );
		domElement.addEventListener( 'dblclick', onMouseUp );
		domElement.addEventListener( 'wheel', onMouseWheel, { passive: false } );

		domElement.addEventListener( 'pointerdown', onPointerDown );

		// touch

		var touches = [ new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3() ];
		var prevTouches = [ new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3() ];

		var prevDistance = null;

		function onTouchStart( event ) {

			startNavigation();
			trackPointer( event );

			switch ( pointers.length ) {

				case 1:
					touches[ 0 ].set( event.pageX, event.pageY, 0 ).divideScalar( window.devicePixelRatio );
					touches[ 1 ].set( event.pageX, event.pageY, 0 ).divideScalar( window.devicePixelRatio );
					break;

				case 2:

					var position = getSecondPointerPosition( event );

					touches[ 0 ].set( event.pageX, event.pageY, 0 ).divideScalar( window.devicePixelRatio );
					touches[ 1 ].set( position.x, position.y, 0 ).divideScalar( window.devicePixelRatio );
					prevDistance = touches[ 0 ].distanceTo( touches[ 1 ] );
					break;

			}

			prevTouches[ 0 ].copy( touches[ 0 ] );
			prevTouches[ 1 ].copy( touches[ 1 ] );

		}


		function onTouchMove( event ) {

			trackPointer( event );

			function getClosest( touch, touches ) {

				var closest = touches[ 0 ];

				for ( var touch2 of touches ) {

					if ( closest.distanceTo( touch ) > touch2.distanceTo( touch ) ) closest = touch2;

				}

				return closest;

			}

			switch ( pointers.length ) {

				case 1:
					touches[ 0 ].set( event.pageX, event.pageY, 0 ).divideScalar( window.devicePixelRatio );
					touches[ 1 ].set( event.pageX, event.pageY, 0 ).divideScalar( window.devicePixelRatio );
					if ( scope.enableRotate ) scope.rotate( touches[ 0 ].sub( getClosest( touches[ 0 ], prevTouches ) ).multiplyScalar( - 1 ) );
					break;

				case 2:

					var position = getSecondPointerPosition( event );

					touches[ 0 ].set( event.pageX, event.pageY, 0 ).divideScalar( window.devicePixelRatio );
					touches[ 1 ].set( position.x, position.y, 0 ).divideScalar( window.devicePixelRatio );
					var distance = touches[ 0 ].distanceTo( touches[ 1 ] );
					scope.zoom( delta.set( 0, 0, prevDistance - distance ) );
					prevDistance = distance;


					var offset0 = touches[ 0 ].clone().sub( getClosest( touches[ 0 ], prevTouches ) );
					var offset1 = touches[ 1 ].clone().sub( getClosest( touches[ 1 ], prevTouches ) );
					offset0.x = - offset0.x;
					offset1.x = - offset1.x;

					scope.pan( offset0.add( offset1 ) );

					break;

			}

			prevTouches[ 0 ].copy( touches[ 0 ] );
			prevTouches[ 1 ].copy( touches[ 1 ] );

		}

		function addPointer( event ) {

			pointers.push( event.pointerId );

		}

		function removePointer( event ) {

			delete pointerPositions[ event.pointerId ];

			for ( var i = 0; i < pointers.length; i ++ ) {

				if ( pointers[ i ] == event.pointerId ) {

					pointers.splice( i, 1 );
					return;

				}

			}

		}

		function isTrackingPointer( event ) {

			for ( var i = 0; i < pointers.length; i ++ ) {

				if ( pointers[ i ] == event.pointerId ) return true;

			}

			return false;

		}

		function trackPointer( event ) {

			var position = pointerPositions[ event.pointerId ];

			if ( position === undefined ) {

				position = new THREE.Vector2();
				pointerPositions[ event.pointerId ] = position;

			}

			position.set( event.pageX, event.pageY );

		}

		function getSecondPointerPosition( event ) {

			var pointerId = ( event.pointerId === pointers[ 0 ] ) ? pointers[ 1 ] : pointers[ 0 ];

			return pointerPositions[ pointerId ];

		}

	}

}

export { EditorControls };
