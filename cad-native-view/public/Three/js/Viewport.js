import {displayedCurveSnaps} from './DrawingDisplayedCurveSnaps.mjs';
import { sparseCurvePoints, sparseSegmentPoints } from './DrawingSparseSnap.mjs';
import {buildSnapBoundsTree,querySnapBoundsTree} from './DrawingSnapBoundsTree.mjs';
import { textSelectionMaterial } from './DrawingTextSelection.mjs';
import {createDrawingSnapGripOverlay} from './DrawingSnapGripOverlay.mjs';
import {selectionGripCandidates} from './DrawingSelectionGrips.mjs';
import {createDrawingSelectionBatch} from './DrawingSelectionBatch.mjs';
import {createDrawingMovePreview} from './DrawingMovePreview.mjs';
import {createDrawingPdfTextMeshes} from './DrawingPdfText.mjs';
import {drawingLocalBounds,drawingBoxCorners,drawingTextCorners} from './DrawingSelectionBounds.mjs';
import {updateViewportGrid} from './DrawingViewportGrid.mjs';
import {segmentCircleIntersections,circleIntersections} from './DrawingCircularSnap.mjs';
import { getTransformPrompt } from './DrawingCommandRegistry.mjs';
import { createEntityEditSession } from './DrawingEntityEditSession.mjs';
import { resolveEditCapabilities } from './DrawingEditCapabilities.mjs';
import { geometryEditVisual } from './DrawingGeometryVisual.mjs';
import { SetDrawingGeometryCommand } from './commands/SetDrawingGeometryCommand.js';
import { descriptorPointToWorld, drawingSnapSourceId, nativeGeometrySnapData, nativeCircularSnapData, pointOnNativeCircularSnap } from './DrawingEntityDescriptor.mjs';
import { disposeDrawingResources } from './DrawingDispose.mjs';
import * as THREE from '../build/three.module.js';

import { TransformControls } from '../examples/jsm/controls/TransformControls.js';
import { LineMaterial } from '../examples/jsm/lines/LineMaterial.js';
import { LineSegmentsGeometry } from '../examples/jsm/lines/LineSegmentsGeometry.js';
import { Wireframe } from '../examples/jsm/lines/Wireframe.js';

import { UIPanel } from './libs/ui.js';

import { EditorControls } from './EditorControls.js';

import { ViewportInfo } from './Viewport.Info.js';

import { ViewHelper } from './Viewport.ViewHelper.js';
import { XR } from './Viewport.XR.js';
import { getTextSpriteLayout, getTextSpriteBaseline } from './TextSpriteLayout.mjs';
import { getDrawingFontCss } from './TextFontFamilies.mjs';
import { createDrawingRichTextEditor } from './DrawingRichTextEditor.js';
import { replaceRichTextValue, normalizeRichText, layoutRichText } from './DrawingRichText.mjs';
import { createDrawingDimensionInput, getDimensionEndpoint } from './DrawingDimensionInput.mjs';
import { getApartmentSymbolSegments, getArrowPoints, getDimensionOffset, getEditedGeometryPoints, getLeaderPoints, getMeasureSegmentLengths, getPointMarkerPoints, getRevisionCloudPoints } from './DrawingEditGeometry.mjs';
import { getZoomAdjustedWorldUnitsPerPixel } from './DrawingHandleScale.mjs';
import {prepareAuthoredTextProperties, authoredTextAttachment} from './DrawingAuthoredTextProperties.mjs';
import { prepareTextFrameRenderer, hasTextFrameRenderer, renderTextFrame } from './DrawingTextFrameRenderer.mjs';
import { getTextBoxResizeEndpointIfResized, resizeTextBoxBounds, textFrameAnchor } from './DrawingTextEditGeometry.mjs';
import { hasOpaqueTextPixel } from './DrawingTextPick.mjs';
import { createDrawingViewContext, projectDrawingWorld } from './DrawingViewportCoordinates.mjs';
import { resolveDrawingPoint } from './DrawingPointResolver.mjs';
import { createDrawingSnapIndex, drawingSegmentWorldFraction, separateTessellatedCircles } from './DrawingSnapIndex.mjs';
import { parseDrawingWorldCoordinate, drawingCadAngle } from './DrawingCoordinate.mjs';
import { getClipboardPasteOffset } from './DrawingClipboard.mjs';
import { detachDrawingClipboardVisuals } from './DrawingClipboardVisuals.mjs';
import { compareDrawingPickCandidates } from './DrawingSelectionPriority.mjs';
import { centerEditableDrawingGroup } from './DrawingGroupPivot.mjs';
import { setDrawingObjectColor } from './DrawingObjectColor.mjs';
import { ensureDrawingIdentity, renewDrawingEntityIdentity, getDrawingEntityGroupKey } from './DrawingIdentity.mjs';
import { getDrawingLayerName } from './DrawingLayerMetadata.mjs';
import { getTrimLineStrokePreviewFromSegments, trimLineIntersectsStroke, trimPolylineAtPoint } from './DrawingTrim.mjs';
import { circleIntersectsPolygon, erasePolylineWithBrush, createBrushIndex, yieldDrawingWork } from './DrawingEraser.mjs';
import { eraseMeshWithBrushAsync } from './DrawingMeshEraser.mjs';
import { SetDrawingTextCommand } from './commands/SetDrawingTextCommand.js';
import { SetValueCommand } from './commands/SetValueCommand.js';
import { getPolygonCentroid, measurePolygonArea } from './DrawingArea.mjs';
import { preferSnapCandidate, getPerpendicularSnapPoint, getTrackingSnapPoints } from './DrawingSnap.mjs';
import { updateSelection, matchesSelectionShape, matchesSelectionPolygon, lockSelectionMode, isBlockTextFragment } from './DrawingSelectionRules.mjs';
import { resolveImportedTextDescriptor, applyImportedTextProxyTransform } from './DrawingImportedText.mjs';
import { SetDrawingVisibilityCommand } from './commands/SetDrawingVisibilityCommand.js';
import { createTransformSession } from './DrawingTransformSession.mjs';
import { createBatchTransformPreview } from './DrawingBatchTransformPreview.mjs';
import { SetDrawingTransformCommand } from './commands/SetDrawingTransformCommand.js';
import { getNearestSegmentSide, offsetCircleRadius, offsetPolyline } from './DrawingOffset.mjs';
import { createModifyTools, joinSelection, divideSelection, rectangularArraySelection } from './DrawingModifyTools.mjs';
import { getMeshBoundarySegments, getMeshGroupBoundarySegments } from './DrawingSelectionGeometry.mjs';
import { getDrawingLinePositions } from './DrawingLineGeometry.mjs';
import { createDrawingRenderScheduler } from './DrawingRenderScheduler.mjs';
import { clearChildren, removeChildren } from './DrawingSceneBatch.mjs';
import { scheduleDrawingTask } from './DrawingYield.mjs';

import { dispatchDrawingEditChanges, isBulkDrawingEditSnapshot, shouldCloneDrawingEditGeometry, rebaseDrawingTransformSnapshot } from './DrawingEditSnapshot.mjs';
import { AddObjectCommand } from './commands/AddObjectCommand.js';
import { AddMultipleObjectsCommand } from './commands/AddMultipleObjectsCommand.js';
import { RemoveObjectCommand } from './commands/RemoveObjectCommand.js';
import { RemoveObjectsCommand } from './commands/RemoveObjectsCommand.js';
import { MultiCmdsCommand } from './commands/MultiCmdsCommand.js';

import { RoomEnvironment } from '../examples/jsm/environments/RoomEnvironment.js';
import { ViewportPathtracer } from './Viewport.Pathtracer.js';
import { tr, snapName, bindText, relabel } from './DrawingI18n.mjs';

const SNAP_GLYPHS = {
	endpoint: '<rect x="2" y="2" width="10" height="10"/>',
	midpoint: '<path d="M7 1L13 12H1Z"/>',
	center: '<circle cx="7" cy="7" r="5"/>',
	geometricCenter: '<circle cx="7" cy="7" r="4"/><path d="M7 0V14M0 7H14"/>',
	quadrant: '<path d="M7 1L13 7L7 13L1 7Z"/>',
	division: '<path d="M7 1V13M1 7H13"/>',
	intersection: '<path d="M2 2L12 12M12 2L2 12"/>',
	perpendicular: '<path d="M2 1V12H13M2 7H7V12"/>',
	tangent: '<circle cx="7" cy="7" r="4"/><path d="M7 0V3"/>',
	extension: '<path d="M2 3H12M2 7H12M4 1V5M10 5V9"/>',
	nearest: '<circle cx="7" cy="7" r="4"/><path d="M7 0V3"/>',
	default: '<path d="M7 1L13 7L7 13L1 7Z"/>'
};

const SNAP_LABELS = {
	endpoint: 'Endpoint', midpoint: 'Midpoint', center: 'Center', geometricCenter: 'Geometric center',
	quadrant: 'Quadrant', division: 'Division', intersection: 'Intersection', perpendicular: 'Perpendicular', tangent: 'Tangent',
	extension: 'Extension', nearest: 'Nearest'
};

function Viewport( editor ) {
	let disposed = false;
	const selector = editor.selector;
	const signals = editor.signals;
	const requestDrawingRender = createDrawingRenderScheduler( renderNow );

	const container = new UIPanel();
	container.setId( 'viewport' );
	container.setPosition( 'absolute' );

	container.add( new ViewportInfo( editor ) );

	//

	let renderer = null;
	let pmremGenerator = null;
	let pathtracer = null;

	const camera = editor.camera;
	const scene = editor.scene;
	const sceneHelpers = editor.sceneHelpers;

	// helpers

	const GRID_COLORS_LIGHT = [ 0x999999, 0x777777 ];
	const GRID_COLORS_DARK = [ 0x555555, 0x888888 ];

	const grid = new THREE.Group();

	const grid1 = new THREE.GridHelper( 30, 30 );
	grid1.material.color.setHex( GRID_COLORS_LIGHT[ 0 ] );
	grid1.material.vertexColors = false;
	grid.add( grid1 );

	const grid2 = new THREE.GridHelper( 30, 6 );
	grid2.material.color.setHex( GRID_COLORS_LIGHT[ 1 ] );
	grid2.material.vertexColors = false;
	grid.add( grid2 );
	grid.visible = false;

	const viewHelper = new ViewHelper( camera, container );
	viewHelper.visible = true;

	//
	const box = new THREE.Box3();
	const selectionBox = new THREE.Box3Helper( box );
	selectionBox.name = 'Selection bounds';
	selectionBox.material.depthTest = false;
	selectionBox.material.transparent = true;
	selectionBox.visible = false;
	sceneHelpers.add( selectionBox );
	selectionBox.material.color.setHex( 0xff7a00 );
	const selectionCenterMarker = document.createElement( 'div' );
	selectionCenterMarker.className = 'oda-selection-center';
	selectionCenterMarker.setAttribute( 'aria-label', 'Selection center' );
	selectionCenterMarker.style.cssText = 'position:absolute;width:10px;height:10px;border:1px solid #d9f7ff;background:#3bb7f1;box-shadow:0 0 0 1px #153a50;pointer-events:none;z-index:10;display:none;transform:translate(-50%,-50%)';
	selectionCenterMarker.innerHTML = `<svg viewBox="0 0 14 14" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.6">${SNAP_GLYPHS.geometricCenter}</svg>`;
	container.dom.appendChild( selectionCenterMarker );
	const selectionSnapGripLayer = document.createElement( 'div' );
	selectionSnapGripLayer.className = 'oda-selection-snap-grips';
	selectionSnapGripLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:11;overflow:hidden;';
	container.dom.appendChild( selectionSnapGripLayer );
	const selectionSnapGripOverlay = createDrawingSnapGripOverlay( selectionSnapGripLayer );
	const selectionSnapGripMarkers = new Map();
	let selectionSnapGripSources = [], selectionSnapGripLastCandidates = null, selectionSnapGripMatrices = new Map();
	let selectionSnapGripCandidateKey = '', selectionSnapGripCandidates = [], selectionSnapGripViewKey = '', selectionSnapGripFastKey = null;
	const transformBaseMarker = document.createElement( 'div' );
	transformBaseMarker.className = 'oda-transform-base';
	transformBaseMarker.setAttribute( 'aria-label', tr( 'runtime.basePoint', 'Base point' ) );
	transformBaseMarker.title = tr( 'runtime.basePoint', 'Base point' );
	const baseLabel = document.createElement( 'span' );
	baseLabel.textContent = tr( 'runtime.base', 'Base' );
	baseLabel.style.cssText = 'position:absolute;top:12px;left:7px;padding:2px 4px;background:#17212a;color:#c8dce8;font:10px Arial;white-space:nowrap';
	transformBaseMarker.appendChild( baseLabel );
	transformBaseMarker.style.cssText = 'position:absolute;width:10px;height:10px;border:1px solid #d9f7ff;pointer-events:none;z-index:9;display:none;transform:translate(-50%,-50%)';
	container.dom.appendChild( transformBaseMarker );
	let cameraRevision = 0, viewportRevision = 0, geometryRevision = 0, lastAcceptedPoint = null;
	// Zoom/pan/orbit hide snap markers and grips; they return once the view settles.
	let navigationSnapsPaused = false, navigationHeld = false, navigationSnapTimer = null;
	const navigationSnapStyle = document.createElement( 'style' );
	navigationSnapStyle.textContent = `#viewport.oda-navigating :is(.oda-selection-snap-grips,.oda-prepared-snap-points,.oda-osnap-target-preview,.oda-osnap-marker,.oda-snap-tracking-guide,.oda-selection-center,.oda-native-grip,.oda-text-width-grip,.oda-text-corner-grips,.oda-selection-grip-overlay,.oda-osnap-target-point) { visibility:hidden !important; pointer-events:none !important; }`;
	container.dom.appendChild( navigationSnapStyle );
	function pauseNavigationSnaps() {
		if ( disposed ) return;
		clearTimeout( navigationSnapTimer );
		if ( ! navigationSnapsPaused ) {
			navigationSnapsPaused = true;
			container.dom.classList.add( 'oda-navigating' );
			editHandleGroup.visible = false;
			clearSnapPreview();
			render();
		}
		if ( ! navigationHeld ) navigationSnapTimer = setTimeout( resumeNavigationSnaps, 180 );
	}
	function resumeNavigationSnaps() {
		navigationSnapTimer = null;
		if ( disposed || navigationHeld ) return;
		navigationSnapsPaused = false;
		container.dom.classList.remove( 'oda-navigating' );
		editHandleGroup.visible = true;
		// Reproject once against the final camera, including stationary hover.
		refreshPointerForView();
		render();
	}
	const drawingView = () => createDrawingViewContext( { camera, viewportRectCss: container.dom.getBoundingClientRect(), workPlane: drawingPlane, cameraRevision, viewportRevision } );
	let selectionCenterAnchor = null, selectionCenterLocal = null, selectionCenterFrame = null;
	const selectionWorldBounds = new THREE.Box3().makeEmpty();
	function flushSelectionCenter() {
		if ( selectionCenterFrame ) { cancelAnimationFrame( selectionCenterFrame ); selectionCenterFrame = null; }
		const roots = selectedObjects.filter( o => o?.parent );
		const bounds = new THREE.Box3().makeEmpty();
		for ( const object of roots ) { object.updateWorldMatrix( true, true ); bounds.union( new THREE.Box3().setFromObject( object ) ); }
		selectionWorldBounds.copy( bounds );
		selectionCenterAnchor = roots[ 0 ] || null;
		const handles = new Set( roots.map(o=>o.userData?.drawingDescriptor?.source?.handle || o.uuid) ), descriptor = roots[0]?.userData?.drawingDescriptor, g=descriptor?.geometry;
		if(handles.size===1 && g && ['line','circle'].includes(g.kind)) { const p=g.kind==='circle'?g.center:{x:(g.start.x+g.end.x)/2,y:(g.start.y+g.end.y)/2,z:((g.start.z||0)+(g.end.z||0))/2};selectionCenterLocal=selectionCenterAnchor.worldToLocal(descriptorPointToWorld(selectionCenterAnchor,p));return; }
		const textBoxPoints = roots.length === 1 && isTextDrawingObject( selectionCenterAnchor ) && selectionCenterAnchor.userData.editData?.type === 'textBox'
			? selectionCenterAnchor.userData.editData.points
			: null;
		if ( textBoxPoints?.length >= 2 ) {
			selectionWorldBounds.makeEmpty();
			for ( const point of drawingBoxCorners( textBoxPoints[ 0 ], textBoxPoints[ 1 ] ) ) selectionWorldBounds.expandByPoint( selectionCenterAnchor.localToWorld( point ) );
			selectionCenterLocal = textBoxPoints[ 0 ].clone().add( textBoxPoints[ 1 ] ).multiplyScalar( 0.5 );
			return;
		}
		selectionCenterLocal = ! bounds.isEmpty() && selectionCenterAnchor ? selectionCenterAnchor.worldToLocal( bounds.getCenter( new THREE.Vector3() ) ) : null;
	}

	function refreshSelectionCenter() {
		if ( selectionCenterFrame ) return;
		selectionCenterFrame = requestAnimationFrame( () => {
			selectionCenterFrame = null;
			flushSelectionCenter();
			render();
		} );
	}
	function positionSelectionCenter() {
		// Overlays are projected before renderer.render updates the camera.
		camera.updateMatrixWorld( true );
		// The base marker belongs to an active point-to-point transform only.
		// Native geometry grips and a completed Move must not leave a stale Base.
		const basePoint = cadTransform?.phase === 'value' ? cadTransform.base : null;
		const basePixel = basePoint && projectDrawingWorld( basePoint, drawingView() );
		transformBaseMarker.style.display = basePixel ? '' : 'none';
		if ( basePixel ) {
			const rect = container.dom.getBoundingClientRect();
			transformBaseMarker.style.left = `${ basePixel.x - rect.left }px`;
			transformBaseMarker.style.top = `${ basePixel.y - rect.top }px`;
		}
		if ( textInput || ! selectionCenterLocal || ! selectionCenterAnchor?.parent || ! selectedObjects.length || selectedObjects.length===1 && (isTextDrawingObject(selectedObjects[0]) || ['circle','arc'].includes(selectedObjects[0].userData.drawingDescriptor?.geometry?.kind)) ) { selectionCenterMarker.style.display = 'none'; return; }
		selectionCenterAnchor.updateWorldMatrix( true, false );
		const point = selectionCenterLocal.clone().applyMatrix4( selectionCenterAnchor.matrixWorld ).project( camera );
		const rect = container.dom.getBoundingClientRect();
		selectionCenterMarker.style.display = point.z >= -1 && point.z <= 1 ? '' : 'none';
		selectionCenterMarker.style.left = `${ ( point.x + 1 ) * rect.width / 2 }px`;
		selectionCenterMarker.style.top = `${ ( 1 - point.y ) * rect.height / 2 }px`;
		selectionCenterMarker.dataset.active = cadTransform?.grip ? cadTransform.mode : '';
		selectionCenterMarker.style.background = 'transparent';
		selectionCenterMarker.style.border = '0'; selectionCenterMarker.style.boxShadow = 'none';
		selectionCenterMarker.style.color = cadTransform?.grip ? '#ff7a00' : '#bfe9ff';
	}
	const selectionHighlight = new THREE.Group();
	selectionHighlight.name = 'Selection highlight';
	selectionHighlight.visible = false;
	sceneHelpers.add( selectionHighlight );
	const selectionLineMaterial = new LineMaterial( { color: 0xff7a00, linewidth: 1.5, side: THREE.DoubleSide, forceSinglePass: true, depthTest: false, depthWrite: false, transparent: true, opacity: 1 } );
	selectionLineMaterial.toneMapped = false;
	const selectionLineGeometryCache = new WeakMap();
	const selectionEdgeCache = new WeakMap();
	const selectionTextBoundaryCache = new WeakMap();
	const selectionTextGroupBoundaryCache = new WeakMap();
	let selectionHighlightVersion = 0;
	let multiTransformSnapshot = null;
	let transformManipulating = false;
	const selectionTransformPivot = new THREE.Object3D();
	selectionTransformPivot.name = 'Selection Transform Pivot';
	sceneHelpers.add( selectionTransformPivot );

	const transformControls = new TransformControls( camera, container.dom );
	transformControls.setSize( 0.55 );
	transformControls.showY = false;
	transformControls.showXZ = false;
	transformControls.addEventListener( 'axis-changed', function () {

		if ( editor.viewportShading !== 'realistic' ) render();

	} );
	transformControls.addEventListener( 'objectChange', function () {

		// TransformControls changes local position/rotation/scale before this
		// event, but matrixWorld is still from the previous frame. Refresh it
		// before deriving the shared-pivot delta for the selected targets.
		transformControls.object?.updateMatrixWorld( true );
		if ( multiTransformSnapshot && transformControls.object === selectionTransformPivot ) {
			const controlWorld = transformControls.object.matrixWorld.clone();
			const delta = controlWorld.multiply( multiTransformSnapshot.controlWorldMatrix.clone().invert() );
			for ( const snapshot of multiTransformSnapshot.targets ) {
				const worldMatrix = delta.clone().multiply( snapshot.worldMatrix );
				const localMatrix = snapshot.object.parent
					? snapshot.object.parent.matrixWorld.clone().invert().multiply( worldMatrix )
					: worldMatrix;
				localMatrix.decompose( snapshot.object.position, snapshot.object.quaternion, snapshot.object.scale );
				snapshot.object.updateMatrixWorld( true );
			}
		}

		syncEditHandles();
		// A merged GLTF batch stores each CAD entity in its own source record.
		// Dispatch every transformed source so the render batch and its highlight
		// stay in lockstep during a multi-entity MTEXT drag.
		const changedTargets = ( multiTransformSnapshot?.targets.map( entry => entry.object ) || [ transformControls.object ] ).filter( Boolean );
		multiTransformSnapshot?.batchPreview?.update();
		signals.transformsPreviewed.dispatch( changedTargets, multiTransformSnapshot?.batchPreview );
		render();
		syncTextEditButton();

	} );
	transformControls.addEventListener( 'mouseDown', function () {

		const object = transformControls.object;
		if ( ! object ) return;
		transformManipulating = true;
		const targets = object === selectionTransformPivot ? getEditTargets() : [ object ];
		object.updateMatrixWorld( true );
		multiTransformSnapshot = {
			controlObject: object,
			controlWorldMatrix: object.matrixWorld.clone(),
			targets: targets.filter( Boolean ).map( target => {
			target.updateMatrixWorld( true );
			return {
				object: target,
				worldMatrix: target.matrixWorld.clone(),
				position: target.position.clone(),
				quaternion: target.quaternion.clone(),
				scale: target.scale.clone()
			};
			} )
		};

		multiTransformSnapshot.batchPreview = createBatchTransformPreview( targets );
		controls.enabled = false;

	} );
	transformControls.addEventListener( 'mouseUp', function () {

		multiTransformSnapshot?.batchPreview?.dispose();
		const object = transformControls.object;

		if ( object !== undefined && multiTransformSnapshot?.targets.length > 0 ) {

			const entries = multiTransformSnapshot.targets.map( snapshot => ( {
				object: snapshot.object,
				before: { position: snapshot.position, quaternion: snapshot.quaternion, scale: snapshot.scale },
				after: { position: snapshot.object.position.clone(), quaternion: snapshot.object.quaternion.clone(), scale: snapshot.object.scale.clone() }
			} ) ).filter( entry => ! entry.before.position.equals( entry.after.position ) || ! entry.before.quaternion.equals( entry.after.quaternion ) || ! entry.before.scale.equals( entry.after.scale ) );
			transformManipulating = false;
			if ( entries.length > 0 ) editor.execute( new SetDrawingTransformCommand( editor, entries ) );

		}

		multiTransformSnapshot = null;
		transformManipulating = false;
		controls.enabled = true;

	} );

	sceneHelpers.add( transformControls );

	//

	const xr = new XR( editor, transformControls ); // eslint-disable-line no-unused-vars

	// events

	let lastAspectWidth = 0;
	let lastAspectHeight = 0;
	function updateAspectRatio() {

		const width = container.dom.offsetWidth;
		const height = container.dom.offsetHeight;
		if ( width === lastAspectWidth && height === lastAspectHeight ) return;
		lastAspectWidth = width;
		lastAspectHeight = height;
		camera.aspect = width / Math.max( height, 1 );
		camera.updateProjectionMatrix();

	}

	const onDownPosition = new THREE.Vector2();
	const onUpPosition = new THREE.Vector2();
	let drawingMode = 'select';
	let drawingArcMethod = '3p';
	let lastArcContinuation = null;
	let continuingArc = false;
	let objectSnapPoints = [];
	let objectSnapPointsBySource = new Map();
	let objectSnapSegments = [];
	let objectSnapCircles = [], objectSnapCircleIndex = null, objectSnapCircleIndexEntries = [];
	let objectSnapExtensionIndexEntries = [];
	let objectSnapPointsDirty = true;
	let objectSnapPointIndex = null, objectSnapSegmentIndex = null, objectSnapExtensionIndex = null;
	let objectSnapOverlayBySource = new Map();
	let objectSnapOverlayPoints = [], objectSnapOverlaySegments = [], objectSnapOverlayCircles = [];
	let objectSnapOverlayPointIndex = null, objectSnapOverlaySegmentIndex = null, objectSnapOverlayCircleIndex = null, objectSnapOverlayExtensionIndex = null;
	let objectSnapOverlayCircleIndexEntries = [], objectSnapOverlayExtensionIndexEntries = [];
	let objectSnapOverlayDirty = false, skipNextSceneGraphSnapInvalidation = false;
	let objectSnapBuildPending = false, snapBuildController = null, viewportDisposed = false;
	const snapReadyWaiters=[];
	editor.whenSnapReady = () => Promise.resolve(!viewportDisposed);
	let preparedSnapDataCache = null;
	editor.invalidatePreparedSnapsFor = objects => {
		if(preparedSnapDataCache)preparedSnapDataCache=preparedSnapDataCache.filter(record=>!objects.some(root=>{for(let o=record.sourceObject;o;o=o.parent)if(o===root)return true;return false;}));
	};
	let snapTrackingPoint = null;
	let snapCycleIndex = 0;
	let snapCycleCandidates = [];
	let lastSnapCursor = null, oneShotSnap = null;
	editor.setOneShotSnap = mode => { oneShotSnap = mode; snapCycleIndex = 0; if (lastSnapCursor) getDrawingPoint({clientX:lastSnapCursor.x,clientY:lastSnapCursor.y}); };
	const consumeSnapOverride = () => { oneShotSnap = null; };
	let drawingStart = null;
	let drawingPoints = [];
	let pendingDimension = null;
	const dimensionInput = createDrawingDimensionInput( container.dom, {
		onChange: ( length, angle ) => {
			if ( ! pendingDimension ) return;
			const endpoint = getDimensionEndpoint( pendingDimension.anchor, length, angle );
			if ( endpoint ) { pendingDimension.point.set( endpoint.x, endpoint.y, endpoint.z ); previewPendingDimension(); }
		},
		onConfirm: () => confirmPendingDimension(),
		onCancel: () => { pendingDimension = null; dimensionInput.hide(); cancelDrawings(); render(); }
	} );

	function previewPendingDimension() {
		if ( ! pendingDimension ) return;
		const point = pendingDimension.point;
		livePreviewMeasurements = true;
		if ( drawingMode === 'dimension' ) { updateDimensionPreview( point ); if ( previewDimensionLabel ) previewDimensionLabel.visible = false; }
		else if ( drawingMode === 'circle' ) {
			const radius = point.distanceTo( pendingDimension.anchor );
			const points = Array.from( { length: 65 }, ( _, i ) => new THREE.Vector3( pendingDimension.anchor.x + Math.cos( i / 64 * Math.PI * 2 ) * radius, 0, pendingDimension.anchor.z + Math.sin( i / 64 * Math.PI * 2 ) * radius ) );
			updatePreview( points, [ pendingDimension.anchor, point ] );
		} else {
			const points = drawingPoints.concat( [ point ] );
			const geometry = drawingMode === 'area' || drawingMode === 'polygon' ? points.concat( [ points[ 0 ] ] ) : drawingMode === 'leader' ? getLeaderPoints( points ) : points;
			updatePreview( geometry, points );
		}
	}

	function confirmPendingDimension( continueLine = false, validate = true ) {
		if ( ! pendingDimension ) return true;
		if ( validate && ! dimensionInput.validate() ) return false;
		const point = pendingDimension.point.clone();
		pendingDimension = null;
		dimensionInput.hide();
		acceptDrawingPoint( point );
		if ( drawingMode === 'line' && continueLine ) { drawingPoints = [ point ]; drawingStart = point; }
		render();
		return true;
	}

	function stageDrawingPoint( point, event ) {
		if ( ! point ) return;
		consumeSnapOverride();
		const modes = [ 'line', 'polyline', 'polygon', 'leader', 'measure', 'area', 'dimension', 'circle' ];
		if ( editor.lengthInputEnabled === false || ! modes.includes( drawingMode ) || ! drawingPoints.length || drawingMode === 'dimension' && drawingPoints.length >= 2 ) { acceptDrawingPoint( point ); return; }
		const anchor = drawingPoints[ drawingPoints.length - 1 ];
		if ( point.distanceTo( anchor ) < 0.000001 ) return;
		pendingDimension = { anchor: anchor.clone(), point: point.clone() };
		previewPendingDimension();
		const rect = container.dom.getBoundingClientRect();
		dimensionInput.show( { x: event.clientX - rect.left, y: event.clientY - rect.top }, point.distanceTo( anchor ), Math.atan2( point.z - anchor.z, anchor.x - point.x ) * 180 / Math.PI, drawingMode === 'circle' );
	}

	signals.dynamicInputChanged.add( () => { render(); } );

	let drawingPreview = null;
	let trimSweepPreview = null;
	let trimPreviewFrame = null;
	let sweepApplying = false;
	let trimSpatialCache = null;
	let trimSpatialCacheBuilding = false;
	let trimCacheBuildCallbacks = [];
	let trimStrokeReleased = false;
	let trimPendingStrokePoints = null;
	let eraserStrokePoints = [];
	let eraserPreviewPoints = [];
	let eraserStrokeReleased = false;
	let eraserPendingStrokePoints = null;
	let trimPreviewTargets = new Set();
	let trimPreviewStrokes = new Map();
	const trimSweepMaterial = new THREE.LineBasicMaterial( { color: 0xb8c2cc, transparent: true, opacity: 0.78, depthTest: false, depthWrite: false } );
	const eraserPreviewSvg = document.createElementNS( 'http://www.w3.org/2000/svg', 'svg' );
	eraserPreviewSvg.classList.add( 'oda-eraser-preview' );
	eraserPreviewSvg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1003;overflow:visible;';
	const eraserPreviewPath = document.createElementNS( 'http://www.w3.org/2000/svg', 'path' );
	eraserPreviewPath.setAttribute( 'fill', 'none' );
	eraserPreviewPath.setAttribute( 'stroke', '#ffffff' );
	eraserPreviewPath.setAttribute( 'stroke-opacity', '0.3' );
	eraserPreviewPath.setAttribute( 'stroke-linecap', 'round' );
	eraserPreviewPath.setAttribute( 'stroke-linejoin', 'round' );
	eraserPreviewSvg.appendChild( eraserPreviewPath );
	const trimOverlay = document.createElementNS( 'http://www.w3.org/2000/svg', 'g' );
	trimOverlay.setAttribute( 'fill', 'none' );
	trimOverlay.setAttribute( 'stroke', '#b8c2cc' );
	trimOverlay.setAttribute( 'opacity', '0.78' );
	trimOverlay.setAttribute( 'stroke-width', '1' );
	const trimStrokePath = document.createElementNS( 'http://www.w3.org/2000/svg', 'path' );
	const trimRemovedPath = document.createElementNS( 'http://www.w3.org/2000/svg', 'path' );
	trimOverlay.append( trimStrokePath, trimRemovedPath );
	eraserPreviewSvg.appendChild( trimOverlay );
	let trimOverlayPoints = [];
	container.dom.appendChild( eraserPreviewSvg );
	const eraserCursor = document.createElement( 'div' );
	eraserCursor.className = 'oda-eraser-cursor';
	eraserCursor.style.cssText = 'position:absolute;display:none;box-sizing:border-box;border:1px solid rgba(190,198,205,.82);border-radius:50%;background:rgba(190,198,205,.08);pointer-events:none;z-index:1004;transform:translate(-50%,-50%);';
	container.dom.appendChild( eraserCursor );
	let previewDistanceLabels = [];
	let previewAreaLabel = null;
	let previewAngleLabel = null;
	let previewDimensionLabel = null;
	let previewGuideLine = null;
	let previewAngleArc = null;
	let previewFrame = null;
	let previewPoints = null;
	let previewPaths = null;
	let previewMeasurementPoints = null;
	let livePreviewMeasurements = false;
	let pendingDrawings = [];
	let selectedObjects = [];
	let activeTransformMode = null;
	let drawingEditMode = false;
	let drawingEditSnapshot = null;
	let selectionPivotBuildVersion = 0;
	let preservingTransformModeForSelection = false;
	let clipboardObjects = [];
	let clipboardPreview = null;
	let clipboardPastePoint = null;
	let clipboardClickCandidate = null;
	let clipboardPointerPosition = null;
	let selectionModifier = false;
	let selectionBoxActive = false;
	let selectionBoxStart = null;
	let selectionBoxElement = null;
	let selectionBoxVersion = 0;
	let selectionGesture = null;
	let finalSelectionGesture = null;
	let selectionPreviewPending = false;
	let selectionPreviewEvent = null;
	const selectionEntityGroups = new WeakMap();
	const selectionPickSize = 18;
	const selectionCursor = document.createElement( 'div' );
	selectionCursor.className = 'oda-selection-cursor';
	selectionCursor.style.cssText = 'position:absolute;display:none;inset:0;width:100%;height:100%;pointer-events:none;z-index:1002;overflow:hidden;';
	selectionCursor.innerHTML = '<span style="position:absolute;width:2px;height:2px;border:1px solid #fff;box-sizing:border-box;"></span><span style="position:absolute;width:2px;height:2px;background:#fff;"></span><span style="position:absolute;width:2px;height:2px;background:#fff;"></span>';
	container.dom.appendChild( selectionCursor );
	const snapTrackingGuide = document.createElement( 'div' );
	snapTrackingGuide.className = 'oda-snap-tracking-guide';
	snapTrackingGuide.style.cssText = 'position:absolute;display:none;height:0;border-top:1px dashed #34d399;transform-origin:0 0;pointer-events:none;z-index:1002';
	container.dom.appendChild( snapTrackingGuide );
	const objectSnapMarker = document.createElement( 'div' );
	objectSnapMarker.className = 'oda-osnap-marker';
	objectSnapMarker.style.cssText = 'position:absolute;display:none;width:10px;height:10px;box-sizing:border-box;border:2px solid #34d399;background:#17212a;pointer-events:none;z-index:1003;transform:translate(-50%,-50%) rotate(45deg);';
	container.dom.appendChild( objectSnapMarker );
	const passiveSnapPreview = document.createElement( 'div' );
	passiveSnapPreview.className = 'oda-osnap-target-preview';
	passiveSnapPreview.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:1002;overflow:hidden;';
	container.dom.appendChild( passiveSnapPreview );
	const passiveSnapMarkers = new Map();
	function clearPassiveSnapPreview() {
		for ( const marker of passiveSnapMarkers.values() ) marker.remove();
		passiveSnapMarkers.clear();
	}
	function clearSnapPreview( resetTracking = false ) {
		objectSnapMarker.style.display = 'none';
		snapTrackingGuide.style.display = 'none';
		clearPassiveSnapPreview();
		if ( resetTracking ) {
			clearTransformPreviewFrame(); transformPreviewPointer = null;
			snapTrackingPoint = null;
			lastSnapCursor = null;
			snapCycleIndex = 0;
			snapCycleCandidates = [];
		}
	}
	editor.clearSnapPreview = clearSnapPreview;
	let mirrorAxisStart = null;
	let mirrorAxisActive = false;
	let mirrorTargets = [];
	let offsetTarget = null;
	let areaFinishActive = false;
	let textInput = null;
	editor.requestDrawingRender = () => render();
	editor.commitTextInput = async () => {if(textInputSaveAction)await textInputSaveAction();return !textInput;};
	let richTextEditor = null;
	// Labels on screen (text editor, grips, actions) follow a language change at once.
	editor.refreshTextTranslations = () => relabel( container.dom.ownerDocument || document );
	let textEditorObject = null;
	let textEditButton = null;
	let textWidthGrip = null, textBoundsFrame = null;
	editor.textBoundsEditMode = false;
	editor.setTextBoundsEditMode = enabled => {
		editor.textBoundsEditMode = Boolean(enabled);
		if(!enabled && activeEdit?.textBoxResize)cancelTextWidthHandle();
		if(enabled)editor.cancelCadTransform?.();
		const object = editor.selected;
		if ( object && isTextDrawingObject( object ) ) setTextBoxFrameVisibility( object, drawingEditMode || editor.textBoundsEditMode );
		syncTextEditButton();
		render();
	};
	editor.prepareTextBoundsResize = async () => {
		let object=editor.selected;
		if(!isEditableTextDrawingObject(object))return null;
		if(object.userData.editData?.points?.length>=2){await prepareTextFrameRenderer(object);return object;}
		if((object.userData.odaEditorCreated || object.userData.drawType==='text') && typeof object.userData.text==='string'){const points=getTextEditBoundsPoints(object);if(points){object.userData.editData={type:'textBox',points:points.map(point=>point.clone())};return object;}}
		const descriptor=await editor.resolveImportedText?.(object) || resolveImportedTextDescriptor(object);
		if(!descriptor)throw new Error('Native text data is unavailable for resizing its box.');
		if(editor.selected!==object)return null;
		object=await editor.prepareNativeTextPropertyEditor(object,descriptor);
		if(object)await prepareTextFrameRenderer(object);
		return object;
	};
	let textCornerGripLayer = null;
	let textInputSaveAction = null;
	let textInputCancelAction = null;
	let textEditorResizeObserver = null;
	let updateTextInputPosition = null;
	const editHandles = [];
	let activeEdit = null;
	let liveTextReflowTimer = null;
	let lastLiveTextReflowAt = 0;
	let drawingStyle = { lineColor: '#ffffff', textColor: '#ffffff', textOpacity: 100 };
	let drawingPreviewMaterial = new THREE.LineBasicMaterial( { color: drawingStyle.lineColor, transparent: false, opacity: 1 } );
	const drawingPlane = new THREE.Plane( new THREE.Vector3( 0, 1, 0 ), 0 );
	const drawingRaycaster = new THREE.Raycaster();
	const editHandleGroup = new THREE.Group();
	sceneHelpers.add( editHandleGroup );

	function captureDrawingEditSnapshot( targets = getEditTargets() ) {
		if ( targets.length === 0 ) return null;
		// Source CAD geometry is immutable during a bulk transform. Cloning every
		// imported buffer here can exhaust memory before the selection appears.
		const bulkTransform = isBulkDrawingEditSnapshot( targets );
		return targets.map( root => {
			const objects = [];
		root.traverse( object => objects.push( {
				object,
				children: object.children.slice(),
				material: object.material,
				userData: { ...object.userData },
				materials: ( Array.isArray( object.material ) ? object.material : object.material ? [ object.material ] : [] ).map( material => {
					let texturePixels = null;
					const canvas = material.map?.image;
					try { if ( canvas?.getContext && canvas.width && canvas.height ) texturePixels = canvas.getContext( '2d' ).getImageData( 0, 0, canvas.width, canvas.height ); } catch ( error ) {}
					return { material, color: material.color?.clone() || null, opacity: material.opacity, transparent: material.transparent, texturePixels, canvas };
				} ),
				geometry: shouldCloneDrawingEditGeometry( object, bulkTransform ) ? object.geometry.clone() : null,
				position: object.position.clone(),
				quaternion: object.quaternion.clone(),
				scale: object.scale.clone(),
				visible: object.visible
			} ) );
			const data = root.userData.editData;
			return {
				root,
				objects,
				points: data?.points?.map( point => point.clone() ) || null,
				closed: data?.closed,
				activeIndex: data?.activeIndex
			};
		} );
	}

	function disposeDrawingEditSnapshot( snapshot ) {
		for ( const entry of snapshot || [] ) for ( const state of entry.objects ) state.geometry?.dispose();
	}

	signals.historyChanged.add( command => {
		if ( command?.type === 'SetDrawingTransformCommand' ) rebaseDrawingTransformSnapshot( drawingEditSnapshot, command.entries );
	} );

	function finishDrawingEdit( restore, keepMode = false ) {
		if ( ! drawingEditSnapshot ) return;
		if ( restore ) {
			for ( const entry of drawingEditSnapshot ) {
				for ( const state of entry.objects ) {
					const object = state.object;
					for ( const child of object.children.slice() ) object.remove( child );
					for ( const child of state.children ) object.add( child );
					object.userData = { ...state.userData };
					object.material = state.material;
					for ( const item of state.materials ) {
						if ( item.color && item.material.color ) item.material.color.copy( item.color );
						item.material.opacity = item.opacity;
						item.material.transparent = item.transparent;
						if ( item.texturePixels && item.canvas ) {
							item.canvas.getContext( '2d' ).putImageData( item.texturePixels, 0, 0 );
							item.material.map.needsUpdate = true;
						}
					}
					if ( state.geometry ) {
						object.geometry?.dispose();
						object.geometry = state.geometry;
						state.geometry = null;
					}
					object.position.copy( state.position );
					object.quaternion.copy( state.quaternion );
					object.scale.copy( state.scale );
					object.visible = state.visible;
					object.updateMatrix();
				}
				const data = entry.root.userData.editData;
				if ( data && entry.points ) {
					data.points = entry.points.map( point => point.clone() );
					data.closed = entry.closed;
					data.activeIndex = entry.activeIndex;
				}
				syncMeasureLabels( entry.root );
			}
		} else {
			disposeDrawingEditSnapshot( drawingEditSnapshot );
		}
		dispatchDrawingEditChanges( signals, ( drawingEditSnapshot || [] ).map( entry => entry.root ) );
		signals.sceneGraphChanged.dispatch();
		drawingEditSnapshot = null;
		syncEditHandles();
		if ( ! keepMode ) editor.setDrawingEditMode( false );
		render();
	}

	let nativeGeometrySession = null, nativeGeometryPreview = null, nativeGeometrySources = [], nativeGeometryGrip = null;
	let nativeGripKey = null, nativeGripButtons = [];
	function clearNativeGeometryPreview() {
		if ( ! nativeGeometryPreview ) return;
		sceneHelpers.remove( nativeGeometryPreview ); nativeGeometryPreview.geometry.dispose(); nativeGeometryPreview.material.dispose(); nativeGeometryPreview = null; render();
	}
	editor.cancelNativeGeometryEdit = () => {
		const hadGrip = Boolean( nativeGeometryGrip ); nativeGeometryGrip = null;
		if ( hadGrip ) objectSnapPointsDirty = true;
		if ( ! nativeGeometrySession ) return hadGrip;
		nativeGeometrySession.cancel(); nativeGeometrySession = null; nativeGeometrySources = []; return true;
	};
	// Called on every rendered frame; the per-selection scan is memoized until the
	// selection or the scene revision changes.
	let nativeCapabilitySelection = null;
	editor.getNativeGeometryCapabilities = () => {
		const sources = selectedObjects.length ? selectedObjects : editor.selected ? [ editor.selected ] : [];
		const first = sources[ 0 ], descriptor = first?.userData?.drawingDescriptor;
		let memo = nativeCapabilitySelection;
		if ( ! memo || memo.selection !== selectedObjects || memo.selected !== editor.selected || memo.revision !== geometryRevision ) {
			const handles = new Set( sources.map( o => o.userData?.drawingDescriptor?.source?.handle || o.userData?.drawingEntityId || o.uuid ) );
			let locked = false;
			for ( const source of sources ) {
				for ( let p = source; p && p !== scene; p = p.parent ) if ( p.userData?.locked || p.userData?.layerLocked ) { locked = true; break; }
				if ( locked ) break;
			}
			memo = nativeCapabilitySelection = { selection: selectedObjects, selected: editor.selected, revision: geometryRevision, multiSelect: handles.size !== 1, locked };
		}
		const scale = first?.getWorldScale( new THREE.Vector3() );
		return resolveEditCapabilities( { descriptor, locked: memo.locked, multiSelect: memo.multiSelect, nonUniform: scale && Math.abs( Math.abs( scale.x ) - Math.abs( scale.z ) ) > 1e-9 } );
	};
	editor.previewNativeGeometryChange = change => {
		const capability = editor.getNativeGeometryCapabilities();
		if ( ! capability.operations.includes( change.operation ) ) throw new RangeError( capability.reason || 'This native geometry operation is unavailable.' );
		if ( ! nativeGeometrySession ) {
			editor.cancelCadTransform();
			const source = selectedObjects[ 0 ] || editor.selected, descriptor = source.userData.drawingDescriptor;
			nativeGeometrySources = [];
			scene.traverse( o => { if ( ! o.userData?.odaMergedRender && o.geometry && ( descriptor.source.handle ? o.userData?.drawingDescriptor?.source?.handle === descriptor.source.handle : o.userData?.drawingEntityId === source.userData.drawingEntityId ) ) nativeGeometrySources.push( o ); } );
			nativeGeometrySession = createEntityEditSession( { descriptor, adapter: {
				capture: () => null, restore: clearNativeGeometryPreview,
				applyGeometry: geometry => { clearNativeGeometryPreview(); nativeGeometryPreview = geometryEditVisual( source, geometry, true ); sceneHelpers.add( nativeGeometryPreview ); render(); }
			} } );
		}
		return nativeGeometrySession.preview( change );
	};
	editor.applyNativeGeometryChange = change => {
		editor.previewNativeGeometryChange( change );
		const sources = nativeGeometrySources.slice(), entry = nativeGeometrySession.commit();
		nativeGeometrySession = null; nativeGeometrySources = [];
		if ( entry ) editor.execute( new SetDrawingGeometryCommand( editor, sources, entry.after ) );
		return Boolean( entry );
	};
	function geometryGripChange( world ) {
		const grip = nativeGeometryGrip;
		const frame = grip.source.matrixWorld.clone().multiply( new THREE.Matrix4().fromArray( grip.source.userData.drawingDescriptor.sceneToLocal ) );
		const local = world.clone().applyMatrix4( frame.invert() );
		const point = { x: -local.x, y: local.z, z: grip.point.z || 0 };
		return grip.operation === 'moveSegment' ? { operation: grip.operation, index: grip.index, delta: { x: point.x - grip.point.x, y: point.y - grip.point.y } } : { operation: grip.operation, index: grip.index, point };
	}
	function previewNativeGrip( world ) {
		if ( ! world || ! nativeGeometryGrip ) return;
		try { editor.previewNativeGeometryChange( geometryGripChange( world ) ); }
		catch ( error ) { transformPrompt( error.message ); }
	}
	function syncNativeGeometryGrips() {
		const source = selectedObjects[ 0 ] || editor.selected, descriptor = source?.userData?.drawingDescriptor;
		const capability = editor.getNativeGeometryCapabilities();
		const key = drawingEditMode && descriptor?.geometry && [ 'endpoint', 'radius', 'moveVertex' ].some( op => capability.operations.includes( op ) ) ? `${ source.uuid }:${ descriptor.geometry.kind }` : '';
		if ( key !== nativeGripKey ) {
			nativeGripKey = key;
			for ( const grip of nativeGripButtons ) grip.button.remove(); nativeGripButtons = [];
			if ( key ) {
				const g = descriptor.geometry;
				const add = ( label, operation, index, readPoint ) => {
					const button = document.createElement( 'button' ); button.type = 'button'; button.className = 'oda-native-grip'; button.setAttribute( 'aria-label', label ); button.title = label;
					button.style.cssText = 'position:absolute;width:12px;height:12px;padding:0;border:0;color:#bfe9ff;background:transparent;transform:translate(-50%,-50%);z-index:1004;cursor:crosshair';
					const glyph = operation==='move' ? (descriptor.geometry.kind==='circle' ? 'geometricCenter' : 'midpoint') : 'endpoint';
					button.innerHTML = `<svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">${SNAP_GLYPHS[glyph]}</svg>`;
					for ( const eventName of [ 'mousedown', 'pointerdown', 'mouseup', 'pointerup' ] ) button.addEventListener( eventName, event => event.stopPropagation() );
					button.addEventListener( 'click', event => {
						event.stopPropagation(); editor.cancelNativeGeometryEdit();
						const point = readPoint( descriptor.geometry ), world = descriptorPointToWorld( source, point );
						if ( operation === 'move' ) { editor.startCadTransform( 'move' ); cadTransform.grip = true; transformPoint( world ); }
						else { objectSnapPointsDirty = true; nativeGeometryGrip = { source, operation, index, point, anchorWorld: world.clone() }; transformPrompt( `${ label }: pick a point or enter CAD coordinates · Esc cancels` ); }
						render();
					} );
					if ( g.kind === 'polyline' ) button.addEventListener( 'contextmenu', event => {
						event.preventDefault();event.stopPropagation();
						const menu = document.createElement( 'div' ); menu.className='oda-native-grip-menu'; for(const name of ['mousedown','mouseup','pointerdown','pointerup'])menu.addEventListener(name,event=>event.stopPropagation()); menu.style.cssText = 'position:absolute;z-index:1010;background:#17212a;padding:6px;border:1px solid #637887;display:grid;gap:5px'; menu.style.left = button.style.left;menu.style.top = button.style.top;
						for ( const [ text, operation ] of [ [ 'Insert vertex after', 'insertVertex' ], [ 'Remove vertex', 'removeVertex' ], [ g.closed ? 'Open polyline' : 'Close polyline', 'setClosed' ] ] ) {
							const option = document.createElement( 'button' );option.textContent = text;option.style.cssText = 'background:#344554;color:white;padding:6px;border:0';
							option.onclick = () => { menu.remove(); try {
								if ( operation === 'insertVertex' ) nativeGeometryGrip = { source, operation, index, point: readPoint( g ), anchorWorld: descriptorPointToWorld( source, readPoint( g ) ) };
								else editor.applyNativeGeometryChange( { operation, index, closed: ! g.closed } );
							} catch ( error ) { transformPrompt( error.message ); } }; menu.appendChild( option );
						} container.dom.appendChild( menu );setTimeout( () => document.addEventListener( 'click', () => menu.remove(), { once: true } ), 0 );
					} );
					container.dom.appendChild( button ); nativeGripButtons.push( { button, readPoint, operation, index } );
				};
				if ( g.kind === 'line' ) {
					add( 'LINE start endpoint', 'endpoint', 0, g => g.start ); add( 'LINE end endpoint', 'endpoint', 1, g => g.end );
					add( 'LINE midpoint — Move', 'move', 0, g => ( { x: ( g.start.x + g.end.x ) / 2, y: ( g.start.y + g.end.y ) / 2, z: g.start.z } ) );
				}
				if ( g.kind === 'circle' && capability.operations.includes( 'radius' ) ) {
					add( 'CIRCLE center — Move', 'move', 0, g => g.center );
					for ( let i = 0; i < 4; i ++ ) add( `CIRCLE quadrant ${ i + 1 } — Radius`, 'radius', i, g => ( { ...g.center, x: g.center.x + g.radius * Math.cos( i * Math.PI / 2 ), y: g.center.y + g.radius * Math.sin( i * Math.PI / 2 ) } ) );
				}
				if ( g.kind === 'polyline' && g.vertices.length <= 200 ) for ( let i = 0; i < g.vertices.length; i ++ ) {
					add( `Polyline vertex ${ i + 1 }`, 'moveVertex', i, g => g.vertices[ i ] );
					if ( ( g.closed || i < g.vertices.length - 1 ) && ! g.bulges[ i ] ) add( `Polyline segment ${ i + 1 } midpoint — Stretch`, 'moveSegment', i, g => { const a = g.vertices[ i ], b = g.vertices[ ( i + 1 ) % g.vertices.length ];return { x: ( a.x + b.x ) / 2, y: ( a.y + b.y ) / 2, z: a.z }; } );
				}
			}
		}
		const g = nativeGeometryPreview?.userData?.drawingDescriptor?.geometry || descriptor?.geometry;
		if ( ! g ) return;
		for ( const grip of nativeGripButtons ) {
			const point = projectDrawingWorld( descriptorPointToWorld( source, grip.readPoint( g ) ), drawingView() ), rect = container.dom.getBoundingClientRect();
			grip.button.style.display = point ? '' : 'none'; if ( point ) { grip.button.style.left = `${ point.x - rect.left }px`;grip.button.style.top = `${ point.y - rect.top }px`; }
			grip.button.style.background = nativeGeometryGrip?.operation === grip.operation && nativeGeometryGrip?.index === grip.index ? '#ff7a00' : '#3bb7f1';
		}
	}
	let cadTransform = null;
	editor.getCadTransformPrompt = () => getTransformPrompt( cadTransform );
	// Explicit opt-in for dev/browser verification. Never include file contents,
	// credentials or download URLs in the interaction collector.
	editor.getDrawingInteractionDebug = () => editor.drawingDebug === true ? {
		baseWorld: cadTransform?.base?.toArray() || null,
		mode: cadTransform?.mode || null,
		phase: cadTransform?.phase || null,
		cameraRevision, viewportRevision, geometryRevision,
		pointerCss: transformPreviewPointer && { ...transformPreviewPointer },
		accepted: lastAcceptedPoint && { ...lastAcceptedPoint, world: lastAcceptedPoint.world.toArray(), rawWorld: lastAcceptedPoint.rawWorld.toArray() },
		targetIds: cadTransform?.session?.targets.map( object => object.uuid ) || []
	} : null;
	let transformPreviewFrame = null, transformPreviewPointer = null;
	function clearTransformPreviewFrame() {
		if ( transformPreviewFrame ) cancelAnimationFrame( transformPreviewFrame );
		transformPreviewFrame = null;
	}
	function scheduleTransformPreview() {
		if ( transformPreviewFrame || ! transformPreviewPointer ) return;
		transformPreviewFrame = requestAnimationFrame( () => {
			transformPreviewFrame = null;
			if ( cadTransform?.session ) transformPoint( getDrawingPoint( transformPreviewPointer ), true );
			else if ( nativeGeometryGrip ) previewNativeGrip( getDrawingPoint( transformPreviewPointer ) );
		} );
	}
	function refreshPointerForView() {
		camera.updateMatrixWorld( true );
		if ( clipboardPreview && clipboardPointerPosition ) moveClipboardPreview( { clientX: clipboardPointerPosition.x, clientY: clipboardPointerPosition.y } );
		else if ( cadTransform?.session || nativeGeometryGrip ) scheduleTransformPreview();
		else if ( lastSnapCursor && objectSnapMarker.style.display !== 'none' ) getDrawingPoint( { clientX: lastSnapCursor.x, clientY: lastSnapCursor.y } );
	}

	const transformPrompt = message => signals.modifyPromptChanged.dispatch( message );
	// Overlay sync calls this on every frame. Visibility and lock changes always
	// dispatch scene signals that bump geometryRevision, so reuse the filtered
	// array until the selection or the revision changes (callers never mutate it).
	let transformTargetsCache = null;
	const transformTargets = () => {
		const cache = transformTargetsCache;
		if ( cache && cache.selection === selectedObjects && cache.selected === editor.selected && cache.revision === geometryRevision ) return cache.targets;
		const targets = computeTransformTargets();
		transformTargetsCache = { selection: selectedObjects, selected: editor.selected, revision: geometryRevision, targets };
		return targets;
	};
	const computeTransformTargets = () => {
		const targets = selectedObjects.length ? selectedObjects : editor.selected ? [ editor.selected ] : [];
		return targets.filter( object => {
			if ( ! isSelectionSourceVisible( object ) ) return false;
			for ( let current = object; current && current !== scene; current = current.parent ) {
				if ( current.userData?.locked || current.userData?.layerLocked ) return false;
			}
			return true;
		} );
	};
	const isDescendantOfTarget = ( object, target ) => {
		for ( let current = object; current && current !== scene; current = current.parent ) if ( current === target ) return true;
		return false;
	};
	// Snap filtering runs per candidate on every pointer move. With thousands of
	// transform targets a per-target ancestor scan was O(candidates × targets).
	const targetSetCache = new WeakMap();
	const targetSetFor = targets => {
		let set = targetSetCache.get( targets );
		if ( ! set ) { set = new Set( targets ); targetSetCache.set( targets, set ); }
		return set;
	};
	const isDescendantOfAnyTarget = ( object, targetSet ) => {
		for ( let current = object; current && current !== scene; current = current.parent ) if ( targetSet.has( current ) ) return true;
		return false;
	};
	const isExcludedSnapSource = object => {
		const isTransformSource = cadTransform?.phase === 'value' && Boolean( cadTransform.session?.targets ) &&
			isDescendantOfAnyTarget( object, targetSetFor( cadTransform.session.targets ) );
		const activeSourceId = activeEdit?.object && snapSourceIdForObject( activeEdit.object );
		const isBeingEdited = activeEdit?.object && (
			isDescendantOfTarget( object, activeEdit.object ) ||
			activeSourceId && snapSourceIdForObject( object ) === activeSourceId
		);
		return Boolean( isTransformSource || isBeingEdited );
	};
	const snapSourceIdForObject = object => {
		const source = object?.userData?.drawingDescriptor?.source;
		const handle = source?.handle ?? object?.userData?.handle ?? object?.userData?.extras?.handle ?? object?.userData?.nativeTextSourceHandle ?? object?.userData?.dwgNativeSourceHandle ?? object?.userData?.drawingEntityId ?? object?.uuid;
		return handle === undefined ? null : drawingSnapSourceId( handle, source?.instancePath ?? object?.userData?.instancePath ?? [] );
	};
	const isMoveSourceSnap = candidate => [ 'endpoint', 'midpoint', 'center', 'geometricCenter', 'quadrant' ].includes( candidate?.type );
    let lockedSnapTargetsCache=null;
	function selectedSourceSnapCandidates( targets = selectedObjects ) {
        if(!targets.length){
            if(!lockedSnapTargetsCache || lockedSnapTargetsCache.selection!==selectedObjects || lockedSnapTargetsCache.revision!==geometryRevision)
                lockedSnapTargetsCache={selection:selectedObjects,revision:geometryRevision,targets:selectedObjects.filter(isSelectionSourceVisible)};
            targets=lockedSnapTargetsCache.targets;
        }
		const ready = true;
		// Same targets array (memoized above) and revision: skip rebuilding the
		// uuid key, which joins every selected uuid on each rendered frame.
		const fast = selectionSnapGripFastKey;
		if ( fast && fast.targets === targets && fast.revision === geometryRevision && fast.ready === ready ) return fast.result;
		if ( singleTextGripTarget() ) { selectionSnapGripFastKey = { targets, revision: geometryRevision, ready, result: [] }; return []; }
		if ( ! targets.length ) return [];
		const key = `${ geometryRevision }:${ ready }:${ targets.map( object => object.uuid ).join( ',' ) }`;
		if ( key === selectionSnapGripCandidateKey ) { selectionSnapGripFastKey = { targets, revision: geometryRevision, ready, result: selectionSnapGripCandidates }; return selectionSnapGripCandidates; }
		prepareLocalSnaps(targets,false);
		const targetSet = new Set( targets );
		const belongsToSelection = object => {
			for ( let current = object; current && current !== scene; current = current.parent ) if ( targetSet.has( current ) ) return true;
			return false;
		};
		const sourceIds = new Set();
		for ( const target of targets ) {
			target.traverse?.( object => { const id = snapSourceIdForObject( object ); if ( id ) sourceIds.add( id ); } );
			const id = snapSourceIdForObject( target ); if ( id ) sourceIds.add( id );
		}
		const candidates = [];
		for ( const sourceId of sourceIds ) for ( const candidate of snapPointsForSource( sourceId ) ) {
			if ( isMoveSourceSnap( candidate ) && candidate.sourceObject && belongsToSelection( candidate.sourceObject ) ) candidates.push( candidate );
		}
		selectionSnapGripCandidateKey = key;
		selectionSnapGripCandidates = candidates;
		selectionSnapGripFastKey = { targets, revision: geometryRevision, ready, result: candidates };
		return selectionSnapGripCandidates;
	}
	// Brings each source's world matrix up to date, refreshing every distinct
	// parent chain once rather than once per source (a per-frame hot path).
	function updateSourceWorldMatrices( sources ) {
		const parents = new Set();
		for ( const source of sources ) {
			const parent = source.parent;
			if ( parent && ! parents.has( parent ) ) { parent.updateWorldMatrix( true, false ); parents.add( parent ); }
			source.updateWorldMatrix( false, false );
		}
	}
	function syncSelectionSnapGrips() {
		// Grips are hidden while zooming/panning/orbiting; projecting every
		// selected point per frame there made large selections lag the view.
		if ( navigationSnapsPaused ) return;
		const nativeEditGrips = drawingEditMode && editor.getNativeGeometryCapabilities?.().operations?.length;
		const eligible = drawingMode === 'select' && ! textInput && ! nativeGeometryGrip && ! nativeEditGrips;
		const candidates = eligible ? selectionGripCandidates(selectedSourceSnapCandidates()) : [];
		const activeIds = new Set();
		drawingView();
		const rect = container.dom.getBoundingClientRect();
		// Prepared candidates keep source-local coordinates. Project only selected
		// points through the live matrices; never rebuild the drawing index per move.
		if ( candidates !== selectionSnapGripLastCandidates ) selectionSnapGripSources = [ ...new Set( candidates.map( candidate => candidate.sourceObject ).filter( Boolean ) ) ];
		const sources = selectionSnapGripSources;
		updateSourceWorldMatrices( sources );
		let matricesChanged = selectionSnapGripMatrices.size !== sources.length;
		for ( const source of sources ) {
			const previous = selectionSnapGripMatrices.get( source );
			if ( ! previous?.equals( source.matrixWorld ) ) matricesChanged = true;
		}
		const viewKey = `${ geometryRevision }:${ cameraRevision }:${ viewportRevision }:${ eligible }`;
		if ( ! matricesChanged && candidates === selectionSnapGripLastCandidates && viewKey === selectionSnapGripViewKey ) return;
		selectionSnapGripViewKey = viewKey; selectionSnapGripLastCandidates = candidates;
		selectionSnapGripMatrices.clear();
		for ( const source of sources ) selectionSnapGripMatrices.set( source, source.matrixWorld.clone() );
		const dense = candidates.length > 512;
		selectionSnapGripOverlay.begin( rect.width, rect.height, dense );
		const projection = new THREE.Matrix4().multiplyMatrices( camera.projectionMatrix, camera.matrixWorldInverse );
		// Dense selections draw on a canvas; a finer cell keeps more grips visible.
		const cell = dense ? 4 : 8, columns = Math.ceil( rect.width / cell ) + 1;
		const occupied = new Uint8Array( columns * ( Math.ceil( rect.height / cell ) + 1 ) );
		// One combined clip matrix per source instead of two matrix products per point.
		const clipBySource = new Map(), e = projection.elements;
		for ( const candidate of candidates ) {
			let m = e;
			if ( candidate.localPoint && candidate.sourceObject ) {
				m = clipBySource.get( candidate.sourceObject );
				if ( ! m ) { m = new THREE.Matrix4().multiplyMatrices( projection, candidate.sourceObject.matrixWorld ).elements; clipBySource.set( candidate.sourceObject, m ); }
			}
			const p = candidate.localPoint && candidate.sourceObject ? candidate.localPoint : candidate.point;
			const x = p.x, y = p.y, z = p.z, w = m[ 3 ] * x + m[ 7 ] * y + m[ 11 ] * z + m[ 15 ];
			const nx = ( m[ 0 ] * x + m[ 4 ] * y + m[ 8 ] * z + m[ 12 ] ) / w, ny = ( m[ 1 ] * x + m[ 5 ] * y + m[ 9 ] * z + m[ 13 ] ) / w, nz = ( m[ 2 ] * x + m[ 6 ] * y + m[ 10 ] * z + m[ 14 ] ) / w;
			if ( ! Number.isFinite( nx + ny + nz ) || nz < -1 || nz > 1 || nx < -1 || nx > 1 || ny < -1 || ny > 1 ) continue;
			const px = ( nx + 1 ) * rect.width / 2, py = ( 1 - ny ) * rect.height / 2;
			const slot = Math.floor( py / cell ) * columns + Math.floor( px / cell );
			if ( occupied[ slot ] ) continue;
			occupied[ slot ] = 1;
			if ( dense ) { selectionSnapGripOverlay.point( px, py, candidate.type ); continue; }
			const id = candidate.id || `${ candidate.type }:${ candidate.point.x },${ candidate.point.y },${ candidate.point.z }`;
			const projected = { x: rect.left + px, y: rect.top + py };
			activeIds.add( id );
			let marker = selectionSnapGripMarkers.get( id );
			if ( ! marker ) {
				marker = document.createElement( 'span' );
				marker.className = 'oda-move-source-grip';
				marker.setAttribute( 'role', 'img' );
				marker.style.cssText = 'position:absolute;display:grid;width:12px;height:12px;place-items:center;box-sizing:border-box;color:#bfe9ff;transform:translate(-50%,-50%);';
				marker.innerHTML = `<svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">${ SNAP_GLYPHS[ candidate.type ] || SNAP_GLYPHS.default }</svg>`;
				selectionSnapGripLayer.appendChild( marker );
				selectionSnapGripMarkers.set( id, marker );
			}
			marker.dataset.snapType = candidate.type;
			marker.dataset.sourceId = candidate.sourceId || '';
			marker.title = candidate.readOnly ? tr( 'runtime.snapPoint', 'Snap point {{name}}', { name: snapName( candidate.type ) } ) : tr( 'runtime.moveFrom', 'Move from {{name}}', { name: snapName( candidate.type ) } );
			marker.setAttribute( 'aria-label', marker.title );
			marker.style.display = 'grid';
			marker.style.left = `${ projected.x - rect.left }px`;
			marker.style.top = `${ projected.y - rect.top }px`;
		}
		for ( const [ id, marker ] of selectionSnapGripMarkers ) if ( ! activeIds.has( id ) ) { marker.remove(); selectionSnapGripMarkers.delete( id ); }
		if ( dense ) selectionSnapGripOverlay.end();
	}
	function getSelectedSourceSnapGripHit( event ) {
		if ( drawingMode !== 'select' || cadTransform || clipboardPreview || selectionGesture || ! selectedObjects.length ) return null;
		const targets = selectedObjects.filter(object => isSelectionSourceVisible(object) && !object.userData?.layerLocked);
		if ( ! targets.length ) return null;
		const targetSet = new Set( targets );
		const cursor = { x: event.clientX, y: event.clientY };
		const view = drawingView();
		const aperture = Number( editor.objectSnapTolerance ) || 13;
		let nearest = null;

		for ( const candidate of selectionGripCandidates(selectedSourceSnapCandidates()) ) {
			if ( ! isMoveSourceSnap( candidate ) || ! candidate.sourceObject || ! isDescendantOfAnyTarget( candidate.sourceObject, targetSet ) ) continue;
			const point = candidate.localPoint ? candidate.localPoint.clone().applyMatrix4(candidate.sourceObject.matrixWorld) : candidate.point;
			const projected = projectDrawingWorld( point, view );
			if ( ! projected ) continue;
			const distance = Math.hypot( cursor.x - projected.x, cursor.y - projected.y );
			if ( distance > aperture ) continue;
			if ( ! nearest || distance < nearest.distance || distance === nearest.distance && String( candidate.type ).localeCompare( nearest.candidate.type ) < 0 ) nearest = { candidate, distance, point };
		}
		return nearest ? nearest.point.clone() : null;
	}
	function startSelectionGripMove( point ) {
		if ( ! point ) return false;
		editor.startCadTransform( 'move' );
        if (!transformTargets().length) { editor.cancelCadTransform(); return false; }
		cadTransform.grip = true;
		transformPoint( point );
		render();
		return true;
	}
	function prepareCadTransformPreview( state ) {
		state.movePreview?.dispose(); state.movePreview = null;
		state.batchPreview?.dispose(); state.batchPreview = null;
		if ( state.mode === 'move' ) state.movePreview = createDrawingMovePreview( state.session.targets, sceneHelpers, state.base, () => getWorldUnitsPerPixel( camera, state.base ) );
		else state.batchPreview = createBatchTransformPreview( state.session.targets );
	}
	function updateTransformVisuals( preview = false ) {
		const objects = cadTransform?.session?.targets || [];
		if ( objects.length ) {
			if ( preview ) { cadTransform.batchPreview?.update(); signals.transformsPreviewed.dispatch( objects, cadTransform.batchPreview ); }
			else {
				const change = { type: 'RigidTransformRestore' };
				signals.objectsChanged.dispatch( objects, change ); signals.objectChanged.dispatch( objects[ 0 ], change );
			}
			if ( ! preview ) {
				// A batched outline is rebuilt once for the whole selection; repeating
				// the per-root pass afterwards only re-measured every root's bounds.
				if ( selectionHighlight.children.some( child => child.odaSyncSelectionBatch ) ) updateSelectionHighlight();
				else for ( const object of objects ) updateSelectionHighlightGeometry( object );
			}
		}
		syncSelectionOverlayTransforms();
		render();
	}
	editor.cancelCadTransform = () => {
		if ( ! cadTransform ) return false;
		clearTransformPreviewFrame();
		cadTransform.movePreview?.dispose();
		cadTransform.batchPreview?.dispose();
		cadTransform.session?.cancel();
		updateTransformVisuals();
		cadTransform = null; clearSnapPreview( true ); controls.enabled = true;
		signals.cadCommandChanged.dispatch( null );
		transformPrompt( 'Transform cancelled' ); return true;
	};
	editor.startCadTransform = mode => {
		editor.prepareCadEditSelection?.();
		const copyCommand = mode === 'copy'; if ( copyCommand ) mode = 'move';
		editor.cancelNativeGeometryEdit();
		editor.cancelCadTransform();
		snapTrackingPoint = null; snapCycleIndex = 0;
		if ( drawingEditMode ) editor.setDrawingEditMode( false );
		editor.setDrawingMode( 'select' );
		transformControls.detach();
		signals.cadCommandChanged.dispatch( mode );
		cadTransform = { mode, phase: transformTargets().length ? 'base' : 'selecting', copy: copyCommand, multiple: copyCommand, copyCount: 0, base: null, reference: null, referencePoints: [] };
		transformPrompt( `${ mode.toUpperCase() }: ${ cadTransform.phase === 'selecting' ? 'select objects, then Enter' : 'specify base point' }` );
	};
	function getSelectionCenterHit( event ) {
		if ( drawingMode !== 'select' || cadTransform || clipboardPreview || selectionGesture || ! selectionCenterLocal || selectionCenterMarker.style.display === 'none' ) return null;
		if ( selectionCenterFrame ) flushSelectionCenter();
		positionSelectionCenter();
		const rect = selectionCenterMarker.getBoundingClientRect();
		if ( Math.hypot( event.clientX - rect.x - rect.width / 2, event.clientY - rect.y - rect.height / 2 ) > 8 ) return null;
		selectionCenterAnchor.updateWorldMatrix( true, false );
		return selectionCenterLocal.clone().applyMatrix4( selectionCenterAnchor.matrixWorld );
	}
	function promptTransformValue() {
		const state = cadTransform, prompt = getTransformPrompt( state );
		const options = prompt.options.map( option => option.label );
		const instruction = state.mode === 'move'
			? 'specify second point or @dx,dy'
			: state.mode === 'scale'
				? 'specify scale factor <1> or pick a point; Reference matches an existing length'
				: 'enter angle';
		transformPrompt( `${ prompt.commandId }: ${ instruction }${ options.length ? ' or [' + options.join( '/' ) + ']' : '' }${ state.grip ? ' · Space: Move/Rotate/Scale' : '' }` );
	}

	editor.setGripTransformMode = mode => {
		const state = cadTransform;
		if ( ! state?.grip || ! state.base || ! [ 'move', 'rotate', 'scale' ].includes( mode ) ) return false;
		state.movePreview?.dispose(); state.movePreview = null; state.batchPreview?.dispose(); state.session?.cancel(); updateTransformVisuals();
		state.mode = mode; state.reference = null; state.referencePoints = [];
		state.session = createTransformSession( { mode, targets: transformTargets() } );
		state.session.setBasePoint( state.base );
		prepareCadTransformPreview( state ); state.phase = 'value';
		signals.cadCommandChanged.dispatch( mode ); promptTransformValue(); render(); return true;
	};
	editor.cycleGripTransform = () => {
		if ( ! cadTransform?.grip ) return false;
		const modes = [ 'move', 'rotate', 'scale' ];
		return editor.setGripTransformMode( modes[ ( modes.indexOf( cadTransform.mode ) + 1 ) % modes.length ] );
	};
	function commitCadTransform( values ) {
		consumeSnapOverride();
		clearTransformPreviewFrame();
		const state = cadTransform;
		if ( ! state?.session?.preview( values ) ) { transformPrompt( 'Enter a valid value; scale and reference lengths must be greater than zero' ); return; }
		state.movePreview?.dispose(); state.movePreview = null;
		state.batchPreview?.dispose();
		if ( state.copy ) {
			const copies = cloneClipboardTargets( state.session.targets );
			state.session.cancel(); updateTransformVisuals();
			editor.execute( new AddMultipleObjectsCommand( editor, copies ), 'Copy transform' );
			state.copyCount ++;
			if ( state.multiple ) {
				state.session = createTransformSession( { mode: state.mode, targets: state.session.targets } ); state.session.setBasePoint( state.base );
				prepareCadTransformPreview( state ); objectSnapPointsDirty = true; promptTransformValue(); render(); return;
			}
		} else {
			const entries = state.session.commit().filter( e => ! e.before.position.equals( e.after.position ) || ! e.before.quaternion.equals( e.after.quaternion ) || ! e.before.scale.equals( e.after.scale ) );
			if ( entries.length ) editor.execute( new SetDrawingTransformCommand( editor, entries ) );
		}
		cadTransform = null; clearSnapPreview( true );
		signals.cadCommandChanged.dispatch( null );
		transformPrompt( `${ state.mode.toUpperCase() } completed · Ctrl+Z to undo` ); render();
	}
	function transformPoint( point, preview = false ) {
		const state = cadTransform;
		if ( ! state || ! point || state.phase === 'selecting' ) return;
		if ( state.phase === 'base' ) {
			if ( preview ) return;
			consumeSnapOverride();
			if ( state.clipboardBase ) { copySelectionToClipboard( getEditTargets(), point ); editor.cancelCadTransform(); transformPrompt( 'COPYBASE completed · Ctrl+V to paste at the chosen base point' ); return; }
			state.base = point.clone(); state.session = createTransformSession( { mode: state.mode, targets: transformTargets() } );
			state.session.setBasePoint( point );
			prepareCadTransformPreview( state ); state.phase = 'value';
			promptTransformValue(); return;
		}
		if ( state.phase === 'reference' ) {
			if ( preview ) return;
			state.referencePoints.push( point.clone() );
			if ( state.referencePoints.length < 2 ) { transformPrompt( 'Specify second reference point' ); return; }
			const [ a, b ] = state.referencePoints;
			const length = a.distanceTo( b );
			if ( length < 1e-9 ) { state.referencePoints.pop(); transformPrompt( 'Reference points must be different' ); return; }
            state.reference = state.mode === 'scale' ? length : drawingCadAngle( a, b );
			state.phase = 'referenceTarget'; transformPrompt( 'Specify new reference length/angle or point' ); return;
		}
		if ( state.phase === 'referenceDestination' ) {
			if ( preview ) return;
			state.destinationPoints.push( point.clone() );
			if ( state.destinationPoints.length < 2 ) { transformPrompt( 'Specify second destination point' ); return; }
			const [ a, b ] = state.destinationPoints, length = a.distanceTo( b );
			if ( length <= 1e-9 ) { state.destinationPoints.pop(); transformPrompt( 'Destination points must be different' ); return; }
			commitCadTransform( state.mode === 'scale' ? { factor: length / state.reference } : { angleDegrees: drawingCadAngle( a, b ) - state.reference } ); return;
		}
		let values;
		if ( state.mode === 'move' ) values = { target: point };
        else if ( state.mode === 'rotate' ) values = { angleDegrees: drawingCadAngle( state.base, point ) - ( state.reference || 0 ) };
		else {
			// AutoCAD SCALE treats a picked distance as the factor. Reference uses
			// new length / original length; selection extents never enter the ratio.
			values = { factor: point.distanceTo( state.base ) / ( state.reference || 1 ) };
		}
		if ( preview ) {
			if ( state.movePreview ) { state.movePreview.update( values.target ); render(); }
			else if ( state.session.preview( values ) ) updateTransformVisuals( true );
		}
		else commitCadTransform( values );
	}
	editor.handleCadTransformInput = text => {
		if ( nativeGeometryGrip ) {
			const value = text.trim().toUpperCase();
			if ( value === 'ESC' || value === 'CANCEL' ) { editor.cancelNativeGeometryEdit(); return true; }
			try {
				let change;
				if ( nativeGeometryGrip.operation === 'radius' && value && Number.isFinite( Number( value ) ) ) change = { operation: 'radius', value: Number( value ) };
				else {
					const accepted = resolveDrawingPoint( { kind: 'keyboard', raw: value }, { view: drawingView(), base: nativeGeometryGrip.anchorWorld, geometryRevision } );
					if ( ! accepted ) { transformPrompt( 'Enter a CAD point for this grip.' ); return true; }
					change = geometryGripChange( accepted.world );
				}
				editor.applyNativeGeometryChange( change ); nativeGeometryGrip = null; editor.setDrawingEditMode( false ); transformPrompt('Native geometry applied · Ctrl+Z to undo');
			} catch ( error ) { transformPrompt( error.message ); }
			return true;
		}
		const state = cadTransform;
		if ( ! state ) return false;
		const value = text.trim().toUpperCase();
		if ( value === 'ESC' || value === 'CANCEL' ) { editor.cancelCadTransform(); return true; }
		if ( state.phase === 'selecting' ) {
			if ( ! value && transformTargets().length ) { state.phase = 'base'; transformPrompt( 'Specify base point' ); }
			else transformPrompt( 'Select objects, then Enter' );
			return true;
		}
		if ( state.phase === 'base' && state.mode === 'move' && ! state.clipboardBase && ( ! value || value === 'D' || value === 'DISPLACEMENT' ) ) { state.displacement = true; transformPoint( new THREE.Vector3() ); transformPrompt( 'MOVE: enter displacement x,y or @dx,dy' ); return true; }
		if ( state.phase !== 'base' && ( value === 'B' || value === 'BASE' ) ) {
			clearTransformPreviewFrame(); state.movePreview?.dispose(); state.movePreview = null; state.batchPreview?.dispose(); state.session?.cancel(); updateTransformVisuals(); state.session = null; state.batchPreview = null; state.base = null; state.reference = null; state.referencePoints = []; state.phase = 'base'; transformPrompt( 'Specify new base point' ); return true;
		}
		if ( state.copy && ( value === 'S' || value === 'SINGLE' || value === 'M' || value === 'MULTIPLE' ) ) { state.multiple = value === 'M' || value === 'MULTIPLE'; promptTransformValue(); return true; }
		if ( state.copy && state.multiple && ( value === 'U' || value === 'UNDO' ) ) {
			if ( state.copyCount ) { state.session.cancel(); updateTransformVisuals(); editor.undo(); state.copyCount --; } promptTransformValue(); return true;
		}
		if ( state.phase === 'referenceTarget' && ( value === 'P' || value === 'POINTS' ) ) { state.phase = 'referenceDestination'; state.destinationPoints = []; transformPrompt( 'Specify first destination point' ); return true; }
		if ( state.mode === 'scale' && ! value && state.phase === 'value' && ! state.grip ) { clearTransformPreviewFrame(); commitCadTransform( { factor: 1 } ); return true; }
		if ( state.mode === 'move' && ! value && state.phase === 'value' && ! state.grip ) { commitCadTransform( { target: state.base.clone().multiplyScalar( 2 ) } ); return true; }
		if ( state.grip ) {
			const mode = { M: 'move', MOVE: 'move', RO: 'rotate', ROTATE: 'rotate', SC: 'scale', SCALE: 'scale' }[ value ];
			if ( mode && editor.setGripTransformMode( mode ) ) return true;
			if ( ! value && editor.cycleGripTransform() ) return true;
			if ( state.phase !== 'base' && ( value === 'B' || value === 'BASE' ) ) {
				state.movePreview?.dispose(); state.movePreview = null; state.batchPreview?.dispose(); state.session?.cancel(); updateTransformVisuals();
				state.session = null; state.batchPreview = null; state.base = null; state.reference = null; state.referencePoints = []; state.phase = 'base';
				transformPrompt( 'Specify new base point' ); return true;
			}
		}
		if ( state.phase !== 'base' && ( value === 'C' || value === 'COPY' ) ) { state.copy = true; transformPrompt( 'Copy on · specify value' ); return true; }
		if ( state.phase !== 'base' && ( value === 'R' || value === 'REFERENCE' ) && state.mode !== 'move' ) {
			state.session.cancel(); updateTransformVisuals(); state.phase = 'reference'; state.reference = null; state.referencePoints = [];
			transformPrompt( 'Specify reference length/angle or first reference point' ); return true;
		}
		const accepted = resolveDrawingPoint( { kind: 'keyboard', raw: value }, { view: drawingView(), base: state.base, geometryRevision, coordinatePolicy: {origin:'cmd',directDistance:state.mode==='move',direction:lastAcceptedPoint&&state.base?lastAcceptedPoint.world.clone().sub(state.base):null} } );
		if ( accepted && ( /[,<]/.test( value ) || state.mode === 'move' && state.phase === 'value' ) ) { clearTransformPreviewFrame(); lastAcceptedPoint = accepted; transformPoint( accepted.world ); return true; }
		const number = value === '' ? NaN : Number( value );
		if ( Number.isFinite( number ) && state.phase !== 'base' && state.mode !== 'move' ) {
			if ( state.phase === 'reference' ) {
				if ( state.mode === 'scale' && number <= 0 ) { transformPrompt( 'Reference length must be greater than zero' ); return true; }
				state.reference = number; state.phase = 'referenceTarget'; transformPrompt( 'Specify new length/angle or point' );
			} else commitCadTransform( state.mode === 'scale' ? { factor: state.reference === null ? number : number / state.reference } : { angleDegrees: number - ( state.reference || 0 ) } );
		} else transformPrompt( 'Specify a valid point or value for the current transform step' );
		return true;
	};

	function getMousePosition( dom, x, y ) {

		const rect = dom.getBoundingClientRect();
		return [ ( x - rect.left ) / rect.width, ( y - rect.top ) / rect.height ];

	}

	function getDrawingPoint( event, freehand = false ) {
		if(!event)return null;
		updateAspectRatio();
		const view = drawingView();
		const accepted = resolveDrawingPoint( { x: event.clientX, y: event.clientY }, {
			view, geometryRevision,
			base: freehand ? null : cadTransform?.base || nativeGeometryGrip?.anchorWorld || clipboardPreview?.userData?.base || drawingPoints[ drawingPoints.length - 1 ],
			ortho: ! freehand && editor.orthoMode, polar: ! freehand && editor.polarMode, polarAngle: editor.polarAngle,
			snap: ! freehand && ( editor.objectSnapMode || oneShotSnap ) ? point => {
				const snapped = getObjectSnapPoint( event, view.viewportRectCss, point );
				return snapped ? { point: snapped, type: objectSnapMarker.dataset.snapType, id: objectSnapMarker.dataset.candidateId } : null;
			} : null
		} );
		if ( ! freehand ) lastAcceptedPoint = accepted;
		if ( ! accepted || freehand || ! ( editor.objectSnapMode || oneShotSnap ) ) clearSnapPreview();
		return accepted?.world || null;
	}

	const localSnapRecordCache = new WeakMap();
	function hasDeferredSnapGeometry( object ) {
		if ( object?.userData?.deferredNativePreparation ) return true;
		const nativeSource = object?.userData?.drawingDescriptor?.source || object?.userData?.dwgNativeSourceHandle || object?.userData?.dwgEntityType || object?.userData?.cadEntityId;
		const count = object?.geometry?.index?.count ?? object?.geometry?.attributes?.position?.count ?? 0;
		// A compact INSERT can hold tens of thousands of samples: never expand each into snaps.
		return Boolean( nativeSource && count > 4096 && ! isTextDrawingObject( object ) );
	}

	function * rebuildObjectSnapPoints( scopedSources = [], buildIndexes = true ) {
		const scopedSourceSet = new Set(scopedSources);
		objectSnapOverlayBySource = new Map();
		objectSnapOverlayPoints = []; objectSnapOverlaySegments = []; objectSnapOverlayCircles = [];
		objectSnapOverlayPointIndex = null; objectSnapOverlaySegmentIndex = null; objectSnapOverlayCircleIndex = null; objectSnapOverlayExtensionIndex = null;
		objectSnapOverlayCircleIndexEntries = []; objectSnapOverlayExtensionIndexEntries = []; objectSnapOverlayDirty = false;
		objectSnapPoints = [];
		objectSnapSegments = [];
		objectSnapCircles = [];
		objectSnapPointsBySource = new Map();
		let currentSnapSourceId = null;
		let currentSnapSourceObject = null;
		const sourceInverseMatrices = new WeakMap();
		const toSourceLocal = ( point, sourceObject = currentSnapSourceObject ) => {
			if ( ! sourceObject ) return null;
			let inverse = sourceInverseMatrices.get( sourceObject );
			if ( ! inverse ) { sourceObject.updateWorldMatrix( true, false ); inverse = sourceObject.matrixWorld.clone().invert(); sourceInverseMatrices.set( sourceObject, inverse ); }
			return point.clone().applyMatrix4( inverse );
		};
		const addPoint = ( point, type, id = null, sourceId = currentSnapSourceId, sourceObject = currentSnapSourceObject ) => {
			if ( point && Number.isFinite( point.x ) && Number.isFinite( point.z ) ) {
				const candidateId = id || `${sourceId || 'drawing'}:${type}:${point.x},${point.y},${point.z}`;
				const candidate = { point: point.clone(), localPoint: toSourceLocal( point, sourceObject ), type, id: candidateId, sourceId, sourceObject };
				objectSnapPoints.push( candidate );
				if ( sourceId ) {
					if ( ! objectSnapPointsBySource.has( sourceId ) ) objectSnapPointsBySource.set( sourceId, [] );
					objectSnapPointsBySource.get( sourceId ).push( candidate );
				}
			}
		};
		const addSegment = ( start, end, sourceId = currentSnapSourceId, sourceObject = currentSnapSourceObject ) => {
			objectSnapSegments.push( { start, end, localStart: toSourceLocal( start, sourceObject ), localEnd: toSourceLocal( end, sourceObject ), sourceId, sourceObject } );
		};
		const addSegments = ( points, lineSegments = false, snapMidpoints = true ) => {
			for ( let index = 0; index + 1 < points.length; index += lineSegments ? 2 : 1 ) {
				const start = points[ index ]; const end = points[ index + 1 ];
				addSegment( start, end );
				if (snapMidpoints) addPoint( start.clone().lerp( end, 0.5 ), 'midpoint' );
			}
		};
		const addCircleData = ( center, radiusX, radiusZ, axisX, axisZ, start, sweep, sourceId = currentSnapSourceId, sourceObject = currentSnapSourceObject ) => {
			objectSnapCircles.push( {
				center: center.clone(), radiusX, radiusZ, axisX: axisX.clone(), axisZ: axisZ.clone(), start, sweep, sourceId, sourceObject,
				localCenter: toSourceLocal( center, sourceObject ),
				localAxisX: toSourceLocal( center.clone().add( axisX ), sourceObject )?.sub( toSourceLocal( center, sourceObject ) ) || null,
				localAxisZ: toSourceLocal( center.clone().add( axisZ ), sourceObject )?.sub( toSourceLocal( center, sourceObject ) ) || null
			} );
		};
		const addCircle = ( center, radiusX, radiusZ = radiusX, axisX = new THREE.Vector3( radiusX, 0, 0 ), axisZ = new THREE.Vector3( 0, 0, radiusZ ) ) => {
			if ( radiusX <= 0 || radiusZ <= 0 ) return;
			addCircleData( center, radiusX, radiusZ, axisX, axisZ );
			addPoint( center, 'center' );
			for ( const axis of [ axisX, axisZ, axisX.clone().negate(), axisZ.clone().negate() ] ) addPoint( center.clone().add( axis ), 'quadrant' );
		};
		const preparedSourceIds = new Set( preparedSnapDataCache?.map( entity => entity.sourceId ) || [] );
		if ( preparedSnapDataCache ) {
			for ( const entity of preparedSnapDataCache ) {
				yield;
				const object = entity.sourceObject;
				if ( ! object || ! isSelectionSourceVisible( object ) ) continue;
				if ( nativeGeometryGrip && object.userData?.drawingDescriptor?.source?.handle === nativeGeometryGrip.source.userData.drawingDescriptor.source.handle ) continue;
				object.updateWorldMatrix( true, false );
				currentSnapSourceId = entity.sourceId;
				currentSnapSourceObject = object;
				for ( const candidate of entity.points ) addPoint( object.localToWorld( new THREE.Vector3( ...candidate.point ) ), candidate.type, candidate.id );
				for ( const segment of entity.segments ) addSegment( object.localToWorld( new THREE.Vector3( ...segment.start ) ), object.localToWorld( new THREE.Vector3( ...segment.end ) ) );
				for ( const circle of entity.circles ) {
					const centerLocal = new THREE.Vector3( ...circle.center );
					const center = object.localToWorld( centerLocal.clone() );
					const axisX = object.localToWorld( centerLocal.clone().add( new THREE.Vector3( ...circle.axisX ) ) ).sub( center );
					const axisZ = object.localToWorld( centerLocal.clone().add( new THREE.Vector3( ...circle.axisZ ) ) ).sub( center );
					addCircleData( center, axisX.length(), axisZ.length(), axisX, axisZ, circle.start, circle.sweep );
				}
			}
		}
		{
		const sources = scopedSources;
		for(const object of sources) {
			yield;
			const source = object.userData?.drawingDescriptor?.source;
			const handle = source?.handle ?? object.userData?.handle ?? object.userData?.extras?.handle ?? object.userData?.drawingEntityId ?? object.uuid;
			const instancePath = source?.instancePath ?? object.userData?.instancePath ?? [];
			currentSnapSourceId = drawingSnapSourceId(handle, instancePath);
			if ( preparedSourceIds.has( currentSnapSourceId ) ) continue;
			currentSnapSourceObject = object;
            object.updateWorldMatrix(true,false);
            const cached=localSnapRecordCache.get(object);
            if(cached && cached.geometry===object.geometry && cached.attribute===object.geometry?.attributes.position && cached.version===(object.geometry?.attributes.position?.version||0) && cached.index===object.geometry?.index && cached.indexVersion===(object.geometry?.index?.version||0) && cached.descriptor===object.userData?.drawingDescriptor?.geometry && cached.edit===object.userData?.editData && cached.matrix.equals(object.matrixWorld)){
                for(const point of cached.points){objectSnapPoints.push(point);if(!objectSnapPointsBySource.has(point.sourceId))objectSnapPointsBySource.set(point.sourceId,[]);objectSnapPointsBySource.get(point.sourceId).push(point);}
                for(const segment of cached.segments)objectSnapSegments.push(segment);
                for(const circle of cached.circles)objectSnapCircles.push(circle);
                continue;
            }
            const pointStart=objectSnapPoints.length,segmentStart=objectSnapSegments.length,circleStart=objectSnapCircles.length;
            try {
			let textParent=object.parent;while(textParent&&textParent!==scene&&!(scopedSourceSet.has(textParent)&&isEditableTextDrawingObject(textParent)))textParent=textParent.parent;
			if(textParent&&textParent!==scene)continue;
			// Display-only tiles and helpers have no editable native snap identity.
			// Scanning their tessellation expands millions of GPU vertices into JS objects.
			if ( object.userData?.cadRole === 'helper' && !object.userData?.cadAllowAnalyticSnaps ) continue;
			if ( object.userData?.cadAllowAnalyticSnaps ) {
				const bounds=getProjectedBounds(object);
				if(!bounds||bounds.maxX<0||bounds.minX>1||bounds.maxY<0||bounds.minY>1)continue;
			}
			if ( ! isSelectionSourceVisible( object ) || object.userData?.odaMergedRender ) continue;
			if ( nativeGeometryGrip && object.userData?.drawingDescriptor?.source?.handle === nativeGeometryGrip.source.userData.drawingDescriptor.source.handle ) continue;
			const nativeSnaps = nativeGeometrySnapData( object );
			if ( nativeSnaps ) {
				for ( const candidate of nativeSnaps.points ) addPoint( candidate.point, candidate.type, candidate.id );
				for ( const segment of nativeSnaps.segments ) addSegment( segment.start, segment.end );
				for ( const circle of nativeCircularSnapData( object ) ) addCircleData( circle.center, circle.radiusX, circle.radiusZ, circle.axisX, circle.axisZ, circle.start, circle.sweep );
				continue;
			}

			if ( isEditableTextDrawingObject(object) && !object.userData.editData?.points?.length ) {
				const localCorners = getTextEditBoundsCorners(object);
				if(localCorners){const corners=localCorners.map(point=>object.localToWorld(point));corners.forEach(point=>addPoint(point,'endpoint'));addPoint(corners[0].clone().lerp(corners[2],0.5),'geometricCenter');addSegments([...corners,corners[0]]);}
				continue;
			}
			const editData = object.userData?.editData;
			if ( editData?.points?.length ) {
				object.updateWorldMatrix( true, false );
				const points = editData.points.map( point => object.localToWorld( point.clone() ) );
				if (['arc','spline'].includes(editData.type)) {
					const curve=displayedCurveSnaps(object),position=object.geometry?.getAttribute('position');
					if(curve && position){
						for(const point of curve.points)addPoint(object.localToWorld(point.localPoint.clone()),point.type);
						for(let i=1;i<position.count;i++)addSegment(object.localToWorld(new THREE.Vector3().fromBufferAttribute(position,i-1)),object.localToWorld(new THREE.Vector3().fromBufferAttribute(position,i)));
						continue;
					}
				}
				if ( editData.type === 'circle' && points.length >= 2 ) {
					const center = points[ 0 ];
					const radius = editData.points[ 0 ].distanceTo( editData.points[ 1 ] );
					const localCenter = editData.points[ 0 ];
					const axisX = object.localToWorld( localCenter.clone().add( new THREE.Vector3( radius, 0, 0 ) ) ).sub( center );
					const axisZ = object.localToWorld( localCenter.clone().add( new THREE.Vector3( 0, 0, radius ) ) ).sub( center );
					addCircle( center, axisX.length(), axisZ.length(), axisX, axisZ );
				} else if ( editData.type === 'ellipse' && points.length >= 2 ) {
					const center = points[ 0 ].clone().add( points[ 1 ] ).multiplyScalar( 0.5 );
					addPoint( center, 'geometricCenter' );
					// Native ellipse snaps require its local axes, not its world bbox.
					addPoint( center, 'center' );
				} else if ( [ 'box', 'textBox' ].includes( editData.type ) && points.length >= 2 ) {
					const corners = drawingBoxCorners( ...editData.points ).map( point => object.localToWorld( point ) );
					corners.forEach( corner => addPoint( corner, 'endpoint' ) );
					addPoint( corners.reduce( ( center, corner ) => center.add( corner ), new THREE.Vector3() ).multiplyScalar( 0.25 ), 'geometricCenter' );
					addSegments( [ corners[ 0 ], corners[ 1 ], corners[ 2 ], corners[ 3 ], corners[ 0 ] ] );
				} else {
					if ( points.length ) {
						for ( const point of points ) addPoint( point, 'endpoint' );
						if ( object.isPoints ) points.forEach( point => addPoint( point, 'node' ) );
						addSegments( editData.closed ? [ ...points, points[ 0 ] ] : points );
						if ( editData.closed && ! editData.bulges?.some( Boolean ) ) { const centroid = getPolygonCentroid( points ); if ( centroid ) addPoint( new THREE.Vector3( centroid.x, points[ 0 ].y, centroid.z ), 'geometricCenter' ); }
					}
				}
				const insertion = object.userData?.insertionPoint;
				if ( insertion ) addPoint( object.localToWorld( new THREE.Vector3( insertion.x || 0, insertion.y || 0, insertion.z || 0 ) ), 'insertion' );
				continue;
			}
			if ( object.isMesh && !isTextDrawingObject(object) && object.geometry?.getAttribute('position') ) {
				const boundary = getMeshBoundarySegments(object.geometry);
				if(boundary){object.updateWorldMatrix(true,false);const points=[];for(let i=0;i+2<boundary.length;i+=3)points.push(object.localToWorld(new THREE.Vector3(boundary[i],boundary[i+1],boundary[i+2])));for(const point of points)addPoint(point,'endpoint');addSegments(points,true);}
				continue;
			}
			if ( object.isLine || object.isLineSegments || object.isPoints ) {
				const attribute = object.geometry?.getAttribute( 'position' );
				if ( ! attribute ) continue;
				object.updateWorldMatrix( true, false );
				const indices=object.geometry.index;
				const points = Array.from( { length: indices?.count ?? attribute.count }, ( _, index ) => object.localToWorld( new THREE.Vector3().fromBufferAttribute( attribute, indices ? indices.getX(index) : index ) ) );
                const sparse=!object.userData?.editData && displayedCurveSnaps(object);
                if(sparse){
                    for(const candidate of sparse.points)addPoint(object.localToWorld(candidate.localPoint.clone()),candidate.type);
                    if(sparse.circle){
                        const circle=sparse.circle,center=object.localToWorld(circle.center.clone());
                        const axisX=object.localToWorld(circle.center.clone().add(circle.axisX)).sub(center),axisZ=object.localToWorld(circle.center.clone().add(circle.axisY)).sub(center);
                        addCircleData(center,axisX.length(),axisZ.length(),axisX,axisZ,0,Math.PI*2);
                    }
                    addSegments(object.isLineLoop?[...points,points[0]]:points,object.isLineSegments,false);
                    continue;
                }
				if ( object.isLineSegments || object.isLineLoop && points.length >= 16 ) {
					let circleSegments = points;
					if ( object.isLineLoop ) {
						const ring = points.slice();
						if ( ring.length > 2 && ring[ 0 ].distanceToSquared( ring[ ring.length - 1 ] ) < 1e-12 ) ring.pop();
						circleSegments = ring.flatMap( ( point, index ) => [ point, ring[ ( index + 1 ) % ring.length ] ] );
					}
					const {circles,arcs,segments}=separateTessellatedCircles(circleSegments);
					for(const circle of circles)addCircle(circle.center,circle.radius);
					for(const arc of arcs){
						const pointAt=angle=>arc.center.clone().add(new THREE.Vector3(Math.cos(angle)*arc.radius,0,Math.sin(angle)*arc.radius));
						addCircleData(arc.center,arc.radius,arc.radius,new THREE.Vector3(arc.radius,0,0),new THREE.Vector3(0,0,arc.radius),arc.start,arc.sweep);
						addPoint(arc.center,'center');addPoint(pointAt(arc.start),'endpoint');addPoint(pointAt(arc.start+arc.sweep),'endpoint');addPoint(pointAt(arc.start+arc.sweep/2),'midpoint');
						for(let index=0;index<4;index++){
							const angle=index*Math.PI/2,distance=((arc.sweep>0?angle-arc.start:arc.start-angle)%(Math.PI*2)+Math.PI*2)%(Math.PI*2);
							if(distance<=Math.abs(arc.sweep)+1e-8)addPoint(pointAt(angle),'quadrant');
						}
					}
					if(circles.length || arcs.length){
						// Residual samples keep real corners only, not every tessellation vertex.
						const raw=[];for(let i=0;i+1<segments.length;i+=2){raw.push({start:segments[i].toArray(),end:segments[i+1].toArray()});addSegment(segments[i],segments[i+1]);}
						for(const p of sparseSegmentPoints(raw))addPoint(new THREE.Vector3(...p.point),p.type);
						continue;
					}
				}
				if ( ! object.isPoints && ( points.length > 16 || hasDeferredSnapGeometry( object ) ) ) {
					// Dense display samples (bulge polylines, compact INSERT geometry): segments
					// stay exact for nearest/intersection; snap points are corners and midpoints.
					const raw=[],ring=object.isLineLoop?[...points,points[0]]:points;
					for(let i=0;i+1<ring.length;i+=object.isLineSegments?2:1){raw.push({start:ring[i].toArray(),end:ring[i+1].toArray()});addSegment(ring[i],ring[i+1]);}
					const sparse=object.isLineSegments?sparseSegmentPoints(raw):sparseCurvePoints(points.map(p=>p.toArray()),object.isLineLoop);
					for(const p of sparse)addPoint(new THREE.Vector3(...p.point),p.type);
					const insertion = object.userData?.insertionPoint;
					if ( insertion ) addPoint( object.localToWorld( new THREE.Vector3( insertion.x || 0, insertion.y || 0, insertion.z || 0 ) ), 'insertion' );
					continue;
				}
				if ( object.isLineSegments ) {
					for ( let index = 0; index + 1 < points.length; index += 2 ) { addPoint( points[ index ], 'endpoint' ); addPoint( points[ index + 1 ], 'endpoint' ); }
				} else if ( points.length ) {
					for ( const point of points ) addPoint( point, 'endpoint' );
				}
				if ( object.isPoints ) points.forEach( point => addPoint( point, 'node' ) );
				addSegments( object.isLineLoop && points.length ? [ ...points, points[ 0 ] ] : points, object.isLineSegments );
                if (object.isLineLoop && points.length > 2) { const center=getPolygonCentroid(points); if(center)addPoint(new THREE.Vector3(center.x,points[0].y,center.z),'geometricCenter'); }
				// Tessellation and type labels alone do not provide native circle parameters.
				const insertion = object.userData?.insertionPoint;
				if ( insertion ) addPoint( object.localToWorld( new THREE.Vector3( insertion.x || 0, insertion.y || 0, insertion.z || 0 ) ), 'insertion' );
			}
            } finally {
                localSnapRecordCache.set(object,{geometry:object.geometry,attribute:object.geometry?.attributes.position,version:object.geometry?.attributes.position?.version||0,index:object.geometry?.index,indexVersion:object.geometry?.index?.version||0,descriptor:object.userData?.drawingDescriptor?.geometry,edit:object.userData?.editData,matrix:object.matrixWorld.clone(),points:objectSnapPoints.slice(pointStart),segments:objectSnapSegments.slice(segmentStart),circles:objectSnapCircles.slice(circleStart)});
            }
		}
		}
        if(!buildIndexes){objectSnapPointIndex=null;objectSnapSegmentIndex=null;objectSnapCircleIndex=null;objectSnapExtensionIndex=null;objectSnapPointsDirty=false;editor.objectSnapIndexReady=true;render();return;}
		objectSnapCircleIndexEntries = [];
		for ( const circle of objectSnapCircles ) {
			const extent = new THREE.Vector3( Math.abs(circle.axisX.x)+Math.abs(circle.axisZ.x),Math.abs(circle.axisX.y)+Math.abs(circle.axisZ.y),Math.abs(circle.axisX.z)+Math.abs(circle.axisZ.z) );
			objectSnapCircleIndexEntries.push({start:circle.center.clone().sub(extent),end:circle.center.clone().add(extent),circle});yield;
		}
		objectSnapCircleIndex = yield {entries:objectSnapCircleIndexEntries};
		objectSnapPointIndex = yield {entries:objectSnapPoints};
		objectSnapSegmentIndex = yield {entries:objectSnapSegments};
		objectSnapExtensionIndexEntries = [];
		for(const segment of objectSnapSegments){objectSnapExtensionIndexEntries.push({start:segment.start.clone().lerp(segment.end,-20),end:segment.start.clone().lerp(segment.end,21),segment});yield;}
		objectSnapExtensionIndex = yield {entries:objectSnapExtensionIndexEntries};
		objectSnapPointsDirty = false;
		objectSnapBuildPending = false;
		editor.objectSnapIndexReady = true;
		render();
	}

	function refreshObjectSnapWorldCoordinates() {
		if ( ! objectSnapPointIndex || ! objectSnapSegmentIndex || ! objectSnapCircleIndex || ! objectSnapExtensionIndex ) return false;
		rebuildObjectSnapOverlayIndexes();
		const matrices = new Map();
		const matrixFor = object => {
			if ( ! object ) return null;
			let matrix = matrices.get( object );
			if ( ! matrix ) { object.updateWorldMatrix( true, false ); matrix = object.matrixWorld; matrices.set( object, matrix ); }
			return matrix;
		};
		for ( const candidate of objectSnapPoints ) {
			const matrix = candidate.localPoint && matrixFor( candidate.sourceObject );
			if ( matrix ) candidate.point.copy( candidate.localPoint ).applyMatrix4( matrix );
		}
		for ( const segment of objectSnapSegments ) {
			const matrix = segment.localStart && matrixFor( segment.sourceObject );
			if ( matrix ) {
				segment.start.copy( segment.localStart ).applyMatrix4( matrix );
				segment.end.copy( segment.localEnd ).applyMatrix4( matrix );
			}
		}
		for ( const circle of objectSnapCircles ) {
			const matrix = circle.localCenter && matrixFor( circle.sourceObject );
			if ( matrix ) {
				circle.center.copy( circle.localCenter ).applyMatrix4( matrix );
				circle.axisX.copy( circle.localCenter.clone().add( circle.localAxisX ) ).applyMatrix4( matrix ).sub( circle.center );
				circle.axisZ.copy( circle.localCenter.clone().add( circle.localAxisZ ) ).applyMatrix4( matrix ).sub( circle.center );
				circle.radiusX = circle.axisX.length(); circle.radiusZ = circle.axisZ.length();
			}
		}
		for ( const entry of objectSnapCircleIndexEntries ) {
			const circle = entry.circle;
			const extent = new THREE.Vector3( Math.abs( circle.axisX.x ) + Math.abs( circle.axisZ.x ), Math.abs( circle.axisX.y ) + Math.abs( circle.axisZ.y ), Math.abs( circle.axisX.z ) + Math.abs( circle.axisZ.z ) );
			entry.start.copy( circle.center ).sub( extent ); entry.end.copy( circle.center ).add( extent );
		}
		for ( const entry of objectSnapExtensionIndexEntries ) {
			entry.start.copy( entry.segment.start ).lerp( entry.segment.end, -20 );
			entry.end.copy( entry.segment.start ).lerp( entry.segment.end, 21 );
		}
		for ( const candidate of objectSnapOverlayPoints ) {
			const matrix = candidate.localPoint && matrixFor( candidate.sourceObject );
			if ( matrix ) candidate.point.copy( candidate.localPoint ).applyMatrix4( matrix );
		}
		for ( const segment of objectSnapOverlaySegments ) {
			const matrix = segment.localStart && matrixFor( segment.sourceObject );
			if ( matrix ) {
				segment.start.copy( segment.localStart ).applyMatrix4( matrix );
				segment.end.copy( segment.localEnd ).applyMatrix4( matrix );
			}
		}
		for ( const circle of objectSnapOverlayCircles ) {
			const matrix = circle.localCenter && matrixFor( circle.sourceObject );
			if ( matrix ) {
				circle.center.copy( circle.localCenter ).applyMatrix4( matrix );
				circle.axisX.copy( circle.localCenter.clone().add( circle.localAxisX ) ).applyMatrix4( matrix ).sub( circle.center );
				circle.axisZ.copy( circle.localCenter.clone().add( circle.localAxisZ ) ).applyMatrix4( matrix ).sub( circle.center );
				circle.radiusX = circle.axisX.length(); circle.radiusZ = circle.axisZ.length();
			}
		}
		for ( const entry of objectSnapOverlayCircleIndexEntries ) {
			const circle = entry.circle;
			const extent = new THREE.Vector3( Math.abs( circle.axisX.x ) + Math.abs( circle.axisZ.x ), Math.abs( circle.axisX.y ) + Math.abs( circle.axisZ.y ), Math.abs( circle.axisX.z ) + Math.abs( circle.axisZ.z ) );
			entry.start.copy( circle.center ).sub( extent ); entry.end.copy( circle.center ).add( extent );
		}
		for ( const entry of objectSnapOverlayExtensionIndexEntries ) {
			entry.start.copy( entry.segment.start ).lerp( entry.segment.end, -20 );
			entry.end.copy( entry.segment.start ).lerp( entry.segment.end, 21 );
		}
		objectSnapPointIndex.refit();
		objectSnapSegmentIndex.refit();
		objectSnapCircleIndex.refit();
		objectSnapExtensionIndex.refit();
		objectSnapOverlayPointIndex?.refit();
		objectSnapOverlaySegmentIndex?.refit();
		objectSnapOverlayCircleIndex?.refit();
		objectSnapOverlayExtensionIndex?.refit();
		return true;
	}

	function createEditorCreatedSnapRecord( object ) {
		const editData = object?.userData?.editData;
		if ( ! object?.userData?.odaEditorCreated || ! Array.isArray( editData?.points ) || editData.points.length < 2 ) return null;
		const sourceId = snapSourceIdForObject( object );
		if ( ! sourceId ) return null;
		object.updateWorldMatrix( true, false );
		const points = [], segments = [], circles = [];
		let pointIndex = 0;
		const addPoint = ( localPoint, type ) => {
			const point = object.localToWorld( localPoint.clone() );
			points.push( { point, localPoint: localPoint.clone(), type, id: `${ sourceId }:${ type }:${ pointIndex ++ }`, sourceId, sourceObject: object } );
		};
		const addSegment = ( localStart, localEnd ) => {
			segments.push( {
				start: object.localToWorld( localStart.clone() ), end: object.localToWorld( localEnd.clone() ),
				localStart: localStart.clone(), localEnd: localEnd.clone(), sourceId, sourceObject: object
			} );
		};
		const addPolyline = ( localPoints, closed = false ) => {
			if ( ! localPoints.length ) return;
			addPoint( localPoints[ 0 ], 'endpoint' );
			if ( localPoints.length > 1 ) addPoint( localPoints[ localPoints.length - 1 ], 'endpoint' );
			for ( let index = 0; index + 1 < localPoints.length; index ++ ) {
				const start = localPoints[ index ], end = localPoints[ index + 1 ];
				addSegment( start, end );
				addPoint( start.clone().lerp( end, 0.5 ), 'midpoint' );
			}
			if ( closed && localPoints.length > 2 ) {
				const start = localPoints[ localPoints.length - 1 ], end = localPoints[ 0 ];
				addSegment( start, end );
				addPoint( start.clone().lerp( end, 0.5 ), 'midpoint' );
			}
		};
		if ( editData.type === 'circle' ) {
			const [ centerLocal, edgeLocal ] = editData.points;
			const radius = centerLocal.distanceTo( edgeLocal );
			if ( radius > 0 ) {
				const center = object.localToWorld( centerLocal.clone() );
				const axisX = object.localToWorld( centerLocal.clone().add( new THREE.Vector3( radius, 0, 0 ) ) ).sub( center );
				const axisZ = object.localToWorld( centerLocal.clone().add( new THREE.Vector3( 0, 0, radius ) ) ).sub( center );
				circles.push( {
					center, radiusX: axisX.length(), radiusZ: axisZ.length(), axisX, axisZ, start: 0, sweep: Math.PI * 2,
					localCenter: centerLocal.clone(), localAxisX: new THREE.Vector3( radius, 0, 0 ), localAxisZ: new THREE.Vector3( 0, 0, radius ), sourceId, sourceObject: object
				} );
				addPoint( centerLocal, 'center' );
				addPoint( centerLocal.clone().add( new THREE.Vector3( radius, 0, 0 ) ), 'quadrant' );
				addPoint( centerLocal.clone().add( new THREE.Vector3( 0, 0, radius ) ), 'quadrant' );
				addPoint( centerLocal.clone().add( new THREE.Vector3( -radius, 0, 0 ) ), 'quadrant' );
				addPoint( centerLocal.clone().add( new THREE.Vector3( 0, 0, -radius ) ), 'quadrant' );
			}
		} else if ( editData.type === 'ellipse' ) {
			const center = editData.points[ 0 ].clone().add( editData.points[ 1 ] ).multiplyScalar( 0.5 );
			addPoint( center, 'geometricCenter' );
			addPoint( center, 'center' );
		} else if ( [ 'box', 'textBox' ].includes( editData.type ) ) {
			const [ first, second ] = editData.points;
			const corners = [ first.clone(), new THREE.Vector3( second.x, first.y, first.z ), second.clone(), new THREE.Vector3( first.x, first.y, second.z ) ];
			corners.forEach( point => addPoint( point, 'endpoint' ) );
			addPoint( corners.reduce( ( center, point ) => center.add( point ), new THREE.Vector3() ).multiplyScalar( 0.25 ), 'geometricCenter' );
			for ( let index = 0; index < corners.length; index ++ ) {
				const start = corners[ index ], end = corners[ ( index + 1 ) % corners.length ];
				addSegment( start, end );
				addPoint( start.clone().lerp( end, 0.5 ), 'midpoint' );
			}
		} else {
			addPolyline( editData.points, editData.closed === true );
			if ( editData.closed && ! editData.bulges?.some( Boolean ) ) {
				const worldPoints = editData.points.map( point => object.localToWorld( point.clone() ) );
				const centroid = getPolygonCentroid( worldPoints );
				if ( centroid ) addPoint( object.worldToLocal( new THREE.Vector3( centroid.x, worldPoints[ 0 ].y, centroid.z ) ), 'geometricCenter' );
			}
		}
		const insertion = object.userData?.insertionPoint;
		if ( insertion ) addPoint( new THREE.Vector3( insertion.x || 0, insertion.y || 0, insertion.z || 0 ), 'insertion' );
		return points.length || segments.length || circles.length ? { sourceId, sourceObject: object, points, segments, circles } : null;
	}

	function rebuildObjectSnapOverlayIndexes() {
		if ( ! objectSnapOverlayDirty ) return;
		objectSnapOverlayPoints = []; objectSnapOverlaySegments = []; objectSnapOverlayCircles = [];
		for ( const record of objectSnapOverlayBySource.values() ) {
			objectSnapOverlayPoints = objectSnapOverlayPoints.concat( record.points );
			objectSnapOverlaySegments = objectSnapOverlaySegments.concat( record.segments );
			objectSnapOverlayCircles = objectSnapOverlayCircles.concat( record.circles );
		}
		objectSnapOverlayCircleIndexEntries = objectSnapOverlayCircles.map( circle => {
			const extent = new THREE.Vector3( Math.abs( circle.axisX.x ) + Math.abs( circle.axisZ.x ), Math.abs( circle.axisX.y ) + Math.abs( circle.axisZ.y ), Math.abs( circle.axisX.z ) + Math.abs( circle.axisZ.z ) );
			return { start: circle.center.clone().sub( extent ), end: circle.center.clone().add( extent ), circle };
		} );
		objectSnapOverlayExtensionIndexEntries = objectSnapOverlaySegments.map( segment => ( { start: segment.start.clone().lerp( segment.end, -20 ), end: segment.start.clone().lerp( segment.end, 21 ), segment } ) );
		objectSnapOverlayPointIndex = createDrawingSnapIndex( objectSnapOverlayPoints );
		objectSnapOverlaySegmentIndex = createDrawingSnapIndex( objectSnapOverlaySegments );
		objectSnapOverlayCircleIndex = createDrawingSnapIndex( objectSnapOverlayCircleIndexEntries );
		objectSnapOverlayExtensionIndex = createDrawingSnapIndex( objectSnapOverlayExtensionIndexEntries );
		objectSnapOverlayDirty = false;
	}

	function updateEditorCreatedSnapOverlay( object, remove = false ) {
		if ( ! editor.objectSnapIndexReady || objectSnapPointsDirty || ! objectSnapPointIndex ) return false;
		const sourceId = snapSourceIdForObject( object );
		if ( ! sourceId ) return false;
		if ( remove ) {
			if ( ! objectSnapOverlayBySource.has( sourceId ) ) return false;
			objectSnapOverlayBySource.delete( sourceId );
		} else {
			const record = createEditorCreatedSnapRecord( object );
			if ( ! record ) return false;
			objectSnapOverlayBySource.set( sourceId, record );
		}
		objectSnapOverlayDirty = true;
		geometryRevision ++; snapCycleIndex = 0;
		return true;
	}

	function snapPointsForSource( sourceId ) {
		rebuildObjectSnapOverlayIndexes();
		const indexed = objectSnapPointsBySource.get( sourceId ) || [];
		const overlay = objectSnapOverlayBySource.get( sourceId )?.points || [];
		return objectSnapOverlayBySource.has( sourceId ) ? overlay : indexed;
	}

	function adaptiveCircleDivisionCandidates( circle, view, cursor = null, maxRingDistance = Infinity ) {
		if ( ! circle?.axisX || ! circle?.axisZ ) return [];
		const screenCenter = projectDrawingWorld( circle.center, view );
		const screenAxisX = projectDrawingWorld( circle.center.clone().add( circle.axisX ), view );
		const screenAxisZ = projectDrawingWorld( circle.center.clone().add( circle.axisZ ), view );
		if ( ! screenCenter || ! screenAxisX || ! screenAxisZ ) return [];
		const radiusX = Math.hypot( screenAxisX.x - screenCenter.x, screenAxisX.y - screenCenter.y );
		const radiusZ = Math.hypot( screenAxisZ.x - screenCenter.x, screenAxisZ.y - screenCenter.y );
		const radius = Math.sqrt( ( radiusX * radiusX + radiusZ * radiusZ ) / 2 );
		if ( radius < 2 ) return [];
		if ( cursor && Math.abs( Math.hypot( cursor.x - screenCenter.x, cursor.y - screenCenter.y ) - radius ) > maxRingDistance ) return [];

		const tau = Math.PI * 2;
		const start = Number.isFinite( circle.start ) ? circle.start : 0;
		const sweep = Number.isFinite( circle.sweep ) && Math.abs( circle.sweep ) > 1e-9 ? circle.sweep : tau;
		const fullCircle = Math.abs( sweep ) >= tau - 1e-7;
		const projectedLength = tau * radius * ( fullCircle ? 1 : Math.abs( sweep ) / tau );
		let divisions = Math.max( fullCircle ? 4 : 1, Math.min( 32, Math.ceil( projectedLength / 72 ) ) );
		if ( fullCircle ) divisions = Math.min( 32, Math.ceil( divisions / 4 ) * 4 );
		const candidates = [];
		const first = fullCircle ? 0 : 1;
		const last = fullCircle ? divisions : divisions;
		for ( let index = first; index < last; index ++ ) {
			if ( fullCircle && index % ( divisions / 4 ) === 0 ) continue;
			const angle = start + sweep * index / divisions;
			const point = circle.center.clone().addScaledVector( circle.axisX, Math.cos( angle ) ).addScaledVector( circle.axisZ, Math.sin( angle ) );
			candidates.push( {
				point, type: 'division', id: `${ circle.sourceId || 'circle' }:division:${ divisions }:${ index }`,
				sourceObject: circle.sourceObject
			} );
		}
		return candidates;
	}

	function queryObjectSnapIndex( index, overlayIndex, pointer, view, aperture ) {
		rebuildObjectSnapOverlayIndexes();
		const entries = ( index?.query( pointer, view, aperture ) || [] ).filter( entry => ! objectSnapOverlayBySource.has( ( entry.circle || entry.segment || entry ).sourceId ) );
		return ( overlayIndex ? entries.concat( overlayIndex.query( pointer, view, aperture ) ) : entries ).filter( entry => {
			const object = ( entry.circle || entry.segment || entry ).sourceObject;
			return ! object || isSelectionSourceVisible( object );
		} );
	}

	function allObjectSnapSegments() {
		rebuildObjectSnapOverlayIndexes();
		return objectSnapSegments.concat( objectSnapOverlaySegments ).filter( segment => ! segment.sourceObject || isSelectionSourceVisible( segment.sourceObject ) );
	}

	// Reuse the geometry solver only for the selection and sources near the cursor.
	let localSnapSources = new Set(), localSnapIndexesBuilt = false;
	function scheduleObjectSnapRebuild() {
        editor.objectSnapIndexReady = true;
        const token=++snapSourceBoundsToken;
        snapSourceBoundsWorker?.terminate();snapSourceBoundsWorker=null;snapSourceBoundsTree=null;
        scheduleDrawingTask(()=>rebuildSnapSourceBounds(token));
    }
    let snapSourceBoundsToken=0,snapSourceBoundsTree=null,snapSourceBoundsObjects=[],snapSourceBoundsWorker=null;
    function rebuildSnapSourceBounds(token){
        if(viewportDisposed || token!==snapSourceBoundsToken)return;
        const objects=new Set();
        scene.traverse(object=>{
            if(object.userData?.odaMergedRender){for(const source of object.odaMergeSources||[])objects.add(source);}
            else if(object.geometry)objects.add(object);
        });
        const pending=[...objects],sources=[],bounds=[];let index=0;
        if(pending.length<=512)snapSourceBoundsObjects=pending;
        const collect=()=>{
            if(viewportDisposed || token!==snapSourceBoundsToken)return;
            const start=performance.now();
            while(index<pending.length && performance.now()-start<5){
                const object=pending[index++];
                if(!object.geometry || object.userData?.cadRole==='helper' && !object.userData?.cadAllowAnalyticSnaps || !isSelectionSourceVisible(object))continue;
                if(!object.geometry.boundingBox)object.geometry.computeBoundingBox();
                object.updateWorldMatrix(true,false);
                const box=object.geometry.boundingBox?.clone().applyMatrix4(object.matrixWorld);
                if(!box || box.isEmpty())continue;
                sources.push(object);bounds.push(box.min.x,box.min.y,box.min.z,box.max.x,box.max.y,box.max.z);
            }
            if(index<pending.length){scheduleDrawingTask(collect);return;}
            const packed=new Float64Array(bounds);
            const ready=tree=>{
                if(viewportDisposed || token!==snapSourceBoundsToken)return;
                snapSourceBoundsObjects=sources;snapSourceBoundsTree=tree;
                if(lastSnapCursor)getDrawingPoint({clientX:lastSnapCursor.x,clientY:lastSnapCursor.y});
                if(cadTransform?.session)scheduleTransformPreview();
            };
            if(typeof Worker==='undefined'){ready(buildSnapBoundsTree(packed));return;}
            const worker=new Worker('/Three/js/DrawingSnapBoundsWorker.mjs',{type:'module'});snapSourceBoundsWorker=worker;
            worker.onmessage=({data})=>{if(!data.error)ready(data);worker.terminate();if(snapSourceBoundsWorker===worker)snapSourceBoundsWorker=null;};
            worker.onerror=()=>{worker.terminate();if(snapSourceBoundsWorker===worker)snapSourceBoundsWorker=null;};
            worker.postMessage(packed,[packed.buffer]);
        };
        collect();
    }
	editor.setPreparedSnapData = () => false;
	function prepareLocalSnaps( sources, buildIndexes = true ) {
		const next = new Set();
		for ( const root of sources ) root?.traverse?.( object => {
			next.add(object);
		} );
		if ( (!buildIndexes || localSnapIndexesBuilt) && !objectSnapPointsDirty && next.size === localSnapSources.size && [...next].every(object => localSnapSources.has(object)) ) return;
		localSnapSources = next;
		preparedSnapDataCache = null;
		objectSnapOverlayBySource.clear(); objectSnapOverlayDirty = true;
		localSnapIndexesBuilt=buildIndexes;
		const iterator = rebuildObjectSnapPoints([...next],buildIndexes);
		let result = iterator.next();
		while ( !result.done ) result = iterator.next(result.value ? createDrawingSnapIndex(result.value.entries) : undefined);
	}
	function preparePointerSnaps( event, rect ) {
		const aperture = Math.max(36, (Number(editor.objectSnapTolerance) || 13) * 2);
		const x = (event.clientX-rect.left)/rect.width, y = (event.clientY-rect.top)/rect.height;
		const dx = aperture/rect.width, dy = aperture/rect.height;
		const sources = new Set();
		const consider = object => {
			if ( !object?.geometry || !isSelectionSourceVisible(object) || object.userData?.odaMergedRender ) return;
			const bounds = getProjectedBounds(object);
			if ( bounds && bounds.maxX >= x-dx && bounds.minX <= x+dx && bounds.maxY >= y-dy && bounds.minY <= y+dy ) sources.add(object);
		};
		for ( const source of editor.getCadDisplayPickCandidates?.({minX:x-dx,minY:y-dy,maxX:x+dx,maxY:y+dy},camera,false) || [] ) consider(source);
        for(const source of querySnapBoundsTree(snapSourceBoundsTree,snapSourceBoundsObjects,{x:event.clientX,y:event.clientY},drawingView(),aperture))consider(source);
        if(!snapSourceBoundsTree){
            if(snapSourceBoundsObjects.length<=512)for(const source of snapSourceBoundsObjects)consider(source);
            for(const source of selectedObjects)source.traverse?.(consider);
        }
		prepareLocalSnaps(sources);
	}

	function renderPassiveSnapPreview( sourceId, view, rect, cursor, activeCandidateId ) {
		if(drawingMode==='select'&&!cadTransform&&selectedObjects.some(object=>snapSourceIdForObject(object)===sourceId)) {clearPassiveSnapPreview();return;}
		const candidates = snapPointsForSource( sourceId )
			.filter( candidate => [ 'endpoint', 'midpoint', 'center', 'geometricCenter', 'quadrant' ].includes( candidate.type ) );
		const circleEntries = queryObjectSnapIndex( objectSnapCircleIndex, objectSnapOverlayCircleIndex, cursor, view, Math.max( 36, ( Number( editor.objectSnapTolerance ) || 13 ) * 2 ) )
			.map( entry => entry.circle || entry )
			.filter( circle => circle.sourceId === sourceId );
		let nearestCircle = null, nearestRingDistance = Infinity;
		for ( const circle of circleEntries ) {
			const center = projectDrawingWorld( circle.center, view );
			const axis = projectDrawingWorld( circle.center.clone().add( circle.axisX ), view );
			if ( ! center || ! axis ) continue;
			const radius = Math.hypot( axis.x - center.x, axis.y - center.y );
			const ringDistance = Math.abs( Math.hypot( cursor.x - center.x, cursor.y - center.y ) - radius );
			if ( ringDistance < nearestRingDistance ) { nearestRingDistance = ringDistance; nearestCircle = circle; }
		}
		if ( editor.objectSnapModes?.division === true && nearestCircle && nearestRingDistance <= Math.max( 36, ( Number( editor.objectSnapTolerance ) || 13 ) * 2 ) ) {
			candidates.push( ...adaptiveCircleDivisionCandidates( nearestCircle, view, cursor, Math.max( 36, ( Number( editor.objectSnapTolerance ) || 13 ) * 2 ) ) );
		}
		const previews = candidates
			.filter( candidate => candidate.id !== activeCandidateId )
			.map( candidate => ( { candidate, screen: projectDrawingWorld( candidate.point, view ) } ) )
			.filter( entry => entry.screen )
			.sort( ( a, b ) => Math.hypot( a.screen.x - cursor.x, a.screen.y - cursor.y ) - Math.hypot( b.screen.x - cursor.x, b.screen.y - cursor.y ) )
			.slice( 0, 40 );
		if ( ! previews.length ) { clearPassiveSnapPreview(); return; }
		const activeIds = new Set();
		for ( const { candidate, screen } of previews ) {
			const id = candidate.id || `${candidate.type}:${candidate.point.x}:${candidate.point.y}:${candidate.point.z}`;
			activeIds.add( id );
			let marker = passiveSnapMarkers.get( id );
			if ( ! marker ) {
				marker = document.createElement( 'span' );
				marker.className = 'oda-osnap-target-point';
				marker.style.cssText = 'position:absolute;display:grid;width:14px;height:14px;place-items:center;color:#a9dcff;transform:translate(-50%,-50%);';
				marker.innerHTML = `<svg viewBox="0 0 14 14" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round">${ SNAP_GLYPHS[ candidate.type ] || SNAP_GLYPHS.default }</svg>`;
				passiveSnapPreview.appendChild( marker );
				passiveSnapMarkers.set( id, marker );
			}
			marker.title = tr( 'runtime.snapNamed', '{{name}} snap', { name: snapName( candidate.type ) } );
			marker.dataset.snapType = candidate.type;
			marker.style.left = `${screen.x - rect.left}px`;
			marker.style.top = `${screen.y - rect.top}px`;
		}
		for ( const [ id, marker ] of passiveSnapMarkers ) if ( ! activeIds.has( id ) ) { marker.remove(); passiveSnapMarkers.delete( id ); }
	}

	function getObjectSnapPoint( event, rect, cursorWorldPoint ) {
        const queryStarted=performance.now();
		preparePointerSnaps(event, rect);
		let nearest = null;
		let nearestDistance = Infinity;
		let nearestCandidate = null;
		const aperture = Number( editor.objectSnapTolerance ) || 13;
		const modes = editor.objectSnapModes || {};
		const enabled = mode => oneShotSnap ? mode === oneShotSnap : mode === 'division' ? modes.division === true : modes[ mode ] !== false;
		const cursor = { x: event.clientX, y: event.clientY };
		if ( ! lastSnapCursor || Math.hypot( cursor.x - lastSnapCursor.x, cursor.y - lastSnapCursor.y ) > 3 ) snapCycleIndex = 0;
		lastSnapCursor = cursor;
		snapCycleCandidates = [];
		snapTrackingGuide.style.display = 'none';
		const view = drawingView();
		const screenPoint = point => projectDrawingWorld( point, view );
		const consider = ( candidate, type, id = `${ type }:${ candidate.x },${ candidate.y },${ candidate.z }`, sourceObject = null ) => {
			if ( ! enabled( type ) || isExcludedSnapSource( sourceObject ) ) return;
			const projected = screenPoint( candidate );
			if ( ! projected ) return;
			const distance = Math.hypot( cursor.x - projected.x, cursor.y - projected.y );
			if ( distance <= aperture ) snapCycleCandidates.push( { point: candidate, type, distance, id } );
			const preferred = preferSnapCandidate( nearestCandidate, { point: candidate, type, distance, id }, aperture );
			if ( preferred !== nearestCandidate ) {
				nearestCandidate = preferred;
				nearestDistance = preferred.distance;
				nearest = preferred.point;
			}
		};
		if ( cadTransform?.phase === 'base' ) for ( const source of selectedObjects ) {
			if ( ! isEditableTextDrawingObject( source ) ) continue;
			const points = getTextEditBoundsPoints( source );
			if ( ! points ) continue;
			const [ first, second ] = points;
			const corners = [ first.clone(), new THREE.Vector3( second.x, 0, first.z ), second.clone(), new THREE.Vector3( first.x, 0, second.z ) ];
			corners.forEach( ( point, index ) => consider( source.localToWorld( point ), 'endpoint', `${ source.uuid }:text-corner:${ index }`, source ) );
		}
		for ( const candidate of queryObjectSnapIndex( objectSnapPointIndex, objectSnapOverlayPointIndex, cursor, view, aperture ) ) consider( candidate.point, candidate.type, candidate.id, candidate.sourceObject );
		const projectToSegment = ( point, start, end, clamp = true ) => {
			const dx = end.x - start.x; const dy = end.y - start.y;
			const lengthSquared = dx * dx + dy * dy;
			let t = lengthSquared ? ( ( point.x - start.x ) * dx + ( point.y - start.y ) * dy ) / lengthSquared : 0;
			if ( clamp ) t = Math.max( 0, Math.min( 1, t ) );
			return { t, x: start.x + dx * t, y: start.y + dy * t };
		};
		const anchor = cadTransform?.base || drawingPoints[ drawingPoints.length - 1 ];
		const previewRadius = cadTransform?.mode === 'move' && cadTransform.phase === 'value' ? Math.max( 28, aperture * 2 ) : aperture;
		const nearbySegments = queryObjectSnapIndex( objectSnapSegmentIndex, objectSnapOverlaySegmentIndex, cursor, view, Math.max( aperture + 4, previewRadius ) ).filter( segment => ! isExcludedSnapSource( segment.sourceObject ) );
		let hoveredTargetSourceId = null;
		if ( previewRadius > aperture ) {
			let closestTargetDistance = previewRadius;
			for ( const segment of nearbySegments ) {
				if ( ! segment.sourceId ) continue;
				const start = screenPoint( segment.start ), end = screenPoint( segment.end );
				if ( ! start || ! end ) continue;
				const projected = projectToSegment( cursor, start, end );
				const distance = Math.hypot( cursor.x - projected.x, cursor.y - projected.y );
				if ( distance < closestTargetDistance ) { closestTargetDistance = distance; hoveredTargetSourceId = segment.sourceId; }
			}
			for ( const circle of queryObjectSnapIndex( objectSnapCircleIndex, objectSnapOverlayCircleIndex, cursor, view, previewRadius ).map( entry => entry.circle || entry ).filter( circle => ! isExcludedSnapSource( circle.sourceObject ) ) ) {
				if ( ! circle.sourceId ) continue;
				const center = screenPoint( circle.center );
				const axis = screenPoint( circle.center.clone().add( circle.axisX || new THREE.Vector3( circle.radiusX, 0, 0 ) ) );
				if ( ! center || ! axis ) continue;
				const radius = Math.hypot( axis.x - center.x, axis.y - center.y );
				const distance = Math.abs( Math.hypot( cursor.x - center.x, cursor.y - center.y ) - radius );
				if ( distance < closestTargetDistance ) { closestTargetDistance = distance; hoveredTargetSourceId = circle.sourceId; }
			}
		} else clearPassiveSnapPreview();
		const extendedSegments = enabled( 'extension' ) || enabled( 'perpendicular' ) || enabled( 'apparentIntersection' ) ? queryObjectSnapIndex( objectSnapExtensionIndex, objectSnapOverlayExtensionIndex, cursor, view, aperture + 4 ).map( entry => entry.segment ).filter( segment => !isExcludedSnapSource( segment.sourceObject ) ) : [];
		const segmentsToQuery = enabled( 'parallel' ) && anchor ? allObjectSnapSegments() : [ ...new Set( [ ...nearbySegments, ...extendedSegments ] ) ];
		for ( const segment of segmentsToQuery ) {
			if ( isExcludedSnapSource( segment.sourceObject ) ) continue;
			const start = screenPoint( segment.start ); const end = screenPoint( segment.end );
			if ( ! start || ! end ) continue;
			if ( enabled( 'nearest' ) ) {
				const projected = projectToSegment( cursor, start, end );
				consider( segment.start.clone().lerp( segment.end, drawingSegmentWorldFraction( projected.t, segment.start, segment.end, camera ) ), 'nearest' );
			}
			if ( enabled( 'extension' ) ) {
				const projected = projectToSegment( cursor, start, end, false );
				if ( ( projected.t < 0 || projected.t > 1 ) && projected.t > -20 && projected.t < 21 ) consider( segment.start.clone().lerp( segment.end, drawingSegmentWorldFraction( projected.t, segment.start, segment.end, camera ) ), 'extension' );
			}
			if ( enabled( 'perpendicular' ) && anchor ) {
				const foot = getPerpendicularSnapPoint( anchor, segment.start, segment.end );
				if ( foot ) consider( new THREE.Vector3( foot.x, foot.y, foot.z ), 'perpendicular' );
			}
			if ( enabled( 'parallel' ) && anchor ) {
				const dx = segment.end.x - segment.start.x; const dz = segment.end.z - segment.start.z; const length = Math.hypot( dx, dz );
				if ( length ) {
					const ux = dx / length; const uz = dz / length;
					const distance = ( ( cursorWorldPoint.x - anchor.x ) * ux + ( cursorWorldPoint.z - anchor.z ) * uz );
					consider( anchor.clone().add( new THREE.Vector3( ux * distance, 0, uz * distance ) ), 'parallel' );
				}
			}
		}
		const snapSearchRadius = Number.isFinite( nearestDistance ) ? nearestDistance : aperture;
		if ( ( enabled( 'intersection' ) || enabled( 'apparentIntersection' ) )  ) {
			const nearby = [ ...new Set( [ ...nearbySegments, ...extendedSegments ] ) ].map( segment => {
				const start = screenPoint( segment.start ); const end = screenPoint( segment.end );
				if ( ! start || ! end ) return null;
				const dx = Math.max( Math.min( start.x, end.x ) - cursor.x, cursor.x - Math.max( start.x, end.x ), 0 );
				const dy = Math.max( Math.min( start.y, end.y ) - cursor.y, cursor.y - Math.max( start.y, end.y ), 0 );
				return dx <= snapSearchRadius + 4 && dy <= snapSearchRadius + 4 ? { segment, start, end } : null;
			} ).filter( Boolean );
			for ( let first = 0; first < nearby.length; first ++ ) for ( let second = first + 1; second < nearby.length; second ++ ) {
				const a = nearby[ first ]; const b = nearby[ second ];
				const rx = a.end.x - a.start.x; const ry = a.end.y - a.start.y; const sx = b.end.x - b.start.x; const sy = b.end.y - b.start.y;
				const denominator = rx * sy - ry * sx;
				if ( Math.abs( denominator ) < 1e-6 ) continue;
				const qx = b.start.x - a.start.x; const qy = b.start.y - a.start.y;
				const t = ( qx * sy - qy * sx ) / denominator; const u = ( qx * ry - qy * rx ) / denominator;
				const ta = drawingSegmentWorldFraction( t, a.segment.start, a.segment.end, camera );
				const tb = drawingSegmentWorldFraction( u, b.segment.start, b.segment.end, camera );
				const pa = a.segment.start.clone().lerp( a.segment.end, ta ), pb = b.segment.start.clone().lerp( b.segment.end, tb );
				const tolerance = Math.max( 1e-7, 1e-12 * Math.max( a.segment.start.distanceTo( a.segment.end ), b.segment.start.distanceTo( b.segment.end ) ) );
				const actual = t >= 0 && t <= 1 && u >= 0 && u <= 1 && pa.distanceTo( pb ) <= tolerance;
				if ( ( actual && enabled( 'intersection' ) ) || ( ! actual && enabled( 'apparentIntersection' ) ) ) {
					consider( pa, actual ? 'intersection' : 'apparentIntersection' );
				}
			}
		}
		const nearbyCircles = queryObjectSnapIndex( objectSnapCircleIndex, objectSnapOverlayCircleIndex, cursor, view, aperture ).map( entry => entry.circle || entry ).filter( circle => ! isExcludedSnapSource( circle.sourceObject ) );
		const withinArc = (circle,p) => !circle.axisX || pointOnNativeCircularSnap(circle,p);
		if(enabled('intersection')) {
			for(const circle of nearbyCircles)for(const segment of nearbySegments)for(const p of segmentCircleIntersections(segment.start,segment.end,circle.center,circle.radiusX)){const v=new THREE.Vector3(p.x,p.y,p.z);if(Math.abs(p.y-circle.center.y)<1e-7&&withinArc(circle,v))consider(v,'intersection',undefined,circle.sourceObject);}
			for(let i=0;i<nearbyCircles.length;i++)for(let j=i+1;j<nearbyCircles.length;j++){const a=nearbyCircles[i],b=nearbyCircles[j];if(Math.abs(a.center.y-b.center.y)>1e-7)continue;for(const p of circleIntersections(a,b)){const v=new THREE.Vector3(p.x,p.y,p.z);if(withinArc(a,v)&&withinArc(b,v))consider(v,'intersection');}}
		}
		for ( const circle of nearbyCircles ) {
			if ( enabled( 'division' ) ) {
				for ( const candidate of adaptiveCircleDivisionCandidates( circle, view, cursor, aperture + 2 ) ) {
					const projected = screenPoint( candidate.point );
					if ( projected && Math.hypot( cursor.x - projected.x, cursor.y - projected.y ) <= aperture ) consider( candidate.point, candidate.type, candidate.id, candidate.sourceObject );
				}
			}
			const radial = from => {const delta=from.clone().sub(circle.center),length=Math.hypot(delta.x,delta.z);return length>1e-12?circle.center.clone().addScaledVector(new THREE.Vector3(delta.x,0,delta.z),circle.radiusX/length):null;};
			const near=radial(cursorWorldPoint);
			if(near && enabled('nearest') && (!circle.axisX || pointOnNativeCircularSnap(circle,near)))consider(near,'nearest');
			if(anchor && enabled('perpendicular')) {const foot=radial(anchor);if(foot)for(const p of [foot,circle.center.clone().multiplyScalar(2).sub(foot)])if(!circle.axisX||pointOnNativeCircularSnap(circle,p))consider(p,'perpendicular');}
		}
		if ( enabled( 'tangent' ) && anchor ) for ( const circle of nearbyCircles ) {
			const dx = anchor.x - circle.center.x; const dz = anchor.z - circle.center.z; const distance = Math.hypot( dx, dz );
			if ( distance <= circle.radiusX || circle.radiusX !== circle.radiusZ ) continue;
			const direction = Math.atan2( dz, dx ); const offset = Math.acos( circle.radiusX / distance );
			for ( const angle of [ direction + offset, direction - offset ] ) { const p=new THREE.Vector3( circle.center.x + Math.cos( angle ) * circle.radiusX, circle.center.y, circle.center.z + Math.sin( angle ) * circle.radiusX );if(!circle.axisX||pointOnNativeCircularSnap(circle,p))consider(p,'tangent'); }
		}
		if ( ! nearest && editor.objectSnapTrackingEnabled && snapTrackingPoint ) {
			for ( const p of getTrackingSnapPoints( snapTrackingPoint, cursorWorldPoint ) ) consider( new THREE.Vector3( p.x, p.y, p.z ), 'tracking' );
		}
		snapCycleCandidates.sort( ( a, b ) => a.id.localeCompare( b.id ) );
		if ( snapCycleCandidates.length && snapCycleIndex ) {
			nearestCandidate = snapCycleCandidates[ snapCycleIndex % snapCycleCandidates.length ]; nearest = nearestCandidate.point;
		}
		if ( nearest ) {
			if ( nearestCandidate.type !== 'tracking' && editor.objectSnapTrackingEnabled ) snapTrackingPoint = nearest.clone();
			const projected = screenPoint( nearest );
			if ( nearestCandidate.type === 'tracking' && snapTrackingPoint ) {
				const from = screenPoint( snapTrackingPoint );
				if ( from ) { const dx = projected.x - from.x, dy = projected.y - from.y;
					snapTrackingGuide.style.display = 'block'; snapTrackingGuide.style.left = `${ from.x - rect.left }px`; snapTrackingGuide.style.top = `${ from.y - rect.top }px`;
					snapTrackingGuide.style.width = `${ Math.hypot( dx, dy ) }px`; snapTrackingGuide.style.transform = `rotate(${ Math.atan2( dy, dx ) }rad)`;
				}
			}
			objectSnapMarker.style.left = `${ projected.x - rect.left }px`;
			objectSnapMarker.style.top = `${ projected.y - rect.top }px`;
			objectSnapMarker.style.display = 'block';
			const type = nearestCandidate.type;
			objectSnapMarker.dataset.snapType = type;
			objectSnapMarker.dataset.candidateId = nearestCandidate.id;
			objectSnapMarker.title = snapName( type );
			objectSnapMarker.setAttribute( 'aria-label', tr( 'runtime.snapNamed', '{{name}} snap', { name: snapName( type ) } ) );
			objectSnapMarker.style.borderRadius = type === 'center' ? '50%' : '0';
			objectSnapMarker.style.clipPath = type === 'midpoint' ? 'polygon(50% 0,100% 100%,0 100%)' : 'none';
			objectSnapMarker.style.transform = 'translate(-50%,-50%)';
			objectSnapMarker.style.border = '0'; objectSnapMarker.style.background = 'transparent'; objectSnapMarker.style.width = '14px'; objectSnapMarker.style.height = '14px'; objectSnapMarker.style.clipPath = 'none';
			objectSnapMarker.innerHTML = `<svg viewBox="0 0 14 14" width="14" height="14" fill="none" stroke="#34d399" stroke-width="1.5" stroke-linejoin="round">${ SNAP_GLYPHS[ type ] || SNAP_GLYPHS.default }</svg>`;
			const label = document.createElement( 'span' );
			label.textContent = SNAP_LABELS[ type ] || type;
			label.style.cssText = 'position:absolute;left:15px;top:7px;padding:1px 4px;border-radius:2px;background:#17212a;color:#34d399;white-space:nowrap;font:10px/14px Arial,sans-serif;box-shadow:0 1px 3px #0008';
			objectSnapMarker.appendChild( label );
			objectSnapMarker.title = tr( 'runtime.snapNamed', '{{name}} snap', { name: snapName( type ) } );
			objectSnapMarker.setAttribute( 'aria-label', objectSnapMarker.title );
		} else {
			objectSnapMarker.style.display = 'none';
		}
		if ( hoveredTargetSourceId ) renderPassiveSnapPreview( hoveredTargetSourceId, view, rect, cursor, nearestCandidate?.id );
		else clearPassiveSnapPreview();
        editor.lastSnapQueryMs=performance.now()-queryStarted;
		return nearest;
	}

	function getDrawingPointFromScreen( clientX, clientY ) {
		return getDrawingPoint( { clientX, clientY } );
	}

	function getRawDrawingPointFromScreen( clientX, clientY ) {
		return getDrawingPoint( { clientX, clientY }, true );
	}

	function removeEditHandles( object ) {
		for ( let index = editHandles.length - 1; index >= 0; index -- ) {
			if ( editHandles[ index ].userData.editObject === object ) {
				const handle = editHandles.splice( index, 1 )[ 0 ];
				editHandleGroup.remove( handle );
				handle.material?.map?.dispose();
				handle.geometry?.dispose();
				if ( Array.isArray( handle.material ) ) handle.material.forEach( material => material.dispose() );
				else handle.material?.dispose();
			}
		}
	}

	function syncEditHandles() {
		for ( const handle of editHandles ) {
			const object = handle.userData.editObject;
			const editData = object.userData.editData;
			if ( ! editData ) continue;
			let point = editData.points[ handle.userData.editIndex ];
			if ( handle.userData.isMidpoint ) {
				const nextIndex = ( handle.userData.segmentIndex + 1 ) % editData.points.length;
				point = editData.type === 'spline'
					? getSplineMidpoint( editData.points, handle.userData.segmentIndex )
					: editData.points[ handle.userData.segmentIndex ].clone().lerp( editData.points[ nextIndex ], 0.5 );
			}
			if ( point ) handle.position.copy( object.localToWorld( point.clone() ) );
			handle.updateMatrixWorld( true );
			handle.userData.updateScreenScale?.call( handle, editor.viewportCamera );
		}
		syncTextEditButton();
	}

	function syncMeasureLabels( object ) {
		const editData = object?.userData.editData;
		if ( ! editData?.measureLabels ) return;
		while ( editData.measureLabels.length > editData.points.length - 1 ) {
			const removed = editData.measureLabels.pop();
			object.remove( removed.label );
			removed.label.material.map?.dispose();
			removed.label.material.dispose();
		}
		while ( editData.measureLabels.length < editData.points.length - 1 ) {
			const index = editData.measureLabels.length;
			const label = createMeasureLabel();
			object.add( label );
			editData.measureLabels.push( { label, index } );
		}
		const worldPoints = editData.points.map( point => object.localToWorld( point.clone() ) );
		const segmentLengths = getMeasureSegmentLengths( worldPoints );
		for ( const entry of editData.measureLabels ) {
			const start = editData.points[ entry.index ];
			const finish = editData.points[ entry.index + 1 ];
			if ( ! start || ! finish ) continue;
			// Store anchors in the measured object's local space so its label follows
			// the line when the object is translated, rotated, or scaled.
			entry.label.userData.measureSegment = { start: start.clone(), finish: finish.clone() };
			entry.label.userData.measureGapPixels = 12;
			entry.label.position.copy( object.worldToLocal( getMeasureLabelPosition( worldPoints[ entry.index ], worldPoints[ entry.index + 1 ], editor.viewportCamera || camera, 12 ) ) );
			entry.label.material.rotation = getMeasureTextRotation( worldPoints[ entry.index ], worldPoints[ entry.index + 1 ] );
			setMeasureLabelText( entry.label, `${ segmentLengths[ entry.index ].toFixed( 2 ) } m` );
		}
	}

	function syncMeasureLabelsInObject( root ) {
		root?.traverse( object => syncMeasureLabels( object ) );
	}

	function setEditHandlesVisible( object, visible ) {
		for ( const handle of editHandles ) {
			const keepTextResizeHandles = activeTransformMode === 'scale' && isEditableTextDrawingObject( object );
			// Text resize/move uses the eight screen-space grips. Rendering the
			// world-space sprites as well made each corner look like two squares.
			handle.visible = !isTextDrawingObject(object) && drawingEditMode && visible && ( ! activeTransformMode || keepTextResizeHandles ) && handle.userData.editObject === object;
		}
	}

	function getWorldUnitsPerPixel( activeCamera, worldPosition ) {
		const viewportHeight = Math.max( container.dom.offsetHeight, 1 );
		const depth = activeCamera.isOrthographicCamera ? 1 : activeCamera.worldToLocal( worldPosition.clone() ).z;
		return getZoomAdjustedWorldUnitsPerPixel( activeCamera, viewportHeight, depth );
	}

	function getTextFontSizePixels( textSize, worldPosition ) {
		const unitsPerPixel = getWorldUnitsPerPixel( camera, worldPosition || new THREE.Vector3() );
		return Math.max( 1, ( Number( textSize ) || 2 ) / Math.max( unitsPerPixel, 0.000001 ) );
	}

	function getTextFontCss( family, weight, style, size ) {
		return `${ style || 'normal' } ${ weight || 'normal' } ${ Math.max( 1, size ) }px ${ getDrawingFontCss( family ) }`;

	}

	function createEditHandle( object, point, index, midpoint = false, segmentIndex = -1 ) {
		const canvas = document.createElement('canvas'); canvas.width = canvas.height = 24;
		const context = canvas.getContext('2d'); context.strokeStyle = '#ffffff'; context.lineWidth = 2.4;
		if(midpoint){context.beginPath();context.moveTo(12,3);context.lineTo(22,21);context.lineTo(2,21);context.closePath();context.stroke();}
		else context.strokeRect(4,4,16,16);
		const texture = new THREE.CanvasTexture(canvas); texture.generateMipmaps=false; texture.minFilter=THREE.LinearFilter;
		const handle = new THREE.Sprite(new THREE.SpriteMaterial({map:texture,color:0xbfe9ff,depthTest:false,depthWrite:false,transparent:true}));

		// Edit handles live in the world-space helper group, while text box
		// corners are stored in the selected object's local coordinates.
		handle.position.copy( object.localToWorld( point.clone() ) );
		handle.renderOrder = 1000;
		handle.userData.editObject = object;
		handle.userData.editIndex = index;
		handle.userData.isMidpoint = midpoint;
		handle.userData.segmentIndex = segmentIndex;
		handle.visible = editor.selected === object;
		handle.userData.updateScreenScale = function ( activeCamera ) {
			if ( ! activeCamera ) return;
			const worldPosition = new THREE.Vector3();
			const parentScale = new THREE.Vector3( 1, 1, 1 );
			this.getWorldPosition( worldPosition );
			if ( this.parent ) this.parent.getWorldScale( parentScale );
			const unitsPerPixel = getWorldUnitsPerPixel( activeCamera, worldPosition );
			const diameter = unitsPerPixel * 12;
			this.scale.set( diameter / parentScale.x, diameter / parentScale.y, diameter / parentScale.z );
		};
		handle.onBeforeRender = function ( renderer, scene, activeCamera ) { this.userData.updateScreenScale.call( this, activeCamera ); };
		editHandleGroup.add( handle );
		handle.updateMatrixWorld( true );
		handle.userData.updateScreenScale.call( handle, editor.viewportCamera );
		editHandles.push( handle );
	}

	function rebuildEditHandles( object ) {
		const editData = object.userData.editData;
		if ( ! editData ) return;
		removeEditHandles( object );
		for ( let index = 0; index < editData.points.length; index ++ ) {
			createEditHandle( object, editData.points[ index ], index );
		}
		// A two-point Line only has editable endpoints. Midpoint handles are for
		// adding a vertex to multi-segment polylines/polygons and splines.
		if ( [ 'points', 'spline', 'pencil' ].includes( editData.type ) && editData.points.length > 2 ) {
			const segmentCount = editData.closed ? editData.points.length : editData.points.length - 1;
			for ( let index = 0; index < segmentCount; index ++ ) {
				const nextIndex = ( index + 1 ) % editData.points.length;
				const midpoint = editData.type === 'spline'
					? getSplineMidpoint( editData.points, index )
					: editData.points[ index ].clone().lerp( editData.points[ nextIndex ], 0.5 );
				createEditHandle( object, midpoint, -1, true, index );
			}
		}
	}

	function ensureEditHandles( object ) {
		if ( ! object ) return;
		if ( isTextDrawingObject( object ) ) {
			if ( ! isEditableTextDrawingObject( object ) ) return;
			if ( ! getTextEditBoundsPoints( object ) ) return;
		} else if ( ! object.userData?.editData?.points?.length ) {
			return;
		}
		if ( ! editHandles.some( handle => handle.userData.editObject === object ) ) rebuildEditHandles( object );
	}

	function updateEditableObject( object ) {
		const editData = object.userData.editData;
		if ( ! editData ) return;
		if ( editData.type === 'sprite' ) {
			object.position.copy( editData.points[ 0 ] );
		} else if ( editData.type === 'textBox' ) {
			const [ start, end ] = editData.points;
			const line = object.children.find( child => child.userData?.textBoxFrame ) || (!object.userData.nativeTextSourceHandle && object.children.find( child => child.isLine && ! child.userData?.markupTextOutline ));
			if ( line ) {
				line.geometry.dispose();
				line.geometry = new THREE.BufferGeometry().setFromPoints( getEditedGeometryPoints( 'textBox', editData.points ) );
			}
		} else if ( object.userData.drawType === 'area' ) {
			const measurement = measurePolygonArea( editData.points );
			const centroid = getPolygonCentroid( editData.points );
			const outline = object.children.find( child => child.name === 'Area boundary' );
			const label = object.children.find( child => child.name === 'Area value' );
			if ( measurement && centroid ) {
				object.userData.area = measurement.area;
				object.userData.perimeter = measurement.perimeter;
				object.userData.centroid = centroid;
				if ( outline ) {
					outline.geometry.dispose();
					outline.geometry = new THREE.BufferGeometry().setFromPoints( getEditedGeometryPoints( 'points', editData.points, true ) );
				}
				if ( label ) {
					const text = `${ measurement.area.toLocaleString( undefined, { maximumFractionDigits: 2 } ) } m²`;
					setMeasureLabelText( label, text );
					label.userData.text = text;
					label.position.set( centroid.x, 0, centroid.z );
				}
			}
		} else if ( object.geometry ) {
			object.geometry.dispose();
			object.geometry = new THREE.BufferGeometry().setFromPoints(
				getEditedGeometryPoints( editData.type, editData.points, editData.closed )
			);
		}
		syncEditHandles();
		syncMeasureLabels( object );
		if ( editData.type === 'textBox' && selectedObjects.includes( object ) ) flushSelectionCenter();
		// Keep the existing selection outline in sync without tearing down and
		// recreating its bounding box on every pointer move.
		if ( selectedObjects.includes( object ) || editor.selected === object ) updateSelectionHighlightGeometry( object );
		render();
	}

	function addEditHandles( object, points, type, closed = false ) {
		object.userData.editData = { ...object.userData.editData, points, type };
		object.userData.editData.closed = closed;
		rebuildEditHandles( object );
	}

	function getEditHandle( event ) {
		if ( ! drawingEditMode ) return null;
		const rect = container.dom.getBoundingClientRect();
		const pointer = new THREE.Vector2(
			( ( event.clientX - rect.left ) / rect.width ) * 2 - 1,
			- ( ( event.clientY - rect.top ) / rect.height ) * 2 + 1
		);
		const raycaster = new THREE.Raycaster();
		raycaster.setFromCamera( pointer, camera );
		const intersections = raycaster.intersectObjects( editHandles.filter( handle => handle.visible && handle.userData.editObject?.parent ), false );
		return intersections.length > 0 ? intersections[ 0 ].object : null;
	}

	function moveEditHandle( event ) {
		if ( ! activeEdit ) return;
		const point = getDrawingPoint( event );
		if ( ! point ) return;
		activeEdit.object.worldToLocal( point );
		activeEdit.object.userData.editData.activeIndex = activeEdit.index;
		if (activeEdit.textBoxResize) {
			const data=activeEdit.object.userData.editData,bounds=activeEdit.resizeBounds,index=activeEdit.index;
			const {minX,maxX,minZ,maxZ}=resizeTextBoxBounds(bounds,index,point);
			data.points=[new THREE.Vector3(minX,0,minZ),new THREE.Vector3(maxX,0,maxZ)];
		} else if ( activeEdit.textWidth ) {
			const points = activeEdit.object.userData.editData.points;
			const layout = activeEdit.layout;
			const width = Math.max( 0.001, point.clone().sub( layout.origin ).dot( layout.xAxis ) );
			const end = layout.origin.clone().addScaledVector( layout.xAxis, width ).addScaledVector( layout.downAxis, layout.height );
			points[ 0 ].set( Math.min( layout.origin.x, end.x ), 0, Math.min( layout.origin.z, end.z ) );
			points[ 1 ].set( Math.max( layout.origin.x, end.x ), 0, Math.max( layout.origin.z, end.z ) );
		} else activeEdit.object.userData.editData.points[ activeEdit.index ].copy( point );
		updateEditableObject( activeEdit.object );
		if ( activeEdit.object.userData.editData.type === 'textBox' && isTextDrawingObject( activeEdit.object ) ) {
			scheduleLiveTextReflow( activeEdit.object );
		}
	}

	function reflowEditedText( object, finalize = false ) {
		rebuildMarkupText( object, {
			color: object.userData.textColor,
			opacity: object.userData.textOpacity,
			textSize: object.userData.textSize,
			fontWeight: object.userData.fontWeight,
			fontStyle: object.userData.fontStyle,
			fontUnderline: object.userData.fontUnderline,
			textAlign: object.userData.textAlign
		} );
		setTextBoxFrameVisibility( object, drawingEditMode || editor.textBoundsEditMode );
		setEditHandlesVisible( object, true );
		// Replacing glyph geometries also invalidates their detached selection
		// overlays. Rebuild those overlays on live reflow so old glyph contours
		// cannot remain visible beside the wrapped text.
		updateSelectionHighlight( selectedObjects );
		if ( finalize ) {
			signals.objectChanged.dispatch( object );
			signals.sceneGraphChanged.dispatch();
		}
		render();
	}

	function applyVectorTextFrame(object, refresh = true) {
		const data=object.userData,type=String(data.entityType || data.dwgEntityType).toUpperCase(),result=renderTextFrame(object);
		object.clear();for(const child of result.visual.children.slice())object.add(child);
		data.editData={...data.editData,points:result.points};data.dxfTextLines=result.lines;data.richText=result.doc;
		data.textFrameLineCount=result.lineCount;data.nativeTextFrame=true;
		data.nativeTextWidth=Math.abs(result.points[1].x-result.points[0].x);
		data.nativeTextPropertyEdits={...data.nativeTextPropertyEdits,width:data.nativeTextWidth,attachment:result.attachment};
		if(data.nativeTextBaseMatrix){
			const anchor=textFrameAnchor(result.points,result.attachment);
			data.nativeTextPropertyEdits.frameAnchor=new THREE.Vector3(anchor.x,anchor.y,anchor.z).applyMatrix4(new THREE.Matrix4().fromArray(data.nativeTextBaseMatrix)).toArray();
		}
		if(['TEXT','ACDBTEXT'].includes(type) || data.nativeTextWrapping){
			data.nativeTextWrapping=true;data.nativeTextOriginalEntityType='TEXT';data.entityType='MTEXT';data.dwgEntityType='AcDbMText';
			delete data.nativeTextPropertyEdits.justify;
			const properties=(data.nativeTextProperties?.properties || []).filter(p=>!['justify','attachment','width'].includes(p.nativeKey));
			properties.push({label:tr('runtime.justify','Justify'),value:['Top','Middle','Bottom'][Math.floor((result.attachment-1)/3)]+' '+['left','center','right'][(result.attachment-1)%3],nativeKey:'attachment',nativeValue:result.attachment,editor:'select',supported:true,editable:true,readOnly:false,options:Array.from({length:9},(_,i)=>({value:i+1,label:['Top','Middle','Bottom'][Math.floor(i/3)]+' '+['left','center','right'][i%3]}))});
			properties.push({label:tr('runtime.definedWidth','Defined width'),value:data.nativeTextPropertyEdits.width,nativeKey:'width',nativeValue:data.nativeTextPropertyEdits.width,editor:'number',supported:true,editable:true,readOnly:false});
			data.nativeTextProperties={entityType:'MTEXT',properties};
		}
		if(refresh){flushSelectionCenter();updateSelectionHighlight(selectedObjects);render();}
	}
	// Connect native packet editing to the same transactional text path used by
	// resize. Preserve source glyphs until the first actual edit is committed.
	const applyPacketTextProperty=async (object,key,value)=>{
		const native=await editor.resolveImportedText?.(object);
		const target=object.userData.nativeTextSourceHandle?object:await editor.prepareNativeTextPropertyEditor(object,native);
		if(!target)return false;
		try{return await editor.applyWrappedTextProperty(target,key,value);}
		catch(error){editor.cancelNativeTextPropertyPreview(target);throw error;}
	};
	editor.applyImportedTextContents=(object,value)=>applyPacketTextProperty(object,'contents',value);
	editor.applyImportedTextProperty=applyPacketTextProperty;
	editor.applyWrappedTextProperty=async (object,key,value)=>{
		const before=object.userData,beforeVisual=new THREE.Group();for(const child of object.children)beforeVisual.add(child.clone(true));
		// Build the next state off-scene; the current frame remains visible until commit.
		const draft=new THREE.Group();
		draft.userData={...before,nativeTextPropertyEdits:{...before.nativeTextPropertyEdits,[key]:value},editData:{...before.editData,points:before.editData.points.map(p=>p.clone())}};
		if(key==='contents'){draft.userData.text=String(value);draft.userData.richText=replaceRichTextValue(before.richText || normalizeRichText({text:before.text},before),String(value));}
		if(key==='styleName'){draft.userData.fontFamily=String(value);draft.userData.richText={...before.richText,paragraphs:before.richText.paragraphs.map(p=>({...p,runs:p.runs.map(r=>({...r,fontFamily:String(value)}))}))};}
		if(key==='lineSpacingDistance'){delete draft.userData.nativeTextPropertyEdits.lineSpacingDistance;draft.userData.nativeTextPropertyEdits.lineSpacingFactor=Number(value)/((Number(before.textSize)||1)*5/3);}
		if(key==='lineSpacingFactor')delete draft.userData.nativeTextPropertyEdits.lineSpacingDistance;
		if(key==='textHeight')draft.userData.textSize=Number(value);
		if(key==='width'){const points=draft.userData.editData.points;points[0].x=points[1].x-Math.max(.001,Number(value));}
		await prepareTextFrameRenderer(draft);applyVectorTextFrame(draft,false);
		if(object.userData!==before || !object.parent)return false;
		executeNativeTextCommand(object,new SetDrawingTextCommand(editor,object,before,draft.userData,draft,beforeVisual));return true;
	};


	editor.prepareAuthoredTextProperties=prepareAuthoredTextProperties;
	editor.applyAuthoredTextProperty=async (object,key,value)=>{
		const before=object.userData,draft=new THREE.Group();
		draft.userData={...before,editData:{...before.editData,points:before.editData.points.map(p=>p.clone())},richText:normalizeRichText(before.richText,before),nativeTextPropertyEdits:{...before.nativeTextPropertyEdits,attachment:authoredTextAttachment(before)}};
		const data=draft.userData,oldCap=before.authoredTextCapScale || 1;
		if(key==='styleName')data.fontFamily=String(value);
		await prepareAuthoredTextProperties(draft);
		const cap=data.authoredTextCapScale;
		if(key==='contents'){
			data.text=String(value);data.richText=replaceRichTextValue(data.richText,String(value));
		}
		if(key==='styleName' || key==='textHeight'){
			data.textSize=key==='textHeight'?Number(value)/cap:before.textSize*oldCap/cap;
			data.richText={...data.richText,paragraphs:data.richText.paragraphs.map(p=>({...p,runs:p.runs.map(r=>({...r,fontFamily:data.fontFamily,textSize:data.textSize}))}))};
		}
		if(key==='attachment')data.nativeTextPropertyEdits.attachment=Number(value);
		data.textAlign=['left','center','right'][(data.nativeTextPropertyEdits.attachment-1)%3];
		if(key==='width'){
			const anchor=textFrameAnchor(data.editData.points,data.nativeTextPropertyEdits.attachment),h=((data.nativeTextPropertyEdits.attachment-1)%3)/2,width=Math.max(.001,Number(value));
			data.editData.points[0].x=anchor.x-(1-h)*width;data.editData.points[1].x=anchor.x+h*width;
		}
		const factor=Number(before.nativeTextPropertyEdits?.lineSpacingFactor) || (before.richText?.paragraphs[0]?.lineSpacing || 1.25)*3/(5*oldCap);
		const spacing=key==='lineSpacingFactor'?Number(value)*5/3*cap:key==='lineSpacingDistance'?Number(value)/data.textSize:factor*5/3*cap;
		data.nativeTextPropertyEdits.textHeight=data.textSize;
		data.nativeTextPropertyEdits.lineSpacingFactor=spacing*3/(5*cap);
		data.richText={...data.richText,paragraphs:data.richText.paragraphs.map(p=>({...p,align:data.textAlign,...(['lineSpacingFactor','lineSpacingDistance'].includes(key)?{lineSpacing:spacing}:{} )}))};
		await prepareTextFrameRenderer(draft);applyVectorTextFrame(draft,false);
		if(object.userData!==before || !object.parent)return false;
		executeNativeTextCommand(object,new SetDrawingTextCommand(editor,object,before,draft.userData,draft));return true;
	};

	function scheduleLiveTextReflow( object ) {
		if ( liveTextReflowTimer !== null ) return;
		const elapsed = performance.now() - lastLiveTextReflowAt;
		const delay = Math.max( 0, 32 - elapsed );
		liveTextReflowTimer = setTimeout( () => {
			liveTextReflowTimer = null;
			if ( ! activeEdit || activeEdit.object !== object ) return;
			lastLiveTextReflowAt = performance.now();
			if(activeEdit.textBoxResize && hasTextFrameRenderer(object)){applyVectorTextFrame(object);return;}
			if ( object.userData.nativeTextSourceHandle ) {
				const type=String(object.userData.entityType || object.userData.dwgEntityType).toUpperCase();
				if(['TEXT','ACDBTEXT'].includes(type))return;
				const layout = textBoxLayout( object );
				if ( ! layout || typeof editor.previewNativeTextProperty !== 'function' ) {
					transformPrompt( 'Native text preview is unavailable while resizing this text box.' );
					return;
				}
				const edit = activeEdit;
				editor.previewNativeTextProperty( object, 'width', layout.width, object.userData.editData.points )
					.then( visual => {
						if ( ! visual || activeEdit !== edit || edit.object !== object ) return;
						if(visual.userData.textFramePoints)object.userData.editData.points=visual.userData.textFramePoints.map(p=>p.clone());
						// Original glyph buffers also belong to the Undo snapshot.
						object.clear();
						for ( const child of visual.children.slice() ) { visual.remove( child ); object.add( child ); }
						updateSelectionHighlight( selectedObjects );
						render();
					} )
					.catch( error => { if ( activeEdit === edit ) transformPrompt( error.message || String( error ) ); } );
			} else reflowEditedText( object );
		}, delay );
	}

	function cancelTextWidthHandle( event ) {
		if ( ! activeEdit?.textWidth || event?.type === 'keydown' && event.key !== 'Escape' ) return;
		event?.preventDefault?.(); event?.stopImmediatePropagation?.();
		const object = activeEdit.object, before = activeEdit.before, visual=activeEdit.beforeVisual;
		activeEdit = null;
		if ( liveTextReflowTimer !== null ) clearTimeout( liveTextReflowTimer );
		liveTextReflowTimer = null;
		editor.cancelPendingNativeTextPreview?.( object );
		document.removeEventListener( 'mousedown', finishTextResizeClick, true );
		document.removeEventListener( 'mousemove', moveEditHandle );
		document.removeEventListener( 'mouseup', endEditHandle );
		document.removeEventListener( 'keydown', cancelTextWidthHandle, true );
		window.removeEventListener( 'blur', cancelTextWidthHandle );
		controls.enabled = true;
		object.userData = before;
		if(visual){object.clear();for(const child of visual.children)object.add(child.clone(true));updateSelectionHighlight(selectedObjects);render();}
		else if ( object.odaNativeTextPropertiesPreview ) editor.cancelNativeTextPropertyPreview( object );
		else reflowEditedText( object );
	}

	editor.cancelTextBoundsResize = () => { if(!activeEdit?.textBoxResize)return false;cancelTextWidthHandle();return true; };
	function endEditHandle(event) {
		if ( event?.type === 'mouseup' && activeEdit?.textBoxResizeClick ) return;
		const editedObject = activeEdit?.object;
		const edit = activeEdit;
		activeEdit = null;
		if ( liveTextReflowTimer !== null ) clearTimeout( liveTextReflowTimer );
		liveTextReflowTimer = null;
		if ( editedObject?.userData?.nativeTextSourceHandle ) editor.cancelPendingNativeTextPreview?.( editedObject );
		controls.enabled = true;
		document.removeEventListener( 'mousedown', finishTextResizeClick, true );
		document.removeEventListener( 'mousemove', moveEditHandle );
		document.removeEventListener( 'mouseup', endEditHandle );
		document.removeEventListener( 'keydown', cancelTextWidthHandle, true );
		window.removeEventListener( 'blur', cancelTextWidthHandle );
		if ( editedObject?.userData?.editData?.type === 'textBox' && isTextDrawingObject( editedObject ) ) {
			// Keep the font size fixed, wrap during drag, then commit the final
			// contours and refresh the orange selection outline on release.
			if ( edit.textWidth ) {
				if(edit.textBoxResize && hasTextFrameRenderer(editedObject))applyVectorTextFrame(editedObject);
				const afterVisual=new THREE.Group();for(const child of editedObject.children)afterVisual.add(child.clone(true));
				const after = { ...editedObject.userData, editData: { ...editedObject.userData.editData, points: editedObject.userData.editData.points.map( point => point.clone() ) } };
				if(after.editData.points.every((point,index)=>point.distanceToSquared(edit.before.editData.points[index])<1e-16)){
					editedObject.userData=edit.before;
					if(edit.beforeVisual){editedObject.clear();for(const child of edit.beforeVisual.children)editedObject.add(child.clone(true));}render();return;
				}
				// Commit exactly the contours displayed during drag. Undo receives its
				// explicit snapshot without ever putting the old frame back on screen.
				const command=new SetDrawingTextCommand(editor,editedObject,edit.before,after,afterVisual,edit.beforeVisual);
				if(after.nativeTextSourceHandle)executeNativeTextCommand(editedObject,command);
				else editor.execute(command);
			} else reflowEditedText( editedObject, true );
		}
	}

	function finishTextResizeClick(event) {
		if ( event.button !== 0 || ! activeEdit?.textBoxResizeClick ) return;
		event.preventDefault(); event.stopImmediatePropagation();
		moveEditHandle(event); endEditHandle();
		transformPrompt('Text box resized · click another grip to resize again · Esc exits');
	}

	async function startTextBoundsResize(event,index,object=editor.selected,initialEvent=event){
		if(!editor.textBoundsEditMode || !object)return;
		if(!object.userData.editData?.points){
			let latestEvent=event;
			const trackMove=moveEvent=>{latestEvent=moveEvent;};
			document.addEventListener('mousemove',trackMove);
			try{object=await editor.prepareTextBoundsResize();}catch(error){transformPrompt(error.message);return;}
			finally{document.removeEventListener('mousemove',trackMove);}
			if(!object || object!==editor.selected || !editor.textBoundsEditMode)return;
			event=latestEvent;
		}

		if(!hasTextFrameRenderer(object))await prepareTextFrameRenderer(object);
		editor.cancelCadTransform();
		const [a,b]=object.userData.editData.points;
		startEditHandle(initialEvent,{userData:{editObject:object,editIndex:index,textWidth:true}});
		activeEdit.textBoxResize=true; activeEdit.textBoxResizeClick=true;
		document.addEventListener('mousedown',finishTextResizeClick,true);
		transformPrompt('Resize: move to the new bounds, then click to finish · Esc cancels');
		activeEdit.resizeBounds={minX:Math.min(a.x,b.x),maxX:Math.max(a.x,b.x),minZ:Math.min(a.z,b.z),maxZ:Math.max(a.z,b.z)};
		activeEdit.beforeVisual=new THREE.Group();for(const child of object.children)activeEdit.beforeVisual.add(child.clone(true));
		if(event!==initialEvent)moveEditHandle(event);
	}

	function startEditHandle( event, handle ) {
		let editIndex = handle.userData.editIndex;
		if ( handle.userData.isMidpoint ) {
			const object = handle.userData.editObject;
			const editData = object.userData.editData;
			const point = handle.position.clone();
			object.worldToLocal( point );
			editIndex = handle.userData.segmentIndex + 1;
			editData.points.splice( editIndex, 0, point );
			rebuildEditHandles( object );
		}
		activeEdit = {
			object: handle.userData.editObject,
			index: editIndex,
			textWidth: handle.userData.textWidth === true,
			layout: handle.userData.textWidth ? textBoxLayout( handle.userData.editObject ) : null,
			before: { ...handle.userData.editObject.userData, editData: { ...handle.userData.editObject.userData.editData, points: handle.userData.editObject.userData.editData.points.map( point => point.clone() ) } }
		};
		lastLiveTextReflowAt = 0;
		controls.enabled = false;
		document.addEventListener( 'mousemove', moveEditHandle );
		document.addEventListener( 'mouseup', endEditHandle );
		if ( activeEdit.textWidth ) {
			document.addEventListener( 'keydown', cancelTextWidthHandle, true );
			window.addEventListener( 'blur', cancelTextWidthHandle );
		}
		event.preventDefault();
		event.stopImmediatePropagation();
	}

	function addLine( points, name, editData = { points: points.map( point => point.clone() ), type: 'points', closed: false } ) {

		if ( points.length < 2 ) return;
		const geometry = new THREE.BufferGeometry().setFromPoints( points );
		const material = new THREE.LineBasicMaterial( {
			color: drawingStyle.lineColor,
			transparent: (drawingStyle.opacity ?? 1) < 1,
			opacity: drawingStyle.opacity ?? 1,
		} );
		const line = new THREE.Line( geometry, material );
		line.name = name;
		line.userData.lineColor = drawingStyle.lineColor;
		sceneHelpers.add( line );
		if ( name === 'Line' && points.length >= 2 ) {
			const end = points[ points.length - 1 ].clone();
			const tangent = end.clone().sub( points[ points.length - 2 ] ).normalize();
			if ( tangent.lengthSq() > 0 ) lastArcContinuation = { end, tangent };
		}
		addEditHandles( line, editData.points, editData.type, editData.closed );
		pendingDrawings.push( line );
		return line;

	}

	function updatePreview( points, measurementPoints = points ) {

		if ( points.length < 2 ) return;
		previewPoints = points;
		previewPaths = null;
		previewMeasurementPoints = measurementPoints;
		if ( previewFrame !== null ) return;
		previewFrame = requestAnimationFrame( function () {
			previewFrame = null;
			if ( previewPaths ) {
				const paths = previewPaths;
				const measurementPoints = previewMeasurementPoints;
				previewPaths = null;
				previewMeasurementPoints = null;
				renderDrawingPreviewPaths( paths, measurementPoints );
				return;
			}
			if ( ! previewPoints || previewPoints.length < 2 ) return;
			const measurementPoints = previewMeasurementPoints;
			renderDrawingPreview( previewPoints, false, measurementPoints );
			previewPoints = null;
			previewMeasurementPoints = null;
		} );

	}

	function updatePreviewPaths( paths, measurementPoints = null ) {
		previewPaths = paths.filter( path => path.length >= 2 );
		previewPoints = null;
		previewMeasurementPoints = measurementPoints;
		if ( ! previewPaths.length || previewFrame !== null ) return;
		previewFrame = requestAnimationFrame( function () {
			previewFrame = null;
			const currentPaths = previewPaths;
			const currentMeasurements = previewMeasurementPoints;
			previewPaths = null;
			previewMeasurementPoints = null;
			if ( currentPaths?.length ) renderDrawingPreviewPaths( currentPaths, currentMeasurements );
		} );
	}

	function renderDrawingPreview( points, lineSegments = false, measurementPoints = points, renderImmediately = true, previewMaterial = drawingPreviewMaterial ) {
		let displayPoints = points;
		if ( ! lineSegments && drawingMode === 'arc' && points.length >= 3 ) displayPoints = getArcPoints( points.slice( 0, 3 ) ) || [];
		if ( displayPoints.length < 2 ) {
			clearPreview();
			return;
		}
		else if ( ! lineSegments && ( drawingMode === 'pencil' || drawingMode === 'spline' ) && points.length > 2 ) {
			displayPoints = new THREE.CatmullRomCurve3( points, false, 'centripetal', 0.5 ).getPoints( Math.max( 24, points.length * 12 ) );
		}
		const replacePreview = drawingPreview === null || Boolean( drawingPreview.isLineSegments ) !== lineSegments;
		if ( replacePreview ) {
			if ( drawingPreview ) {
				sceneHelpers.remove( drawingPreview );
				drawingPreview.geometry.dispose();
			}
		}
		const geometry = replacePreview ? new THREE.BufferGeometry() : drawingPreview.geometry;
		let position = geometry.getAttribute( 'position' );
		if ( ! position || position.count < displayPoints.length ) {
			let capacity = 1;
			while ( capacity < displayPoints.length ) capacity *= 2;
			position = new THREE.BufferAttribute( new Float32Array( capacity * 3 ), 3 );
			position.setUsage( THREE.DynamicDrawUsage );
			geometry.setAttribute( 'position', position );
		}
		for ( let index = 0; index < displayPoints.length; index ++ ) position.setXYZ( index, displayPoints[ index ].x, displayPoints[ index ].y, displayPoints[ index ].z );
		position.clearUpdateRanges?.();
		position.addUpdateRange?.( 0, displayPoints.length * 3 );
		position.needsUpdate = true;
		geometry.setDrawRange( 0, displayPoints.length );
		if ( replacePreview ) {
			drawingPreview = lineSegments ? new THREE.LineSegments( geometry, previewMaterial ) : new THREE.Line( geometry, previewMaterial );
			drawingPreview.name = 'Drawing preview';
			drawingPreview.frustumCulled = false;
			sceneHelpers.add( drawingPreview );
		} else {
			drawingPreview.material = previewMaterial;
		}
		if ( measurementPoints ) updatePreviewMeasurements( measurementPoints );
		if ( renderImmediately ) render();
	}

	function renderDrawingPreviewPaths( paths, measurementPoints = null ) {
		const points = [];
		for ( const path of paths ) {
			for ( let index = 1; index < path.length; index ++ ) points.push( path[ index - 1 ], path[ index ] );
		}
		if ( points.length ) renderDrawingPreview( points, true, measurementPoints );
	}

	function flushDrawingPreview( points ) {
		if ( previewFrame !== null ) cancelAnimationFrame( previewFrame );
		previewFrame = null;
		previewPoints = null;
		previewPaths = null;
		previewMeasurementPoints = null;
		if ( points.length >= 2 ) renderDrawingPreview( points );
	}

	function applyDrawingStyle( object ) {

		if ( object.isLine && object.material ) {
			object.userData.lineColor = drawingStyle.lineColor;
			object.material.color.set( drawingStyle.lineColor );
			object.material.transparent = (drawingStyle.opacity ?? 1) < 1;
			object.material.opacity = drawingStyle.opacity ?? 1;
			object.material.needsUpdate = true;
		}
		if ( object.isSprite && object.material ) {
			object.material.color.set( 0xffffff );
			object.material.transparent = true;
			object.material.opacity = drawingStyle.textOpacity / 100;
			object.material.needsUpdate = true;
		}
		for ( const child of object.children || [] ) applyDrawingStyle( child );

	}

	function clearPreview() {
		if ( previewFrame !== null ) {
			cancelAnimationFrame( previewFrame );
			previewFrame = null;
		}
		previewPoints = null;
		previewPaths = null;
		previewMeasurementPoints = null;
		livePreviewMeasurements = false;
		clearTrimSweepPreview();

		if ( drawingPreview !== null ) {
			drawingPreview.parent.remove( drawingPreview );
			drawingPreview.geometry.dispose();
			drawingPreview = null;
		}
		for ( const label of previewDistanceLabels ) {
			if ( ! label ) continue;
			sceneHelpers.remove( label );
			label.material.map.dispose();
			label.material.dispose();
		}
		previewDistanceLabels = [];
		if ( previewAreaLabel !== null ) {
			sceneHelpers.remove( previewAreaLabel );
			previewAreaLabel.material.map.dispose();
			previewAreaLabel.material.dispose();
			previewAreaLabel = null;
		}
		if ( previewAngleLabel !== null ) {
			sceneHelpers.remove( previewAngleLabel );
			previewAngleLabel.material.map.dispose();
			previewAngleLabel.material.dispose();
			previewAngleLabel = null;
		}
		if ( previewDimensionLabel !== null ) {
			sceneHelpers.remove( previewDimensionLabel );
			previewDimensionLabel.material.map.dispose();
			previewDimensionLabel.material.dispose();
			previewDimensionLabel = null;
		}
		for ( const helper of [ previewGuideLine, previewAngleArc ] ) {
			if ( helper !== null ) {
				sceneHelpers.remove( helper );
				helper.geometry.dispose();
				helper.material.dispose();
			}
		}
		previewGuideLine = null;
		previewAngleArc = null;

	}

	function addBox( start, end ) {

		const points = [
			new THREE.Vector3( start.x, 0, start.z ), new THREE.Vector3( end.x, 0, start.z ),
			new THREE.Vector3( end.x, 0, start.z ), new THREE.Vector3( end.x, 0, end.z ),
			new THREE.Vector3( end.x, 0, end.z ), new THREE.Vector3( start.x, 0, end.z ),
			new THREE.Vector3( start.x, 0, end.z ), new THREE.Vector3( start.x, 0, start.z )
		];
		return addLine( points, 'Box', { points: [ start.clone(), end.clone() ], type: 'box' } );

	}

	function addCircle( start, end, name = 'Circle' ) {

		const radius = Math.hypot( end.x - start.x, end.z - start.z );
		const points = [];
		for ( let index = 0; index <= 64; index ++ ) {
			const angle = ( index / 64 ) * Math.PI * 2;
			points.push( new THREE.Vector3( start.x + Math.cos( angle ) * radius, 0, start.z + Math.sin( angle ) * radius ) );
		}
		const circle = addLine( points, name, { points: [ start.clone(), end.clone() ], type: 'circle' } );
		return circle;

	}

	function addApartmentSymbol( type, start, end, placement = null ) {
		const segments = getApartmentSymbolSegments( type, start, end, placement );
		if ( ! segments.length ) return;
		const labels = {
			wall: 'Wall', window: 'Window', door: 'Door', dimension: 'Dimension', bed: 'Bed',
			sofa: 'Sofa', table: 'Table', stairs: 'Stairs', toilet: 'Toilet', sink: 'Sink', bathtub: 'Bathtub'
		};
		const group = new THREE.Group();
		group.name = labels[ type ] || 'Apartment symbol';
		group.userData.drawType = 'apartment-symbol';
		group.userData.symbolType = type;
		group.userData.lineColor = drawingStyle.lineColor;
		for ( const points of segments ) {
			if ( points.length < 2 ) continue;
			const child = new THREE.Line(
				new THREE.BufferGeometry().setFromPoints( points ),
				new THREE.LineBasicMaterial( { color: drawingStyle.lineColor } )
			);
			child.name = group.name;
			child.userData.lineColor = drawingStyle.lineColor;
			group.add( child );
		}
		if ( type === 'dimension' ) {
			const dimensionLength = Math.hypot( end.x - start.x, end.z - start.z );
			const label = createMeasureLabel();
			setMeasureLabelText( label, dimensionLength.toFixed( 2 ), drawingStyle.lineColor );
			label.position.copy( getDimensionLabelPosition( start, end, placement, editor.viewportCamera || camera ) );
			label.userData.measureSegment = { start: group.worldToLocal( start.clone() ), finish: group.worldToLocal( end.clone() ) };
			label.userData.text = dimensionLength.toFixed( 2 );
			label.name = 'Dimension value';
			label.userData.drawType = 'text';
			label.userData.editData = { points: [ new THREE.Vector3() ], type: 'sprite' };
			group.add( label );
		}
		sceneHelpers.add( group );
		pendingDrawings.push( group );
		return group;
	}

	function addEllipse( start, end ) {

		const radiusX = Math.abs( end.x - start.x );
		const radiusZ = Math.abs( end.z - start.z );
		if ( radiusX < 0.001 || radiusZ < 0.001 ) return;
		const points = [];
		for ( let index = 0; index <= 64; index ++ ) {
			const angle = ( index / 64 ) * Math.PI * 2;
			points.push( new THREE.Vector3( start.x + Math.cos( angle ) * radiusX, 0, start.z + Math.sin( angle ) * radiusZ ) );
		}
		return addLine( points, 'Ellipse', { points: [ start.clone(), end.clone() ], type: 'ellipse' } );

	}

	function getSplinePoints( points ) {
		return points.length > 2
			? new THREE.CatmullRomCurve3( points, false, 'centripetal', 0.5 ).getPoints( Math.max( 24, points.length * 12 ) )
			: points;
	}

	function getSplineMidpoint( points, segmentIndex ) {
		if ( points.length < 3 ) return points[ segmentIndex ].clone().lerp( points[ segmentIndex + 1 ], 0.5 );
		const curve = new THREE.CatmullRomCurve3( points, false, 'centripetal', 0.5 );
		return curve.getPointAt( ( segmentIndex + 0.5 ) / ( points.length - 1 ) );
	}

	function getArcTolerance( points ) {
		let scale = 0;
		let coordinateScale = 0;
		for ( const point of points ) {
			coordinateScale = Math.max( coordinateScale, Math.abs( point.x ), Math.abs( point.z ) );
		}
		for ( let first = 0; first < points.length; first ++ ) {
			for ( let second = first + 1; second < points.length; second ++ ) scale = Math.max( scale, points[ first ].distanceTo( points[ second ] ) );
		}
		return Math.max( scale * 1e-10, coordinateScale * Number.EPSILON * 64, Number.MIN_VALUE );
	}

	function getArcCircle( points ) {
		if ( points.length < 3 ) return null;
		const [ first, middle, last ] = points;
		const middleX = middle.x - first.x;
		const middleZ = middle.z - first.z;
		const lastX = last.x - first.x;
		const lastZ = last.z - first.z;
		const determinant = 2 * ( middleX * lastZ - middleZ * lastX );
		const scale = Math.max( first.distanceTo( middle ), middle.distanceTo( last ), last.distanceTo( first ) );
		const coordinateScale = Math.max( Math.abs( first.x ), Math.abs( first.z ), Math.abs( middle.x ), Math.abs( middle.z ), Math.abs( last.x ), Math.abs( last.z ), scale );
		const determinantTolerance = Math.max( scale * scale * 1e-10, coordinateScale * scale * Number.EPSILON * 64 );
		if ( scale <= 0 || Math.abs( determinant ) <= determinantTolerance ) return null;
		const middleSquared = middleX * middleX + middleZ * middleZ;
		const lastSquared = lastX * lastX + lastZ * lastZ;
		const center = new THREE.Vector3(
			first.x + ( middleSquared * lastZ - lastSquared * middleZ ) / determinant,
			0,
			first.z + ( middleX * lastSquared - lastX * middleSquared ) / determinant
		);
		const radius = center.distanceTo( new THREE.Vector3( first.x, 0, first.z ) );
		return { center, radius };
	}

	function getArcPoints( points ) {
		if ( points.length < 3 ) return points;
		const circle = getArcCircle( points );
		if ( ! circle ) return null;
		const [ first, middle, last ] = points;
		const { center, radius } = circle;
		const startAngle = Math.atan2( first.z - center.z, first.x - center.x );
		const middleAngle = Math.atan2( middle.z - center.z, middle.x - center.x );
		const endAngle = Math.atan2( last.z - center.z, last.x - center.x );
		const normalize = angle => ( angle + Math.PI * 2 ) % ( Math.PI * 2 );
		const counterClockwiseSweep = normalize( endAngle - startAngle );
		const middleSweep = normalize( middleAngle - startAngle );
		const sweep = middleSweep <= counterClockwiseSweep ? counterClockwiseSweep : counterClockwiseSweep - Math.PI * 2;
		return Array.from( { length: 49 }, ( _, index ) => {
			const angle = startAngle + sweep * index / 48;
			return new THREE.Vector3( center.x + Math.cos( angle ) * radius, 0, center.z + Math.sin( angle ) * radius );
		} );
	}

	function getArcPreviewPaths( point, arcPoints ) {
		const paths = [ arcPoints ];
		const addPath = path => {
			if ( path.length >= 2 && path[ 0 ].distanceToSquared( path[ path.length - 1 ] ) > 1e-12 ) paths.push( path );
		};
		const [ first, second ] = drawingPoints;
		const end = arcPoints[ arcPoints.length - 1 ];
		if ( continuingArc && lastArcContinuation ) {
			const tangentEnd = lastArcContinuation.end.clone().add( lastArcContinuation.tangent );
			addPath( [ lastArcContinuation.end, tangentEnd ] );
			addPath( [ lastArcContinuation.end, end ] );
			return paths;
		}
		if ( ! first || ! second ) return paths;

		const method = drawingArcMethod;
		if ( method === '3p' ) {
			addPath( [ first, second ] );
			addPath( [ second, point ] );
			addPath( [ first, point ] );
			const circle = arcPoints.length >= 3
				? getArcCircle( [ arcPoints[ 0 ], arcPoints[ Math.floor( arcPoints.length / 2 ) ], end ] )
				: null;
			if ( circle ) {
				addPath( [ circle.center, first ] );
				addPath( [ circle.center, second ] );
				addPath( [ circle.center, end ] );
			}
		} else if ( [ 'sce', 'sca', 'scl' ].includes( method ) ) {
			addPath( [ second, first ] );
			addPath( [ second, end ] );
			addPath( [ first, end ] );
		} else if ( [ 'cse', 'csa', 'csl' ].includes( method ) ) {
			addPath( [ first, second ] );
			addPath( [ first, end ] );
			addPath( [ second, end ] );
		} else {
			addPath( [ first, second ] );
			addPath( [ first, point ] );
			addPath( [ second, point ] );
			const circle = arcPoints.length >= 3
				? getArcCircle( [ arcPoints[ 0 ], arcPoints[ Math.floor( arcPoints.length / 2 ) ], end ] )
				: null;
			if ( circle ) {
				addPath( [ circle.center, arcPoints[ 0 ] ] );
				addPath( [ circle.center, end ] );
			}
		}
		return paths;
	}

	function hideArcPreviewAnnotations() {
		if ( previewAngleLabel ) previewAngleLabel.visible = false;
		if ( previewGuideLine ) previewGuideLine.visible = false;
		if ( previewAngleArc ) previewAngleArc.visible = false;
	}

	function updateArcPreviewAnnotations( points ) {
		if ( points.length < 3 ) {
			hideArcPreviewAnnotations();
			return;
		}
		const first = points[ 0 ];
		const end = points[ points.length - 1 ];
		const circle = getArcCircle( [ first, points[ Math.floor( points.length / 2 ) ], end ] );
		if ( ! circle || circle.radius <= getArcTolerance( [ first, end ] ) ) {
			hideArcPreviewAnnotations();
			return;
		}

		const startAngle = Math.atan2( first.z - circle.center.z, first.x - circle.center.x );
		let sweep = getPositiveSweep( first, end, circle.center );
		const next = points[ 1 ];
		const startRadius = first.clone().sub( circle.center );
		const nextRadius = next.clone().sub( circle.center );
		if ( startRadius.x * nextRadius.z - startRadius.z * nextRadius.x < 0 ) sweep -= Math.PI * 2;

		previewGuideLine = updateDashedLine( previewGuideLine, [ circle.center, first, circle.center, end ] );
		previewGuideLine.name = 'Arc radius guides';
		previewGuideLine.userData.previewKind = 'arc-radius-guide';
		const angleRadius = Math.min( circle.radius, Math.max( circle.radius * 0.42, 0.35 ) );
		const anglePoints = Array.from( { length: 25 }, ( _, index ) => {
			const angle = startAngle + sweep * index / 24;
			return new THREE.Vector3(
				circle.center.x + Math.cos( angle ) * angleRadius,
				circle.center.y,
				circle.center.z + Math.sin( angle ) * angleRadius
			);
		} );
		previewAngleArc = updateDashedLine( previewAngleArc, anglePoints );
		previewAngleArc.name = 'Arc angle guide';
		previewAngleArc.userData.previewKind = 'arc-angle-guide';

		if ( previewAngleLabel === null ) previewAngleLabel = createPreviewLabel( '' );
		previewAngleLabel.visible = true;
		previewAngleLabel.userData.previewKind = 'angle';
		const middleAngle = startAngle + sweep / 2;
		previewAngleLabel.position.set(
			circle.center.x + Math.cos( middleAngle ) * angleRadius,
			circle.center.y,
			circle.center.z + Math.sin( middleAngle ) * angleRadius
		);
		const methodLabels = {
			'3p': '3P', sce: 'S-C-E', sca: 'S-C-A', scl: 'S-C-L',
			sea: 'S-E-A', sed: 'S-E-D', ser: 'S-E-R',
			cse: 'C-S-E', csa: 'C-S-A', csl: 'C-S-L'
		};
		const methodLabel = continuingArc ? 'CONTINUE' : methodLabels[ drawingArcMethod ] || '3P';
		setMeasureLabelText( previewAngleLabel, `ARC ${ methodLabel } · ${ ( sweep * 180 / Math.PI ).toFixed( 1 ) }°`, drawingStyle.lineColor );
	}

	function addArc( points ) {

		if ( points.length < 3 ) return;
		const arcPoints = getArcPoints( points );
		if ( ! arcPoints || arcPoints.length < 3 ) return null;
		const arc = addLine( arcPoints, 'Arc', { points: points.map( point => point.clone() ), type: 'arc' } );
		if ( arcPoints.length >= 2 ) {
			const end = arcPoints[ arcPoints.length - 1 ].clone();
			const first = points[ 0 ];
			const middle = points[ 1 ];
			const last = points[ 2 ];
			const middleX = middle.x - first.x;
			const middleZ = middle.z - first.z;
			const lastX = last.x - first.x;
			const lastZ = last.z - first.z;
			const determinant = 2 * ( middleX * lastZ - middleZ * lastX );
			let tangent = end.clone().sub( arcPoints[ arcPoints.length - 2 ] ).normalize();
			if ( Math.abs( determinant ) > 0 ) {
				const middleSquared = middleX * middleX + middleZ * middleZ;
				const lastSquared = lastX * lastX + lastZ * lastZ;
				const center = new THREE.Vector3(
					first.x + ( middleSquared * lastZ - lastSquared * middleZ ) / determinant,
					0,
					first.z + ( middleX * lastSquared - lastX * middleSquared ) / determinant
				);
				const radius = end.clone().sub( center );
				const previous = arcPoints[ arcPoints.length - 2 ].clone().sub( end );
				const counterClockwise = radius.x * previous.z - radius.z * previous.x < 0;
				tangent = counterClockwise
					? new THREE.Vector3( -radius.z, 0, radius.x ).normalize()
					: new THREE.Vector3( radius.z, 0, -radius.x ).normalize();
			}
			lastArcContinuation = { end, tangent };
		}
		return arc;

	}

	function createArcFromCenter( center, start, sweep ) {
		const radius = Math.hypot( start.x - center.x, start.z - center.z );
		if ( radius <= getArcTolerance( [ center, start ] ) || ! Number.isFinite( sweep ) || Math.abs( sweep ) < 1e-10 ) return false;
		const points = sampleArcFromCenter( center, start, sweep );
		if ( points.length < 3 ) return false;
		const controlPoints = [ points[ 0 ], points[ Math.floor( points.length / 2 ) ], points[ points.length - 1 ] ];
		addLine( points, 'Arc', { points: controlPoints.map( point => point.clone() ), type: 'arc' } );
		const end = points[ points.length - 1 ];
		const radiusX = end.x - center.x;
		const radiusZ = end.z - center.z;
		const direction = Math.sign( sweep );
		lastArcContinuation = {
			end: end.clone(),
			tangent: new THREE.Vector3( -radiusZ * direction, 0, radiusX * direction ).normalize()
		};
		return true;
	}

	function sampleArcFromCenter( center, start, sweep, segments = 48 ) {
		const radius = Math.hypot( start.x - center.x, start.z - center.z );
		if ( radius <= getArcTolerance( [ center, start ] ) || ! Number.isFinite( sweep ) || Math.abs( sweep ) < 1e-10 ) return [];
		const startAngle = Math.atan2( start.z - center.z, start.x - center.x );
		return Array.from( { length: segments + 1 }, ( _, index ) => {
			const angle = startAngle + sweep * index / segments;
			return new THREE.Vector3( center.x + Math.cos( angle ) * radius, 0, center.z + Math.sin( angle ) * radius );
		} );
	}

	function createArcFromChordSweep( start, end, sweep ) {
		const dx = end.x - start.x;
		const dz = end.z - start.z;
		const chord = Math.hypot( dx, dz );
		const halfAngle = Math.abs( sweep ) / 2;
		if ( chord <= getArcTolerance( [ start, end ] ) || halfAngle < 1e-10 || halfAngle >= Math.PI ) return false;
		const radius = chord / ( 2 * Math.sin( halfAngle ) );
		const offset = chord / ( 2 * Math.tan( sweep / 2 ) );
		const center = new THREE.Vector3(
			( start.x + end.x ) / 2 - dz / chord * offset,
			0,
			( start.z + end.z ) / 2 + dx / chord * offset
		);
		return createArcFromCenter( center, start, sweep );
	}

	function finishConstructedArc( points, value = null, methodOverride = null ) {
		const [ first, second, third ] = points;
		const method = methodOverride || drawingArcMethod;
		let finished = false;
		if ( method === '3p' ) finished = Boolean( addArc( points ) );
		else if ( method === 'sce' ) finished = createArcFromCenter( second, first, getPositiveSweep( first, third, second ) );
		else if ( method === 'cse' ) finished = createArcFromCenter( first, second, getPositiveSweep( second, third, first ) );
		else if ( method === 'sed' ) {
			const tangentX = third.x - first.x;
			const tangentZ = third.z - first.z;
			const tangentLength = Math.hypot( tangentX, tangentZ );
			const chordX = second.x - first.x;
			const chordZ = second.z - first.z;
			const chordLength = Math.hypot( chordX, chordZ );
			const tolerance = getArcTolerance( points );
			if ( tangentLength > tolerance && chordLength > tolerance ) {
				const normalX = -tangentZ / tangentLength;
				const normalZ = tangentX / tangentLength;
				const denominator = normalX * chordX + normalZ * chordZ;
				if ( Math.abs( denominator ) > tolerance ) {
					const centerDistance = chordLength * chordLength / ( 2 * denominator );
					const center = new THREE.Vector3( first.x + normalX * centerDistance, 0, first.z + normalZ * centerDistance );
					let sweep = getPositiveSweep( first, second, center );
					const radiusX = first.x - center.x;
					const radiusZ = first.z - center.z;
					if ( -radiusZ * tangentX + radiusX * tangentZ < 0 ) sweep -= Math.PI * 2;
					finished = createArcFromCenter( center, first, sweep );
				}
			}
		}
		else if ( method === 'sca' || method === 'csa' ) {
			const center = method === 'sca' ? second : first;
			const start = method === 'sca' ? first : second;
			const sweep = value === null && third
				? getSignedSweep( start, third, center )
				: Number( value ) * Math.PI / 180;
			finished = createArcFromCenter( center, start, sweep );
		} else if ( method === 'scl' || method === 'csl' ) {
			const center = method === 'scl' ? second : first;
			const start = method === 'scl' ? first : second;
			const radius = Math.hypot( start.x - center.x, start.z - center.z );
			const chord = value === null && third
				? Math.hypot( third.x - start.x, third.z - start.z )
				: Number( value );
			if ( radius > 0 && chord > 0 && chord <= radius * 2 ) {
				const sweep = 2 * Math.asin( Math.min( 1, chord / ( 2 * radius ) ) );
				const direction = third && value === null && getSignedSweep( start, third, center ) < 0 ? -1 : 1;
				finished = createArcFromCenter( center, start, sweep * direction );
			}
		} else if ( method === 'sea' ) {
			const chordX = second.x - first.x;
			const chordZ = second.z - first.z;
			const chordLength = Math.hypot( chordX, chordZ );
			const sweep = value === null && third && chordLength > getArcTolerance( [ first, second ] )
				? -2 * Math.atan2( 2 * ( chordX * ( third.z - ( first.z + second.z ) / 2 ) - chordZ * ( third.x - ( first.x + second.x ) / 2 ) ) / chordLength, chordLength )
				: Number( value ) * Math.PI / 180;
			finished = createArcFromChordSweep( first, second, sweep );
		}
		else if ( method === 'ser' ) {
			const chord = first.distanceTo( second );
			const radius = value === null && third
				? Math.hypot( third.x - ( first.x + second.x ) / 2, third.z - ( first.z + second.z ) / 2 )
				: Math.abs( Number( value ) );
			if ( radius >= chord / 2 && radius > 0 ) {
				const minorSweep = 2 * Math.asin( Math.min( 1, chord / ( 2 * radius ) ) );
				const signedSweep = value === null && third
					? ( ( second.x - first.x ) * ( third.z - ( first.z + second.z ) / 2 ) - ( second.z - first.z ) * ( third.x - ( first.x + second.x ) / 2 ) > 0 ? -minorSweep : minorSweep )
					: Number( value ) < 0 ? minorSweep - Math.PI * 2 : minorSweep;
				finished = createArcFromChordSweep( first, second, signedSweep );
			}
		}
		return finished;
	}

	function previewArcForPoint( point ) {
		if ( continuingArc && lastArcContinuation ) {
			const start = lastArcContinuation.end;
			const direction = start.clone().add( lastArcContinuation.tangent );
			const tangent = direction.clone().sub( start );
			const chord = point.clone().sub( start );
			const length = tangent.length();
			if ( length < 0.001 || chord.length() < 0.001 ) return [];
			const normal = new THREE.Vector3( -tangent.z / length, 0, tangent.x / length );
			const denominator = normal.x * chord.x + normal.z * chord.z;
			if ( Math.abs( denominator ) < 0.001 ) return [];
			const center = start.clone().addScaledVector( normal, chord.lengthSq() / ( 2 * denominator ) );
			let sweep = getPositiveSweep( start, point, center );
			if ( - ( start.z - center.z ) * tangent.x + ( start.x - center.x ) * tangent.z < 0 ) sweep -= Math.PI * 2;
			return sampleArcFromCenter( center, start, sweep );
		}
		if ( drawingPoints.length === 0 ) return [];
		if ( drawingPoints.length === 1 ) return [ drawingPoints[ 0 ], point ];
		const [ first, second ] = drawingPoints;
		const method = drawingArcMethod;
		if ( method === '3p' ) return getArcPoints( [ first, second, point ] ) || [];
		if ( method === 'sce' ) return sampleArcFromCenter( second, first, getPositiveSweep( first, point, second ) );
		if ( method === 'cse' ) return sampleArcFromCenter( first, second, getPositiveSweep( second, point, first ) );
		if ( method === 'sca' || method === 'csa' ) {
			const center = method === 'sca' ? second : first;
			const start = method === 'sca' ? first : second;
			return sampleArcFromCenter( center, start, getSignedSweep( start, point, center ) );
		}
		if ( method === 'scl' || method === 'csl' ) {
			const center = method === 'scl' ? second : first;
			const start = method === 'scl' ? first : second;
			const radius = Math.hypot( start.x - center.x, start.z - center.z );
			const chord = Math.hypot( point.x - start.x, point.z - start.z );
			const sweep = getSignedSweep( start, point, center );
			return chord <= 2 * radius && chord > 0 ? sampleArcFromCenter( center, start, Math.sign( sweep ) * 2 * Math.asin( chord / ( 2 * radius ) ) ) : [];
		}
		if ( method === 'sea' ) {
			const chordX = second.x - first.x;
			const chordZ = second.z - first.z;
			const chord = Math.hypot( chordX, chordZ );
			if ( chord < 0.001 ) return [];
			const height = ( chordX * ( point.z - ( first.z + second.z ) / 2 ) - chordZ * ( point.x - ( first.x + second.x ) / 2 ) ) / chord;
			return createArcPreviewFromChord( first, second, -2 * Math.atan2( 2 * height, chord ) );
		}
		if ( method === 'ser' ) {
			const chord = first.distanceTo( second );
			const radius = Math.hypot( point.x - ( first.x + second.x ) / 2, point.z - ( first.z + second.z ) / 2 );
			const side = ( second.x - first.x ) * ( point.z - ( first.z + second.z ) / 2 ) - ( second.z - first.z ) * ( point.x - ( first.x + second.x ) / 2 );
			const sweep = Math.sign( -side || 1 ) * 2 * Math.asin( Math.min( 1, chord / ( 2 * radius ) ) );
			return radius >= chord / 2 && radius > 0 ? createArcPreviewFromChord( first, second, sweep ) : [];
		}
		if ( method === 'sed' ) {
			const tangentX = point.x - first.x;
			const tangentZ = point.z - first.z;
			const tangentLength = Math.hypot( tangentX, tangentZ );
			const chordX = second.x - first.x;
			const chordZ = second.z - first.z;
			const chordLength = Math.hypot( chordX, chordZ );
			if ( tangentLength < 0.001 || chordLength < 0.001 ) return [];
			const normalX = -tangentZ / tangentLength;
			const normalZ = tangentX / tangentLength;
			const denominator = normalX * chordX + normalZ * chordZ;
			if ( Math.abs( denominator ) < 0.001 ) return [];
			const centerDistance = chordLength * chordLength / ( 2 * denominator );
			const center = new THREE.Vector3( first.x + normalX * centerDistance, 0, first.z + normalZ * centerDistance );
			let sweep = getPositiveSweep( first, second, center );
			if ( - ( first.z - center.z ) * tangentX + ( first.x - center.x ) * tangentZ < 0 ) sweep -= Math.PI * 2;
			return sampleArcFromCenter( center, first, sweep );
		}
		return [];
	}

	function createArcPreviewFromChord( start, end, sweep ) {
		const chord = start.distanceTo( end );
		if ( chord <= getArcTolerance( [ start, end ] ) || ! Number.isFinite( sweep ) || Math.abs( sweep ) < 1e-10 || Math.abs( sweep ) >= Math.PI * 2 ) return [];
		const offset = chord / ( 2 * Math.tan( sweep / 2 ) );
		const dx = end.x - start.x;
		const dz = end.z - start.z;
		const center = new THREE.Vector3( ( start.x + end.x ) / 2 - dz / chord * offset, 0, ( start.z + end.z ) / 2 + dx / chord * offset );
		return sampleArcFromCenter( center, start, sweep );
	}

	function getPositiveSweep( start, end, center ) {
		const startAngle = Math.atan2( start.z - center.z, start.x - center.x );
		const endAngle = Math.atan2( end.z - center.z, end.x - center.x );
		return ( endAngle - startAngle + Math.PI * 2 ) % ( Math.PI * 2 );
	}

	function getSignedSweep( start, end, center ) {
		const startX = start.x - center.x;
		const startZ = start.z - center.z;
		const endX = end.x - center.x;
		const endZ = end.z - center.z;
		return Math.atan2( startX * endZ - startZ * endX, startX * endX + startZ * endZ );
	}

	function addTextSprite( point, value, rotation = 0, scale = [ 10, 2.5, 1 ], color = drawingStyle.textColor || '#ffffff', align = 'left' ) {

		const canvas = document.createElement( 'canvas' );
		canvas.width = 512;
		canvas.height = 128;
		let context = canvas.getContext( '2d' );
		context.font = `${ Math.max( 8, 16 * ( drawingStyle.textSize || 2 ) ) }px Arial`;
		context.fillStyle = color;
		context.textAlign = align;
		context.fillText( value, align === 'center' ? canvas.width / 2 : 8, 42 );
		const texture = new THREE.CanvasTexture( canvas );
		const sprite = new THREE.Sprite( new THREE.SpriteMaterial( { map: texture, transparent: true, depthTest: false, opacity: drawingStyle.textOpacity / 100 } ) );
		sprite.position.copy( point );
		sprite.scale.set( scale[ 0 ], scale[ 1 ], scale[ 2 ] );
		sprite.rotation.z = rotation;
		sprite.name = value;
		sprite.renderOrder = 1001;
		sceneHelpers.add( sprite );
		addEditHandles( sprite, [ point.clone() ], 'sprite' );
		pendingDrawings.push( sprite );
		return sprite;

	}

	function getTextBoxScreenBounds( start, end, object = null ) {

		const rect = container.dom.getBoundingClientRect();
		const minX = Math.min( start.x, end.x );
		const maxX = Math.max( start.x, end.x );
		const minZ = Math.min( start.z, end.z );
		const maxZ = Math.max( start.z, end.z );
		const corners = [
			new THREE.Vector3( minX, 0, minZ ), new THREE.Vector3( minX, 0, maxZ ),
			new THREE.Vector3( maxX, 0, minZ ), new THREE.Vector3( maxX, 0, maxZ )
		];
		if ( object ) corners.forEach( point => object.localToWorld( point ) );
		const projected = corners.map( point => point.project( camera ) );
		const left = Math.min( ...projected.map( point => ( point.x * 0.5 + 0.5 ) * rect.width ) );
		const right = Math.max( ...projected.map( point => ( point.x * 0.5 + 0.5 ) * rect.width ) );
		const top = Math.min( ...projected.map( point => ( 1 - point.y ) * 0.5 * rect.height ) );
		const bottom = Math.max( ...projected.map( point => ( 1 - point.y ) * 0.5 * rect.height ) );
		return { rect, left, top, width: right - left, height: bottom - top };

	}

	function getTextBoxScreenLayout( start, end, object, bounds ) {
		const minX = Math.min( start.x, end.x );
		const maxX = Math.max( start.x, end.x );
		const minZ = Math.min( start.z, end.z );
		const maxZ = Math.max( start.z, end.z );
		const project = point => {
			if ( object ) object.localToWorld( point );
			point.project( camera );
			return {
				x: ( point.x * 0.5 + 0.5 ) * bounds.rect.width,
				y: ( 1 - point.y ) * 0.5 * bounds.rect.height
			};
		};
		const origin = project( new THREE.Vector3( minX, 0, minZ ) );
		const xEnd = project( new THREE.Vector3( maxX, 0, minZ ) );
		const zEnd = project( new THREE.Vector3( minX, 0, maxZ ) );
		const x = xEnd.x - origin.x;
		const y = xEnd.y - origin.y;
		const width = Math.max( Math.hypot( x, y ), 1 );
		const height = Math.max( Math.hypot( zEnd.x - origin.x, zEnd.y - origin.y ), 1 );
		let angle = Math.atan2( y, x );
		// Projection can reverse the screen-space X axis for a top-view camera.
		// Pick the equivalent half-turn closest to the object's actual CAD
		// rotation so the HTML text remains readable instead of mirroring.
		const expectedAngle = object ? -object.rotation.y : 0;
		while ( angle - expectedAngle > Math.PI / 2 ) angle -= Math.PI;
		while ( angle - expectedAngle < -Math.PI / 2 ) angle += Math.PI;
		const radians = angle;
		const offsets = [
			[ 0, 0 ],
			[ width * Math.cos( radians ), width * Math.sin( radians ) ],
			[ -height * Math.sin( radians ), height * Math.cos( radians ) ],
			[ width * Math.cos( radians ) - height * Math.sin( radians ), width * Math.sin( radians ) + height * Math.cos( radians ) ]
		];
		const minOffsetX = Math.min( ...offsets.map( offset => offset[ 0 ] ) );
		const minOffsetY = Math.min( ...offsets.map( offset => offset[ 1 ] ) );
		return {
			left: bounds.left - minOffsetX,
			top: bounds.top - minOffsetY,
			width,
			height,
			angle: angle * 180 / Math.PI
		};
	}

	function isTextDrawingObject( object ) {
		if ( ! object || object.userData?.drawType === 'drawing-group' ) return false;
		if ( object.userData?.odaDrawingRole ) return object.userData.odaDrawingRole === 'text';
		const entityType = String( object.userData?.entityType || object.userData?.dwgEntityType || object.userData?.type || '' ).toUpperCase();
		let hasSprite = false;
		object.traverse( child => { if ( child.isSprite ) hasSprite = true; } );
		return object.userData?.drawType === 'text' || typeof object.userData?.text === 'string' || [ 'TEXT', 'MTEXT', 'ACDBTEXT', 'ACDBMTEXT' ].includes(entityType) || /(^|[^A-Z])(M?TEXT|ANNOTATION)([^A-Z]|$)/i.test( object.name || '' ) || ( ! object.userData?.drawType && hasSprite );
	}

	function isEditableTextDrawingObject( object ) {
		if ( object?.userData?.cadSelectionOnly && ! Number.isInteger( object.userData?.cadTextLabelId ) ) return false;
		if ( /Attribute/.test( object?.userData?.dwgEntityType || '' ) ) return false;
		if ( ! object || ! isTextDrawingObject( object ) ) return false;
		let measure = false;
		object.traverse( child => { if ( child.userData?.isMeasureLabel ) measure = true; } );
		return ! measure && ( typeof object.userData?.text === 'string' || Boolean( object.userData?.handle || object.userData?.dwgNativeSourceHandle || object.userData?.drawingDescriptor?.source?.handle ) );
	}

	// Text fragments of one native entity share a handle. Index the current
	// selection once instead of filtering every selected object per text (the
	// snap rebuild calls this for each text: O(texts × selection) before).
	let selectedTextIndex = null;
	function selectedTextSources( object, handle ) {
		if ( selectedTextIndex?.selection !== selectedObjects || selectedTextIndex.revision !== geometryRevision ) {
			const members = new Set( selectedObjects ), byHandle = new Map(), texts = new Set();
			for ( const source of selectedObjects ) {
				if ( ! isTextDrawingObject( source ) ) continue;
				texts.add( source );
				const key = source.userData.drawingDescriptor?.source?.handle || source.userData.handle;
				if ( ! key ) continue;
				let list = byHandle.get( key );
				if ( ! list ) byHandle.set( key, list = [] );
				list.push( source );
			}
			selectedTextIndex = { selection: selectedObjects, revision: geometryRevision, members, byHandle, texts };
		}
		if ( ! selectedTextIndex.members.has( object ) ) return null;
		if ( handle ) return selectedTextIndex.byHandle.get( handle )?.slice() || [];
		return selectedTextIndex.texts.has( object ) ? [ object ] : [];
	}
	function getTextEditBoundsPoints( object ) {
		const points = object.userData.editData?.points;
		if ( points?.length >= 2 && ( object.userData.odaEditorCreated || object.userData.nativeTextFrame || object.userData.nativeTextWrapping || ! object.userData.handle ) ) return points;
		if ( object.isSprite ) { const height=object.scale.y/Math.max(Math.abs(object.scale.z),1e-9);return [new THREE.Vector3(-object.center.x,0,-object.center.y*height),new THREE.Vector3(1-object.center.x,0,(1-object.center.y)*height)]; }
		const handle = object.userData.drawingDescriptor?.source?.handle || object.userData.handle;
		const sources = selectedTextSources( object, handle ) || [ object ];
		return drawingLocalBounds(object,sources);
	}

	function getTextEditBoundsCorners(object) {
		if(object.userData.cadTextCorners)return drawingTextCorners(object);
		const points=getTextEditBoundsPoints(object);return points?drawingBoxCorners(...points):null;
	}
	function singleTextGripTarget() {
		const object=editor.selected,handle=object?.userData.drawingDescriptor?.source?.handle || object?.userData.handle;
		if(!object || !selectedObjects.length || !isEditableTextDrawingObject(object))return null;
		return selectedObjects.every(source=>source===object || handle && (source.userData.drawingDescriptor?.source?.handle || source.userData.handle)===handle && JSON.stringify(source.userData.cadInstancePath||[])===JSON.stringify(object.userData.cadInstancePath||[]))?object:null;
	}
	function syncTextWidthGrip() {
		const object = singleTextGripTarget();
		const type = String( object?.userData?.entityType || object?.userData?.dwgEntityType || '' ).toUpperCase();
		const eligible = object && ! textInput;
		if ( textBoundsFrame ) { sceneHelpers.remove( textBoundsFrame ); textBoundsFrame.geometry.dispose(); textBoundsFrame.material.dispose(); textBoundsFrame = null; }
		if ( ! eligible ) { textWidthGrip?.remove(); textWidthGrip = null; textCornerGripLayer?.remove(); textCornerGripLayer = null; return; }
		const points = getTextEditBoundsPoints( object );
		if ( ! points ) return;
		if ( ! textWidthGrip ) {
			textWidthGrip = document.createElement( 'button' );
			textWidthGrip.className = 'oda-text-width-grip';
			textWidthGrip.type = 'button';
			bindText( textWidthGrip, { title: [ 'textRuntime.resizeWidth', 'Resize text width' ], 'aria-label': [ 'textRuntime.resizeWidth', 'Resize text width' ] } );
			textWidthGrip.style.cssText = 'position:absolute;z-index:11;width:12px;height:12px;padding:0;border:0;color:#bfe9ff;background:transparent;transform:translate(-50%,-50%);cursor:ew-resize;pointer-events:auto;';
			textWidthGrip.innerHTML = `<svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">${SNAP_GLYPHS.midpoint}</svg>`;
			textWidthGrip.addEventListener( 'mousedown', async event => {
				if ( event.button !== 0 ) return;
				event.preventDefault(); event.stopImmediatePropagation();
				if(!editor.textBoundsEditMode){if(textWidthGrip.odaWorldPoint)startSelectionGripMove(textWidthGrip.odaWorldPoint);return;}
				let latestEvent = event;
				const trackMove = moveEvent => { latestEvent = moveEvent; };
				document.addEventListener( 'mousemove', trackMove );
				try {
					let target = editor.selected;
					if ( ! target.userData.odaEditorCreated && ! target.userData.nativeTextSourceHandle ) {
						const native = await editor.resolveImportedText?.( target );
						if ( editor.selected !== target ) return;
						if ( ! native ) throw new Error( 'Native MTEXT data is unavailable.' );
						target = await editor.prepareNativeTextPropertyEditor( target, native );
					}
					if ( ! target || editor.selected !== target || ! editor.textBoundsEditMode ) return;
					startTextBoundsResize(latestEvent,textWidthGrip.odaGripIndex ?? 5,target,event);
				} catch ( error ) { transformPrompt( error.message ); }
				finally {
					document.removeEventListener( 'mousemove', trackMove );
				}
			} );
			textWidthGrip.addEventListener( 'click', event => event.stopPropagation() );
			container.dom.appendChild( textWidthGrip );
		}
		if ( ! textCornerGripLayer ) {
			textCornerGripLayer = document.createElement( 'div' );
			textCornerGripLayer.className = 'oda-text-corner-grips';
			textCornerGripLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:11;overflow:hidden;';
			for ( let index = 0; index < 8; index ++ ) {
				const marker = document.createElement( 'span' );
				marker.className = index < 4 ? 'oda-text-corner-grip' : 'oda-text-midpoint-grip';
				marker.setAttribute( 'role', 'img' );
				marker.setAttribute( 'aria-label', index < 4 ? `Text corner ${ index + 1 }` : `Text midpoint ${ index - 3 }` );
				marker.dataset.snapType = index < 4 ? 'endpoint' : 'midpoint';
				marker.style.cssText = 'position:absolute;display:grid;width:12px;height:12px;place-items:center;color:#bfe9ff;transform:translate(-50%,-50%);';
				marker.innerHTML = `<svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">${SNAP_GLYPHS[index < 4 ? 'endpoint' : 'midpoint']}</svg>`;
				textCornerGripLayer.appendChild( marker );
			}
			container.dom.appendChild( textCornerGripLayer );
		}
		const rect = container.dom.getBoundingClientRect();
		const corners = getTextEditBoundsCorners(object);
		const textFrame = getTextBoxFrame( object );
		if ( textFrame ) setTextBoxFrameVisibility( object, drawingEditMode || editor.textBoundsEditMode );
		else if ( editor.textBoundsEditMode ) {
			textBoundsFrame = new THREE.LineLoop( new THREE.BufferGeometry().setFromPoints( corners.map( point => object.localToWorld( point.clone() ) ) ), new THREE.LineBasicMaterial( { color: 0xff7a00, depthTest: false } ) );
			textBoundsFrame.name = 'Text bounds resize frame'; textBoundsFrame.renderOrder = 1005; sceneHelpers.add( textBoundsFrame );
		}
		corners.push(...corners.map((point,index)=>point.clone().lerp(corners[(index+1)%4],0.5)));
		for ( let index = 0; index < corners.length; index ++ ) {
			const world = object.localToWorld( corners[ index ].clone() );
			const pixel = projectDrawingWorld( world, drawingView() ), marker = textCornerGripLayer.children[ index ];
			marker.style.display = pixel ? '' : 'none';
			if ( pixel ) { marker.style.left = `${ pixel.x - rect.left }px`; marker.style.top = `${ pixel.y - rect.top }px`; }
			marker.odaWorldPoint = world; marker.odaGripIndex=index; marker.dataset.resize=String(editor.textBoundsEditMode);
		}
		if ( !type.includes('MTEXT') && !object.userData.odaEditorCreated ) { textWidthGrip.style.display = 'none'; return; }
		const layout = textBoxLayout( object );
		const local = layout ? layout.origin.clone().addScaledVector( layout.xAxis, layout.width ).addScaledVector( layout.downAxis, layout.height / 2 ) : corners[1].clone().lerp(corners[2],0.5);
		textWidthGrip.odaGripIndex = corners.map((point,index)=>({index,distance:point.distanceToSquared(local)})).filter(entry=>entry.index>=4).sort((a,b)=>a.distance-b.distance)[0]?.index ?? 5;
		textWidthGrip.odaWorldPoint=object.localToWorld(local);
		const projected = projectDrawingWorld( textWidthGrip.odaWorldPoint, drawingView() );
		if ( ! projected ) { textWidthGrip.style.display = 'none'; return; }
		textWidthGrip.style.display = cadTransform ? 'none' : '';
		textWidthGrip.style.left = `${ projected.x - rect.left }px`;
		textWidthGrip.style.top = `${ projected.y - rect.top }px`;
		// The width handle replaces the coincident midpoint; one visible grip
		// must own that location, including when the text frame is rotated.
		for(const marker of textCornerGripLayer.children){
			if(marker.odaWorldPoint?.distanceToSquared(textWidthGrip.odaWorldPoint)<1e-10)marker.style.display='none';
		}
	}

	function syncTextEditButton() {
		syncTextWidthGrip();
		const object = editor.selected;
		const editing = Boolean( textInput );
		if ( editing ) {
			if ( ! textEditButton || textEditButton.dataset.mode !== 'edit-actions' ) {
				textEditButton?.remove();
				textEditButton = document.createElement( 'div' );
				textEditButton.dataset.mode = 'edit-actions';
				textEditButton.setAttribute( 'role', 'group' );
				bindText( textEditButton, { 'aria-label': [ 'textRuntime.actions', 'Text edit actions' ] } );
				textEditButton.style.cssText = 'position:absolute;z-index:1007;display:flex;gap:6px;pointer-events:auto;';
				const makeAction = ( label, action, color ) => {
					const button = document.createElement( 'button' );
					button.type = 'button';
					bindText( button, { textContent: label, 'aria-label': label } );
					button.style.cssText = `min-width:56px;height:30px;padding:0 10px;border:1px solid ${ color };border-radius:4px;background:${ color };color:#fff;cursor:pointer;font:12px Arial,sans-serif;`;
					button.addEventListener( 'mousedown', event => { event.preventDefault(); event.stopPropagation(); } );
					button.addEventListener( 'click', event => {
						event.preventDefault();
						event.stopImmediatePropagation();
						if ( action === 'save' ) textInputSaveAction?.();
						else textInputCancelAction?.();
					} );
					return button;
				};
				textEditButton.append( makeAction( [ 'textRuntime.save', 'Save' ], 'save', '#087e8b' ), makeAction( [ 'textRuntime.cancel', 'Cancel' ], 'cancel', '#63717d' ) );
				for ( const eventName of [ 'pointerdown', 'mousedown', 'touchstart' ] ) textEditButton.addEventListener( eventName, event => event.stopPropagation() );
				container.dom.appendChild( textEditButton );
			}
			const viewportRect = container.dom.getBoundingClientRect();
			const inputLeft = Number.parseFloat( textInput.style.left ) || 0;
			const inputTop = Number.parseFloat( textInput.style.top ) || 0;
			const inputHeight = Number.parseFloat( textInput.style.height ) || textInput.offsetHeight;
			textEditButton.style.left = `${ Math.max( 0, Math.min( inputLeft, viewportRect.width - textEditButton.offsetWidth ) ) }px`;
			textEditButton.style.top = `${ Math.max( 0, Math.min( inputTop + inputHeight + 5, viewportRect.height - textEditButton.offsetHeight ) ) }px`;
			return;
		}
		if ( ! drawingEditMode || drawingMode !== 'select' || ! isEditableTextDrawingObject( object ) ) {
			textEditButton?.remove();
			textEditButton = null;
			return;
		}
		const points = getTextEditBoundsPoints( object );
		if ( ! points ) return;
		if ( ! textEditButton || textEditButton.dataset.mode !== 'edit' ) {
			textEditButton?.remove();
			textEditButton = document.createElement( 'button' );
			textEditButton.dataset.mode = 'edit';
			textEditButton.type = 'button';
			bindText( textEditButton, { textContent: [ 'runtime.edit', 'Edit' ] } );
			bindText( textEditButton, { 'aria-label': [ 'textRuntime.edit', 'Edit text' ] } );
			textEditButton.style.cssText = 'position:absolute;z-index:1005;pointer-events:auto;min-width:44px;height:30px;padding:0 10px;border:1px solid #c7d1da;border-radius:4px;background:#fff;color:#263845;cursor:pointer;font:12px Arial,sans-serif;';
			textEditButton.style.transformOrigin = 'top left';
			for ( const eventName of [ 'pointerdown', 'mousedown', 'touchstart' ] ) {
				textEditButton.addEventListener( eventName, event => event.stopPropagation() );
			}
			textEditButton.addEventListener( 'click', event => {
				event.preventDefault();
				event.stopImmediatePropagation();
				openTextEditorForObject( editor.selected );
			} );
			container.dom.appendChild( textEditButton );
		}
		const bounds = getTextBoxScreenBounds( points[ 0 ], points[ 1 ], object );
		const layout = getTextBoxScreenLayout( points[ 0 ], points[ 1 ], object, bounds );
		const angle = layout.angle * Math.PI / 180;
		const offset = layout.height + 5;
		textEditButton.style.left = `${ layout.left - Math.sin( angle ) * offset }px`;
		textEditButton.style.top = `${ layout.top + Math.cos( angle ) * offset }px`;
		textEditButton.style.transform = `rotate(${ layout.angle }deg)`;
	}

	let importedTextOpening = false;
	let pendingNativeTextPropertyPreview = null;

	editor.prepareNativeTextPropertyEditor = async function ( object, nativeDescriptor ) {
		if ( ! object ) return null;
		if ( object.userData?.nativeTextSourceHandle ) return object;
		const descriptor = resolveImportedTextDescriptor( object, nativeDescriptor );
		if ( ! descriptor || ! descriptor.sourceHandle ) return null;
		if ( descriptor.style.nativeTextUnsupported ) throw new Error( descriptor.style.nativeTextUnsupported );
		const sources = getSelectionObjects( object );
		const bounds = new THREE.Box3();
		for ( const source of sources ) bounds.union( new THREE.Box3().setFromObject( source ) );
		if ( bounds.isEmpty() ) return null;
		const proxy = new THREE.Group();
		proxy.userData = {
			...descriptor.style,
			text: descriptor.text,
			entityType: descriptor.entityType,
			dwgEntityType: descriptor.style.dwgEntityType || descriptor.entityType,
			odaEditorCreated: true,
			...( Number.isInteger( object.userData?.cadPersistentTextLabelId ) ? { cadPersistentTextLabelId: object.userData.cadPersistentTextLabelId } : {} ),
			drawType: 'text',
			textColor: descriptor.style.textColor || '#' + ( object.userData.dwgOriginalColor ?? 0xffffff ).toString( 16 ).padStart( 6, '0' ),
			nativeTextContents: descriptor.raw ?? nativeDescriptor.nativeTextContents,
			nativeTextProperties: nativeDescriptor.nativeTextProperties || { entityType: descriptor.entityType, properties: nativeDescriptor.properties || [] },
			editData: { type: 'textBox', points: [ new THREE.Vector3( bounds.min.x, 0, bounds.min.z ), new THREE.Vector3( bounds.max.x, 0, bounds.max.z ) ] }
		};
		const rotation = Number( descriptor.style.textRotation ) || 0;
		proxy.position.copy( bounds.getCenter( new THREE.Vector3() ) );
		proxy.position.y = 0;
		const nativeBaseMatrix = applyImportedTextProxyTransform( proxy, sources, rotation );
		const localBounds = drawingLocalBounds( proxy, sources );
		if ( ! localBounds ) throw new Error( 'Native text geometry bounds are unavailable.' );
		const [ first, second ] = localBounds;
		proxy.userData.editData.points = [ first, second ];
		Object.assign( proxy.userData, {
			fontFamily: proxy.userData.fontFamily || 'Arial',
			textSize: proxy.userData.textSize || 2,
			fontWeight: proxy.userData.fontWeight || 'normal',
			fontStyle: proxy.userData.fontStyle || 'normal',
			textAlign: proxy.userData.textAlign || 'left',
			nativeTextSourceHandle: descriptor.sourceHandle,
			nativeTextOriginalText: descriptor.raw ?? descriptor.text,
			nativeTextBaseMatrix: nativeBaseMatrix,
			nativeTextStyle: Object.fromEntries( [ 'fontFamily', 'textSize', 'textColor', 'fontWeight', 'fontStyle', 'textAlign' ].map( key => [ key, proxy.userData[ key ] ] ) )
		} );
		proxy.userData.nativeTextStyle.nativeFontFallback = 'Arial';
		proxy.name = descriptor.text;
		const visibility = new SetDrawingVisibilityCommand( editor, sources.map( source => ( { object: source, before: source.odaMergedRecord ? source.odaMergedRecord.visible : source.visible !== false, after: false } ) ) );
		proxy.odaImportedTextEdit = { sources, visibility };
		proxy.odaNativeTextPropertiesPreview = true;
		scene.add( proxy );
		editor.beginTextSnapBatch();
		try { visibility.execute(); } finally { editor.endTextSnapBatch( { object: proxy } ); }
		// Entering Properties or frame editing must retain the imported glyphs exactly.
		proxy.updateMatrixWorld(true);
		const inverse = proxy.matrixWorld.clone().invert();
		for (const source of sources) {
			source.updateWorldMatrix(true,false);
			const child=source.clone(true), local=inverse.clone().multiply(source.matrixWorld);
			child.visible=true;
			const originals=[], clones=[];
			source.traverse(object=>originals.push(object));
			child.traverse(object=>clones.push(object));
			for(let index=0;index<Math.min(originals.length,clones.length);index++) {
				if(originals[index].odaMergedOriginalMaterial)clones[index].material=originals[index].odaMergedOriginalMaterial;
			}
			local.decompose(child.position,child.quaternion,child.scale);proxy.add(child);
		}
		proxy.updateMatrixWorld(true);
		selectedObjects = [ proxy ];
		editor.select( proxy );
		signals.selectionSetChanged.dispatch( selectedObjects.slice() );
		updateSelectionHighlight( selectedObjects );
		pendingNativeTextPropertyPreview = proxy;
		render();
		return proxy;
	};

	editor.cancelNativeTextPropertyPreview = function ( object = pendingNativeTextPropertyPreview, restoreSelection = true ) {
		const proxy = object || pendingNativeTextPropertyPreview;
		if ( ! proxy?.odaNativeTextPropertiesPreview || ! proxy.odaImportedTextEdit ) return false;
		const { sources, visibility } = proxy.odaImportedTextEdit;
		editor.beginTextSnapBatch();
		try { visibility.undo(); } finally { textSnapBatchDepth --; }
		scene.remove( proxy );
		updateEditorCreatedSnapOverlay( proxy, true );
		delete proxy.odaImportedTextEdit; delete proxy.odaNativeTextPropertiesPreview;
		if ( pendingNativeTextPropertyPreview === proxy ) pendingNativeTextPropertyPreview = null;
		signals.sceneGraphChanged.dispatch();
		if ( restoreSelection && sources.some( source => source.parent ) ) {
			selectedObjects = sources.filter( source => source.parent );
			editor.select( selectedObjects[ selectedObjects.length - 1 ] || null );
			signals.selectionSetChanged.dispatch( selectedObjects.slice() );
		}
		updateSelectionHighlight( selectedObjects );
		render();
		return true;
	};

	function executeNativeTextCommand(object,command) {
		if ( object.odaNativeTextPropertiesPreview && object.odaImportedTextEdit ) {
			const { sources, visibility } = object.odaImportedTextEdit;
			editor.beginTextSnapBatch();
			try { visibility.undo(); } finally { textSnapBatchDepth --; }
			scene.remove( object );
			delete object.odaImportedTextEdit; delete object.odaNativeTextPropertiesPreview;
			pendingNativeTextPropertyPreview = null;
			const commands = sources.map( source => new RemoveObjectCommand( editor, source ) );
			commands.push( new AddObjectCommand( editor, object ), command );
			const transaction = new MultiCmdsCommand( editor, commands );
			transaction.snapIndexUpdate = { object };
			editor.execute( transaction, 'Edit native MTEXT properties' );
		} else {
			editor.execute( command );
		}
		selectedObjects=[object];editor.select(object);
		signals.selectionSetChanged.dispatch(selectedObjects.slice());
		updateSelectionHighlight(selectedObjects);render();
	}

	editor.applyNativeTextProperty = function ( object, key, value, visual = null, framePoints = null, frameEdits = {} ) {
		if ( ! object?.userData?.nativeTextSourceHandle || ! key ) throw new Error( 'Select native DWG text before editing its Properties.' );
		const allowed = new Set( [ 'contents', 'styleName', 'annotative', 'attachment', 'direction', 'textHeight', 'rotation', 'lineSpacingFactor', 'lineSpacingDistance', 'lineSpacingStyle', 'backgroundMask', 'width', 'definedHeight', 'columnType', 'textFrame' ] );
		if ( ! allowed.has( key ) ) throw new Error( `Unsupported MTEXT property: ${ key }` );
		const before = { ...object.userData, nativeTextPropertyEdits: { ...( object.userData.nativeTextPropertyEdits || {} ) } };
		const propertyEdits = { ...( object.userData.nativeTextPropertyEdits || {} ) };
		if ( key === 'lineSpacingDistance' ) delete propertyEdits.lineSpacingFactor;
		if ( key === 'lineSpacingFactor' ) delete propertyEdits.lineSpacingDistance;
		propertyEdits[ key ] = value;
		Object.assign(propertyEdits,frameEdits);
		const after = { ...object.userData, nativeTextPropertyEdits: propertyEdits };
		object.updateMatrixWorld( true );
		const previousWorldMatrix = object.matrixWorld.clone();
		if ( key === 'contents' ) {
			after.text = String( value );
			after.richText = normalizeRichText( { paragraphs: String( value ).split( '\n' ).map( text => ( { runs: [ { text } ] } ) ) }, { fontFamily: after.fontFamily, textSize: after.textSize, textColor: after.textColor, textAlign: after.textAlign, fontWeight: after.fontWeight, fontStyle: after.fontStyle } );
		}
		if ( key === 'textHeight' ) {
			after.textSize = Number( value );
			if ( after.richText?.paragraphs ) after.richText = { ...after.richText, paragraphs: after.richText.paragraphs.map( paragraph => ( { ...paragraph, runs: paragraph.runs.map( run => ( { ...run, textSize: Number( value ) } ) ) } ) ) };
		}
		if ( key === 'attachment' ) {
			after.textAlign = [2,5,8].includes(Number(value)) ? 'center' : [3,6,9].includes(Number(value)) ? 'right' : 'left';
			if(after.richText?.paragraphs)after.richText={...after.richText,paragraphs:after.richText.paragraphs.map(p=>({...p,align:after.textAlign}))};
		}
		if ( key === 'width' ) {
			if ( ! Number.isFinite( Number( value ) ) || Number( value ) < 0 ) throw new Error( 'Text width must be zero or greater.' );
			after.nativeTextWidth = Number( value );
			const points = before.editData.points.map( point => point.clone() );
			const width = Math.max( Number( value ), 0.001 );
			const layout = textBoxLayout( object );
			const alignment = after.textAlign === 'center' ? 0.5 : after.textAlign === 'right' ? 1 : 0;
			const origin = layout.origin.clone().addScaledVector( layout.xAxis, ( layout.width - width ) * alignment );
			const end = origin.clone().addScaledVector( layout.xAxis, width ).addScaledVector( layout.downAxis, layout.height );
			points[ 0 ].set( Math.min( origin.x, end.x ), 0, Math.min( origin.z, end.z ) );
			points[ 1 ].set( Math.max( origin.x, end.x ), 0, Math.max( origin.z, end.z ) );
			after.editData = { ...before.editData, points };
		}
		if(visual && !framePoints){const bounds=drawingLocalBounds(visual);if(bounds)after.editData={...after.editData,points:bounds};}
		if(framePoints){after.editData={...after.editData,points:framePoints.map(point=>point.clone())};after.nativeTextFrame=true;}
		if ( key === 'rotation' ) after.textRotation = Number( value );
		if ( key === 'styleName' ) after.nativeTextStyleName = String( value );
		const command = new SetDrawingTextCommand( editor, object, before, after, visual );
		executeNativeTextCommand(object,command);
		if ( !visual && key === 'rotation' && object.userData.nativeTextBaseMatrix ) {
			object.updateMatrixWorld( true );
			const oldWorld = new THREE.Matrix4().fromArray( before.nativeTextBaseMatrix );
			const previousDelta = previousWorldMatrix.multiply( oldWorld.invert() );
			const position = new THREE.Vector3(), ignoredRotation = new THREE.Quaternion(), scale = new THREE.Vector3();
			previousDelta.decompose( position, ignoredRotation, scale );
			const transformDelta = new THREE.Matrix4().compose( position, new THREE.Quaternion(), scale );
			object.userData.nativeTextBaseMatrix = transformDelta.clone().invert().multiply( object.matrixWorld ).toArray();
		}
		selectedObjects = [ object ];
		editor.select( object );
		signals.selectionSetChanged.dispatch( selectedObjects.slice() );
		updateSelectionHighlight( selectedObjects );
		render();
		return true;
	};
	async function openTextEditorForObject( object ) {
		if ( ! object || textInput || importedTextOpening || ! isEditableTextDrawingObject( object ) ) return;
		if ( object.userData.odaEditorCreated !== true ) {
			importedTextOpening = true;
			try {
				let descriptor = resolveImportedTextDescriptor( object );
				if ( ! descriptor ) { transformPrompt( 'Reading native text…' ); descriptor = resolveImportedTextDescriptor( object, await editor.resolveImportedText?.( object ) ); }
				if ( ! descriptor ) { transformPrompt( 'This object has no editable native TEXT/MTEXT content' ); return; }
				if(descriptor.style.nativeTextUnsupported){transformPrompt(descriptor.style.nativeTextUnsupported);return;}
				const proxy = await editor.prepareNativeTextPropertyEditor( object, { ...descriptor.style, text: descriptor.text, entityType: descriptor.entityType, handle: descriptor.sourceHandle } );
				if ( proxy ) beginTextInput( ...proxy.userData.editData.points.map( point => point.clone() ), proxy );
			} catch ( error ) { transformPrompt( error.message ); }
			finally { importedTextOpening = false; }
			return;
		}
		const points = getTextEditBoundsPoints( object );
		if ( points ) beginTextInput( points[ 0 ].clone(), points[ 1 ].clone(), object );
	}

	function addTextBox( start, end, value, textStyle = drawingStyle ) {
		if ( textStyle.richText ) return addRichTextBox( start, end, value, textStyle );

		if ( ! value ) return;
		const group = new THREE.Group();
		group.name = value;
		group.userData.drawType = 'text';
		group.userData.layerName = group.userData.drawingLayerName = drawingStyle.layerName || '0';
		group.userData.text = value;
		group.userData.color = 'ffffff';
		group.userData.fontFamily = textStyle.fontFamily || 'Arial';
		group.userData.fontStyle = textStyle.fontStyle || 'normal';
		group.userData.fontWeight = textStyle.fontWeight || 'normal';
		group.userData.fontUnderline = Boolean( textStyle.fontUnderline );
		group.userData.textAlign = textStyle.textAlign || 'left';
		group.userData.textColor = textStyle.textColor || '#ffffff';
		group.userData.textOpacity = textStyle.textOpacity ?? 100;
		group.userData.textRotation = textStyle.textRotation || 0;
		group.userData.textSize = textStyle.textSize || 2;
		const boxPoints = [
			new THREE.Vector3( start.x, 0, start.z ), new THREE.Vector3( end.x, 0, start.z ),
			new THREE.Vector3( end.x, 0, start.z ), new THREE.Vector3( end.x, 0, end.z ),
			new THREE.Vector3( end.x, 0, end.z ), new THREE.Vector3( start.x, 0, end.z ),
			new THREE.Vector3( start.x, 0, end.z ), new THREE.Vector3( start.x, 0, start.z )
		];
		const boxGeometry = new THREE.BufferGeometry().setFromPoints( boxPoints );
		const textBoxFrame = new THREE.Line( boxGeometry, new THREE.LineBasicMaterial( { color: drawingStyle.lineColor } ) );
		textBoxFrame.userData.textBoxFrame = true;
		textBoxFrame.visible = false;
		group.add( textBoxFrame );
		applyDrawingStyle( group );
		group.userData.editData = { points: [ start.clone(), end.clone() ], type: 'textBox' };
		const boxWidth = Math.max( Math.abs( end.x - start.x ), 1 );
		const boxHeight = Math.max( Math.abs( end.z - start.z ), 1 );
		group.userData.textBounds = {
			minX: Math.min( start.x, end.x ), maxX: Math.max( start.x, end.x ),
			minZ: Math.min( start.z, end.z ), maxZ: Math.max( start.z, end.z ),
			width: boxWidth, height: boxHeight
		};
		const canvas = document.createElement( 'canvas' );
		const screenBounds = getTextBoxScreenBounds( start, end );
		const boxCenter = getRawDrawingPointFromScreen(
			screenBounds.rect.left + screenBounds.left + screenBounds.width / 2,
			 screenBounds.rect.top + screenBounds.top + screenBounds.height / 2
		);
		const worldUnitsPerPixel = getWorldUnitsPerPixel( camera, boxCenter || new THREE.Vector3() );
		// Treat the size control as model-space text height, then project to pixels
		// for the textarea/layout. This keeps preview and committed glyphs aligned.
		const fontSize = Math.max( 1, group.userData.textSize / Math.max( worldUnitsPerPixel, 0.000001 ) );
		const layout = getTextSpriteLayout( {
			boxWidth: Math.max( screenBounds.width, 1 ) * worldUnitsPerPixel,
			worldUnitsPerPixel,
			fontSize,
			lineCount: 1,
			align: group.userData.textAlign
		} );
		// Keep layout in CSS pixels while rasterizing enough detail for the display.
		const rasterScale = Math.max( 2, window.devicePixelRatio || 1 );
		canvas.width = Math.ceil( layout.canvasWidth * rasterScale );
		let context = canvas.getContext( '2d' );
		context.setTransform( rasterScale, 0, 0, rasterScale, 0, 0 );
		context.font = getTextFontCss( group.userData.fontFamily, group.userData.fontWeight, group.userData.fontStyle, fontSize );
		context.fillStyle = group.userData.textColor;
		context.textAlign = group.userData.textAlign;
		const maxWidth = Math.max( 1, layout.canvasWidth - layout.padding * 2 );
		const lines = [];
		for ( const paragraph of value.split( '\n' ) ) {
			let line = '';
			for ( const word of paragraph.split( /\s+/ ) ) {
				const candidate = line ? `${ line } ${ word }` : word;
				if ( context.measureText( candidate ).width <= maxWidth ) {
					line = candidate;
				} else if ( line ) {
					lines.push( line );
					line = word;
				} else {
					let remaining = word;
					while ( context.measureText( remaining ).width > maxWidth ) {
						let splitIndex = remaining.length;
						while ( splitIndex > 1 && context.measureText( remaining.slice( 0, splitIndex ) ).width > maxWidth ) splitIndex --;
						lines.push( remaining.slice( 0, splitIndex ) );
						remaining = remaining.slice( splitIndex );
					}
					line = remaining;
				}
			}
			if ( line ) lines.push( line );
		}
		const finalLayout = getTextSpriteLayout( {
			boxWidth: Math.max( screenBounds.width, 1 ) * worldUnitsPerPixel,
			worldUnitsPerPixel,
			fontSize,
			lineCount: lines.length,
			align: group.userData.textAlign
		} );
		canvas.height = Math.ceil( finalLayout.canvasHeight * rasterScale );
		context = canvas.getContext( '2d' );
		context.setTransform( rasterScale, 0, 0, rasterScale, 0, 0 );
		context.font = getTextFontCss( group.userData.fontFamily, group.userData.fontWeight, group.userData.fontStyle, fontSize );
		context.fillStyle = group.userData.textColor;
		context.textAlign = group.userData.textAlign;
		context.textBaseline = 'alphabetic';
		const lineMetrics = lines.map( line => context.measureText( line ) );
		lines.forEach( ( line, index ) => {
			const metrics = lineMetrics[ index ];
			const baseline = getTextSpriteBaseline( {
				padding: finalLayout.padding,
				fontSize,
				lineHeight: finalLayout.lineHeight,
				fontAscent: metrics.fontBoundingBoxAscent || fontSize * 0.9
			} ) + index * finalLayout.lineHeight;
			context.fillText( line, finalLayout.textX, baseline );
			if ( group.userData.fontUnderline ) {
				const lineLeft = group.userData.textAlign === 'center' ? finalLayout.textX - metrics.width / 2
					: group.userData.textAlign === 'right' ? finalLayout.textX - metrics.width : finalLayout.textX;
				context.beginPath();
				context.moveTo( lineLeft, baseline + 2 );
				context.lineTo( lineLeft + metrics.width, baseline + 2 );
				context.strokeStyle = group.userData.textColor;
				context.lineWidth = 1;
				context.stroke();
			}
		} );
		const screenToWorld = ( x, y ) => getRawDrawingPointFromScreen(
			screenBounds.rect.left + screenBounds.left + x * screenBounds.width / finalLayout.canvasWidth,
			screenBounds.rect.top + screenBounds.top + y
		);
		const corners = [
			screenToWorld( 0, 0 ),
			screenToWorld( 0, finalLayout.canvasHeight ),
			screenToWorld( finalLayout.canvasWidth, 0 ),
			screenToWorld( finalLayout.canvasWidth, finalLayout.canvasHeight )
		];
		if ( corners.every( Boolean ) ) {
			const bounds = new THREE.Box3().setFromPoints( [
				new THREE.Vector3( Math.min( start.x, end.x ), 0, Math.min( start.z, end.z ) ),
				new THREE.Vector3( Math.max( start.x, end.x ), 0, Math.max( start.z, end.z ) ),
				...corners
			] );
			const expandedPoints = [
				new THREE.Vector3( bounds.min.x, 0, bounds.min.z ),
				new THREE.Vector3( bounds.max.x, 0, bounds.max.z )
			];
			group.userData.editData.points = expandedPoints;
			group.userData.textBounds = {
				minX: bounds.min.x, maxX: bounds.max.x, minZ: bounds.min.z, maxZ: bounds.max.z,
				width: Math.max( bounds.max.x - bounds.min.x, 1 ), height: Math.max( bounds.max.z - bounds.min.z, 1 )
			};
			const frame = group.children.find( child => child.userData?.textBoxFrame );
			if ( frame ) {
				frame.geometry.dispose();
				frame.geometry = new THREE.BufferGeometry().setFromPoints( getEditedGeometryPoints( 'textBox', expandedPoints ) );
			}
			const geometry = new THREE.BufferGeometry();
			geometry.setAttribute( 'position', new THREE.Float32BufferAttribute( [
				...corners[ 0 ].toArray(), ...corners[ 1 ].toArray(), ...corners[ 2 ].toArray(),
				...corners[ 2 ].toArray(), ...corners[ 1 ].toArray(), ...corners[ 3 ].toArray()
			], 3 ) );
			geometry.setAttribute( 'uv', new THREE.Float32BufferAttribute( [ 0, 1, 0, 0, 1, 1, 1, 1, 0, 0, 1, 0 ], 2 ) );
			geometry.computeVertexNormals();
			const texture = new THREE.CanvasTexture( canvas );
			texture.colorSpace = THREE.SRGBColorSpace;
			texture.generateMipmaps = false;
			texture.minFilter = THREE.LinearFilter;
			const material = new THREE.MeshBasicMaterial( {
				map: texture,
				transparent: true,
				opacity: group.userData.textOpacity / 100,
				depthTest: false,
				depthWrite: false,
				side: THREE.DoubleSide,
				toneMapped: false
			} );
			const textVisual = new THREE.Mesh( geometry, material );
			textVisual.userData.markupTextOutline = true;
			textVisual.renderOrder = 1001;
			group.add( textVisual );
		}
		const textPosition = getRawDrawingPointFromScreen(
			screenBounds.rect.left + screenBounds.left + screenBounds.width / 2,
			screenBounds.rect.top + screenBounds.top + finalLayout.canvasHeight / 2
		) || boxCenter || new THREE.Vector3( Math.min( start.x, end.x ) + boxWidth / 2, 0, Math.min( start.z, end.z ) + boxHeight / 2 );
		group.userData.vectorTextOutlines = false;
		group.userData.textAnchor = textPosition.clone();
		group.userData.textBaseBoxWidth = boxWidth;
		group.userData.textBaseBounds = {
			minX: Math.min( start.x, end.x ), maxX: Math.max( start.x, end.x ),
			minZ: Math.min( start.z, end.z ), maxZ: Math.max( start.z, end.z )
		};
		group.rotation.y = ( group.userData.textRotation * Math.PI ) / 180;
		group.updateMatrixWorld( true );
		group.userData.dxfTextLines = lines.map( ( line, index ) => {
			const metrics = lineMetrics[ index ];
			const ascent = metrics.fontBoundingBoxAscent || fontSize * 0.9;
			const baseline = getTextSpriteBaseline( {
				padding: finalLayout.padding,
				fontSize,
				lineHeight: finalLayout.lineHeight,
				fontAscent: ascent
			} ) + index * finalLayout.lineHeight;
			const anchorWorld = getRawDrawingPointFromScreen(
				screenBounds.rect.left + screenBounds.left + finalLayout.textX,
				screenBounds.rect.top + screenBounds.top + baseline
			);
			return {
				text: line,
				point: anchorWorld ? group.worldToLocal( anchorWorld.clone() ) : new THREE.Vector3(),
				height: fontSize * worldUnitsPerPixel,
				width: metrics.width * worldUnitsPerPixel,
				align: group.userData.textAlign
			};
		} );
		sceneHelpers.add( group );
		setTextBoxFrameVisibility( group, false );
		pendingDrawings.push( group );
		return group;

	}

	function addRichTextBox( start, end, value, style ) {
		const group = new THREE.Group();
		group.name = value;
		const doc = normalizeRichText( style.richText, style );
		group.userData = { drawType: 'text', layerName: drawingStyle.layerName || '0', drawingLayerName: drawingStyle.layerName || '0', text: value, richText: doc, fontFamily: style.fontFamily || 'Arial', fontWeight: style.fontWeight || 'normal', fontStyle: style.fontStyle || 'normal', fontUnderline: Boolean( style.fontUnderline ), textSize: style.textSize || 2, textColor: style.textColor || '#ffffff', textOpacity: style.textOpacity ?? 100, textAlign: style.textAlign || 'left', textRotation: style.textRotation || 0, editData: { points: [ start.clone(), end.clone() ], type: 'textBox' } };
		const bounds = getTextBoxScreenBounds( start, end );
		const screenToWorld = ( x, y ) => getRawDrawingPointFromScreen( bounds.rect.left + bounds.left + x, bounds.rect.top + bounds.top + y );
		const origin = screenToWorld( 0, 0 );
		const right = screenToWorld( bounds.width, 0 );
		const down = screenToWorld( 0, bounds.height );
		// Keep layout in entity-local drawing units. Camera changes may change
		// raster resolution, never insertion, paragraph spacing or wrapping width.
		const savedLayout = style.richTextLayout;
		const toVector = point => new THREE.Vector3( point.x, point.y || 0, point.z );
		const layoutOrigin = savedLayout ? toVector( savedLayout.origin ) : origin;
		const xAxis = savedLayout ? toVector( savedLayout.xAxis ) : right.clone().sub( origin ).normalize();
		const downAxis = savedLayout ? toVector( savedLayout.downAxis ) : down.clone().sub( origin ).normalize();
		const layoutWidth = savedLayout?.width || origin.distanceTo( right );
		const layoutHeight = savedLayout?.height || origin.distanceTo( down );
		const units = getWorldUnitsPerPixel( camera, origin || start );
		const paddingUnits = savedLayout?.padding ?? 5 * units;
		group.userData.richTextLayout = { origin: layoutOrigin.clone(), xAxis: xAxis.clone(), downAxis: downAxis.clone(), width: layoutWidth, height: layoutHeight, padding: paddingUnits };
		const canvas = document.createElement( 'canvas' );
		const context = canvas.getContext( '2d' );
		const font = run => getTextFontCss( run.fontFamily, run.bold ? 'bold' : 'normal', run.italic ? 'italic' : 'normal', run.textSize / units );
		const layout = layoutRichText( doc, Math.max( units, layoutWidth - paddingUnits * 2 ), ( text, run ) => { context.font = font( run ); return context.measureText( text ).width * units; } );
		const heightUnits = Math.max( layoutHeight, layout.height + paddingUnits * 2 );
		group.userData.richTextLayout.height = heightUnits;
		const width = Math.max( 1, layoutWidth / units ), height = Math.max( 1, heightUnits / units );
		const raster = Math.max( 2, window.devicePixelRatio || 1 );
		canvas.width = Math.ceil( width * raster ); canvas.height = Math.ceil( height * raster );
		context.setTransform( raster, 0, 0, raster, 0, 0 );
		const localPoint = ( x, y ) => layoutOrigin.clone().addScaledVector( xAxis, x ).addScaledVector( downAxis, y );
		group.userData.dxfTextLines = layout.runs.map( run => {
			context.font = font( run ); context.fillStyle = run.color; context.textBaseline = 'alphabetic';
			const x = paddingUnits + run.x, y = paddingUnits + run.baseline;
			context.fillText( run.text, x / units, y / units );
			if ( run.underline ) { context.fillRect( x / units, y / units + run.textSize / units * .12, run.width / units, Math.max( 1 / raster, run.textSize / units * .05 ) ); }
			return { text: run.text, point: localPoint( x, y ), height: run.textSize, width: run.width, align: 'left', fontFamily: run.fontFamily, fontWeight: run.bold ? 'bold' : 'normal', fontStyle: run.italic ? 'italic' : 'normal', fontUnderline: run.underline, textColor: run.color };
		} );
		const corners = [ localPoint( 0, 0 ), localPoint( 0, heightUnits ), localPoint( layoutWidth, 0 ), localPoint( layoutWidth, heightUnits ) ];
		const layoutBounds = new THREE.Box3().setFromPoints( corners );
		group.userData.editData.points = [ layoutBounds.min.clone(), layoutBounds.max.clone() ];
		if ( corners.every( Boolean ) ) {
			const geometry = new THREE.BufferGeometry().setFromPoints( [ corners[ 0 ], corners[ 1 ], corners[ 2 ], corners[ 2 ], corners[ 1 ], corners[ 3 ] ] );
			geometry.setAttribute( 'uv', new THREE.Float32BufferAttribute( [ 0, 1, 0, 0, 1, 1, 1, 1, 0, 0, 1, 0 ], 2 ) );
			const texture = new THREE.CanvasTexture( canvas ); texture.colorSpace = THREE.SRGBColorSpace; texture.generateMipmaps = false; texture.minFilter = THREE.LinearFilter;
			const mesh = new THREE.Mesh( geometry, new THREE.MeshBasicMaterial( { map: texture, transparent: true, opacity: group.userData.textOpacity / 100, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false } ) );
			mesh.userData.markupTextOutline = true; mesh.renderOrder = 1001; group.add( mesh );
			const frame = new THREE.LineSegments( new THREE.BufferGeometry().setFromPoints( [ corners[ 0 ], corners[ 1 ], corners[ 1 ], corners[ 3 ], corners[ 3 ], corners[ 2 ], corners[ 2 ], corners[ 0 ] ] ), new THREE.LineBasicMaterial( { color: style.textColor || '#ffffff' } ) );
			frame.userData.textBoxFrame = true; frame.visible = false; group.add( frame );
		}
		group.userData.textBounds = { minX: Math.min( start.x, end.x ), maxX: Math.max( start.x, end.x ), minZ: Math.min( start.z, end.z ), maxZ: Math.max( start.z, end.z ), width: Math.abs( end.x - start.x ), height: Math.abs( end.z - start.z ) };
		group.rotation.y = group.userData.textRotation * Math.PI / 180;
		sceneHelpers.add( group ); pendingDrawings.push( group );
		return group;
	}

	const authoredVectorPreparations = new WeakMap();
	async function ensureAuthoredTextVectors( object ) {
		if ( ! object?.userData?.richText || object.userData.nativeTextSourceHandle || object.isSprite ) return false;
		if ( authoredVectorPreparations.has( object ) ) return authoredVectorPreparations.get( object );
		const textures = object.children.filter( child => child.userData.markupTextOutline && child.material?.map );
		if ( ! textures.length ) return false;
		const data = object.userData;
		const pending = ( async () => {
			const meshes = await createDrawingPdfTextMeshes( object );
			if ( object.userData !== data || ! textures.every( child => child.parent === object ) ) return false;
			for ( const mesh of meshes ) {
				mesh.matrixAutoUpdate = true; mesh.matrix.identity(); mesh.matrixWorld.identity();
				Object.assign( mesh.material, { side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false, transparent: data.textOpacity < 100, opacity: ( data.textOpacity ?? 100 ) / 100 } );
				mesh.userData.markupTextOutline = true; mesh.userData.textFrameGlyph = true; mesh.renderOrder = 1001;
				object.add( mesh );
			}
			for ( const texture of textures ) object.remove( texture );
			object.updateMatrixWorld( true );
			return true;
		} )();
		authoredVectorPreparations.set( object, pending );
		try { return await pending; } finally { authoredVectorPreparations.delete( object ); }
	}

	function textBoxLayout( object ) {
		const points = object.userData.editData?.points;
		if ( ! points || points.length < 2 ) return null;
		const saved = object.userData.richTextLayout;
		const xAxis = saved?.xAxis ? new THREE.Vector3( saved.xAxis.x, saved.xAxis.y || 0, saved.xAxis.z ).normalize() : new THREE.Vector3( -1, 0, 0 );
		const downAxis = saved?.downAxis ? new THREE.Vector3( saved.downAxis.x, saved.downAxis.y || 0, saved.downAxis.z ).normalize() : new THREE.Vector3( 0, 0, -1 );
		const minX = Math.min( points[ 0 ].x, points[ 1 ].x ), maxX = Math.max( points[ 0 ].x, points[ 1 ].x );
		const minZ = Math.min( points[ 0 ].z, points[ 1 ].z ), maxZ = Math.max( points[ 0 ].z, points[ 1 ].z );
		const corners = [
			new THREE.Vector3( minX, 0, minZ ), new THREE.Vector3( minX, 0, maxZ ),
			new THREE.Vector3( maxX, 0, minZ ), new THREE.Vector3( maxX, 0, maxZ )
		];
		const xValues = corners.map( point => point.dot( xAxis ) );
		const downValues = corners.map( point => point.dot( downAxis ) );
		const minLayoutX = Math.min( ...xValues ), maxLayoutX = Math.max( ...xValues );
		const minLayoutDown = Math.min( ...downValues ), maxLayoutDown = Math.max( ...downValues );
		const originIndex = corners.reduce( ( best, point, index ) => {
			const score = ( xValues[ index ] - minLayoutX ) ** 2 + ( downValues[ index ] - minLayoutDown ) ** 2;
			return score < best.score ? { index, score } : best;
		}, { index: 0, score: Infinity } ).index;
		return {
			origin: corners[ originIndex ], xAxis, downAxis,
			width: maxLayoutX - minLayoutX,
			height: maxLayoutDown - minLayoutDown,
			padding: saved?.padding ?? 0
		};
	}

	function rebuildMarkupText( target, style ) {
		const points = target.userData.editData?.points;
		if ( ( target.userData.drawType !== 'text' && typeof target.userData.text !== 'string' ) || ! points || points.length < 2 ) return;
		if ( target.isSprite ) {
			const existingCanvas = target.material.map?.image;
			const canvas = document.createElement( 'canvas' );
			canvas.width = Math.max( existingCanvas?.width || 1024, 256 );
			canvas.height = Math.max( existingCanvas?.height || 256, 64 );
			const context = canvas.getContext( '2d' );
			const fontSize = Math.min( canvas.height * 0.65, Math.max( 12, 16 * ( style.textSize || target.userData.textSize || 2 ) ) );
			context.clearRect( 0, 0, canvas.width, canvas.height );
			context.font = getTextFontCss( style.fontFamily || target.userData.fontFamily, style.fontWeight || target.userData.fontWeight, style.fontStyle || target.userData.fontStyle, fontSize );
			context.textAlign = style.textAlign || 'left';
			context.fillStyle = style.color || style.textColor || target.userData.textColor || '#ffffff';
			const text = target.userData.text || '';
			const lines = text.split( '\n' );
			const x = context.textAlign === 'center' ? canvas.width / 2 : context.textAlign === 'right' ? canvas.width - 8 : 8;
			lines.forEach( ( line, index ) => {
				const baseline = 8 + fontSize + index * fontSize * 1.2;
				context.fillText( line, x, baseline );
				if ( style.fontUnderline ) {
					const width = context.measureText( line ).width;
					const left = context.textAlign === 'center' ? x - width / 2 : context.textAlign === 'right' ? x - width : x;
					context.beginPath(); context.moveTo( left, baseline + 2 ); context.lineTo( left + width, baseline + 2 );
					context.strokeStyle = context.fillStyle; context.lineWidth = 2; context.stroke();
				}
			} );
			target.material.map = new THREE.CanvasTexture( canvas );
			target.material.color.set( 0xffffff );
			target.material.opacity = ( style.opacity ?? target.userData.textOpacity ?? 100 ) / 100;
			target.material.needsUpdate = true;
			target.name = target.userData.text || target.name;
			target.userData.textColor = context.fillStyle;
			return;
		}
		const textStyle = {
			...drawingStyle,
			...style,
			textRotation: style.textRotation ?? target.rotation.y * 180 / Math.PI,
			lineColor: style.color,
			textColor: style.color,
			textOpacity: style.opacity,
			textSize: style.textSize || target.userData.textSize,
			fontWeight: style.fontWeight || target.userData.fontWeight,
			fontStyle: style.fontStyle || target.userData.fontStyle,
			fontFamily: style.fontFamily || target.userData.fontFamily || 'Arial',
			fontUnderline: style.fontUnderline ?? target.userData.fontUnderline,
			richTextLayout: textBoxLayout( target ),
			richText: style.richText || target.userData.richText
		};
		removeEditHandles( target );
		const disposedMaterials = new Set();
		for ( const child of target.children.slice() ) {
			target.remove( child );
			child.geometry?.dispose();
			const materials = Array.isArray( child.material ) ? child.material : [ child.material ];
			for ( const material of materials ) {
				if ( ! material || disposedMaterials.has( material ) ) continue;
				disposedMaterials.add( material );
				material.dispose();
			}
		}
		const replacement = addTextBox( points[ 0 ].clone(), points[ 1 ].clone(), target.userData.text, textStyle );
		removeEditHandles( replacement );
		if ( target.isSprite ) {
			const sprite = replacement.children.find( child => child.isSprite );
			if ( sprite ) {
				replacement.remove( sprite );
				target.material = sprite.material;
				target.scale.copy( sprite.scale );
				target.position.copy( sprite.position );
			}
		} else {
			for ( const child of replacement.children.slice() ) { replacement.remove( child ); target.add( child ); }
		}
		if ( replacement.parent ) replacement.parent.remove( replacement );
		const pendingIndex = pendingDrawings.indexOf( replacement );
		if ( pendingIndex !== -1 ) pendingDrawings.splice( pendingIndex, 1 );
		for ( const child of target.children ) if ( child.isLine && child.material?.color ) child.material.color.set( style.color );
		target.name = replacement.name;
		target.userData = { ...target.userData, ...replacement.userData };
		target.rotation.copy( replacement.rotation );
		if ( drawingEditMode && ! target.isSprite ) addEditHandles( target, target.userData.editData.points, target.userData.editData.type );
		// addTextBox creates a hidden frame; restore it for the selected text.
		setTextBoxFrameVisibility( target, drawingEditMode && target === editor.selected && ! textInput );
	}

	function beginTextInput( start, end, object = null ) {

		if ( textInput !== null ) return;
		const originalObjectVisible = object?.visible ?? true;
		const originalTextData = object ? { ...object.userData, editData: { ...object.userData.editData, points: object.userData.editData.points.map( point => point.clone() ) } } : null;
		let initialRichDocument = null;
		const wasSelectedBeforeTextEdit = Boolean( object && editor.selected === object );

		textInput = document.createElement( 'div' );
		bindText( textInput, { placeholder: [ 'runtime.typeText', 'Type text' ] } );
		const objectNameIsEntityType = /^(?:M?TEXT|ANNOTATION)$/i.test( object?.name || '' );
		const initialText = object?.userData.text || ( object?.name && ! objectNameIsEntityType ? object.name : '' );
		textInput.readOnly = false;
		textInput.style.position = 'absolute';
		textInput.style.zIndex = '1006';
		textInput.style.pointerEvents = 'auto';
		textInput.style.resize = 'none';
		textInput.style.boxSizing = 'border-box';
		textInput.style.whiteSpace = 'pre-wrap';
		textInput.style.overflowWrap = 'break-word';
		textInput.style.wordBreak = 'break-word';
		textInput.style.overflow = 'auto';
		textInput.style.background = 'rgba(255, 255, 255, 0.08)';
		const textStyle = object ? {
			...drawingStyle,
			textColor: object.userData.textColor || drawingStyle.textColor,
			textOpacity: object.userData.textOpacity ?? drawingStyle.textOpacity,
			fontStyle: object.userData.fontStyle || drawingStyle.fontStyle,
			fontFamily: object.userData.fontFamily || drawingStyle.fontFamily,
			fontWeight: object.userData.fontWeight || drawingStyle.fontWeight,
			fontUnderline: object.userData.fontUnderline || false,
			textAlign: object.userData.textAlign || drawingStyle.textAlign,
			textRotation: object.userData.textRotation ?? drawingStyle.textRotation,
			textSize: object.userData.textSize || drawingStyle.textSize
		} : drawingStyle;
		const textWorldAnchor = object ? object.localToWorld( start.clone() ) : start.clone();
		textInput._odaTextWorldAnchor = textWorldAnchor;
		textInput.style.color = textStyle.textColor;
		textInput.style.webkitTextFillColor = '';
		textInput.style.webkitTextStroke = '0 transparent';
		textInput.style.caretColor = textStyle.textColor;
		textInput.style.border = `1px solid ${ drawingStyle.lineColor }`;
		const inputFontSize = getTextFontSizePixels( textStyle.textSize, textWorldAnchor );
		textInput.style.font = getTextFontCss( textStyle.fontFamily, textStyle.fontWeight, textStyle.fontStyle, inputFontSize );
		textInput.style.textAlign = textStyle.textAlign || 'left';
		textInput.style.lineHeight = `${ Math.ceil( inputFontSize * 1.25 ) }px`;
		textInput.style.textDecoration = textStyle.fontUnderline ? 'underline' : 'none';
		textInput.style.padding = '5px';
		for ( const eventName of [ 'pointerdown', 'mousedown', 'touchstart' ] ) {
			textInput.addEventListener( eventName, event => event.stopPropagation() );
		}
		container.dom.appendChild( textInput );
		richTextEditor = createDrawingRichTextEditor( textInput, { document: object?.userData.richText, text: initialText, defaults: textStyle, pixelsPerUnit: 1 / getWorldUnitsPerPixel( camera, textWorldAnchor ), onError: error => signals.modifyPromptChanged.dispatch( error.message ) } );
		initialRichDocument = JSON.stringify( richTextEditor.getDocument() );
		richTextEditor.loadFonts().catch( error => signals.modifyPromptChanged.dispatch( error.message ) );
		textInput.style.fontWeight = 'normal'; textInput.style.fontStyle = 'normal'; textInput.style.textDecoration = 'none'; textInput.style.lineHeight = 'normal';
		let previousTextStyle = { ...textStyle };
		editor.applyActiveTextStyle = style => {
			if(style.textOpacity!==undefined)textStyle.textOpacity=style.textOpacity;
			else if(style.opacity!==undefined)textStyle.textOpacity=Number(style.opacity)*100;
			const changed = Object.fromEntries( Object.entries( style ).filter( ( [ key, value ] ) => previousTextStyle[ key ] !== value ) );
			previousTextStyle = { ...previousTextStyle, ...style };
			richTextEditor?.applyStyle( changed );
		};
		signals.textInputStateChanged.dispatch( true );
		textEditorObject = object;
		if ( object ) {
			setEditHandlesVisible( object, false );
			setTextBoxFrameVisibility( object, false );
		}
		const originalTextVisuals = [];
		if ( object ) {
			object.traverse( child => {
				if ( child.isSprite || child.userData?.markupTextOutline ) originalTextVisuals.push( { object: child, visible: child.visible } );
			} );
			// Hide the whole source entity while editing. Hiding only the glyphs
			// leaves the cached orange selection outline behind the textarea.
			object.visible = false;
			const highlight = sceneHelpers.getObjectByName( 'Selection highlight' );
			if ( highlight ) highlight.visible = false;
		}
		const originalStart = start.clone();
		let widthChanged = false;
		let editEnd = end.clone();
		let expectedInputSize = null;

		const updatePosition = () => {
			if ( ! textInput?.isConnected ) return;
			richTextEditor?.setPixelsPerUnit( 1 / getWorldUnitsPerPixel( camera, textInput._odaTextWorldAnchor ) );
			const bounds = getTextBoxScreenBounds(
				start,
				editEnd,
				textEditorObject
			);
			const layout = getTextBoxScreenLayout( start, editEnd, textEditorObject, bounds );
			textInput.style.left = `${ layout.left }px`;
			textInput.style.top = `${ layout.top }px`;
			textInput.style.transformOrigin = 'top left';
			textInput.style.transform = `rotate(${ layout.angle }deg)`;
			const width = Math.max( layout.width, 1 );
			const height = Math.max( layout.height, 1 );
			textInput.style.width = `${ width }px`;
			textInput.style.height = `${ height }px`;
			const inputRect = textInput.getBoundingClientRect();
			expectedInputSize = { width: inputRect.width, height: inputRect.height };
		};
		updateTextInputPosition = updatePosition;
		updatePosition();

		// MTEXT paragraph width changes wrapping without changing character size.
		if ( object && String( object.userData.entityType || '' ).toUpperCase().includes( 'MTEXT' ) ) {
			const layout = textBoxLayout( object );
			const label = document.createElement( 'label' );
			label.textContent = tr( 'runtime.width', 'Width' ) + ' ';
			label.style.cssText = 'display:inline-flex;align-items:center;gap:4px;color:#dce6eb;';
			const input = document.createElement( 'input' );
			input.type = 'number'; input.min = '0.001'; input.step = 'any';
			input.setAttribute( 'aria-label', tr( 'textRuntime.width', 'Text box width' ) );
			input.title = tr( 'textRuntime.widthHelp', 'Paragraph width in drawing units' );
			input.value = String( Number( layout.width.toFixed( 6 ) ) );
			input.style.cssText = 'width:80px;background:#161e24;color:#fff;border:1px solid #52636e;padding:3px;';
			input.addEventListener( 'change', () => {
				const width = Number( input.value );
				if ( ! Number.isFinite( width ) || width <= 0 ) { input.value = String( layout.width ); return; }
				const opposite = layout.origin.clone().addScaledVector( layout.xAxis, width ).addScaledVector( layout.downAxis, layout.height );
				start.copy( layout.origin ).min( opposite );
				editEnd.copy( layout.origin ).max( opposite );
				widthChanged = true;
				updatePosition(); syncTextEditButton();
			} );
			label.appendChild( input );
			container.dom.querySelector( '.oda-rich-text-toolbar' )?.appendChild( label );
		}

		let textInputCommitting = false;
		const commit = async ( cancel = false ) => {
			if ( textInputCommitting ) return;
			textInputCommitting = true;
			try {
			if ( ! cancel ) { try { await richTextEditor?.loadFonts(); } catch ( error ) { textInputCommitting = false; signals.modifyPromptChanged.dispatch( error.message ); return; } }
			const editedObject = textEditorObject;
			const richDocument = richTextEditor?.getDocument();
			const value = cancel ? '' : textInput?.value;
			const hasText = Boolean( value?.trim() );
			if(!cancel && editedObject?.userData.nativeTextSourceHandle && editedObject.userData.entityType==='TEXT') {
				const runs=richDocument?.paragraphs?.flatMap(p=>p.runs)||[],first=runs[0],keys=['fontFamily','textSize','color','bold','italic','underline'];
				if(richDocument?.paragraphs?.length>1||runs.some(run=>keys.some(key=>run[key]!==first[key]))||runs.some(run=>run.underline)){editedObject.userData.entityType='MTEXT';editedObject.userData.nativeTextPromotedToMText=true;}
			}
			const unchanged = Boolean( editedObject && initialRichDocument === JSON.stringify( richDocument ) && editEnd.equals( end ) && start.equals( originalStart ) );
			if ( hasText && ! unchanged ) {
				if ( textEditorObject ) {
					const target = textEditorObject;
					const firstRun=richDocument?.paragraphs?.flatMap(p=>p.runs).find(r=>r.text);
					const finalTextStyle = {
						...textStyle,
						richText: richDocument,
						textColor: firstRun?.color || textStyle.textColor,
						textOpacity: textStyle.textOpacity,
						textSize: target.userData.textSize || textStyle.textSize,
						textRotation: target.rotation.y * 180 / Math.PI,
						fontWeight: target.userData.fontWeight || textStyle.fontWeight,
						fontStyle: target.userData.fontStyle || textStyle.fontStyle,
						fontFamily: firstRun?.fontFamily || textStyle.fontFamily,
						fontUnderline: target.userData.fontUnderline ?? textStyle.fontUnderline
					};
					target.userData.text = value;
					if ( target.userData.nativeTextSourceHandle ) target.userData.nativeTextPropertyEdits = { ...target.userData.nativeTextPropertyEdits, contents: value };
					target.userData.richText = richDocument;
					target.userData.drawType = 'text';
					target.userData.textColor = finalTextStyle.textColor;
					target.userData.textOpacity = finalTextStyle.textOpacity;
					target.userData.textSize = finalTextStyle.textSize;
					target.userData.fontFamily = finalTextStyle.fontFamily;
					target.userData.fontWeight = finalTextStyle.fontWeight;
					target.userData.fontStyle = finalTextStyle.fontStyle;
					target.userData.fontUnderline = finalTextStyle.fontUnderline;
					target.userData.editData.points = [ start.clone(), editEnd.clone() ];
					target.userData.editData.type = 'textBox';
					if ( widthChanged ) {
						const width = Math.abs( editEnd.x - start.x );
						target.userData.nativeTextWidth = width;
						target.userData.nativeTextPropertyEdits = { ...target.userData.nativeTextPropertyEdits, width };
					}
					target.visible = true;
					rebuildMarkupText( target, { ...finalTextStyle, color: finalTextStyle.textColor, opacity: finalTextStyle.textOpacity } );
					await ensureAuthoredTextVectors( target );
					setTextBoxFrameVisibility( target, false );
					setEditHandlesVisible( target, false );
				} else {
					const created = addTextBox( start, editEnd, value, { ...drawingStyle, richText: richDocument } );
					await ensureAuthoredTextVectors( created );
				}
			} else {
				for ( const visual of originalTextVisuals ) visual.object.visible = visual.visible;
			}
			if ( textEditorResizeObserver ) textEditorResizeObserver.disconnect();
			textEditorResizeObserver = null;
			richTextEditor?.destroy(); richTextEditor = null; editor.applyActiveTextStyle = null;
			if ( textInput?.isConnected ) textInput.remove();
			textInput = null;
			signals.textInputStateChanged.dispatch( false );
			if ( textEditorObject ) {
				const keepTextEditable = drawingEditMode && textEditorObject === editor.selected;
				textEditorObject.visible = originalObjectVisible;
				setTextBoxFrameVisibility( textEditorObject, keepTextEditable );
				setEditHandlesVisible( textEditorObject, keepTextEditable );
			}
			updateTextInputPosition = null;
			textEditorObject = null;
			textInputSaveAction = null;
			textInputCancelAction = null;
			if ( editedObject?.odaImportedTextEdit ) {
				const { sources, visibility } = editedObject.odaImportedTextEdit;
				editor.beginTextSnapBatch();
				try { visibility.undo(); } finally { textSnapBatchDepth --; }
				scene.remove( editedObject );
				delete editedObject.odaImportedTextEdit; delete editedObject.odaNativeTextPropertiesPreview;
				pendingNativeTextPropertyPreview = null;
				if ( ! cancel && hasText && ! unchanged ) {
					const commands = sources.map( source => new RemoveObjectCommand( editor, source ) );
					commands.push( new AddObjectCommand( editor, editedObject ) );
					const transaction = new MultiCmdsCommand( editor, commands );
					transaction.snapIndexUpdate = { object: editedObject };
					editor.execute( transaction, 'Edit native text' );
					selectedObjects = [ editedObject ];
				} else {
					updateEditorCreatedSnapOverlay( editedObject, true );
					selectedObjects = sources.filter( source => source.parent );
				}
			} else {
				if ( ! cancel && hasText && editedObject && ! unchanged ) editor.execute( new SetDrawingTextCommand( editor, editedObject, originalTextData, { ...editedObject.userData } ) );
				if ( editedObject?.parent ) selectedObjects = [ editedObject ];
			}
			if ( editedObject ) {
				editor.select( selectedObjects[ selectedObjects.length - 1 ] || null );
				signals.selectionSetChanged.dispatch( selectedObjects.slice() );
				updateSelectionHighlight( selectedObjects );
			}
			commitPendingDrawings();
			syncTextEditButton();
			textInputCommitting = false;
			render();
			} catch(error) {textInputCommitting=false;signals.modifyPromptChanged.dispatch(error.message || 'Unable to prepare text. Try another font.');return false;}
		};
		textInputSaveAction = () => commit( false );
		textInputCancelAction = () => commit( true );
		const projectTextPointToScreen = point => {
			const worldPoint = point.clone();
			if ( textEditorObject ) textEditorObject.localToWorld( worldPoint );
			const projectedPoint = worldPoint.project( camera );
			const viewportRect = container.dom.getBoundingClientRect();
			return {
				x: ( projectedPoint.x * 0.5 + 0.5 ) * viewportRect.width + viewportRect.left,
				y: ( 1 - projectedPoint.y ) * 0.5 * viewportRect.height + viewportRect.top
			};
		};
		const startScreen = projectTextPointToScreen( start );
		const endScreen = projectTextPointToScreen( end );
		textEditorResizeObserver = new ResizeObserver( () => {
			const inputRect = textInput.getBoundingClientRect();
			const currentInputSize = { width: inputRect.width, height: inputRect.height };
			const endpointScreen = getTextBoxResizeEndpointIfResized(
				expectedInputSize || currentInputSize,
				currentInputSize,
				{ left: inputRect.left, right: inputRect.right, top: inputRect.top, bottom: inputRect.bottom },
				startScreen,
				endScreen
			);
			expectedInputSize = currentInputSize;
			if ( ! endpointScreen ) return;
			const nextEnd = getDrawingPointFromScreen( endpointScreen.x, endpointScreen.y );
			if ( nextEnd ) {
				editEnd = textEditorObject ? textEditorObject.worldToLocal( nextEnd ) : nextEnd;
			}
		} );
		textEditorResizeObserver.observe( textInput );
		syncTextEditButton();
		textInput.focus();
		textInput.addEventListener( 'keydown', event => {
			if ( event.key === 'Escape' ) commit( true );
			if ( event.key === 'Enter' && ( event.ctrlKey || event.metaKey ) ) commit( false );
		});
		render();


	}

	function createMeasureLabel() {

		const canvas = document.createElement( 'canvas' );
		canvas.width = 512;
		canvas.height = 96;
		const texture = new THREE.CanvasTexture( canvas );
		texture.colorSpace = THREE.SRGBColorSpace;
		const label = new THREE.Sprite( new THREE.SpriteMaterial( { map: texture, transparent: true, depthTest: false } ) );
		// Measure labels are camera-scaled on screen. Keep the current glyph
		// appearance in the viewport, while export uses the same model-space
		// text size as the Text tool rather than the current camera scale.
		label.userData.drawType = 'text';
		label.userData.isMeasureLabel = true;
		label.userData.textSize = drawingStyle.textSize || 2;
		label.userData.textAlign = 'center';
		label.userData.textColor = drawingStyle.lineColor || '#ffffff';
		label.userData.fontFamily = drawingStyle.fontFamily || 'Arial';
		label.renderOrder = 1001;
		setMeasureLabelText( label, '' );
		label.onBeforeRender = function ( renderer, scene, activeCamera ) {
			const worldPosition = new THREE.Vector3();
			this.getWorldPosition( worldPosition );
			const unitsPerPixel = getWorldUnitsPerPixel( activeCamera, worldPosition );
			this.scale.set( unitsPerPixel * 330, unitsPerPixel * 63, 1 );
			this.userData.dxfTextHeight = this.scale.y / 6;
			const labelCanvas = this.material.map?.image;
			const labelContext = labelCanvas?.getContext?.( '2d' );
			const labelWidth = labelContext && labelCanvas
				? labelContext.measureText( this.userData.text || this.name || '' ).width / labelCanvas.width * this.scale.x
				: this.scale.x;
			this.userData.textBounds = {
				minX: -labelWidth / 2, maxX: labelWidth / 2,
				minZ: -this.scale.y / 6, maxZ: this.scale.y / 6,
				width: labelWidth, height: this.scale.y / 3
			};
			const segment = this.userData.measureSegment;
			if ( segment ) {
				const owner = this.parent;
				const start = owner ? owner.localToWorld( segment.start.clone() ) : segment.start.clone();
				const finish = owner ? owner.localToWorld( segment.finish.clone() ) : segment.finish.clone();
				this.material.rotation = getMeasureTextRotation( start, finish, activeCamera );
				if ( this.userData.measureGapPixels > 0 ) {
					const labelPosition = getMeasureLabelPosition( start, finish, activeCamera, this.userData.measureGapPixels );
					this.position.copy( owner ? owner.worldToLocal( labelPosition ) : labelPosition );
				}
			}
			this.updateMatrixWorld( true );
		};
		return label;

	}

	function setMeasureLabelText( label, value, color = label.userData.textColor || label.userData.labelColor || '#ffffff' ) {

		const canvas = label.material.map.image;
		const context = canvas.getContext( '2d' );
		context.clearRect( 0, 0, canvas.width, canvas.height );
		context.font = '32px Arial';
		context.fillStyle = color;
		context.textAlign = 'center';
		context.textBaseline = 'middle';
		context.fillText( value, canvas.width / 2, canvas.height / 2 );
		label.userData.labelColor = color;
		label.userData.textColor = color;
		label.userData.text = String( value );
		label.material.map.needsUpdate = true;

	}

	function addMeasurePolyline( points ) {

		if ( points.length < 2 ) return null;
		const measureLine = addLine( points, 'Measure' );
		measureLine.userData.editData.measureLabels = [];
		for ( let index = 0; index < points.length - 1; index ++ ) {
			const label = createMeasureLabel();
			measureLine.add( label );
			measureLine.userData.editData.measureLabels.push( { label, index } );
		}
		syncMeasureLabels( measureLine );
		return measureLine;

	}

	function getMeasureTextRotation( start, finish, activeCamera = editor.viewportCamera || camera ) {
		activeCamera.updateMatrixWorld( true );
		const projectedStart = start.clone().project( activeCamera );
		const projectedFinish = finish.clone().project( activeCamera );
		const screenDeltaX = ( projectedFinish.x - projectedStart.x ) * container.dom.offsetWidth;
		const screenDeltaY = ( projectedFinish.y - projectedStart.y ) * container.dom.offsetHeight;
		let angle = Math.atan2( screenDeltaY, screenDeltaX );
		if ( angle > Math.PI / 2 ) angle -= Math.PI;
		if ( angle < - Math.PI / 2 ) angle += Math.PI;
		return angle;
	}

	function getMeasureLabelPosition( start, finish, activeCamera, gapPixels ) {
		const midpoint = start.clone().lerp( finish, 0.5 );
		const angle = getMeasureTextRotation( start, finish, activeCamera );
		const normalX = -Math.sin( angle );
		const normalY = Math.cos( angle );
		const unitsPerPixel = getWorldUnitsPerPixel( activeCamera, midpoint );
		const elements = activeCamera.matrixWorld.elements;
		const cameraRight = new THREE.Vector3( elements[ 0 ], elements[ 1 ], elements[ 2 ] );
		const cameraUp = new THREE.Vector3( elements[ 4 ], elements[ 5 ], elements[ 6 ] );
		return midpoint.addScaledVector( cameraRight, normalX * unitsPerPixel * gapPixels )
			.addScaledVector( cameraUp, normalY * unitsPerPixel * gapPixels );
	}

	function getDimensionLabelPosition( start, finish, placement, activeCamera ) {
		const delta = finish.clone().sub( start );
		const length = Math.hypot( delta.x, delta.z );
		const normal = new THREE.Vector3( -delta.z / length, 0, delta.x / length );
		const offset = getDimensionOffset( start, finish, placement );
		const dimensionStart = start.clone().addScaledVector( normal, offset );
		const dimensionEnd = finish.clone().addScaledVector( normal, offset );
		return getMeasureLabelPosition( dimensionStart, dimensionEnd, activeCamera, 12 );
	}

	function createPreviewLabel( value ) {
		const label = createMeasureLabel();
		setMeasureLabelText( label, value );
		sceneHelpers.add( label );
		return label;
	}

	function updatePreviewMeasurements( points, options = {} ) {
		const measuredModes = [ 'line', 'measure', 'area', 'polyline', 'polygon', 'dimension', 'arrow', 'arc', 'spline', 'leader', 'wall', 'window', 'door', 'bed', 'sofa', 'table', 'stairs', 'toilet', 'sink', 'bathtub' ];
		if ( ! measuredModes.includes( drawingMode ) || points.length < 2 ) return;
		if ( drawingMode !== 'measure' && drawingMode !== 'area' && ! livePreviewMeasurements ) {
			hidePreviewMeasurements();
			return;
		}
		if ( drawingMode === 'area' ) {
			const areaPoints = points.length > 2 && points[ 0 ].distanceToSquared( points[ points.length - 1 ] ) < 1e-12 ? points.slice( 0, -1 ) : points;
			const measurement = areaPoints.length >= 3 ? measurePolygonArea( areaPoints ) : null;
			if ( measurement ) {
				if ( previewAreaLabel === null ) previewAreaLabel = createPreviewLabel( '' );
				previewAreaLabel.visible = true;
				const centroid = getPolygonCentroid( areaPoints );
				previewAreaLabel.position.set( centroid.x, 0, centroid.z );
				setMeasureLabelText( previewAreaLabel, `${ measurement.area.toLocaleString( undefined, { maximumFractionDigits: 2 } ) } m²` );
				previewAreaLabel.userData.previewAreaValue = measurement.area;
				previewAreaLabel.userData.previewKind = 'area';
			} else if ( previewAreaLabel ) previewAreaLabel.visible = false;
		} else if ( previewAreaLabel ) previewAreaLabel.visible = false;
		const showDistance = options.showDistance !== false && drawingMode !== 'dimension';
		const firstMeasuredSegment = drawingMode === 'measure' ? 0 : points.length - 2;
		if ( drawingMode !== 'measure' ) {
			for ( const label of previewDistanceLabels ) if ( label ) label.visible = false;
		}
		for ( let index = firstMeasuredSegment; showDistance && index < points.length - 1; index ++ ) {
			const start = points[ index ];
			const finish = points[ index + 1 ];
			const length = start.distanceTo( finish );
			if ( length === 0 ) continue;
			let label = previewDistanceLabels[ index ];
			if ( label === undefined ) label = previewDistanceLabels[ index ] = createPreviewLabel( '' );
			label.visible = true;
			label.userData.previewKind = 'distance';
			label.userData.measureSegment = { start, finish };
			label.userData.measureGapPixels = 12;
			label.position.copy( getMeasureLabelPosition( start, finish, editor.viewportCamera || camera, 12 ) );
			label.material.rotation = getMeasureTextRotation( start, finish );
			const context = label.material.map.image.getContext( '2d' );
			context.clearRect( 0, 0, 512, 96 );
			context.font = '32px Arial';
			context.fillStyle = '#ffffff';
			context.textAlign = 'center';
			context.textBaseline = 'middle';
			context.fillText( `${ length.toFixed( 2 ) } m`, 256, 48 );
			label.material.map.needsUpdate = true;
		}
		if ( drawingMode === 'measure' && showDistance ) {
			for ( let index = points.length - 1; index < previewDistanceLabels.length; index ++ ) {
				if ( previewDistanceLabels[ index ] ) previewDistanceLabels[ index ].visible = false;
			}
		} else if ( ! showDistance ) {
			for ( const label of previewDistanceLabels ) if ( label ) label.visible = false;
		}
		if ( pendingDimension ) {
			const label = previewDistanceLabels[ points.length - 2 ];
			if ( label ) label.visible = false;
			if ( previewAngleLabel ) previewAngleLabel.visible = false;
		}
		if ( options.showAngle === false ) return;
		const start = points[ points.length - 2 ];
		const finish = points[ points.length - 1 ];
		const length = start.distanceTo( finish );
		if ( length === 0 ) return;
		const previewAngle = updatePreviewGuides( start, finish, length );
		if ( pendingDimension ) return;
		if ( previewAngleLabel === null ) previewAngleLabel = createPreviewLabel( '' );
		previewAngleLabel.visible = true;
		previewAngleLabel.userData.previewKind = 'angle';
		const arcMiddleAngle = previewAngle.baselineAngle + previewAngle.angleDelta / 2;
		previewAngleLabel.position.set(
			start.x + Math.cos( arcMiddleAngle ) * previewAngle.radius,
			start.y,
			start.z + Math.sin( arcMiddleAngle ) * previewAngle.radius
		);
		previewAngleLabel.rotation.z = 0;
		const angleContext = previewAngleLabel.material.map.image.getContext( '2d' );
		angleContext.clearRect( 0, 0, 512, 96 );
		angleContext.font = '32px Arial';
		angleContext.fillStyle = '#ffffff';
		angleContext.textAlign = 'center';
		angleContext.textBaseline = 'middle';
		angleContext.fillText( `${ Math.abs( previewAngle.angleDelta * 180 / Math.PI ).toFixed( 0 ) }°`, 256, 48 );
		previewAngleLabel.material.map.needsUpdate = true;
	}

	function hidePreviewMeasurements() {
		for ( const label of previewDistanceLabels ) if ( label ) label.visible = false;
		if ( previewAngleLabel ) previewAngleLabel.visible = false;
		if ( previewDimensionLabel ) previewDimensionLabel.visible = false;
		if ( previewGuideLine ) previewGuideLine.visible = false;
		if ( previewAngleArc ) previewAngleArc.visible = false;
		render();
	}

	function updateDimensionPreview( point ) {
		if ( drawingPoints.length < 1 || ! point ) return;
		const start = drawingPoints[ 0 ];
		const end = drawingPoints.length >= 2 ? drawingPoints[ 1 ] : point;
		const placement = drawingPoints.length >= 2 ? point : null;
		const segments = getApartmentSymbolSegments( 'dimension', start, end, placement );
		if ( ! segments.length ) return;
		// Dimension has its own distance label and should not show the generic angle preview.
		updatePreviewPaths( segments );
		const length = Math.hypot( end.x - start.x, end.z - start.z );
		if ( length < 0.03 ) return;
		if ( previewDimensionLabel === null ) previewDimensionLabel = createPreviewLabel( '' );
		previewDimensionLabel.visible = true;
		previewDimensionLabel.userData.measureSegment = { start, finish: end };
		previewDimensionLabel.position.copy( getDimensionLabelPosition( start, end, placement, editor.viewportCamera || camera ) );
		previewDimensionLabel.material.rotation = getMeasureTextRotation( start, end );
		setMeasureLabelText( previewDimensionLabel, length.toFixed( 2 ), drawingStyle.lineColor );
	}

	function updateDashedLine( line, points ) {
		const geometry = new THREE.BufferGeometry().setFromPoints( points );
		if ( line === null ) {
			line = new THREE.Line( geometry, new THREE.LineDashedMaterial( {
				color: drawingStyle.lineColor,
				dashSize: 0.22,
				gapSize: 0.14,
				transparent: true,
				opacity: 0.85,
				depthTest: false
			} ) );
			line.renderOrder = 1000;
			sceneHelpers.add( line );
		} else {
			line.geometry.dispose();
			line.geometry = geometry;
		}
		line.visible = true;
		line.computeLineDistances();
		return line;
	}

	function updatePreviewGuides( start, finish, length ) {
		const horizontalDirection = finish.x >= start.x ? 1 : -1;
		const baselineEnd = new THREE.Vector3( start.x + horizontalDirection * length, start.y, start.z );
		previewGuideLine = updateDashedLine( previewGuideLine, [ start, baselineEnd ] );
		previewGuideLine.name = 'Segment baseline guide';
		const radius = Math.max( length, 0.35 );
		const baselineAngle = finish.x >= start.x ? 0 : Math.PI;
		const targetAngle = Math.atan2( finish.z - start.z, finish.x - start.x );
		let angleDelta = targetAngle - baselineAngle;
		while ( angleDelta > Math.PI ) angleDelta -= Math.PI * 2;
		while ( angleDelta < - Math.PI ) angleDelta += Math.PI * 2;
		const arcPoints = [];
		const steps = 24;
		for ( let index = 0; index <= steps; index ++ ) {
			const angle = baselineAngle + angleDelta * index / steps;
			arcPoints.push( new THREE.Vector3( start.x + Math.cos( angle ) * radius, start.y, start.z + Math.sin( angle ) * radius ) );
		}
		previewAngleArc = updateDashedLine( previewAngleArc, arcPoints );
		previewAngleArc.name = 'Segment angle guide';
		return { angleDelta, baselineAngle, radius };
	}

	function saveDrawings() {
		if ( ! confirmPendingDimension() ) return;
		if ( drawingMode === 'polyline' ) {
			finishPolylineDrawing();
			return;
		} else if ( ( drawingMode === 'line' || drawingMode === 'spline' || drawingMode === 'leader' ) && drawingPoints.length >= 2 ) {
			finishPointDrawing( drawingPoints[ drawingPoints.length - 1 ] );
		} else if ( drawingMode === 'area' ) {
			const result = finishAreaMeasurement();
			editor.setDrawingMode( 'select' );
			if ( result ) signals.modifyPromptChanged.dispatch( result );
			return;
		} else if ( drawingMode === 'measure' && drawingPoints.length >= 2 ) {
			addMeasurePolyline( drawingPoints.map( point => point.clone() ) );
			drawingPoints = [];
		} else if ( drawingMode === 'arc' ) {
			if ( drawingPoints.length >= 3 ) {
				if ( ! finishArcDrawing() ) {
					signals.modifyPromptChanged.dispatch( 'ARC: invalid points for this construction method; specify another point before finishing' );
					return;
				}
			} else if ( drawingPoints.length > 0 ) {
				signals.modifyPromptChanged.dispatch( 'ARC: click the endpoint or enter the required angle, chord length, or radius before finishing' );
				return;
			}
		}
		commitPendingDrawings();
		clearSnapPreview( true );
		clearPreview();
		editor.setDrawingMode( 'select' );
		selectedObjects = [];
		editor.deselect();
		render();
	}

	function finishArcDrawing() {
		if ( drawingPoints.length < 3 || ! finishConstructedArc( drawingPoints ) ) return false;
		drawingPoints = [];
		drawingStart = null;
		continuingArc = false;
		clearPreview();
		clearSnapPreview( true );
		return true;
	}

	function finishActiveDrawing() {
		if ( drawingMode === 'area' && drawingPoints.length > 0 && ! areaFinishActive ) finishAreaMeasurement();
		else if ( drawingMode === 'measure' && drawingPoints.length >= 2 ) finishMeasureDrawing( null );
		else if ( ( drawingMode === 'polyline' || drawingMode === 'spline' || drawingMode === 'polygon' || drawingMode === 'leader' ) && drawingPoints.length >= 2 ) {
			finishPointDrawing( drawingPoints[ drawingPoints.length - 1 ] );
		} else if ( drawingMode === 'line' && drawingPoints.length > 1 ) {
			finishPointDrawing( drawingPoints[ drawingPoints.length - 1 ] );
		} else if ( drawingMode === 'arc' && drawingPoints.length >= 3 ) finishArcDrawing();
		commitPendingDrawings();
		clearSnapPreview( true );
	}

	function commitPendingDrawings() {
		for ( const object of pendingDrawings ) {
			ensureDrawingIdentity( object, getDrawingLayerForObject( object ) );
			object.userData.odaEditorCreated = true;
			if ( object.userData?.editData?.type === 'textBox' ) {
				setTextBoxFrameVisibility( object, false );
				setEditHandlesVisible( object, false );
			}
			sceneHelpers.remove( object );
			removeEditHandles( object );
			// Finishing a draw should add the entity without selecting it. Selecting
			// every newly-created object clears the current layer row and enters edit
			// mode, which interrupts the next drawing operation.
			editor.execute( new AddObjectCommand( editor, object, false ) );
		}
		pendingDrawings = [];
	}

	function finishAreaMeasurement() {
		if ( areaFinishActive ) return;
		areaFinishActive = true;
		const reset = () => { areaFinishActive = false; };
		const points = drawingPoints.slice();
		if ( points.length < 3 ) {
			signals.modifyPromptChanged.dispatch( 'AREA: at least 3 points are required · select a closed object or add more points' );
			drawingPoints = [];
			clearPreview();
			reset();
			return null;
		}
		const measurement = measurePolygonArea( points );
		if ( ! measurement ) {
			drawingPoints = [];
			clearPreview();
			signals.modifyPromptChanged.dispatch( 'AREA: boundary is invalid' );
			reset();
			return null;
		}
		const { area, perimeter } = measurement;
		const centroid = getPolygonCentroid( points );
		const closedPoints = points.map( point => point.clone() );
		closedPoints.push( closedPoints[ 0 ].clone() );
		const outline = new THREE.Line(
			new THREE.BufferGeometry().setFromPoints( closedPoints ),
			new THREE.LineBasicMaterial( { color: drawingStyle.lineColor } )
		);
		outline.name = 'Area boundary';
		outline.userData.lineColor = drawingStyle.lineColor;
		const group = new THREE.Group();
		group.name = 'Area';
		group.userData.drawType = 'area';
		group.userData.lineColor = drawingStyle.lineColor;
		group.userData.area = area;
		group.userData.perimeter = perimeter;
		group.userData.centroid = centroid;
		group.add( outline );
		addEditHandles( group, points.map( point => point.clone() ), 'points', true );
		const label = createMeasureLabel();
		const labelText = `${ area.toLocaleString( undefined, { maximumFractionDigits: 2 } ) } m²`;
		setMeasureLabelText( label, labelText );
		label.name = 'Area value';
		label.position.set( centroid.x, 0, centroid.z );
		label.userData.drawType = 'text';
		label.userData.isAreaLabel = true;
		label.userData.text = labelText;
		label.userData.editData = { points: [ new THREE.Vector3() ], type: 'sprite' };
		group.add( label );
		sceneHelpers.add( group );
		pendingDrawings.push( group );
		drawingPoints = [];
		clearPreview();
		commitPendingDrawings();
		const result = `AREA: ${ area.toLocaleString( undefined, { maximumFractionDigits: 3 } ) } square units · Perimeter ${ perimeter.toLocaleString( undefined, { maximumFractionDigits: 3 } ) }`;
		signals.modifyPromptChanged.dispatch( result );
		reset();
		return result;
	}

	function cancelDrawings() {
		richTextEditor?.destroy(); richTextEditor = null; editor.applyActiveTextStyle = null;
		pendingDimension = null;
		dimensionInput.hide();
		for ( const object of pendingDrawings ) {
			removeEditHandles( object );
			if ( object.parent ) object.parent.remove( object );
		}
		pendingDrawings = [];
		drawingStart = null;
		drawingPoints = [];
		clearPreview();
		clearSnapPreview( true );
		if ( textInput?.isConnected ) textInput.remove();
		signals.textInputStateChanged.dispatch( false );
		if ( textEditorResizeObserver ) textEditorResizeObserver.disconnect();
		textInput = null;
		textEditorObject = null;
		textInputSaveAction = null;
		textInputCancelAction = null;
		textEditorResizeObserver = null;
		textEditButton?.remove();
		textEditButton = null;
		clearPreview();
		render();
	}

	function finishDrawing( end, closePolygon = false ) {

		if ( ! drawingStart || ! end ) return;
		if ( drawingMode === 'text' ) {
			const start = drawingStart;
			drawingStart = null;
			drawingPoints = [];
			clearPreview();
			beginTextInput( start, end );
			return;
		}
		if ( drawingMode === 'line' ) addLine( [ drawingStart, end ], 'Line' );
		if ( drawingMode === 'arrow' ) {
			const arrowPoints = getArrowPoints( drawingStart, end );
			addLine( arrowPoints, 'Arrow', { points: arrowPoints.map( point => point.clone() ), type: 'points' } );
		}
		if ( drawingMode === 'revision-cloud' ) {
			const cloudPoints = getRevisionCloudPoints( drawingStart, end );
			if ( cloudPoints.length > 2 ) addLine( cloudPoints.concat( [ cloudPoints[ 0 ] ] ), 'Revision Cloud', { points: cloudPoints, type: 'points', closed: true } );
		}
		if ( [ 'wall', 'window', 'door', 'bed', 'sofa', 'table', 'stairs', 'toilet', 'sink', 'bathtub' ].includes( drawingMode ) ) {
			addApartmentSymbol( drawingMode, drawingStart, end );
		}
		if ( drawingMode === 'box' ) addBox( drawingStart, end );
		if ( drawingMode === 'circle' ) addCircle( drawingStart, end );
		if ( drawingMode === 'ellipse' ) addEllipse( drawingStart, end );
		if ( drawingMode === 'pencil' ) {
			const pencilPoints = drawingPoints.concat( [ end ] );
			const smoothPoints = pencilPoints.length > 2
				? new THREE.CatmullRomCurve3( pencilPoints ).getPoints( Math.max( 12, pencilPoints.length * 3 ) )
				: pencilPoints;
			addLine( smoothPoints, 'Pencil', { points: smoothPoints.map( point => point.clone() ), type: 'pencil' } );
		}
		if ( drawingMode === 'polygon' && closePolygon && drawingPoints.length >= 3 ) {
			const polygonPoints = drawingPoints.map( point => point.clone() );
			addLine( polygonPoints.concat( [ polygonPoints[ 0 ] ] ), 'Polygon', {
				points: polygonPoints,
				type: 'points',
				closed: true,
				indices: polygonPoints.map( ( _, index ) => index )
			} );
		}
		drawingStart = null;
		drawingPoints = [];
		clearPreview();
		commitPendingDrawings();
		render();

	}

	function finishMeasureDrawing( point ) {

		if ( drawingPoints.length === 0 && ! drawingStart ) return false;
		if ( point && ( drawingPoints.length === 0 || drawingPoints[ drawingPoints.length - 1 ].distanceTo( point ) > 0.001 ) ) {
			drawingPoints.push( point.clone() );
		}
		if ( drawingPoints.length < 2 ) return false;

		addMeasurePolyline( drawingPoints.map( vertex => vertex.clone() ) );
		commitPendingDrawings();
		drawingStart = null;
		drawingPoints = [];
		clearPreview();
		render();
		return true;

	}

	function finishPointDrawing( point ) {

		const duplicateTolerance = drawingMode === 'arc' && point ? getArcTolerance( [ drawingPoints[ drawingPoints.length - 1 ] || point, point ] ) : 0.001;
		if ( point && ( drawingPoints.length === 0 || drawingPoints[ drawingPoints.length - 1 ].distanceTo( point ) > duplicateTolerance ) ) drawingPoints.push( point.clone() );
		if ( drawingMode === 'arc' && drawingPoints.length < 3 ) return;
		if ( drawingMode === 'measure' ) {
			finishMeasureDrawing( point );
			return;
		}
		if ( drawingPoints.length < 2 ) return;

		if ( drawingMode === 'arc' && drawingPoints.length >= 3 ) {
			if ( ! addArc( drawingPoints.slice( 0, 3 ) ) ) {
				drawingPoints = drawingPoints.slice( 0, 2 );
				drawingStart = drawingPoints[ 0 ] || null;
				updatePreview( drawingPoints );
				signals.modifyPromptChanged.dispatch( 'ARC: points are collinear; specify a different end point' );
				return;
			}
			drawingStart = null;
			drawingPoints = [];
			clearPreview();
			commitPendingDrawings();
			clearSnapPreview( true );
			render();
			return;
		}

		if ( drawingMode === 'line' ) {
			const start = drawingPoints[ drawingPoints.length - 2 ];
			const end = drawingPoints[ drawingPoints.length - 1 ];
			addLine( [ start, end ], 'Line' );
			commitPendingDrawings();
			drawingStart = null;
			drawingPoints = [];
			clearPreview();
			clearSnapPreview( true );
			render();
			return;
		}

		if ( drawingMode === 'polygon' ) {
				const polygonPoints = drawingPoints.map( point => point.clone() );
				addLine( polygonPoints.concat( [ polygonPoints[ 0 ] ] ), 'Polygon', {
					points: polygonPoints,
					type: 'points',
					closed: true,
					indices: polygonPoints.map( ( _, index ) => index )
				} );
		} else if ( drawingMode === 'spline' ) {
			addLine( getSplinePoints( drawingPoints ), 'Spline', { points: drawingPoints.map( point => point.clone() ), type: 'spline' } );
		} else if ( drawingMode === 'leader' ) {
			const leaderPoints = getLeaderPoints( drawingPoints );
			addLine( leaderPoints, 'Leader', { points: leaderPoints.map( point => point.clone() ), type: 'points' } );
		} else {
			if ( drawingMode !== 'measure' ) addLine( drawingPoints, drawingMode === 'polyline' ? 'Polyline' : 'Line' );
		}

		drawingStart = null;
		drawingPoints = [];
		clearPreview();
		commitPendingDrawings();
		clearSnapPreview( true );
		render();

	}

	function acceptDrawingPoint( point ) {
		if ( ! point || ! [ 'line', 'polyline', 'polygon', 'spline', 'leader', 'arc', 'measure', 'area', 'point', 'dimension', 'circle' ].includes( drawingMode ) ) return false;
		if ( drawingMode === 'point' ) {
			const [ markerPoint ] = getPointMarkerPoints( point );
			const marker = new THREE.Points(
				new THREE.BufferGeometry().setFromPoints( [ markerPoint ] ),
				new THREE.PointsMaterial( { color: drawingStyle.lineColor, size: 9, sizeAttenuation: false, depthTest: false } )
			);
			marker.name = 'Point';
			marker.userData.drawType = 'point';
			marker.userData.lineColor = drawingStyle.lineColor;
			sceneHelpers.add( marker );
			pendingDrawings.push( marker );
			commitPendingDrawings();
			drawingStart = null;
			drawingPoints = [];
			clearPreview();
			render();
			return true;
		}
		if ( drawingMode !== 'measure' ) {
			livePreviewMeasurements = false;
			hidePreviewMeasurements();
		}
		if ( drawingMode === 'arc' && continuingArc && lastArcContinuation ) {
			const start = lastArcContinuation.end.clone();
			const direction = start.clone().add( lastArcContinuation.tangent );
			const finished = finishConstructedArc( [ start, point.clone(), direction ], null, 'sed' );
			if ( ! finished ) {
				drawingStart = start;
				drawingPoints = [ start.clone() ];
				updatePreview( [ start, point.clone() ] );
				signals.modifyPromptChanged.dispatch( 'ARC: endpoint cannot make a tangent continuation; choose another endpoint' );
				return true;
			}
			continuingArc = false;
			drawingStart = null;
			drawingPoints = [];
			clearPreview();
			commitPendingDrawings();
			render();
			return true;
		}
		const duplicateTolerance = drawingMode === 'arc' && point ? getArcTolerance( [ drawingPoints[ drawingPoints.length - 1 ] || point, point ] ) : 0.001;
		if ( drawingPoints.length === 0 || drawingPoints[ drawingPoints.length - 1 ].distanceTo( point ) > duplicateTolerance ) drawingPoints.push( point.clone() );
		drawingStart = drawingPoints[ 0 ] || null;
		if ( drawingMode === 'arc' ) {
			const valueMethods = [ 'sca', 'scl', 'sea', 'ser', 'csa', 'csl' ];
			if ( valueMethods.includes( drawingArcMethod ) && drawingPoints.length === 2 ) {
				clearPreview();
				render();
				return true;
			}
			if ( drawingPoints.length === 3 ) {
				if ( ! finishConstructedArc( drawingPoints ) ) {
					drawingPoints = drawingPoints.slice( 0, 2 );
					drawingStart = drawingPoints[ 0 ] || null;
					updatePreview( drawingPoints );
					signals.modifyPromptChanged.dispatch( 'ARC: invalid points for this construction method; specify another point' );
					return true;
				}
				drawingStart = null;
				drawingPoints = [];
				clearPreview();
				commitPendingDrawings();
				render();
				return true;
			}
			updatePreview( drawingPoints );
			return true;
		}
		if ( drawingMode === 'circle' && drawingPoints.length === 2 ) {
			addCircle( drawingPoints[ 0 ], drawingPoints[ 1 ] );
			drawingStart = null;
			drawingPoints = [];
			clearPreview();
			commitPendingDrawings();
			render();
			return true;
		}
		if ( drawingMode === 'dimension' && drawingPoints.length === 3 ) {
			addApartmentSymbol( 'dimension', drawingPoints[ 0 ], drawingPoints[ 1 ], drawingPoints[ 2 ] );
			drawingStart = null;
			drawingPoints = [];
			clearPreview();
			commitPendingDrawings();
			render();
			return true;
		}
		if ( drawingMode === 'line' && drawingPoints.length === 2 ) finishPointDrawing( point );
		else if ( drawingMode === 'arc' && drawingPoints.length === 3 ) finishPointDrawing( point );
		else if ( drawingMode !== 'dimension' ) updatePreview( drawingPoints );
		return true;
	}

	function getSelectableObject( intersection ) {
		let object = intersection?.object;
		if ( ! object ) return null;
		if ( object.userData?.odaMergedRender ) {
			const sourceIds = object.geometry?.getAttribute( 'odaSourceId' );
			let vertexIndex = intersection.index;
			if ( object.isMesh && Number.isInteger( intersection.faceIndex ) ) {
				const index = object.geometry.index;
				vertexIndex = index ? index.getX( intersection.faceIndex * 3 ) : intersection.faceIndex * 3;
			}
			else if ( object.isLine && object.geometry.index && Number.isInteger( vertexIndex ) ) {
				vertexIndex = object.geometry.index.getX( vertexIndex );
			}
			if ( ! sourceIds || ! Number.isInteger( vertexIndex ) ) return null;
			const sourceId = sourceIds.getX( vertexIndex );
			object = object.odaMergeSources?.[ sourceId ];
			if ( ! object ) return null;
		}
		let selectedGroup = null;
		for ( let current = object; current && current !== scene; current = current.parent ) if ( current.userData?.drawType === 'drawing-group' ) selectedGroup = current;
		if ( selectedGroup ) return selectedGroup;
		if ( object.userData.object !== undefined ) return object.userData.object;
		while ( object.parent !== null && object.parent !== scene ) {
			if ( object.parent.userData?.drawType === 'apartment-symbol' ) {
				object = object.parent;
				continue;
			}
			if ( ! object.userData?.odaDrawingRole && hasTrimTextMetadata( object.parent ) && object.parent.children?.length ) {
				object = object.parent;
				continue;
			}
			if ( object.userData?.editData ) return object;
			if ( object.parent.userData?.editData || object.parent.userData?.drawType !== undefined ) object = object.parent;
			else break;
		}
		return object;
	}

	let nativeBlockSelectionGroups = null, nativeBlockSelectionRevision = -1;
    const nativeBlockKeyCache=new WeakMap();
	editor.getCadBlockSelectionKey = object => {
        const data=object?.userData || {}, entity=data.cadSourceEntity || {};
        const path=data.cadInstancePath || data.drawingDescriptor?.source?.instancePath || [];
        if(!path.length)return null;
        const paths=scene.userData.cadExplodedBlockPaths;
        const cached=nativeBlockKeyCache.get(object);
        if(cached && cached.paths===paths && cached.path===path && cached.source===entity.sourceId)return cached.key;
        const exploded=new Set(paths || []);
        for(let depth=1;depth<=path.length;depth++) {
            const key=JSON.stringify([entity.sourceId || '',path.slice(0,depth)]);
            if(!exploded.has(key)){nativeBlockKeyCache.set(object,{paths,path,source:entity.sourceId,key});return key;}
        }
        return null;
    };
	function getSelectionObjects( object ) {
		if ( ! object ) return [];
        const blockKey=editor.getCadBlockSelectionKey(object);
        if(blockKey){
            if(nativeBlockSelectionRevision!==geometryRevision){
                nativeBlockSelectionGroups=new Map();nativeBlockSelectionRevision=geometryRevision;
                scene.traverse(candidate=>{
                    if(!candidate.geometry || candidate.userData?.odaMergedRender)return;
                    const key=editor.getCadBlockSelectionKey(candidate);if(!key)return;
                    if(!nativeBlockSelectionGroups.has(key))nativeBlockSelectionGroups.set(key,[]);
                    nativeBlockSelectionGroups.get(key).push(candidate);
                });
            }
            const members=(nativeBlockSelectionGroups?.get(blockKey)||[]).filter(isSelectionSourceVisible);
            if(members.length)return members;
        }
		if ( object.userData?.cadDisplayOnly ) return [ object ];
		if ( object.userData?.odaEditorCreated || object.userData?.nativeTextSourceHandle ) return [ object ];
		if ( isBlockTextFragment( object.userData ) ) return [ object ];
		// ODA entities can be split into several optimized GLTF source nodes. Keep
		// the whole CAD entity selectable so its contours highlight and transform
		// together; the editor deduplicates these fragments for its UI count.
		for ( let parent = object; parent && parent !== scene; parent = parent.parent ) {
			if ( ! object.userData?.odaDrawingRole && hasTrimTextMetadata( parent ) && parent.children?.length ) return [ parent ];
		}
		let scope = object;
		while ( scope.parent && scope.parent !== scene ) scope = scope.parent;
		const getEntityIdentity = candidate => {
			for ( let current = candidate; current && current !== scene; current = current.parent ) {
				if ( current === scope && candidate !== scope ) break;
				const data = current.userData || {};
				const extras = data.extras || {};
				for ( const key of [ 'drawingEntityId', 'handle', 'entityId', 'entity_id', 'objectId', 'object_id', 'persistentId', 'persistent_id', 'guid' ] ) {
					const value = data[ key ] ?? extras[ key ];
					if ( value !== undefined && value !== null && String( value ).trim() !== '' ) {
						const source = data.drawingDescriptor?.source || {};
						const instancePath = source.instancePath ?? data.instancePath ?? extras.instancePath ?? [];
						const role = candidate.userData?.odaDrawingRole || data.odaDrawingRole || 'entity';
						return getDrawingEntityGroupKey( { key, value, instancePath, role } );
					}
				}
			}
			return null;
		};
		const identity = getEntityIdentity( object );
		if ( identity ) {
			let groups = selectionEntityGroups.get( scope );
			if ( ! groups ) {
				groups = new Map();
				scope.traverse( candidate => {
					if ( candidate.userData?.odaMergedRender || ! candidate.geometry ) return;
					const candidateIdentity = getEntityIdentity( candidate );
					if ( ! candidateIdentity ) return;
					if ( ! groups.has( candidateIdentity ) ) groups.set( candidateIdentity, [] );
					groups.get( candidateIdentity ).push( candidate );
				} );
				selectionEntityGroups.set( scope, groups );
			}
			const matches = groups.get( identity ) || [];
			if ( matches.length ) return matches;
		}
		return [ object ];
	}

	function isSelectionSourceVisible( object ) {
		// Batched sources have visible=false while their GPU record remains
		// visible. Detached sources must never remain eligible for stale snaps.
		if ( object?.odaMergedRecord && ! object.odaMergedRecord.visible ) return false;
		for ( let current = object?.odaMergedRecord ? object.parent : object; current && current !== scene; current = current.parent ) if ( ! current.visible ) return false;
		let root = object;
		while ( root?.parent ) root = root.parent;
		return root === scene;
	}

	const highlightedBatchRecords = new Set();
	const highlightedWholeBatches = new Set();
	function setBatchHighlight( record, selected ) {
		const attribute = record.renderObject?.geometry?.getAttribute( 'odaSelection' );
		if ( ! attribute ) return false;
		attribute.array.fill( selected ? 1 : 0, record.vertexOffset, record.vertexOffset + record.vertexCount );
		attribute.addUpdateRange( record.vertexOffset, record.vertexCount );
		attribute.needsUpdate = true;
		return true;
	}

	function updateSelectionHighlight( roots = selectedObjects ) {
		const version = ++ selectionHighlightVersion;
		editor.highlightCadDisplaySelection?.( roots );
		for ( const batch of highlightedWholeBatches ) batch.material.odaSelectionOverride.value = 0;
		highlightedWholeBatches.clear();
		for ( const record of highlightedBatchRecords ) setBatchHighlight( record, false );
		highlightedBatchRecords.clear();
		const bulkSelection = roots.length > 64 || roots.some( root => root?.children?.length > 64 );
		// A selected ancestor owns every source in its child batches. Switch one
		// uniform per batch instead of uploading millions of selection flags.
		if ( bulkSelection ) {
			for ( const root of roots ) root?.traverse?.( batch => {
				if ( ! batch.isMesh && batch.userData?.odaMergedRender && batch.material?.odaSelectionOverride && isSelectionSourceVisible( batch ) ) {
					batch.material.odaSelectionOverride.value = 1;
					highlightedWholeBatches.add( batch );
				}
			} );
		}
		for ( const overlay of clearChildren( selectionHighlight ) ) {
			if ( overlay.userData.disposeGeometry ) overlay.geometry?.dispose();
			if ( overlay.userData.disposeMaterial ) overlay.material?.dispose();
		}
		selectionLineMaterial.resolution.set( Math.max( 1, container.dom.offsetWidth ), Math.max( 1, container.dom.offsetHeight ) );
		const meshes = [];
		const lines = [];
		const fastBounds = [];
		for ( const root of ( roots || [] ).slice( 0, 1 ) ) {
			if ( root?.userData?.cadPersistentText || root?.userData?.cadSelectionOnly ) continue;
			if ( ! root?.parent || ! isSelectionSourceVisible( root ) ) continue;
			root.updateWorldMatrix( true, false );
			const bounds = new THREE.Box3().setFromObject( root );
			if ( bounds.isEmpty() ) continue;
			const isMarkupText = root.userData?.drawType === 'text' && root.userData?.editData?.type === 'textBox';
			if ( isMarkupText ) continue;
			const helper = new THREE.Box3Helper( bounds, 0xff7a00 );
			helper.userData.disposeGeometry = true;
			helper.userData.disposeMaterial = true;
			helper.renderOrder = 1000;
			helper.userData.highlightRoot = root;
			selectionHighlight.add( helper );
			fastBounds.push( helper );
		}
		selectionHighlight.visible = ( roots || [] ).length > 0 || selectionHighlight.children.length > 0;
		// Show a cheap bounds outline immediately while detailed CAD edges build in
		// small animation-frame slices. Large selections no longer look unselected
		// while their contour highlight is being prepared.
		render();
		const addMeshOutlines = () => {
			if ( version !== selectionHighlightVersion ) return;
			const startedAt = performance.now();
			while ( ( meshes.length > 0 || lines.length > 0 ) && performance.now() - startedAt < 5 ) {
				if ( meshes.length === 0 ) {
					const source = lines.shift();
					if ( ! source?.parent || ! isSelectionSourceVisible( source ) ) continue;
					const lineGeometry = getWebViewerLineGeometry( source );
					if ( ! lineGeometry ) continue;
					const overlay = new Wireframe( lineGeometry, selectionLineMaterial );
					overlay.visible = false;
					addSelectionOverlay( source, overlay );
					continue;
				}
				const source = meshes.shift();
				if ( ! source?.parent || ! isSelectionSourceVisible( source ) ) continue;
				const edgeGeometry = getSelectionEdgeGeometry( source );
				if ( ! edgeGeometry ) continue;
				const overlay = new Wireframe( edgeGeometry, selectionLineMaterial );
				overlay.visible = false;
				addSelectionOverlay( source, overlay );
			}
			if ( meshes.length === 0 && lines.length === 0 ) {
				const overlays = selectionHighlight.children.filter( child => child.userData.highlightSource );
				for ( const overlay of overlays ) overlay.visible = true;
				const batchable=overlays.filter(overlay=>overlay.geometry?.attributes.instanceStart);
				if ( batchable.length > 32 ) {
					const batch = createDrawingSelectionBatch( batchable, selectionLineMaterial );
					if ( batch ) {
						removeChildren( selectionHighlight, batchable );
						selectionHighlight.add( batch );
					}
				}
				for ( const helper of fastBounds ) {
					selectionHighlight.remove( helper );
					helper.geometry.dispose();
					helper.material.dispose();
				}
			}
			selectionHighlight.visible = selectionHighlight.children.length > 0;
			render();
			if ( meshes.length > 0 || lines.length > 0 ) scheduleDrawingTask( addMeshOutlines );
		};
		// Reuse merged line geometry for bulk selections. Filled meshes keep their
		// original colors while their boundary overlays build in slices.
		const collectStack = ( roots || [] ).slice().reverse();
		const collected = new Set();
		const collectSelectionGeometry = () => {
			if ( version !== selectionHighlightVersion ) return;
			const startedAt = performance.now();
			while ( collectStack.length > 0 && performance.now() - startedAt < 5 ) {
				const source = collectStack.pop();
				if ( ! source || collected.has( source.id ) ) continue;
				collected.add( source.id );
				if ( source.userData?.odaMergedRender ) continue;
				if ( source.userData?.cadPersistentText || source.userData?.cadSelectionOnly ) continue;
				for ( let index = source.children.length - 1; index >= 0; index -- ) collectStack.push( source.children[ index ] );
				// Display tiles are batched: flag their vertices in the batch instead of
				// adding one overlay object (one draw call) per selected entity.
				if ( source.userData?.cadDisplayOnly && source.odaMergedRecord && isSelectionSourceVisible( source ) && setBatchHighlight( source.odaMergedRecord, true ) ) {
					highlightedBatchRecords.add( source.odaMergedRecord );
					continue;
				}
				if ( source.userData?.cadDisplayOnly && source.geometry && isSelectionSourceVisible( source ) ) {
					const material = source.isMesh ? new THREE.MeshBasicMaterial({color:0xff7a00,transparent:true,opacity:.3,depthWrite:false,side:THREE.DoubleSide}) : new THREE.LineBasicMaterial({color:0xff7a00,depthWrite:false,toneMapped:false});
					const overlay = source.isMesh ? new THREE.Mesh(source.geometry,material) : new THREE.LineSegments(source.geometry,material);
					overlay.userData.disposeMaterial=true;addSelectionOverlay(source,overlay);continue;
				}
				if ( bulkSelection && source.odaMergedRecord && highlightedWholeBatches.has( source.odaMergedRecord.renderObject ) ) continue;
				if ( bulkSelection && ! source.isMesh && source.odaMergedRecord && isSelectionSourceVisible( source ) && setBatchHighlight( source.odaMergedRecord, true ) ) {
					highlightedBatchRecords.add( source.odaMergedRecord );
					continue;
				}
				if ( source.userData?.textBoxFrame ) continue;
				if ( source.userData?.cadText && source.material?.map ) {
                    const overlay=new THREE.Mesh(source.geometry,textSelectionMaterial(source.material.map));
                    overlay.userData.disposeMaterial=true;addSelectionOverlay(source,overlay);continue;
                }
                if ( source.userData?.markupTextOutline && source.material?.map ) {
					ensureAuthoredTextVectors( source.parent ).then( changed => { if ( changed ) { updateSelectionHighlight( selectedObjects ); render(); } } ).catch( error => transformPrompt( error.message ) );
					continue;
				}
				if ( source.isPoints ) continue;
				if ( isTextFillLineOverlay( source ) ) continue;
				if ( ! isSelectionSourceVisible( source ) || ( ! source.isMesh && ! source.isLine && ! source.isLineSegments && ! source.isPoints ) ) continue;
				if ( source.isMesh && source.geometry ) meshes.push( source );
				else if ( source.geometry?.getAttribute( 'position' ) ) lines.push( source );
			}
			if ( collectStack.length > 0 ) scheduleDrawingTask( collectSelectionGeometry );
			else if ( meshes.length > 0 || lines.length > 0 ) scheduleDrawingTask( addMeshOutlines );
			else {
				for ( const helper of fastBounds ) {
					selectionHighlight.remove( helper );
					helper.geometry.dispose();
					helper.material.dispose();
				}
				selectionHighlight.visible = selectionHighlight.children.length > 0;
				render();
			}
		};
		if ( collectStack.length > 0 ) scheduleDrawingTask( collectSelectionGeometry );
	}

	function updateSelectionHighlightGeometry( root ) {
		if ( ! root?.parent ) return;
		if ( selectionHighlight.children.some( child => child.odaSyncSelectionBatch ) ) { updateSelectionHighlight(); return; }
		root.updateWorldMatrix( true, false );
		const bounds = new THREE.Box3().setFromObject( root );
		for ( const overlay of selectionHighlight.children ) {
			if ( overlay.isBox3Helper && overlay.box ) {
				overlay.box.copy( bounds );
				overlay.updateMatrixWorld( true );
				continue;
			}
			const source = overlay.userData.highlightSource;
			let belongsToRoot = source === root;
			for ( let parent = source?.parent; ! belongsToRoot && parent; parent = parent.parent ) belongsToRoot = parent === root;
			// A grouped text contour also depends on the other source fragments.
			if ( ! belongsToRoot ) for ( const fragment of selectionTextGroupBoundaryCache.get( source )?.sources || [] ) {
				for ( let current = fragment; ! belongsToRoot && current && current !== scene; current = current.parent ) belongsToRoot = current === root;
			}
			if ( ! belongsToRoot ) continue;
			if ( source.userData?.markupTextOutline && overlay.isMesh ) { overlay.geometry = source.geometry; continue; }
			const geometry = source.isMesh ? getSelectionEdgeGeometry( source ) : getWebViewerLineGeometry( source );
			if ( geometry ) overlay.geometry = geometry;
		}
		render();
	}

	function getSelectionEdgeGeometry( source ) {
		const geometry = source.geometry;
		if(source.userData.fillRegion){
			if(selectionEdgeCache.has(geometry))return selectionEdgeCache.get(geometry);
			const positions=[],region=source.userData.fillRegion;
			for(const ring of [region.outer,...region.holes])for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length];positions.push(a[0],0,a[1],b[0],0,b[1]);}
			const outline=new LineSegmentsGeometry().setPositions(positions);selectionEdgeCache.set(geometry,outline);return outline;
		}
        const prepared=geometry.getAttribute('cadTextContourPosition');
        if(prepared){
            if(!selectionEdgeCache.has(geometry))selectionEdgeCache.set(geometry,new LineSegmentsGeometry().setPositions(prepared.array));
            return selectionEdgeCache.get(geometry);
        }

		const isTextMesh = isTextSelectionSource( source ) || isLikelyTextMesh( source, geometry );
		if ( isTextMesh ) {
			const fragments = getSelectionObjects( source ).filter( object => object.isMesh && isSelectionSourceVisible( object ) && ( isTextSelectionSource( object ) || isLikelyTextMesh( object, object.geometry ) ) );
			if ( fragments.length > 1 ) {
				// One overlay owns the whole entity's contour. Drawing each source
				// separately exposes the GLTF split through the middle of a letter.
				if ( source !== fragments[ 0 ] ) return null;
				source.updateWorldMatrix( true, false );
				const inverse = new THREE.Matrix4().copy( source.matrixWorld ).invert();
				const snapshots = fragments.map( object => {
					object.updateWorldMatrix( true, false );
					return { geometry: object.geometry, position: object.geometry.attributes.position.version, index: object.geometry.index?.version, start: object.geometry.drawRange.start, count: object.geometry.drawRange.count, matrix: new THREE.Matrix4().multiplyMatrices( inverse, object.matrixWorld ) };
				} );
				let cache = selectionTextGroupBoundaryCache.get( source );
				if ( ! cache || snapshots.length !== cache.snapshots.length || snapshots.some( ( entry, index ) => {
					const previous = cache.snapshots[ index ];
					return entry.geometry !== previous.geometry || entry.position !== previous.position || entry.index !== previous.index || entry.start !== previous.start || entry.count !== previous.count || ! entry.matrix.equals( previous.matrix );
				} ) ) {
					const segments = getMeshGroupBoundarySegments( fragments, 1e-3 );
					if ( segments !== null ) {
						cache?.geometry.dispose();
						cache = { snapshots, sources: fragments, geometry: new LineSegmentsGeometry().setPositions( segments ) };
						selectionTextGroupBoundaryCache.set( source, cache );
					}
				}
				if ( cache ) return cache.geometry;
			}
		}
		if ( isTextMesh || ( source.isMesh && isPlanarSelectionGeometry( geometry ) ) ) {
			const boundaryGeometry = getSelectionTextBoundaryGeometry( geometry, isTextMesh );
			if ( boundaryGeometry ) return boundaryGeometry;
			// EdgesGeometry exposes every tessellation edge when an imported text
			// mesh has duplicated front/back faces. Keep text selection free of the
			// internal triangle web instead of falling back to that noisy outline.
			if ( isTextMesh ) return new LineSegmentsGeometry().setPositions( [] );
		}
		if ( selectionEdgeCache.has( geometry ) ) return selectionEdgeCache.get( geometry );
		const edges = new THREE.EdgesGeometry( geometry, 89 );
		const lineGeometry = new LineSegmentsGeometry().fromEdgesGeometry( edges );
		edges.dispose();
		selectionEdgeCache.set( geometry, lineGeometry );
		return lineGeometry;
	}

	function isPlanarSelectionGeometry( geometry ) {
		if ( ! geometry.boundingBox ) geometry.computeBoundingBox();
		const size = geometry.boundingBox?.getSize( new THREE.Vector3() );
		if ( ! size ) return false;
		const dimensions = [ size.x, size.y, size.z ];
		const largest = Math.max( ...dimensions );
		return largest > 0 && Math.min( ...dimensions ) <= Math.max( largest * 1e-5, 1e-6 );
	}

	function isLikelyTextMesh( source, geometry ) {
		if ( ! /^mesh_\d+$/i.test( source.name || '' ) || ! isPlanarSelectionGeometry( geometry ) ) return false;
		const position = geometry.getAttribute( 'position' );
		if ( ! position || position.count < 24 ) return false;
		const size = geometry.boundingBox.getSize( new THREE.Vector3() );
		const dimensions = [ size.x, size.y, size.z ];
		const largest = Math.max( ...dimensions );
		const planarDimensions = dimensions.filter( dimension => dimension > Math.max( largest * 1e-5, 1e-6 ) ).sort( ( first, second ) => first - second );
		return planarDimensions.length === 2 && planarDimensions[ 1 ] / planarDimensions[ 0 ] >= 1.8;
	}

	function isTextSelectionSource( source ) {
		for ( let current = source; current && current !== scene; current = current.parent ) {
			if ( hasTrimTextMetadata( current ) ) return true;
		}
		return false;
	}

	function isTextFillLineOverlay( source ) {
		if ( ! source.isLine && ! source.isLineSegments ) return false;
		// SHX/MTEXT may consist entirely of strokes. Suppress a line overlay
		// only when an actual text fill exists; density/aspect alone also matches
		// genuine stroke fonts and left their temporary bounding box highlighted.
		const lineBounds = new THREE.Box3().setFromObject( source );
		for ( let root = source.parent; root && root !== scene; root = root.parent ) {
			if ( ! isTextSelectionSource( root ) ) continue;
			let overlaysTextFill = false;
			root.traverse( candidate => {
				if ( overlaysTextFill || ! candidate.isMesh ) return;
				const fillBounds = new THREE.Box3().setFromObject( candidate );
				const fillSize = fillBounds.getSize( new THREE.Vector3() );
				const lineSize = lineBounds.getSize( new THREE.Vector3() );
				const scale = Math.max( fillSize.x, fillSize.y, fillSize.z );
				const tolerance = Math.max( scale * 1e-5, 1e-6 );
				let comparedAxes = 0;
				for ( const axis of [ 'x', 'y', 'z' ] ) {
					if ( fillSize[ axis ] <= tolerance ) {
						if ( lineSize[ axis ] > tolerance ) return;
						continue;
					}
					comparedAxes ++;
					const overlap = Math.max( 0, Math.min( lineBounds.max[ axis ], fillBounds.max[ axis ] ) - Math.max( lineBounds.min[ axis ], fillBounds.min[ axis ] ) );
					if ( overlap / fillSize[ axis ] < 0.85 || lineSize[ axis ] / fillSize[ axis ] < 0.85 || lineSize[ axis ] / fillSize[ axis ] > 1.15 ) return;
				}
				if ( comparedAxes >= 2 ) overlaysTextFill = true;
			} );
			if ( overlaysTextFill ) return true;
		}
		return false;
	}

	function getSelectionTextBoundaryGeometry( geometry, isTextMesh = false ) {
		let cache = selectionTextBoundaryCache.get( geometry );
		if ( ! cache ) { cache = {}; selectionTextBoundaryCache.set( geometry, cache ); }
		const cacheKey = isTextMesh ? 'text' : 'planar';
		if ( cache[ cacheKey ] ) return cache[ cacheKey ];
		const boundarySegments = getMeshBoundarySegments( geometry, isTextMesh ? 1e-3 : 1e-5 );
		if ( boundarySegments === null ) return null;
		const lineGeometry = new LineSegmentsGeometry().setPositions( boundarySegments );
		cache[ cacheKey ] = lineGeometry;
		return lineGeometry;
	}

	function getWebViewerLineGeometry( source ) {
		const geometry = source.geometry;
		const mode = source.isLineSegments ? 'segments' : source.isLineLoop ? 'loop' : 'strip';
		let cache = selectionLineGeometryCache.get( geometry );
		if ( ! cache ) { cache = {}; selectionLineGeometryCache.set( geometry, cache ); }
		if ( cache[ mode ] ) return cache[ mode ];
		const segments = getDrawingLinePositions( source );
		if ( segments.length === 0 ) return null;
		const lineGeometry = new LineSegmentsGeometry().setPositions( segments );
		cache[ mode ] = lineGeometry;
		return lineGeometry;
	}

	function addSelectionOverlay( source, overlay, disposeGeometry = false ) {
		source.updateWorldMatrix( true, false );
		overlay.name = `Selection outline: ${ source.name || source.type }`;
		overlay.matrixAutoUpdate = false;
		overlay.matrix.copy( source.matrixWorld );
		overlay.matrixWorld.copy( source.matrixWorld );
		overlay.frustumCulled = false;
		overlay.renderOrder = 1000;
		overlay.userData.highlightSource = source;
		overlay.userData.disposeGeometry = disposeGeometry;
		selectionHighlight.add( overlay );
	}

	function getTrimWorldPoints( object ) {
		object.updateWorldMatrix( true, false );
		const editData = object.userData.editData;
		if ( editData?.type === 'points' && ! editData.closed ) {
			return editData.points.map( point => point.clone().applyMatrix4( object.matrixWorld ) );
		}
		const position = object.geometry?.getAttribute( 'position' );
		if ( ! position ) return [];
		const indices = object.geometry.index;
		const count = indices ? indices.count : position.count;
		return Array.from( { length: count }, ( _, index ) => {
			const vertexIndex = indices ? indices.getX( index ) : index;
			return new THREE.Vector3( position.getX( vertexIndex ), position.getY( vertexIndex ), position.getZ( vertexIndex ) ).applyMatrix4( object.matrixWorld );
		} );
	}

	function getTrimCutterSegments( target ) {
		const segments = [];
		scene.updateMatrixWorld( true );
		const appendSegments = object => {
			if ( ! object.isLine || object === target || object.userData.drawType === 'text' ) return;
			const points = getTrimWorldPoints( object );
			const increment = object.isLineSegments ? 2 : 1;
			for ( let index = 0; index + 1 < points.length; index += increment ) segments.push( [ points[ index ], points[ index + 1 ] ] );
		};
		scene.traverseVisible( object => {
			if ( object.userData?.odaMergedRender ) {
				for ( const source of object.odaMergeSources || [] ) if ( source.odaMergedRecord?.visible ) appendSegments( source );
				return;
			}
			appendSegments( object );
		} );
		return segments;
	}

	function clearTrimSweepPreview() {
		trimOverlayPoints = [];
		trimStrokePath.setAttribute( 'd', '' );
		trimRemovedPath.setAttribute( 'd', '' );
		if ( trimPreviewFrame !== null ) {
			cancelAnimationFrame( trimPreviewFrame );
			trimPreviewFrame = null;
		}
		if ( ! trimSweepPreview ) return;
		sceneHelpers.remove( trimSweepPreview );
		trimSweepPreview.geometry.dispose();
		trimSweepPreview = null;
	}

	function trimBounds( points ) {
		const bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
		for ( const point of points ) {
			bounds.minX = Math.min( bounds.minX, point.x ); bounds.maxX = Math.max( bounds.maxX, point.x );
			bounds.minZ = Math.min( bounds.minZ, point.z ); bounds.maxZ = Math.max( bounds.maxZ, point.z );
		}
		return bounds;
	}

	function trimBoundsOverlap( first, second ) {
		return first.minX <= second.maxX && first.maxX >= second.minX && first.minZ <= second.maxZ && first.maxZ >= second.minZ;
	}

	function createTrimTargetIndex( targets ) {
		if ( targets.length < 128 ) return { query: () => targets };
		const bounds = targets.reduce( ( total, target ) => ( {
			minX: Math.min( total.minX, target.bounds.minX ), maxX: Math.max( total.maxX, target.bounds.maxX ),
			minZ: Math.min( total.minZ, target.bounds.minZ ), maxZ: Math.max( total.maxZ, target.bounds.maxZ )
		} ), { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity } );
		const size = Math.max( bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ, 1e-6 );
		const cellSize = size / 48;
		const cells = new Map();
		const overflow = [];
		const cellRange = target => ( {
			minX: Math.floor( target.minX / cellSize ), maxX: Math.floor( target.maxX / cellSize ),
			minZ: Math.floor( target.minZ / cellSize ), maxZ: Math.floor( target.maxZ / cellSize )
		} );
		const keyFor = ( x, z ) => `${ x },${ z }`;
		for ( const target of targets ) {
			const range = cellRange( target.bounds );
			const cellCount = ( range.maxX - range.minX + 1 ) * ( range.maxZ - range.minZ + 1 );
			if ( cellCount > 64 ) { overflow.push( target ); continue; }
			for ( let x = range.minX; x <= range.maxX; x ++ ) for ( let z = range.minZ; z <= range.maxZ; z ++ ) {
				const key = keyFor( x, z );
				if ( ! cells.has( key ) ) cells.set( key, [] );
				cells.get( key ).push( target );
			}
		}
		return {
			query: search => {
				const range = cellRange( search );
				const cellCount = ( range.maxX - range.minX + 1 ) * ( range.maxZ - range.minZ + 1 );
				if ( cellCount > 128 ) return targets;
				const result = new Set( overflow );
				for ( let x = range.minX; x <= range.maxX; x ++ ) for ( let z = range.minZ; z <= range.maxZ; z ++ ) {
					for ( const target of cells.get( keyFor( x, z ) ) || [] ) result.add( target );
				}
				return result;
			}
		};
	}

	function trimStrokeIntersectsPolygon( polygon, strokePoints ) {
		if ( polygon.length < 3 ) return false;
		const inside = point => {
			let result = false;
			for ( let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index ++ ) {
				const first = polygon[ index ];
				const second = polygon[ previous ];
				if ( ( first.z > point.z ) !== ( second.z > point.z ) && point.x < ( second.x - first.x ) * ( point.z - first.z ) / ( second.z - first.z ) + first.x ) result = ! result;
			}
			return result;
		};
		if ( strokePoints.some( inside ) ) return true;
		for ( let index = 1; index < strokePoints.length; index ++ ) {
			for ( let edge = 0; edge < polygon.length; edge ++ ) {
				if ( trimLineIntersectsStroke( [ polygon[ edge ], polygon[ ( edge + 1 ) % polygon.length ] ], strokePoints[ index - 1 ], strokePoints[ index ] ) ) return true;
			}
		}
		return false;
	}

	function getTrimTextTarget( object ) {
		const bounds = getTextEditBoundsPoints( object );
		if ( ! bounds ) return null;
		object.updateWorldMatrix( true, false );
		const corners = [
			new THREE.Vector3( bounds[ 0 ].x, 0, bounds[ 0 ].z ), new THREE.Vector3( bounds[ 1 ].x, 0, bounds[ 0 ].z ),
			new THREE.Vector3( bounds[ 1 ].x, 0, bounds[ 1 ].z ), new THREE.Vector3( bounds[ 0 ].x, 0, bounds[ 1 ].z )
		].map( point => object.localToWorld( point ) ).map( point => ( { x: point.x, z: point.z } ) );
		const identity = ensureDrawingIdentity( object, getDrawingLayerForObject( object ) );
		return { kind: 'text', object, sourceKey: identity.entityId, polygon: corners, bounds: trimBounds( corners ), segments: [] };
	}

	function hasTrimTextMetadata( object ) {
		if ( object?.userData?.cadCoordinates || /\.(?:dwg|dxf|cadview)$/i.test(object?.name || '') ) return false;
		if ( object?.userData?.odaDrawingRole ) return object.userData.odaDrawingRole === 'text';
		const entityType = String( object?.userData?.entityType || object?.userData?.type || '' ).toUpperCase();
		return object?.userData?.drawType === 'text' || typeof object?.userData?.text === 'string' || [ 'TEXT', 'MTEXT', 'ACDBTEXT', 'ACDBMTEXT' ].includes(entityType) || /(^|[^A-Z])(M?TEXT|ANNOTATION)([^A-Z]|$)/i.test( object?.name || '' );
	}

	function getDrawingLayerForObject( object ) {
		const ancestry = [];
		for ( let parent = object?.parent; parent && parent !== scene; parent = parent.parent ) ancestry.unshift( parent );
		let inheritedLayer = '';
		for ( const parent of ancestry ) inheritedLayer = getDrawingLayerName( parent, inheritedLayer ) || inheritedLayer;
		return getDrawingLayerName( object, inheritedLayer ) || 'ODA_MARKUP';
	}

	function clearMergedRenderMarker( object ) {
		// Trimmed geometry is a standalone replacement. Keeping this marker makes
		// the picker treat it as an optimized batch and look for missing sources.
		if ( object.userData?.odaMergedRender ) delete object.userData.odaMergedRender;
	}

	function getTrimReplacementMaterial( object ) {
		const original = object.odaMergedOriginalMaterial || object.material;
		const material = Array.isArray( original ) ? original.map( item => item.clone() ) : original.clone();
		for ( const item of Array.isArray( material ) ? material : [ material ] ) item.colorWrite = true;
		return material;
	}

	function buildTrimSpatialCache( onComplete ) {
		if ( trimSpatialCache ) { onComplete?.(); return; }
		if ( onComplete ) trimCacheBuildCallbacks.push( onComplete );
		if ( trimSpatialCacheBuilding ) return;
		trimSpatialCacheBuilding = true;
		// Let the first pointer movement paint before doing any scene-wide work.
		setTimeout( () => {
			const objects = [];
			const visitStack = scene.children.slice();
			const targets = [];
			const segments = [];
			const segmentsByObject = new Map();
			let objectIndex = 0;
			const processChunk = () => {
				const chunkStart = performance.now();
				while ( objectIndex < objects.length && performance.now() - chunkStart < 7 ) {
					const object = objects[ objectIndex ++ ];
					object.updateWorldMatrix( true, false );
					const world = getTrimWorldPoints( object ).map( point => ( { x: point.x, z: point.z } ) );
					const identity = ensureDrawingIdentity( object, getDrawingLayerForObject( object ) );
					const sourceKey = identity.entityId;
					const objectSegments = [];
					const increment = object.isLineSegments ? 2 : 1;
					segmentsByObject.set( object, objectSegments );
					for ( let index = 0; index + 1 < world.length; index += increment ) {
						const points = [ world[ index ], world[ index + 1 ] ];
						const segment = { object, sourceKey, points, bounds: trimBounds( points ) };
						segments.push( segment );
						objectSegments.push( segment );
					}
					if ( object.isLineSegments ) objectSegments.forEach( segment => targets.push( { object, sourceKey, points: segment.points, bounds: segment.bounds, segments: [ segment ] } ) );
					else if ( world.length >= 2 ) targets.push( { object, sourceKey, points: world, bounds: trimBounds( world ), segments: objectSegments } );
				}
				if ( objectIndex < objects.length ) { requestAnimationFrame( processChunk ); return; }
				trimSpatialCacheBuilding = false;
				if ( drawingMode === 'trim' || drawingMode === 'eraser' ) {
					trimSpatialCache = { targets, segments, segmentsByObject, targetIndex: createTrimTargetIndex( targets ), segmentIndex: createTrimTargetIndex( segments ) };
					trimPreviewTargets = new Set();
					trimPreviewStrokes = new Map();
					const strokePoints = trimStrokeReleased && trimPendingStrokePoints ? trimPendingStrokePoints : drawingPoints;
					for ( let index = 1; index < strokePoints.length; index ++ ) collectTrimTargetsForSegment( strokePoints[ index - 1 ], strokePoints[ index ] );
					const callbacks = trimCacheBuildCallbacks.splice( 0 );
					for ( const callback of callbacks ) callback();
					scheduleTrimSweepPreview();
				} else trimCacheBuildCallbacks = [];
			};
			const collectObjectsChunk = () => {
				const chunkStart = performance.now();
				while ( visitStack.length && performance.now() - chunkStart < 7 ) {
					const object = visitStack.pop();
					if ( drawingMode === 'eraser' && ! object.userData?.odaMergedRender ) {
						if ( ! isSelectionSourceVisible( object ) ) continue;
						if ( object.isMesh && object.geometry && ! object.userData?.textBoxFrame ) {
							const box = new THREE.Box3().setFromObject( object );
							targets.push( { kind: 'mesh', object, bounds: { minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z }, segments: [] } );
							continue;
						}
						if ( hasTrimTextMetadata( object ) && ! object.geometry ) {
							for ( const child of object.children ) visitStack.push( child );
							continue;
						}
					}
					if ( object.userData?.odaMergedRender ) {
						for ( const source of object.odaMergeSources || [] ) {
							if ( source.odaMergedRecord?.visible && source.isLine && source.userData.drawType !== 'text' ) objects.push( source );
						}
						continue;
					}
					if ( ! object.visible ) continue;
					const isTextRoot = hasTrimTextMetadata( object ) || ( object.isSprite && ! hasTrimTextMetadata( object.parent ) );
					if ( isTextRoot ) {
						const textTarget = getTrimTextTarget( object );
						if ( textTarget ) targets.push( textTarget );
						continue;
					}
					if ( object.isLine && object.userData.drawType !== 'text' ) objects.push( object );
					for ( const child of object.children ) visitStack.push( child );
				}
				if ( visitStack.length ) requestAnimationFrame( collectObjectsChunk );
				else processChunk();
			};
			collectObjectsChunk();
		}, 0 );
	}

	async function finishTrimStroke() {
		if ( sweepApplying ) return;
		sweepApplying = true;
		const strokePoints = trimPendingStrokePoints || drawingPoints;
		trimStrokeReleased = true;
		drawingStart = null;
		signals.modifyPromptChanged.dispatch( 'TRIM: applying sweep…' );
		try {
			if ( strokePoints.length > 1 ) await trimSwipe( strokePoints );
		} catch ( error ) {
			console.error( 'TRIM sweep failed', error );
			signals.modifyPromptChanged.dispatch( 'TRIM: sweep failed' );
		} finally {
			sweepApplying = false;
			clearPreview();
			render();
			trimSpatialCache = null;
			trimPreviewTargets.clear();
			trimPreviewStrokes.clear();
			drawingStart = null;
			drawingPoints = [];
			trimStrokeReleased = false;
			trimPendingStrokePoints = null;
		}
	}

	function finishPolylineDrawing( event = null ) {
		if ( drawingMode !== 'polyline' && drawingMode !== 'line' ) return false;
		const hadPendingDimension = Boolean( pendingDimension );
		if ( hadPendingDimension ) confirmPendingDimension( false, false );
		else if ( event ) {
			const endpoint = getDrawingPoint( event );
			if ( endpoint ) finishPointDrawing( endpoint );
		}
		if ( drawingPoints.length >= 2 ) finishPointDrawing( drawingPoints[ drawingPoints.length - 1 ] );
		pendingDimension = null;
		dimensionInput.hide();
		clearPreview();
		clearSnapPreview( true );
		editor.setDrawingMode( 'select' );
		render();
		return true;
	}

	function appendEraserPoint( point ) {
		const radius = Math.max( 0.001, getWorldUnitsPerPixel( camera, point ) * Math.max( 4, Number( editor.eraserSize ) || 24 ) / 2 );
		const previous = eraserStrokePoints[ eraserStrokePoints.length - 1 ];
		if ( ! previous ) { eraserStrokePoints.push( { x: point.x, z: point.z, radius } ); return; }
		const distance = Math.hypot( point.x - previous.x, point.z - previous.z );
		const spacing = Math.max( radius * 0.45, 0.001 );
		const steps = Math.max( 1, Math.ceil( distance / spacing ) );
		for ( let index = 1; index <= steps; index ++ ) {
			const amount = index / steps;
			eraserStrokePoints.push( {
				x: previous.x + ( point.x - previous.x ) * amount,
				z: previous.z + ( point.z - previous.z ) * amount,
				radius: previous.radius + ( radius - previous.radius ) * amount
			} );
		}
	}

	function clearEraserPreview() {
		eraserPreviewPoints = [];
		eraserPreviewPath.setAttribute( 'd', '' );
	}

	function updateEraserPreview( event ) {
		const bounds = container.dom.getBoundingClientRect();
		const point = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
		const previous = eraserPreviewPoints[ eraserPreviewPoints.length - 1 ];
		if ( ! previous || Math.hypot( point.x - previous.x, point.y - previous.y ) >= 1.5 ) eraserPreviewPoints.push( point );
		if ( eraserPreviewPoints.length < 2 ) return;
		eraserPreviewSvg.setAttribute( 'viewBox', `0 0 ${ bounds.width } ${ bounds.height }` );
		eraserPreviewPath.setAttribute( 'stroke-width', String( Math.max( 4, Number( editor.eraserSize ) || 24 ) ) );
		eraserPreviewPath.setAttribute( 'd', eraserPreviewPoints.map( ( item, index ) => `${ index === 0 ? 'M' : 'L' } ${ item.x } ${ item.y }` ).join( ' ' ) );
	}

	async function finishEraserStroke() {
		if ( sweepApplying ) return;
		sweepApplying = true;
		const brushPoints = eraserPendingStrokePoints || eraserStrokePoints;
		eraserStrokeReleased = true;
		drawingStart = null;
		signals.modifyPromptChanged.dispatch( 'ERASER: applying sweep…' );
		try {
			if ( brushPoints.length && trimSpatialCache ) await eraseWithBrush( brushPoints );
		} catch ( error ) {
			console.error( 'ERASER sweep failed', error );
			signals.modifyPromptChanged.dispatch( 'ERASER: sweep failed' );
		} finally {
			sweepApplying = false;
			clearPreview();
			clearEraserPreview();
			eraserStrokePoints = [];
			eraserPendingStrokePoints = null;
			eraserStrokeReleased = false;
			drawingStart = null;
			drawingPoints = [];
			trimSpatialCache = null;
			render();
		}
	}

	function getEraserBounds( brushPoints ) {
		const bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
		for ( const point of brushPoints ) {
			bounds.minX = Math.min( bounds.minX, point.x - point.radius ); bounds.maxX = Math.max( bounds.maxX, point.x + point.radius );
			bounds.minZ = Math.min( bounds.minZ, point.z - point.radius ); bounds.maxZ = Math.max( bounds.maxZ, point.z + point.radius );
		}
		return bounds;
	}

	async function eraseWithBrush( brushPoints ) {
		if ( ! trimSpatialCache || ! brushPoints.length ) return false;
		const commands = [];
		const changedByObject = new Map();
		const cache = trimSpatialCache;
		const lastUndo = editor.history.undos.at( -1 );
		const brushIndex = createBrushIndex( brushPoints );
		let sliceStart = performance.now();
		const brushBounds = getEraserBounds( brushPoints );
		for ( const target of cache.targetIndex.query( brushBounds ) ) {
			if ( performance.now() - sliceStart > 7 ) { await yieldDrawingWork(); sliceStart = performance.now(); }
			if ( cache !== trimSpatialCache || lastUndo !== editor.history.undos.at( -1 ) ) {
				for ( const changes of changedByObject.values() ) for ( const [ target, geometry ] of changes ) if ( target.kind === 'mesh' ) geometry.dispose();
				return false;
			}
			if ( ! trimBoundsOverlap( target.bounds, brushBounds ) ) continue;
			const nearbyBrushes = brushIndex.query( target.bounds );
			if ( ! nearbyBrushes.length ) continue;
			if ( target.kind === 'mesh' ) {
				const geometry = await eraseMeshWithBrushAsync( target.object, nearbyBrushes, brushIndex );
				if ( geometry ) changedByObject.set( target.object, new Map( [ [ target, geometry ] ] ) );
				continue;
			}
			if ( target.kind === 'text' ) {
				if ( nearbyBrushes.some( point => circleIntersectsPolygon( point, target.polygon ) ) ) changedByObject.set( target.object, new Map( [ [ target, null ] ] ) );
				continue;
			}
			const pieces = erasePolylineWithBrush( target.points, nearbyBrushes );
			const unchanged = pieces.length === 1 && pieces[ 0 ].length === target.points.length && pieces[ 0 ].every( ( point, index ) => Math.abs( point.x - target.points[ index ].x ) < 1e-7 && Math.abs( point.z - target.points[ index ].z ) < 1e-7 );
			if ( unchanged ) continue;
			if ( ! changedByObject.has( target.object ) ) changedByObject.set( target.object, new Map() );
			changedByObject.get( target.object ).set( target, pieces );
		}
		if ( cache !== trimSpatialCache || lastUndo !== editor.history.undos.at( -1 ) ) {
			for ( const changes of changedByObject.values() ) for ( const [ target, geometry ] of changes ) if ( target.kind === 'mesh' ) geometry.dispose();
			return false;
		}
		for ( const [ object, changes ] of changedByObject ) {
			const meshGeometry = [ ...changes.entries() ].find( ( [ target ] ) => target.kind === 'mesh' )?.[ 1 ];
			if ( meshGeometry ) {
				commands.push( new RemoveObjectCommand( editor, object ) );
				if ( meshGeometry.attributes.position.count ) {
					const replacement = object.clone( false );
					replacement.geometry = meshGeometry;
					replacement.material = getTrimReplacementMaterial( object );
					replacement.visible = true;
					object.matrixWorld.decompose( replacement.position, replacement.quaternion, replacement.scale );
					replacement.userData = { ...object.userData };
					delete replacement.userData.markupTextOutline;
					delete replacement.userData.text;
					delete replacement.userData.editData;
					clearMergedRenderMarker( replacement );
					ensureDrawingIdentity( replacement, getDrawingLayerForObject( object ) );
					commands.push( new AddObjectCommand( editor, replacement, false ) );
				}
				// A clipped editable text box is now geometry. Keep export from
				// recreating its original uncut string; Undo restores that metadata.
				for ( let parent = object.parent; parent && parent !== scene; parent = parent.parent ) {
					if ( typeof parent.userData?.text === 'string' ) {
						const data = { ...parent.userData };
						delete data.text; delete data.dxfTextLines; delete data.editData;
						data.drawType = 'erased-text';
						commands.push( new SetValueCommand( editor, parent, 'userData', data ) );
					}
				}
				continue;
			}
			commands.push( new RemoveObjectCommand( editor, object ) );
			removeEditHandles( object );
			if ( hasTrimTextMetadata( object ) || object.isSprite ) continue;
			if ( object.isLineSegments ) {
				const replacedSegments = new Set();
				const points = [];
				for ( const [ target, pieces ] of changes ) {
					for ( const segment of target.segments ) replacedSegments.add( segment );
					for ( const piece of pieces ) for ( let index = 0; index + 1 < piece.length; index ++ ) points.push( new THREE.Vector3( piece[ index ].x, 0, piece[ index ].z ), new THREE.Vector3( piece[ index + 1 ].x, 0, piece[ index + 1 ].z ) );
				}
				for ( const segment of trimSpatialCache.segmentsByObject.get( object ) || [] ) {
					if ( replacedSegments.has( segment ) ) continue;
					points.push( new THREE.Vector3( segment.points[ 0 ].x, 0, segment.points[ 0 ].z ), new THREE.Vector3( segment.points[ 1 ].x, 0, segment.points[ 1 ].z ) );
				}
				if ( points.length ) {
					const replacement = object.clone( false );
					replacement.visible = true;
					replacement.geometry = new THREE.BufferGeometry().setFromPoints( points );
					replacement.material = getTrimReplacementMaterial( object );
					replacement.position.set( 0, 0, 0 ); replacement.quaternion.identity(); replacement.scale.set( 1, 1, 1 ); replacement.updateMatrix();
					replacement.userData = { ...object.userData, trimSourceId: object.userData.drawingEntityId || object.userData.trimSourceId || `entity:${ object.uuid }` };
					clearMergedRenderMarker( replacement );
					ensureDrawingIdentity( replacement, getDrawingLayerForObject( object ) );
					delete replacement.userData.editData;
					commands.push( new AddObjectCommand( editor, replacement, false ) );
				}
				continue;
			}
			for ( const pieces of changes.values() ) for ( const piece of pieces ) {
				if ( piece.length < 2 ) continue;
				const replacement = object.clone( false );
				replacement.visible = true;
				replacement.geometry = new THREE.BufferGeometry().setFromPoints( piece.map( point => new THREE.Vector3( point.x, 0, point.z ) ) );
				replacement.material = getTrimReplacementMaterial( object );
				replacement.position.set( 0, 0, 0 ); replacement.quaternion.identity(); replacement.scale.set( 1, 1, 1 ); replacement.updateMatrix();
				replacement.userData = { ...object.userData, trimSourceId: object.userData.drawingEntityId || object.userData.trimSourceId || `entity:${ object.uuid }` };
				clearMergedRenderMarker( replacement );
				ensureDrawingIdentity( replacement, getDrawingLayerForObject( object ) );
				if ( replacement.userData.editData ) replacement.userData.editData = { ...replacement.userData.editData, points: piece.map( point => new THREE.Vector3( point.x, 0, point.z ) ), closed: false, type: 'points' };
				commands.push( new AddObjectCommand( editor, replacement, false ) );
			}
		}
		if ( commands.length ) editor.execute( new MultiCmdsCommand( editor, commands ) );
		if ( commands.length ) editor.selectObjects( [] );
		signals.modifyPromptChanged.dispatch( commands.length ? `ERASER: ${ changedByObject.size } object(s) updated · drag to erase` : 'ERASER: nothing erased · drag to erase' );
		return commands.length > 0;
	}

	function collectTrimTargetsForSegment( start, end ) {
		if ( ! trimSpatialCache ) return;
		const strokeBounds = trimBounds( [ start, end ] );
		for ( const target of trimSpatialCache.targetIndex.query( strokeBounds ) ) {
			if ( ! trimBoundsOverlap( target.bounds, strokeBounds ) ) continue;
			if ( target.kind === 'text' ) {
				if ( trimStrokeIntersectsPolygon( target.polygon, [ start, end ] ) ) {
					trimPreviewTargets.add( target );
					if ( ! trimPreviewStrokes.has( target ) ) trimPreviewStrokes.set( target, [] );
					trimPreviewStrokes.get( target ).push( [ start, end ] );
				}
				continue;
			}
			// A polyline's overall bounds can cover a large part of the drawing.
			// Reject its distant segments before doing exact intersection math.
			const intersects = target.segments.some( segment =>
				trimBoundsOverlap( segment.bounds, strokeBounds ) && trimLineIntersectsStroke( segment.points, start, end )
			);
			if ( intersects ) {
				trimPreviewTargets.add( target );
				if ( ! trimPreviewStrokes.has( target ) ) trimPreviewStrokes.set( target, [] );
				trimPreviewStrokes.get( target ).push( [ start, end ] );
			}
		}
	}

	function getTrimCutterSegmentsFromCache( target ) {
		if ( target.cutters ) return target.cutters;
			target.cutters = Array.from( trimSpatialCache.segmentIndex.query( target.bounds ) )
			.filter( segment => segment.sourceKey !== target.sourceKey && trimBoundsOverlap( segment.bounds, target.bounds ) )
			.map( segment => segment.points );
		return target.cutters;
	}

	function getCachedTrimPreview( target, strokes ) {
		if ( target.previewStrokeCount !== strokes?.length ) {
			target.preview = getTrimLineStrokePreviewFromSegments( target.points, getTrimCutterSegmentsFromCache( target ), strokes );
			target.previewStrokeCount = strokes?.length;
		}
		return target.preview;
	}

	function scheduleTrimSweepPreview() {
		if ( trimPreviewFrame !== null ) return;
		trimPreviewFrame = requestAnimationFrame( () => {
			trimPreviewFrame = null;
			updateTrimSweepPreview();
		} );
	}

	function syncTrimOverlay() {
		const bounds = container.dom.getBoundingClientRect();
		eraserPreviewSvg.setAttribute( 'viewBox', `0 0 ${ bounds.width } ${ bounds.height }` );
		const project = ( point, move ) => {
			const screen = new THREE.Vector3( point.x, point.y || 0, point.z ).project( camera );
			return `${ move ? 'M' : 'L' } ${ ( screen.x + 1 ) * bounds.width / 2 } ${ ( 1 - screen.y ) * bounds.height / 2 }`;
		};
		trimStrokePath.setAttribute( 'd', drawingPoints.map( ( point, index ) => project( point, index === 0 ) ).join( ' ' ) );
		trimRemovedPath.setAttribute( 'd', trimOverlayPoints.map( ( point, index ) => project( point, index % 2 === 0 ) ).join( ' ' ) );
	}

	function updateTrimSweepPreview() {
		if ( drawingPoints.length >= 2 ) {
			renderDrawingPreview( drawingPoints, false, null, false, trimSweepMaterial );
			drawingPreview.visible = false;
		}
		const faded = [];
		if ( trimSpatialCache ) for ( const [ target, strokes ] of trimPreviewStrokes ) {
			if ( target.kind === 'text' ) continue;
			const result = getCachedTrimPreview( target, strokes );
			for ( const piece of result?.removedPieces || [] ) for ( let index = 0; index + 1 < piece.length; index ++ ) faded.push( new THREE.Vector3( piece[ index ].x, 0.08, piece[ index ].z ), new THREE.Vector3( piece[ index + 1 ].x, 0.08, piece[ index + 1 ].z ) );
		}
		if ( ! faded.length ) clearTrimSweepPreview();
		else {
			const geometry = new THREE.BufferGeometry().setFromPoints( faded );
			if ( ! trimSweepPreview ) {
				trimSweepPreview = new THREE.LineSegments( geometry, trimSweepMaterial );
				trimSweepPreview.name = 'TRIM preview';
				trimSweepPreview.visible = false;
				sceneHelpers.add( trimSweepPreview );
			} else {
				trimSweepPreview.geometry.dispose();
				trimSweepPreview.geometry = geometry;
			}
		}
		// Only the preview changes while dragging. Project its world geometry
		// into SVG instead of submitting the entire CAD scene to WebGL per move.
		trimOverlayPoints = faded;
		syncTrimOverlay();
	}

	function trimAt( event ) {
		const screen = getMousePosition( container.dom, event.clientX, event.clientY );
		const intersection = selector.getPointerIntersects( { x: screen[ 0 ], y: screen[ 1 ] }, camera )
			.find( entry => entry.object?.isLine && entry.object.userData.drawType !== 'text' );
		const target = intersection?.object?.userData?.odaMergedRender
			? getClickBoxObject( { x: screen[ 0 ], y: screen[ 1 ] }, object => object.isLine && object.userData.drawType !== 'text' )
			: intersection?.object;
		const point = getDrawingPoint( event );
		if ( ! target || ! point ) {
			signals.trimResultChanged.dispatch( false );
			return;
		}
		target.updateWorldMatrix( true, false );
		const sourcePoints = getTrimWorldPoints( target );
		const source2d = sourcePoints.map( vertex => ( { x: vertex.x, z: vertex.z } ) );
		const cutters = getTrimCutterSegments( target ).map( segment => segment.map( vertex => ( { x: vertex.x, z: vertex.z } ) ) );
		let pieces;
		if ( target.isLineSegments ) {
			let nearestIndex = -1;
			let nearestDistance = Infinity;
			for ( let index = 0; index + 1 < source2d.length; index += 2 ) {
				const dx = source2d[ index + 1 ].x - source2d[ index ].x;
				const dz = source2d[ index + 1 ].z - source2d[ index ].z;
				const lengthSquared = dx * dx + dz * dz;
				const t = lengthSquared ? Math.max( 0, Math.min( 1, ( ( point.x - source2d[ index ].x ) * dx + ( point.z - source2d[ index ].z ) * dz ) / lengthSquared ) ) : 0;
				const distance = Math.hypot( point.x - source2d[ index ].x - dx * t, point.z - source2d[ index ].z - dz * t );
				if ( distance < nearestDistance ) { nearestDistance = distance; nearestIndex = index; }
			}
			if ( nearestIndex >= 0 ) {
				pieces = [];
				for ( let index = 0; index + 1 < source2d.length; index += 2 ) {
					if ( index === nearestIndex ) continue;
					pieces.push( [ source2d[ index ], source2d[ index + 1 ] ] );
				}
				const trimmedSegment = trimPolylineAtPoint( source2d.slice( nearestIndex, nearestIndex + 2 ), cutters, { x: point.x, z: point.z } );
				if ( trimmedSegment ) pieces.push( ...trimmedSegment );
				else pieces = null;
			}
		} else {
			pieces = trimPolylineAtPoint( source2d, cutters, { x: point.x, z: point.z } );
		}
		if ( target.isLineSegments && pieces ) pieces = [ pieces.flat() ];
		if ( ! pieces ) {
			signals.trimResultChanged.dispatch( false );
			return;
		}
		const commands = [ new RemoveObjectCommand( editor, target ) ];
		const trimmedObjects = [];
		removeEditHandles( target );
		for ( const piece of pieces ) {
			const replacement = target.clone( false );
			replacement.visible = true;
			const replacementPoints = target.isLineSegments ? pieces.flatMap( segment => segment ) : piece;
			replacement.geometry = new THREE.BufferGeometry().setFromPoints( replacementPoints.map( vertex => new THREE.Vector3( vertex.x, 0, vertex.z ) ) );
			replacement.material = getTrimReplacementMaterial( target );
			replacement.position.set( 0, 0, 0 );
			replacement.quaternion.identity();
			replacement.scale.set( 1, 1, 1 );
			replacement.updateMatrix();
			replacement.userData = { ...target.userData };
			clearMergedRenderMarker( replacement );
			if ( target.isLineSegments ) delete replacement.userData.editData;
			if ( target.userData.editData && ! target.isLineSegments ) {
				replacement.userData.editData = {
					...target.userData.editData,
					points: piece.map( vertex => new THREE.Vector3( vertex.x, 0, vertex.z ) ),
					closed: false,
					type: 'points'
				};
			}
			if ( replacement.userData.editData ) addEditHandles( replacement, replacement.userData.editData.points, 'points', false );
			commands.push( new AddObjectCommand( editor, replacement, false ) );
			trimmedObjects.push( replacement );
		}
		editor.execute( new MultiCmdsCommand( editor, commands ) );
		editor.selectObjects( [] );
		signals.trimResultChanged.dispatch( true );
	}

	async function trimSwipe( strokePoints ) {
		if ( ! strokePoints || strokePoints.length < 2 ) return false;
		const commands = [];
		const trimmedObjects = [];
		if ( ! trimSpatialCache ) buildTrimSpatialCache();
		const changesByObject = new Map();
		const cache = trimSpatialCache;
		const lastUndo = editor.history.undos.at( -1 );
		let sliceStart = performance.now();
		for ( const target of trimPreviewTargets ) {
			if ( performance.now() - sliceStart > 7 ) { await yieldDrawingWork(); sliceStart = performance.now(); }
			if ( cache !== trimSpatialCache || lastUndo !== editor.history.undos.at( -1 ) ) return false;
			if ( target.kind === 'text' ) {
				changesByObject.set( target.object, new Map( [ [ target, null ] ] ) );
				continue;
			}
			const pieces = getCachedTrimPreview( target, trimPreviewStrokes.get( target ) )?.pieces;
			if ( ! pieces ) continue;
			if ( ! changesByObject.has( target.object ) ) changesByObject.set( target.object, new Map() );
			changesByObject.get( target.object ).set( target, pieces );
		}
		for ( const [ object, changedSegments ] of changesByObject ) {
			commands.push( new RemoveObjectCommand( editor, object ) );
			removeEditHandles( object );
			if ( hasTrimTextMetadata( object ) || object.isSprite ) continue;
			if ( object.isLineSegments ) {
				const points = [];
				const replacedSegments = new Set();
				for ( const [ target, pieces ] of changedSegments ) {
					for ( const segment of target.segments ) replacedSegments.add( segment );
					for ( const piece of pieces ) for ( let index = 0; index + 1 < piece.length; index ++ ) points.push( new THREE.Vector3( piece[ index ].x, 0, piece[ index ].z ), new THREE.Vector3( piece[ index + 1 ].x, 0, piece[ index + 1 ].z ) );
				}
				for ( const segment of trimSpatialCache.segmentsByObject.get( object ) || [] ) {
					if ( replacedSegments.has( segment ) ) continue;
					points.push( new THREE.Vector3( segment.points[ 0 ].x, 0, segment.points[ 0 ].z ), new THREE.Vector3( segment.points[ 1 ].x, 0, segment.points[ 1 ].z ) );
				}
				if ( points.length ) {
					const replacement = object.clone( false );
					replacement.visible = true;
					replacement.geometry = new THREE.BufferGeometry().setFromPoints( points );
					replacement.material = getTrimReplacementMaterial( object );
					replacement.position.set( 0, 0, 0 ); replacement.quaternion.identity(); replacement.scale.set( 1, 1, 1 ); replacement.updateMatrix();
					replacement.userData = { ...object.userData };
					clearMergedRenderMarker( replacement );
					replacement.userData.trimSourceId = object.userData.drawingEntityId || object.userData.trimSourceId || `entity:${ object.uuid }`;
					delete replacement.userData.editData;
					commands.push( new AddObjectCommand( editor, replacement, false ) );
					trimmedObjects.push( replacement );
				}
				continue;
			}
			for ( const pieces of changedSegments.values() ) {
				for ( const piece of pieces ) {
					if ( piece.length < 2 ) continue;
					const replacement = object.clone( false );
					replacement.visible = true;
					replacement.geometry = new THREE.BufferGeometry().setFromPoints( piece.map( point => new THREE.Vector3( point.x, 0, point.z ) ) );
					replacement.material = getTrimReplacementMaterial( object );
					replacement.position.set( 0, 0, 0 ); replacement.quaternion.identity(); replacement.scale.set( 1, 1, 1 ); replacement.updateMatrix();
					replacement.userData = { ...object.userData };
					clearMergedRenderMarker( replacement );
					replacement.userData.trimSourceId = object.userData.drawingEntityId || object.userData.trimSourceId || `entity:${ object.uuid }`;
					if ( replacement.userData.editData ) replacement.userData.editData = { ...replacement.userData.editData, points: piece.map( point => new THREE.Vector3( point.x, 0, point.z ) ), closed: false, type: 'points' };
					if ( replacement.userData.editData ) addEditHandles( replacement, replacement.userData.editData.points, 'points', false );
					commands.push( new AddObjectCommand( editor, replacement, false ) );
					trimmedObjects.push( replacement );
				}
			}
		}
		if ( ! commands.length ) {
			signals.trimResultChanged.dispatch( false );
			return false;
		}
		editor.execute( new MultiCmdsCommand( editor, commands ) );
		editor.selectObjects( [] );
		signals.trimResultChanged.dispatch( true );
		return true;
	}

	function getOffsetGeometry( target, sidePoint ) {
		if ( ! target?.isLine || target.userData.drawType === 'text' ) return null;
		target.updateWorldMatrix( true, false );
		const source = getTrimWorldPoints( target );
		const editData = target.userData.editData;
		const circle = editData?.type === 'circle' && editData.points?.length >= 2;
		let closed = Boolean( editData?.closed || editData?.type === 'box' );
		let points;
		let nextEditData;
		if ( target.isLineSegments ) {
			let nearestIndex = -1;
			let nearestDistance = Infinity;
			let side = 1;
			for ( let index = 0; index + 1 < source.length; index += 2 ) {
				const start = source[ index ];
				const end = source[ index + 1 ];
				const dx = end.x - start.x;
				const dz = end.z - start.z;
				const lengthSquared = dx * dx + dz * dz;
				if ( lengthSquared < 1e-12 ) continue;
				const ratio = Math.max( 0, Math.min( 1, ( ( sidePoint.x - start.x ) * dx + ( sidePoint.z - start.z ) * dz ) / lengthSquared ) );
				const distance = Math.hypot( sidePoint.x - start.x - dx * ratio, sidePoint.z - start.z - dz * ratio );
				if ( distance < nearestDistance ) {
					nearestDistance = distance;
					nearestIndex = index;
					side = getNearestSegmentSide( [ start, end ], sidePoint );
				}
			}
			if ( nearestIndex < 0 ) return null;
			const start = source[ nearestIndex ];
			const end = source[ nearestIndex + 1 ];
			const dx = end.x - start.x;
			const dz = end.z - start.z;
			const length = Math.hypot( dx, dz );
			const offsetX = - dz / length * Number( editor.offsetDistance ) * side;
			const offsetZ = dx / length * Number( editor.offsetDistance ) * side;
			points = [ start.clone().add( new THREE.Vector3( offsetX, 0, offsetZ ) ), end.clone().add( new THREE.Vector3( offsetX, 0, offsetZ ) ) ];
			nextEditData = { type: 'points', points: points.map( point => point.clone() ), closed: false };
		} else if ( circle ) {
			const center = target.localToWorld( editData.points[ 0 ].clone() );
			const edge = target.localToWorld( editData.points[ 1 ].clone() );
			const radius = Math.hypot( edge.x - center.x, edge.z - center.z );
			const side = Math.hypot( sidePoint.x - center.x, sidePoint.z - center.z ) >= radius ? 1 : -1;
			const nextRadius = offsetCircleRadius( radius, Number( editor.offsetDistance ), side );
			if ( ! nextRadius ) return null;
			points = Array.from( { length: 65 }, ( _, index ) => {
				const angle = index / 64 * Math.PI * 2;
				return new THREE.Vector3( center.x + Math.cos( angle ) * nextRadius, center.y, center.z + Math.sin( angle ) * nextRadius );
			} );
			nextEditData = { type: 'circle', points: [ center.clone(), new THREE.Vector3( center.x + nextRadius, center.y, center.z ) ], closed: false };
		} else {
			const source2d = [];
			for ( const point of source ) {
				const candidate = { x: point.x, z: point.z };
				if ( ! source2d.length || Math.hypot( candidate.x - source2d[ source2d.length - 1 ].x, candidate.z - source2d[ source2d.length - 1 ].z ) > 1e-8 ) source2d.push( candidate );
			}
			if ( source2d.length > 2 && Math.hypot( source2d[ 0 ].x - source2d[ source2d.length - 1 ].x, source2d[ 0 ].z - source2d[ source2d.length - 1 ].z ) < 1e-7 ) closed = true;
			if ( closed && source2d.length > 2 && Math.hypot( source2d[ 0 ].x - source2d[ source2d.length - 1 ].x, source2d[ 0 ].z - source2d[ source2d.length - 1 ].z ) < 1e-7 ) source2d.pop();
			const side = getNearestSegmentSide( source2d, sidePoint, closed );
			const offset = offsetPolyline( source2d, Number( editor.offsetDistance ), side, closed );
			if ( ! offset ) return null;
			const elevation = source[ 0 ]?.y || 0;
			points = offset.map( point => new THREE.Vector3( point.x, elevation, point.z ) );
			if ( closed && points.length ) points.push( points[ 0 ].clone() );
			nextEditData = { type: 'points', points: points.slice( 0, closed ? -1 : undefined ).map( point => point.clone() ), closed };
		}
		return { points, editData: nextEditData };
	}

	function offsetAt( event ) {
		const screen = getMousePosition( container.dom, event.clientX, event.clientY );
		const point = getDrawingPoint( event );
		if ( ! point ) return;
		if ( ! offsetTarget ) {
			const intersection = selector.getPointerIntersects( { x: screen[ 0 ], y: screen[ 1 ] }, camera )
				.find( entry => entry.object?.isLine && entry.object.userData.drawType !== 'text' );
			offsetTarget = getSelectableObject( intersection );
			if ( ! offsetTarget?.isLine || offsetTarget.userData.drawType === 'text' ) offsetTarget = null;
			if ( ! offsetTarget ) {
				signals.modifyPromptChanged.dispatch( 'OFFSET: select a line, polyline, circle, or arc' );
				return;
			}
			signals.modifyPromptChanged.dispatch( 'OFFSET: move to the side to preview, then click to place' );
			return;
		}
		const result = getOffsetGeometry( offsetTarget, point );
		if ( ! result ) {
			signals.modifyPromptChanged.dispatch( 'OFFSET: that side would collapse the geometry; choose another side' );
			clearPreview();
			return;
		}
		const replacement = offsetTarget.clone( false );
		replacement.geometry = new THREE.BufferGeometry().setFromPoints( result.points );
		replacement.material = Array.isArray( offsetTarget.material ) ? offsetTarget.material.map( material => material.clone() ) : offsetTarget.material.clone();
		for ( const material of Array.isArray( replacement.material ) ? replacement.material : [ replacement.material ] ) material.colorWrite = true;
		replacement.visible = true;
		replacement.position.set( 0, 0, 0 );
		replacement.quaternion.identity();
		replacement.scale.set( 1, 1, 1 );
		replacement.updateMatrix();
		replacement.name = `${ offsetTarget.name || 'Object' } Offset`;
		replacement.userData = { ...offsetTarget.userData, editData: result.editData, offsetSource: offsetTarget.uuid };
		addEditHandles( replacement, result.editData.points, result.editData.type, result.editData.closed );
		editor.execute( new AddObjectCommand( editor, replacement ) );
		clearPreview();
		offsetTarget = null;
		signals.modifyPromptChanged.dispatch( 'OFFSET: select another object, or press Esc to finish' );
	}

	// CAD modify / inquiry tools (EXTEND, FILLET, CHAMFER, BREAK, LENGTHEN,
	// ARRAYPOLAR, POLYGON, ANGLE, ID) and the selection commands JOIN, DIVIDE and
	// ARRAYRECT. Prompts and click sequences live in DrawingModifyTools.mjs and
	// the geometry in DrawingModifyGeometry.mjs; this block adapts the viewport.
	const isModifiableLine = object => Boolean( object?.isLine && object.parent && object.visible !== false && object.userData.drawType !== 'text' && ! object.userData.cadDisplayOnly && ! object.userData.layerLocked && ! object.userData.locked && ! object.userData?.odaMergedRender );

	function modifyToolPath( object, pair = null ) {
		if ( ! isModifiableLine( object ) ) return null;
		const world = getTrimWorldPoints( object ).map( point => ( { x: point.x, z: point.z } ) );
		if ( object.isLineSegments ) {
			if ( pair === null || pair * 2 + 1 >= world.length ) return null;
			return { object, path: [ world[ pair * 2 ], world[ pair * 2 + 1 ] ], closed: false, pair };
		}
		if ( world.length < 2 ) return null;
		const type = object.userData.editData?.type;
		const ends = Math.hypot( world[ 0 ].x - world[ world.length - 1 ].x, world[ 0 ].z - world[ world.length - 1 ].z );
		const closed = Boolean( object.userData.editData?.closed || type === 'box' || type === 'circle' ) || ( world.length > 2 && ends < 1e-7 );
		if ( closed && ends >= 1e-7 ) world.push( { ...world[ 0 ] } );
		return { object, path: world, closed, pair: null };
	}

	function modifyToolPick( event ) {
		const screen = getMousePosition( container.dom, event.clientX, event.clientY );
		const pointer = { x: screen[ 0 ], y: screen[ 1 ] };
		const hit = selector.getPointerIntersects( pointer, camera ).find( entry => entry.object?.isLine && entry.object.userData.drawType !== 'text' );
		const object = hit?.object?.userData?.odaMergedRender ? getClickBoxObject( pointer, isModifiableLine ) : hit?.object;
		if ( ! isModifiableLine( object ) ) return null;
		let pair = null;
		if ( object.isLineSegments ) {
			const cursor = getDrawingPoint( event, true );
			const world = getTrimWorldPoints( object );
			let best = Infinity;
			for ( let index = 0; cursor && index + 1 < world.length; index += 2 ) {
				const start = world[ index ], end = world[ index + 1 ];
				const dx = end.x - start.x, dz = end.z - start.z, size = dx * dx + dz * dz;
				const t = size ? Math.max( 0, Math.min( 1, ( ( cursor.x - start.x ) * dx + ( cursor.z - start.z ) * dz ) / size ) ) : 0;
				const gap = Math.hypot( cursor.x - start.x - dx * t, cursor.z - start.z - dz * t );
				if ( gap < best ) { best = gap; pair = index / 2; }
			}
		}
		return modifyToolPath( object, pair );
	}

	function modifyToolLineColor( like ) {
		const material = Array.isArray( like?.material ) ? like.material[ 0 ] : like?.material;
		if ( like?.userData?.lineColor !== undefined ) return like.userData.lineColor;
		return material?.color && ! material.vertexColors ? material.color.getHex() : drawingStyle.lineColor;
	}

	function modifyToolNewLine( points, closed, like, name ) {
		const vectors = points.map( point => new THREE.Vector3( point.x, 0, point.z ) );
		const color = like ? modifyToolLineColor( like ) : drawingStyle.lineColor;
		const opacity = like ? 1 : drawingStyle.opacity ?? 1;
		const line = new THREE.Line(
			new THREE.BufferGeometry().setFromPoints( closed ? vectors.concat( [ vectors[ 0 ].clone() ] ) : vectors ),
			new THREE.LineBasicMaterial( { color, transparent: opacity < 1, opacity } )
		);
		line.name = name || 'Polyline';
		line.userData.lineColor = color;
		line.userData.odaEditorCreated = true;
		addEditHandles( line, vectors.map( vector => vector.clone() ), 'points', closed );
		ensureDrawingIdentity( line, like ? getDrawingLayerForObject( like ) : 'ODA_MARKUP' );
		return line;
	}

	function modifyToolReplacement( source, paths, closed ) {
		const replacement = source.clone( false );
		const vectors = paths.map( path => path.map( point => new THREE.Vector3( point.x, 0, point.z ) ) );
		const drawn = source.isLineSegments
			? vectors.flatMap( path => path.slice( 1 ).flatMap( ( point, index ) => [ path[ index ], point ] ) )
			: closed ? vectors[ 0 ].concat( [ vectors[ 0 ][ 0 ].clone() ] ) : vectors[ 0 ];
		replacement.visible = true;
		replacement.geometry = new THREE.BufferGeometry().setFromPoints( drawn );
		replacement.material = getTrimReplacementMaterial( source );
		replacement.position.set( 0, 0, 0 ); replacement.quaternion.identity(); replacement.scale.set( 1, 1, 1 ); replacement.updateMatrix();
		replacement.userData = { ...source.userData };
		clearMergedRenderMarker( replacement );
		// The analytic native descriptor no longer matches the edited polyline.
		for ( const key of [ 'drawingDescriptor', 'drawingGeometryEdit', 'cadAllowAnalyticSnaps' ] ) delete replacement.userData[ key ];
		replacement.userData.trimSourceId = source.userData.drawingEntityId || source.userData.trimSourceId || `entity:${ source.uuid }`;
		if ( source.isLineSegments || ! source.userData.editData ) delete replacement.userData.editData;
		else addEditHandles( replacement, vectors[ 0 ].map( point => point.clone() ), 'points', closed );
		return replacement;
	}

	// One undo step: replace each edited source by its new pieces and add new entities.
	function modifyToolReplace( edits, additions = [] ) {
		const commands = [];
		const byObject = new Map();
		for ( const edit of edits ) {
			if ( ! byObject.has( edit.pick.object ) ) byObject.set( edit.pick.object, [] );
			byObject.get( edit.pick.object ).push( edit );
		}
		for ( const [ object, objectEdits ] of byObject ) {
			removeEditHandles( object );
			commands.push( new RemoveObjectCommand( editor, object ) );
			if ( object.isLineSegments ) {
				const world = getTrimWorldPoints( object ).map( point => ( { x: point.x, z: point.z } ) );
				const replaced = new Set( objectEdits.map( edit => edit.pick.pair ) );
				const paths = [];
				for ( let index = 0; index + 1 < world.length; index += 2 ) if ( ! replaced.has( index / 2 ) ) paths.push( [ world[ index ], world[ index + 1 ] ] );
				for ( const edit of objectEdits ) paths.push( ...edit.paths.filter( path => path.length >= 2 ) );
				if ( paths.length ) commands.push( new AddObjectCommand( editor, modifyToolReplacement( object, paths, false ), false ) );
				continue;
			}
			for ( const edit of objectEdits ) for ( const path of edit.paths ) {
				if ( path.length < 2 ) continue;
				const closed = Boolean( edit.closed ) && path.length > 2;
				commands.push( new AddObjectCommand( editor, modifyToolReplacement( object, [ path ], closed ), false ) );
			}
		}
		for ( const addition of additions ) {
			if ( addition.points?.length < 2 ) continue;
			commands.push( new AddObjectCommand( editor, modifyToolNewLine( addition.points, Boolean( addition.closed ), addition.like?.object || null, addition.name ), false ) );
		}
		if ( ! commands.length ) return false;
		clearPreview();
		editor.execute( new MultiCmdsCommand( editor, commands ) );
		editor.selectObjects?.( [] );
		render();
		return true;
	}

	function modifyToolCopies( targets, matrices ) {
		const copies = [];
		for ( const matrix of matrices ) for ( const source of targets ) {
			source.updateMatrixWorld( true );
			const clone = cloneForClipboard( source );
			if ( clone.userData.editData ) addEditHandles( clone, clone.userData.editData.points, clone.userData.editData.type, clone.userData.editData.closed );
			clone.matrix.copy( source.matrixWorld ).premultiply( matrix );
			clone.matrix.decompose( clone.position, clone.quaternion, clone.scale );
			clone.updateMatrixWorld( true );
			copies.push( clone );
		}
		if ( copies.length ) editor.execute( new AddMultipleObjectsCommand( editor, copies ) );
		render();
		return copies.length;
	}

	function modifyToolSelection() {
		const targets = getEditTargets().filter( target => target && target !== scene && target !== camera );
		try { return editor.prepareCadEditObjects?.( targets ) || targets; } catch ( error ) { transformPrompt( error.message ); return []; }
	}

	function modifyToolCad( point ) {
		const matrix = scene.userData.cadCoordinates?.viewToWcs;
		if ( Array.isArray( matrix ) && matrix.length === 16 ) {
			const world = new THREE.Vector3( point.x, 0, point.z ).applyMatrix4( new THREE.Matrix4().fromArray( matrix ).transpose() );
			if ( Number.isFinite( world.x ) && Number.isFinite( world.y ) ) return { x: world.x, y: world.y };
		}
		return { x: - point.x, y: point.z };
	}

	const modifyToolApi = {
		prompt: transformPrompt,
		point: event => { const point = getDrawingPoint( event ); return point ? { x: point.x, z: point.z } : null; },
		cursor: event => { const point = getDrawingPoint( event, true ); return point ? { x: point.x, z: point.z } : null; },
		pick: modifyToolPick,
		pathOf: object => modifyToolPath( object ),
		boundaries: pick => {
			const segments = getTrimCutterSegments( pick.object ).map( segment => segment.map( point => ( { x: point.x, z: point.z } ) ) );
			// Other pairs of the same LINE batch are separate CAD lines and also bound.
			if ( pick.object.isLineSegments ) {
				const world = getTrimWorldPoints( pick.object );
				for ( let index = 0; index + 1 < world.length; index += 2 ) if ( index / 2 !== pick.pair ) segments.push( [ { x: world[ index ].x, z: world[ index ].z }, { x: world[ index + 1 ].x, z: world[ index + 1 ].z } ] );
			}
			return segments;
		},
		replace: modifyToolReplace,
		highlight: picks => { if ( picks.length ) updatePreviewPaths( picks.map( pick => pick.path.map( point => new THREE.Vector3( point.x, 0.05, point.z ) ) ) ); else clearPreview(); },
		previewPaths: paths => updatePreviewPaths( paths.map( path => path.map( point => new THREE.Vector3( point.x, 0, point.z ) ) ) ),
		clearPreview: () => { clearPreview(); render(); },
		selection: modifyToolSelection,
		finish: () => editor.setDrawingMode( 'select' ),
		toCad: modifyToolCad,
		joinTolerance: () => Math.max( 1e-6, getWorldUnitsPerPixel( camera, new THREE.Vector3() ) * 0.01 ),
		addPolylines: items => {
			for ( const item of items ) {
				const vectors = item.points.map( point => new THREE.Vector3( point.x, 0, point.z ) );
				addLine( item.closed ? vectors.concat( [ vectors[ 0 ].clone() ] ) : vectors, item.name || 'Polyline', { points: vectors.map( vector => vector.clone() ), type: 'points', closed: Boolean( item.closed ) } );
			}
			commitPendingDrawings();
			render();
		},
		addPoints: points => {
			const markers = points.map( point => {
				const [ markerPoint ] = getPointMarkerPoints( new THREE.Vector3( point.x, 0, point.z ) );
				const marker = new THREE.Points(
					new THREE.BufferGeometry().setFromPoints( [ markerPoint ] ),
					new THREE.PointsMaterial( { color: drawingStyle.lineColor, size: 9, sizeAttenuation: false, depthTest: false } )
				);
				marker.name = 'Point';
				marker.userData.drawType = 'point';
				marker.userData.lineColor = drawingStyle.lineColor;
				marker.userData.odaEditorCreated = true;
				ensureDrawingIdentity( marker, 'ODA_MARKUP' );
				return marker;
			} );
			if ( markers.length ) editor.execute( new AddMultipleObjectsCommand( editor, markers ) );
			render();
		},
		arrayPolar: ( targets, center, angles ) => modifyToolCopies( targets, angles.map( angle => new THREE.Matrix4().makeTranslation( center.x, 0, center.z )
			.multiply( new THREE.Matrix4().makeRotationY( angle ) )
			.multiply( new THREE.Matrix4().makeTranslation( - center.x, 0, - center.z ) ) ) ),
		arrayRect: ( targets, offsets ) => modifyToolCopies( targets, offsets.map( offset => new THREE.Matrix4().makeTranslation( - offset.x, 0, offset.y ) ) )
	};
	const modifyTools = createModifyTools( modifyToolApi );

	editor.startModifyTool = ( mode, args = '' ) => {
		if ( ! modifyTools.handles( mode ) ) return false;
		const selection = mode === 'arraypolar' ? modifyToolSelection() : [];
		editor.setDrawingEditMode?.( false );
		editor.setDrawingMode( mode );
		return modifyTools.begin( mode, args, selection );
	};
	editor.handleModifyToolInput = raw => modifyTools.handles( drawingMode ) && modifyTools.mode === drawingMode ? modifyTools.input( raw ) : false;
	editor.getModifyToolPrompt = () => modifyTools.handles( drawingMode ) ? modifyTools.prompt() : '';
	editor.runSelectionModify = ( command, values = [] ) => {
		let message = '';
		if ( command === 'JOIN' ) message = joinSelection( modifyToolApi );
		if ( command === 'DIVIDE' ) message = divideSelection( modifyToolApi, values[ 0 ] );
		if ( command === 'ARRAYRECT' ) message = rectangularArraySelection( modifyToolApi, ...values );
		if ( message ) transformPrompt( message );
		return message;
	};


	function getProjectedBounds( object ) {
		const bounds = new THREE.Box3().setFromObject( object );
		if ( bounds.isEmpty() ) return null;
		const corners = [
			new THREE.Vector3( bounds.min.x, bounds.min.y, bounds.min.z ),
			new THREE.Vector3( bounds.min.x, bounds.min.y, bounds.max.z ),
			new THREE.Vector3( bounds.min.x, bounds.max.y, bounds.min.z ),
			new THREE.Vector3( bounds.min.x, bounds.max.y, bounds.max.z ),
			new THREE.Vector3( bounds.max.x, bounds.min.y, bounds.min.z ),
			new THREE.Vector3( bounds.max.x, bounds.min.y, bounds.max.z ),
			new THREE.Vector3( bounds.max.x, bounds.max.y, bounds.min.z ),
			new THREE.Vector3( bounds.max.x, bounds.max.y, bounds.max.z )
		];
		const projected = corners.map( corner => corner.project( camera ) );
		return {
			minX: Math.min( ...projected.map( point => ( point.x + 1 ) / 2 ) ),
			maxX: Math.max( ...projected.map( point => ( point.x + 1 ) / 2 ) ),
			minY: Math.min( ...projected.map( point => ( 1 - point.y ) / 2 ) ),
			maxY: Math.max( ...projected.map( point => ( 1 - point.y ) / 2 ) )
		};
	}

	function getProjectedSelectionShape( root ) {
		const shape = { segments: [], polygons: [], points: [] };
		root.updateWorldMatrix( true, true );
		root.traverse( object => {
			if ( object !== root && ! isSelectionSourceVisible( object ) || object.userData?.textBoxFrame ) return;
			const geometry = object.geometry, position = geometry?.getAttribute( 'position' );
			if ( ! position ) return;
			const index = geometry.index, count = index?.count ?? position.count;
			const point = cursor => {
				const p = new THREE.Vector3().fromBufferAttribute( position, index ? index.getX( cursor ) : cursor ).applyMatrix4( object.matrixWorld ).project( camera );
				return { x: ( p.x + 1 ) / 2, y: ( 1 - p.y ) / 2 };
			};
			const start = geometry.drawRange.start, end = Math.min( count, start + geometry.drawRange.count );
			if ( object.isMesh ) for ( let i = start; i + 2 < end; i += 3 ) shape.polygons.push( [ point( i ), point( i + 1 ), point( i + 2 ) ] );
			else if ( object.isPoints ) for ( let i = start; i < end; i++ ) shape.points.push( point( i ) );
			else if ( object.isLine ) for ( let i = start; i + 1 < end; i += object.isLineSegments ? 2 : 1 ) shape.segments.push( [ point( i ), point( i + 1 ) ] );
		} );
		return shape;
	}

	function getBoxSelectionObjects( start, end, polygon = null, gesture = null ) {
		const queryVersion = gesture ? ( gesture.queryVersion = ( gesture.queryVersion || 0 ) + 1 ) : 0;
		const mode = gesture?.mode || ( start.x <= end.x ? 'window' : 'crossing' );
		const projectionRevision = `${ cameraRevision }:${ viewportRevision }`;
		if ( gesture && gesture.projectionRevision !== projectionRevision ) { gesture.projections = new Map(); gesture.projectionRevision = projectionRevision; }
		const minX = Math.min( start.x, end.x );
		const maxX = Math.max( start.x, end.x );
		const minY = Math.min( start.y, end.y );
		const maxY = Math.max( start.y, end.y );
		const candidates = gesture?.candidates || [];
		if ( ! gesture?.candidates ) candidates.push(...(editor.getCadDisplayPickCandidates?.(gesture?{minX:0,minY:0,maxX:1,maxY:1}:{minX,minY,maxX,maxY},camera,false)||[]));
		if ( ! gesture?.candidates ) scene.traverseVisible( object => {
			if ( object.userData?.cadPersistentText || object.userData?.cadSelectionOnly ) return;
			if ( object.userData?.odaMergedRender ) {
				for ( const source of object.odaMergeSources || [] ) candidates.push( source );
				return;
			}
			if ( object.isCamera || object.isLight || ( ! object.geometry && ! object.userData.drawType ) ) return;
			let selectable = object;
			while ( selectable.parent && selectable.parent !== scene && ( selectable.parent.userData?.editData || selectable.parent.userData?.drawType !== undefined ) ) selectable = selectable.parent;
			candidates.push( selectable );
		} );
		if ( gesture ) { gesture.candidates = candidates; gesture.projections ||= new Map(); }
		// Live previews yield every frame; the released gesture is final and must
		// finish promptly even when a heavy drawing makes each frame slow.
		const final = Boolean( gesture ) && gesture === finalSelectionGesture;
		const budget = final ? 40 : 5;
		const schedule = final ? callback => setTimeout( callback, 0 ) : requestAnimationFrame;
		return new Promise( resolve => {
			const objects = [];
			const seen = new Set();
			let index = 0;
			const processChunk = () => {
				if ( gesture?.cancelled || gesture && gesture.queryVersion !== queryVersion ) { resolve( [] ); return; }
				const startedAt = performance.now();
				while ( index < candidates.length && performance.now() - startedAt < budget ) {
					const object = candidates[ index++ ];
					if ( object.geometry ) {
						// Reject by cached screen bounds before resolving block membership.
						// Any fragment that does reach the region is its own candidate.
						let own = gesture?.projections.get( object );
						if ( ! own ) { own = { bounds: getProjectedBounds( object ), shape: null }; gesture?.projections.set( object, own ); }
						const b = own.bounds;
						if ( ! b || b.maxX < minX || b.minX > maxX || b.maxY < minY || b.minY > maxY ) continue;
					}
					if ( ! isSelectionSourceVisible( object ) ) continue;
					for ( const selectable of getSelectionObjects( object ) ) {
						if ( seen.has( selectable ) ) continue;
						seen.add( selectable );
						const fragments = getSelectionObjects( selectable );
						for ( const fragment of fragments ) seen.add( fragment );
						const rect = { minX, minY, maxX, maxY };
						const matches = fragments.map( fragment => {
							let projection = gesture?.projections.get( fragment );
							if ( ! projection ) {
								projection = { bounds: getProjectedBounds( fragment ), shape: null };
								gesture?.projections.set( fragment, projection );
							}
							const projected = projection.bounds;
							if ( ! projected || projected.maxX < minX || projected.minX > maxX || projected.maxY < minY || projected.minY > maxY ) return false;
							if ( ! polygon && projected.minX >= minX && projected.maxX <= maxX && projected.minY >= minY && projected.maxY <= maxY ) return true;
							projection.shape ||= getProjectedSelectionShape( fragment );
							return polygon ? matchesSelectionPolygon( projection.shape, polygon, mode ) : matchesSelectionShape( projection.shape, rect, mode );
						} );
						if ( mode === 'window' ? matches.every( Boolean ) : matches.some( Boolean ) ) objects.push( ...fragments );
					}
				}
				if ( index < candidates.length ) schedule( processChunk );
				else resolve( objects );
			};
			schedule( processChunk );
		} );
	}

	function getScreenGeometryHitDistance( object, pointer ) {

		const texture = object.userData?.markupTextOutline && object.material?.map;
		const textCanvas = texture?.image;
		if ( textCanvas?.getContext ) {
			// The mesh covers the whole text canvas, including spaces and padding.
			// Sample its UV at the click so only visible glyph pixels select text.
			drawingRaycaster.setFromCamera( new THREE.Vector2( pointer.x * 2 - 1, 1 - pointer.y * 2 ), camera );
			const hit = drawingRaycaster.intersectObject( object, false )[ 0 ];
			if ( ! hit?.uv || object.material.opacity <= 0 ) return null;
			const uv = texture.transformUv( hit.uv.clone() );
			const x = Math.min( textCanvas.width - 1, Math.floor( uv.x * textCanvas.width ) );
			const y = Math.min( textCanvas.height - 1, Math.floor( uv.y * textCanvas.height ) );
			const bounds = getProjectedBounds( object ), rect = container.dom.getBoundingClientRect();
			return hasOpaqueTextPixel( textCanvas, x, y, {
				width: ( bounds.maxX - bounds.minX ) * rect.width,
				height: ( bounds.maxY - bounds.minY ) * rect.height
			} ) ? 0 : null;
		}

		const position = object.geometry?.getAttribute( 'position' );
		if ( ! position ) return null;
		const rect = container.dom.getBoundingClientRect();
		const index = object.geometry.getIndex();
		const vertexCount = index ? index.count : position.count;
		const vertexAt = value => index ? index.getX( value ) : value;
		const pointX = pointer.x * rect.width;
		const pointY = pointer.y * rect.height;
		const maxDistance = selectionPickSize / 2;
		let closestDistance = Infinity;
		const worldPoint = new THREE.Vector3();
		const getScreenPoint = ( vertex, target ) => {
			worldPoint.set( position.getX( vertex ), position.getY( vertex ), position.getZ( vertex ) ).applyMatrix4( object.matrixWorld ).project( camera );
			target.set( ( worldPoint.x + 1 ) * rect.width / 2, ( 1 - worldPoint.y ) * rect.height / 2 );
		};
		const segmentDistance = ( start, end ) => {
			const dx = end.x - start.x;
			const dy = end.y - start.y;
			const lengthSquared = dx * dx + dy * dy;
			const t = lengthSquared === 0 ? 0 : Math.max( 0, Math.min( 1, ( ( pointX - start.x ) * dx + ( pointY - start.y ) * dy ) / lengthSquared ) );
			return Math.hypot( pointX - start.x - t * dx, pointY - start.y - t * dy );
		};
		const pointInTriangle = ( first, second, third ) => {
			const sign = ( x, y, start, end ) => ( x - end.x ) * ( start.y - end.y ) - ( start.x - end.x ) * ( y - end.y );
			const firstSign = sign( pointX, pointY, first, second );
			const secondSign = sign( pointX, pointY, second, third );
			const thirdSign = sign( pointX, pointY, third, first );
			return ( firstSign >= 0 && secondSign >= 0 && thirdSign >= 0 ) || ( firstSign <= 0 && secondSign <= 0 && thirdSign <= 0 );
		};
		const first = new THREE.Vector2();
		const second = new THREE.Vector2();
		const third = new THREE.Vector2();
		const fourth = new THREE.Vector2();

		if ( object.isLineSegments ) {
			for ( let cursor = 0; cursor + 1 < vertexCount; cursor += 2 ) {
				getScreenPoint( vertexAt( cursor ), first );
				getScreenPoint( vertexAt( cursor + 1 ), second );
				closestDistance = Math.min( closestDistance, segmentDistance( first, second ) );
				if ( closestDistance === 0 ) return 0;
			}
		} else if ( object.isLine ) {
			for ( let cursor = 0; cursor + 1 < vertexCount; cursor ++ ) {
				getScreenPoint( vertexAt( cursor ), first );
				getScreenPoint( vertexAt( cursor + 1 ), second );
				closestDistance = Math.min( closestDistance, segmentDistance( first, second ) );
				if ( closestDistance === 0 ) return 0;
			}
		} else if ( object.isPoints ) {
			for ( let cursor = 0; cursor < vertexCount; cursor ++ ) {
				getScreenPoint( vertexAt( cursor ), first );
				closestDistance = Math.min( closestDistance, Math.hypot( pointX - first.x, pointY - first.y ) );
				if ( closestDistance === 0 ) return 0;
			}
		} else if ( object.isMesh ) {
			for ( let cursor = 0; cursor + 2 < vertexCount; cursor += 3 ) {
				getScreenPoint( vertexAt( cursor ), first );
				getScreenPoint( vertexAt( cursor + 1 ), second );
				getScreenPoint( vertexAt( cursor + 2 ), third );
				if ( pointInTriangle( first, second, third ) ) return 0;
				closestDistance = Math.min( closestDistance, segmentDistance( first, second ), segmentDistance( second, third ), segmentDistance( third, first ) );
				if ( closestDistance === 0 ) return 0;
			}
		}

		return closestDistance <= maxDistance ? closestDistance : null;

	}

	function getClickBoxObject( point, filter = null ) {

		const candidates = new Map();
		const rect = container.dom.getBoundingClientRect();
		const paddingX = selectionPickSize / Math.max( rect.width, 1 );
		const paddingY = selectionPickSize / Math.max( rect.height, 1 );
		scene.updateMatrixWorld( true );
		camera.updateMatrixWorld();
		const testCandidate = source => {
			if ( source?.userData?.textBoxFrame ) return;
			if ( ! source || ( filter && ! filter( source ) ) || ! isSelectionSourceVisible( source ) ) return;
			const selectable = getSelectableObject( { object: source } );
			if ( ! selectable ) return;
			const bounds = getProjectedBounds( source );
			if ( ! bounds || point.x < bounds.minX - paddingX || point.x > bounds.maxX + paddingX || point.y < bounds.minY - paddingY || point.y > bounds.maxY + paddingY ) return;
			// Only project every vertex for the few entities whose cached geometry
			// bounds intersect the pick aperture.
			const distance = getScreenGeometryHitDistance( source, point );
			if ( distance === null ) return;
			const text = Boolean( source.userData?.markupTextOutline ) || isTextDrawingObject( selectable );
			const candidate = { object: selectable, distance, text, background: source.userData?.odaDrawingRole === 'background' || ( source.isMesh && ! text ) };
			const previous = candidates.get( selectable );
			if ( ! previous || compareDrawingPickCandidates( candidate, previous ) < 0 ) candidates.set( selectable, candidate );
		};
		for (const source of editor.getCadDisplayPickCandidates?.({minX:point.x-paddingX,minY:point.y-paddingY,maxX:point.x+paddingX,maxY:point.y+paddingY},camera,true)||[]) testCandidate(source);

		scene.traverseVisible( object => {
			if ( object.userData?.cadPersistentText || object.userData?.cadSelectionOnly ) return;
			if ( object.userData?.odaMergedRender ) {
				for ( const source of object.odaMergeSources || [] ) testCandidate( source );
				return;
			}
			if ( object.isCamera || object.isLight || ( ! object.geometry && ! object.userData.drawType ) ) return;
			testCandidate( object );
		} );

		return Array.from( candidates.values() )
			.sort( compareDrawingPickCandidates )[ 0 ]?.object || null;

	}

	function updateSelectionCursor( event ) {
		if(editor.cadPaintActive){selectionCursor.style.display='none';eraserCursor.style.display='none';objectSnapMarker.style.display='none';if(renderer)renderer.domElement.style.cursor='none';return;}
		if ( drawingMode === 'eraser' && event.target === renderer?.domElement ) {
			selectionCursor.style.display = 'none';
			renderer.domElement.style.cursor = 'none';
			const rect = container.dom.getBoundingClientRect();
			const diameter = Math.max( 4, Math.min( 128, Number( editor.eraserSize ) || 24 ) );
			eraserCursor.style.width = `${ diameter }px`;
			eraserCursor.style.height = `${ diameter }px`;
			eraserCursor.style.left = `${ event.clientX - rect.left }px`;
			eraserCursor.style.top = `${ event.clientY - rect.top }px`;
			eraserCursor.style.display = '';
			return;
		}
		eraserCursor.style.display = 'none';

		if ( drawingMode !== 'select' || event.target !== renderer?.domElement ) {
			selectionCursor.style.display = 'none';
			if ( renderer ) renderer.domElement.style.cursor = '';
			return;
		}
		const rect = container.dom.getBoundingClientRect();
		const x = event.clientX - rect.left;
		const y = event.clientY - rect.top;
		const horizontalLength = rect.width * crosshairLength / 100;
		const verticalLength = rect.height * crosshairLength / 100;
		const [ pickbox, horizontal, vertical ] = selectionCursor.children;
		pickbox.style.left = `${ x - selectionPickSize / 2 }px`;
		pickbox.style.top = `${ y - selectionPickSize / 2 }px`;
		pickbox.style.width = `${ selectionPickSize }px`;
		pickbox.style.height = `${ selectionPickSize }px`;
		const horizontalLeft = crosshairLength >= 100 ? 0 : Math.max( 0, Math.min( rect.width - horizontalLength, x - horizontalLength / 2 ) );
		const verticalTop = crosshairLength >= 100 ? 0 : Math.max( 0, Math.min( rect.height - verticalLength, y - verticalLength / 2 ) );
		horizontal.style.left = `${ horizontalLeft }px`;
		horizontal.style.top = `${ y - 1 }px`;
		horizontal.style.width = `${ crosshairLength >= 100 ? rect.width : horizontalLength }px`;
		horizontal.style.height = '2px';
		vertical.style.left = `${ x - 1 }px`;
		vertical.style.top = `${ verticalTop }px`;
		vertical.style.width = '2px';
		vertical.style.height = `${ crosshairLength >= 100 ? rect.height : verticalLength }px`;
		selectionCursor.style.display = '';
		renderer.domElement.style.cursor = 'none';
	}

	function hideEraserCursor() {
		eraserCursor.style.display = 'none';
		if ( renderer?.domElement ) renderer.domElement.style.cursor = '';
	}

	function selectionRegion( event ) {
		const rect = renderer.domElement.getBoundingClientRect();
		const normalize = p => ( { x: ( p.x - rect.left ) / rect.width, y: ( p.y - rect.top ) / rect.height } );
		const start = normalize( selectionGesture.start ), end = normalize( { x: event.clientX, y: event.clientY } );
		const polygon = selectionGesture.kind === 'lasso' ? selectionGesture.points.map( normalize ) : null;
		if ( polygon ) return { start: { x: Math.min( ...polygon.map( p => p.x ) ), y: Math.min( ...polygon.map( p => p.y ) ) }, end: { x: Math.max( ...polygon.map( p => p.x ) ), y: Math.max( ...polygon.map( p => p.y ) ) }, polygon };
		return { start, end, polygon };
	}

	function querySelectionGesture( event, gesture = selectionGesture ) {
		const region = selectionRegion( event );
		return getBoxSelectionObjects( region.start, region.end, region.polygon, gesture );
	}

	function scheduleSelectionPreview( event ) {
		selectionPreviewEvent = { clientX: event.clientX, clientY: event.clientY, shiftKey: event.shiftKey };
		if ( selectionPreviewPending ) return;
		selectionPreviewPending = true;
		const run = async () => {
			const latest = selectionPreviewEvent, gesture = selectionGesture;
			selectionPreviewEvent = null;
			if ( gesture ) {
				const hits = await querySelectionGesture( latest, gesture );
				if ( gesture === selectionGesture && ! gesture.cancelled ) {
					updateSelectionHighlight( updateSelection( gesture.base, hits, latest.shiftKey ? 'remove' : 'add' ) );
				}
			}
			if ( selectionPreviewEvent && selectionGesture ) requestAnimationFrame( run );
			else selectionPreviewPending = false;
		};
		requestAnimationFrame( run );
	}

	function updateSelectionBox( event ) {
		if ( ! selectionBoxActive || ! selectionGesture ) return;
		if ( event.buttons & 4 ) return;
		const g = selectionGesture;
		const point = { x: event.clientX, y: event.clientY };
		const mode = lockSelectionMode( g.start, point, g.modeLocked ? g.mode : null );
		if ( mode ) { g.mode = mode; g.modeLocked = true; }
		if ( g.kind === 'pending' ) {
			if ( Math.hypot( point.x - g.start.x, point.y - g.start.y ) < 4 ) return;
			if ( ! ( event.buttons & 1 ) ) return;
			g.kind = 'lasso';
			{
			selectionBoxElement.remove();
			selectionBoxElement = document.createElementNS( 'http://www.w3.org/2000/svg', 'svg' );
			selectionBoxElement.classList.add( 'oda-selection-lasso' );
			selectionBoxElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:999';
			selectionBoxElement.appendChild( document.createElementNS( 'http://www.w3.org/2000/svg', 'polygon' ) );
			container.dom.appendChild( selectionBoxElement );
			}
		}
		// Keep the Window/Crossing type chosen at the first meaningful movement.
		// The path can reverse across the start point without changing selection mode.
		const rect = container.dom.getBoundingClientRect();
		if ( g.kind === 'lasso' ) {
			const last = g.points[ g.points.length - 1 ];
			if ( Math.hypot( last.x - point.x, last.y - point.y ) >= 2 ) g.points.push( point );
			const polygon = selectionBoxElement.firstChild;
			polygon.setAttribute( 'points', g.points.map( p => `${ p.x - rect.left },${ p.y - rect.top }` ).join( ' ' ) );
			polygon.setAttribute( 'stroke', g.mode === 'crossing' ? '#34b96a' : '#3b82f6' );
			polygon.setAttribute( 'fill', g.mode === 'crossing' ? 'rgba(52,185,106,0.25)' : 'rgba(59,130,246,0.25)' );
			polygon.setAttribute( 'stroke-dasharray', g.mode === 'crossing' ? '5 3' : 'none' );
		} else {
			Object.assign( selectionBoxElement.style, {
				left: `${ Math.min( g.start.x, point.x ) - rect.left }px`, top: `${ Math.min( g.start.y, point.y ) - rect.top }px`,
				width: `${ Math.abs( point.x - g.start.x ) }px`, height: `${ Math.abs( point.y - g.start.y ) }px`,
				borderColor: g.mode === 'crossing' ? '#34b96a' : '#3b82f6', borderStyle: g.mode === 'crossing' ? 'dashed' : 'solid',
				background: g.mode === 'crossing' ? 'rgba(52,185,106,0.25)' : 'rgba(59,130,246,0.25)'
			} );
		}
		scheduleSelectionPreview( event );
	}

	function startSelectionBox( event, startedOnObject = false ) {
		if ( finalSelectionGesture ) finalSelectionGesture.cancelled = true;
		finalSelectionGesture = null;
		selectionBoxVersion ++;
		const rect = container.dom.getBoundingClientRect();
		selectionBoxActive = true;
		selectionBoxStart = new THREE.Vector2( event.clientX - rect.left, event.clientY - rect.top );
		const start = { x: event.clientX, y: event.clientY };
		selectionGesture = { kind: 'pending', start, startedOnObject, freehand: Boolean( event.altKey ), points: [ start ], base: selectedObjects.slice(), mode: 'window', modeLocked: false };
		selectionBoxElement = document.createElement( 'div' );
		selectionBoxElement.className = 'oda-selection-box';
		selectionBoxElement.style.cssText = 'position:absolute;border:1px solid #3b82f6;background:rgba(59,130,246,0.25);pointer-events:none;z-index:999';
		container.dom.appendChild( selectionBoxElement );
		controls.enabled = false;
		document.addEventListener( 'mousemove', updateSelectionBox );
	}

	function cancelSelectionGesture() {
		selectionBoxVersion ++;
		if ( selectionGesture ) selectionGesture.cancelled = true;
		if ( finalSelectionGesture ) finalSelectionGesture.cancelled = true;
		finalSelectionGesture = null;
		selectionGesture = null; selectionBoxActive = false; selectionBoxStart = null; selectionPreviewEvent = null;
		selectionBoxElement?.remove(); selectionBoxElement = null;
		document.removeEventListener( 'mousemove', updateSelectionBox );
		document.removeEventListener( 'mouseup', onMouseUp );
		controls.enabled = true;
	}

	function finishSelectionBox( event ) {
		if ( ! selectionGesture ) return false;
		if ( selectionGesture.kind === 'pending' ) {
			const gesture = selectionGesture;
			// A press over geometry is still only a candidate click. Dragging
			// starts the same region selection as dragging from empty space.
			// Commit the object pick only after releasing without a drag.
			if ( gesture.startedOnObject ) { cancelSelectionGesture(); return false; }
			const mode = lockSelectionMode( gesture.start, { x: event.clientX, y: event.clientY }, gesture.modeLocked ? gesture.mode : null );
			if ( mode ) { gesture.mode = mode; gesture.modeLocked = true; }
			gesture.kind = 'box'; controls.enabled = true; updateSelectionBox( event ); return true;
		}
		updateSelectionBox( event );
		const gesture = selectionGesture;
		finalSelectionGesture = gesture;
		const result = querySelectionGesture( event, gesture );
		// Detach UI immediately; the final query owns its immutable region.
		selectionGesture = null; selectionBoxActive = false; selectionBoxStart = null;
		selectionBoxElement?.remove(); selectionBoxElement = null;
		document.removeEventListener( 'mousemove', updateSelectionBox );
		controls.enabled = true; clipboardClickCandidate = null;
		const version = ++selectionBoxVersion;
		result.then( hits => {
			if ( version !== selectionBoxVersion ) return;
			finalSelectionGesture = null;
			selectedObjects = ! hits.length && ! event.shiftKey ? [] : updateSelection( gesture.base, hits, event.shiftKey ? 'remove' : 'add' );
			editor.select( selectedObjects[ selectedObjects.length - 1 ] || null );
			signals.selectionSetChanged.dispatch( selectedObjects.slice() ); render();
		} );
		return true;
	}
	editor.cancelSelectionGesture = cancelSelectionGesture;
	editor.cancelGizmoPreview = cancelGizmoPreview;
	const cancelPointerInteraction = () => { consumeSnapOverride(); cancelSelectionGesture(); cancelGizmoPreview(); editor.cancelCadTransform(); editor.cancelNativeGeometryEdit(); clearClipboardPreview(); updateSelectionHighlight( selectedObjects ); };
	window.addEventListener( 'blur', cancelPointerInteraction );
	editor.disposeViewportInteractions = () => { viewportDisposed = true; ++snapSourceBoundsToken; snapSourceBoundsWorker?.terminate(); snapBuildController?.abort(); for(const resolve of snapReadyWaiters.splice(0))resolve(false); window.removeEventListener( 'blur', cancelPointerInteraction ); cancelSelectionGesture(); cancelGizmoPreview(); editor.cancelCadTransform(); editor.cancelNativeGeometryEdit(); clearClipboardPreview(); };
	function cancelGizmoPreview() {
		if ( ! multiTransformSnapshot ) return false;
		const snapshots = multiTransformSnapshot.targets;
		multiTransformSnapshot.batchPreview?.dispose();
		const controlObject = multiTransformSnapshot.controlObject;
		if ( controlObject ) {
			const matrix = multiTransformSnapshot.controlWorldMatrix.clone();
			if ( controlObject.parent ) { controlObject.parent.updateWorldMatrix( true, false ); matrix.premultiply( controlObject.parent.matrixWorld.clone().invert() ); }
			matrix.decompose( controlObject.position, controlObject.quaternion, controlObject.scale ); controlObject.updateMatrixWorld( true );
		}
		for ( const entry of snapshots ) {
			entry.object.position.copy( entry.position ); entry.object.quaternion.copy( entry.quaternion ); entry.object.scale.copy( entry.scale ); entry.object.updateMatrixWorld( true );
		}
		multiTransformSnapshot = null; transformManipulating = false; transformControls.dragging = false; controls.enabled = true;
		signals.objectsChanged.dispatch( snapshots.map( entry => entry.object ) );
		syncEditHandles(); render(); return true;
	}
	container.dom.addEventListener( 'pointercancel', () => { cancelSelectionGesture(); cancelGizmoPreview(); editor.cancelCadTransform(); editor.cancelNativeGeometryEdit(); clearClipboardPreview(); updateSelectionHighlight( selectedObjects ); } );

	function handleClick() {
		selectionBoxVersion ++;

		if ( drawingMode !== 'select' ) return;

		const clickRect = container.dom.getBoundingClientRect();
		if ( Math.hypot( ( onDownPosition.x - onUpPosition.x ) * clickRect.width, ( onDownPosition.y - onUpPosition.y ) * clickRect.height ) < 4 ) {
			if ( clipboardObjects.length > 0 && clipboardClickCandidate ) clipboardPastePoint = clipboardClickCandidate.clone();

			// The screen-space picker filters by projected object bounds before
			// examining geometry. Raycasting a merged CAD mesh would scan every
			// triangle synchronously and freeze pointer preview on large drawings.
			const object = getClickBoxObject( onUpPosition );
			const objects = getSelectionObjects( object );
			if ( object ) {
				selectedObjects = updateSelection( selectedObjects, objects, selectionModifier ? 'remove' : 'add' );
				editor.select( selectedObjects[ selectedObjects.length - 1 ] || null );
			}
			signals.selectionSetChanged.dispatch( selectedObjects.slice() );
			render();

		}
		clipboardClickCandidate = null;

	}

	function updateTextBoxVisibility( object, visible ) {

		if ( ! object || object.userData.drawType !== 'text' ) return;
		const frame = getTextBoxFrame( object );
		if ( frame ) frame.visible = visible;

	}

	function setTextBoxFrameVisibility( object, visible ) {
		const frame = getTextBoxFrame( object );
		if ( frame ) {
			frame.visible = visible;
			if ( frame.material?.color ) frame.material.color.set( visible ? 0xff7a00 : ( frame.userData.lineColor || '#ffffff' ) );
		}
	}

	function getTextBoxFrame( object ) {
		if ( ! object ) return null;
		return object.children?.find( child => child.userData?.textBoxFrame ) ||
			object.children?.find( child => child.isLine && ! child.userData?.markupTextOutline ) || null;
	}

	function onMouseDown( event ) {
		if ( event.button === 0 && navigationSnapsPaused && ! navigationHeld ) { clearTimeout( navigationSnapTimer ); resumeNavigationSnaps(); }

		// event.preventDefault();

		if ( event.target !== renderer.domElement ) return;
		if ( textInput !== null ) return;
		if ( event.button !== 0 ) return;
        // The second press of a text double-click belongs to text editing,
        // including near insertion/end-point snap grips. Do not start MOVE.
        if(event.detail===2 && drawingMode==='select' && (!cadTransform || cadTransform.grip)){
            const position=getMousePosition(container.dom,event.clientX,event.clientY);
            const text=getClickBoxObject(new THREE.Vector2(...position),source=>isEditableTextDrawingObject(getSelectableObject({object:source})));
            if(text){cancelSelectionGesture();if(cadTransform?.grip)editor.cancelCadTransform();event.preventDefault();event.stopImmediatePropagation();openTextEditorForObject(text);return;}
        }

		if ( clipboardPreview ) { commitClipboardPreview( event ); event.preventDefault(); return; }
		if ( selectionGesture?.kind === 'box' ) { finishSelectionBox( event ); event.preventDefault(); return; }
		const textCorner = ! cadTransform && textCornerGripLayer && [ ...textCornerGripLayer.children ].find( marker => { const rect = marker.getBoundingClientRect(); return marker.style.display !== 'none' && Math.hypot( event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2 ) < 8; } );
		if(textCorner && editor.textBoundsEditMode){startTextBoundsResize(event,textCorner.odaGripIndex);event.preventDefault();return;}
		const gripPoint = ! event.shiftKey && ( textCorner?.odaWorldPoint || getSelectedSourceSnapGripHit( event ) || getSelectionCenterHit( event ) );
		if ( gripPoint ) {
			if ( ! startSelectionGripMove( gripPoint ) ) transformPrompt( 'Selection is locked or hidden' );
			event.preventDefault(); return;
		}
		if ( nativeGeometryGrip ) { const point = getDrawingPoint( event ); if ( point ) { try { editor.applyNativeGeometryChange( geometryGripChange( point ) ); nativeGeometryGrip = null; editor.setDrawingEditMode( false ); transformPrompt('Native geometry applied · Ctrl+Z to undo'); } catch ( error ) { transformPrompt( error.message ); } } event.preventDefault(); return; }
		if ( cadTransform && cadTransform.phase !== 'selecting' ) { clearTransformPreviewFrame(); transformPreviewPointer = { clientX: event.clientX, clientY: event.clientY }; transformPoint( getDrawingPoint( event ) ); event.preventDefault(); return; }
		if ( sweepApplying || ( drawingMode === 'trim' && trimStrokeReleased ) || ( drawingMode === 'eraser' && eraserStrokeReleased ) ) { event.preventDefault(); return; }
		if ( ! confirmPendingDimension( true ) ) { event.preventDefault(); return; }
		updateSelectionCursor( event );
		if ( transformManipulating ) return;
		selectionModifier = event.shiftKey;
		if ( mirrorAxisActive && drawingMode === 'select' ) {
			const point = getDrawingPoint( event );
			if ( point ) {
				if ( mirrorAxisStart ) completeMirror( point );
				else mirrorAxisStart = point.clone();
			}
			event.preventDefault();
			return;
		}
		const editHandle = getEditHandle( event );
		if ( editHandle ) {
			startEditHandle( event, editHandle );
			return;
		}
		document.addEventListener( 'mouseup', onMouseUp );
		if ( drawingMode !== 'select' ) {
			event.preventDefault();
			// Modify tools act on mouse up (like OFFSET); no drag stroke starts here.
			if ( modifyTools.handles( drawingMode ) ) return;
			const point = getDrawingPoint( event, drawingMode === 'trim' || drawingMode === 'eraser' );
			if ( drawingMode === 'eraser' ) {
				drawingStart = point;
				eraserStrokePoints = [];
				clearEraserPreview();
				eraserStrokeReleased = false;
				eraserPendingStrokePoints = null;
				if ( point ) { appendEraserPoint( point ); updateEraserPreview( event ); }
				buildTrimSpatialCache( () => { if ( eraserStrokeReleased ) finishEraserStroke(); } );
				return;
			}
			if ( drawingMode === 'trim' ) {
				drawingStart = point;
				drawingPoints = point ? [ point.clone() ] : [];
				trimStrokeReleased = false;
				trimPendingStrokePoints = null;
				clearTrimSweepPreview();
				buildTrimSpatialCache( () => { if ( trimStrokeReleased ) finishTrimStroke(); } );
				return;
			}
			const dragTool = drawingMode === 'pencil' || drawingMode === 'ellipse' || drawingMode === 'box' || drawingMode === 'text' || drawingMode === 'arrow' || drawingMode === 'revision-cloud' || [ 'wall', 'window', 'door', 'bed', 'sofa', 'table', 'stairs', 'toilet', 'sink', 'bathtub' ].includes( drawingMode );
			drawingStart = dragTool ? point : ( drawingPoints[ 0 ] || point );
			if ( dragTool ) drawingPoints = point ? [ point.clone() ] : [];
			return;
		}

		const array = getMousePosition( container.dom, event.clientX, event.clientY );
		onDownPosition.fromArray( array );
		clipboardClickCandidate = clipboardObjects.length > 0 ? getDrawingPoint( event ) : null;
		if ( ! selectionBoxActive ) {
			startSelectionBox( event, Boolean( getClickBoxObject( onDownPosition ) ) );
		}

	}

	function onMouseUp( event ) {
		if ( activeEdit ) return;
		if ( event.button !== 0 ) return;
		if ( transformManipulating ) {
			transformManipulating = false;
			document.removeEventListener( 'mouseup', onMouseUp );
			return;
		}

		if ( drawingMode !== 'select' ) {
			if ( modifyTools.handles( drawingMode ) ) {
				modifyTools.click( event );
				document.removeEventListener( 'mouseup', onMouseUp );
				event.preventDefault();
				render();
				return;
			}
			if ( drawingMode === 'offset' ) {
				offsetAt( event );
				document.removeEventListener( 'mouseup', onMouseUp );
				event.preventDefault();
				return;
			}
			if ( drawingMode === 'trim' ) {
				const point = getDrawingPoint( event, true );
				if ( point && drawingPoints.length && drawingPoints[ drawingPoints.length - 1 ].distanceTo( point ) > 0.001 ) {
					collectTrimTargetsForSegment( drawingPoints[ drawingPoints.length - 1 ], point );
					drawingPoints.push( point );
				}
				if ( drawingPoints.length > 1 ) {
					if ( ! trimSpatialCache ) {
						trimStrokeReleased = true;
						trimPendingStrokePoints = drawingPoints.slice();
						clearPreview();
						clearTrimSweepPreview();
						drawingStart = null;
						drawingPoints = [];
						render();
						signals.modifyPromptChanged.dispatch( 'TRIM: applying sweep…' );
						document.removeEventListener( 'mouseup', onMouseUp );
						event.preventDefault();
						return;
					}
					finishTrimStroke();
				} else {
					trimAt( event );
					clearPreview();
					render();
					trimSpatialCache = null;
					trimPreviewTargets.clear();
					trimPreviewStrokes.clear();
					drawingStart = null;
					drawingPoints = [];
					trimPendingStrokePoints = null;
				}
				document.removeEventListener( 'mouseup', onMouseUp );
				event.preventDefault();
				return;
			}
			if ( drawingMode === 'eraser' ) {
				const point = getDrawingPoint( event, true );
				if ( point ) { appendEraserPoint( point ); updateEraserPreview( event ); }
				if ( eraserStrokePoints.length ) {
					if ( ! trimSpatialCache ) {
						eraserStrokeReleased = true;
						eraserPendingStrokePoints = eraserStrokePoints.slice();
						eraserStrokePoints = [];
						clearEraserPreview();
						clearPreview();
						drawingStart = null;
						document.removeEventListener( 'mouseup', onMouseUp );
						event.preventDefault();
						return;
					}
					finishEraserStroke();
				}
			document.removeEventListener( 'mouseup', onMouseUp );
			event.preventDefault();
			return;
			}
			const point = getDrawingPoint( event );
			if ( [ 'line', 'measure', 'area', 'dimension', 'polyline', 'polygon', 'circle' ].includes( drawingMode ) ) {
				stageDrawingPoint( point, event );
				document.removeEventListener( 'mouseup', onMouseUp );
				return;
			}
			// A Leader is one multi-vertex annotation: clicks add vertices and a
			// double-click commits only that annotation. Keep the leader command
			// active so the next click sequence can create another one.
			if ( drawingMode === 'leader' ) {
				if ( point ) stageDrawingPoint( point, event );
				document.removeEventListener( 'mouseup', onMouseUp );
				return;
			}
		const dragTool = drawingMode === 'pencil' || drawingMode === 'ellipse' || drawingMode === 'box' || drawingMode === 'text' || drawingMode === 'arrow' || drawingMode === 'revision-cloud' || [ 'wall', 'window', 'door', 'bed', 'sofa', 'table', 'stairs', 'toilet', 'sink', 'bathtub' ].includes( drawingMode );
			if ( dragTool ) {
				finishDrawing( point );
			} else if ( event.detail === 2 ) {
				finishPointDrawing( point );
				event.preventDefault();
				event.stopImmediatePropagation();
			} else if ( event.detail === 1 && point ) {
				acceptDrawingPoint( point );
			}
			document.removeEventListener( 'mouseup', onMouseUp );
			return;
		}

		const array = getMousePosition( container.dom, event.clientX, event.clientY );
		onUpPosition.fromArray( array );
		if ( finishSelectionBox( event ) ) {
			document.removeEventListener( 'mouseup', onMouseUp );
			return;
		}

		handleClick();

		document.removeEventListener( 'mouseup', onMouseUp );

	}

	function onTouchStart( event ) {

		const touch = event.changedTouches[ 0 ];

		const array = getMousePosition( container.dom, touch.clientX, touch.clientY );
		onDownPosition.fromArray( array );

		document.addEventListener( 'touchend', onTouchEnd );

	}

	function onTouchEnd( event ) {

		const touch = event.changedTouches[ 0 ];

		const array = getMousePosition( container.dom, touch.clientX, touch.clientY );
		onUpPosition.fromArray( array );

		handleClick();

		document.removeEventListener( 'touchend', onTouchEnd );

	}

	container.dom.addEventListener( 'mousedown', onMouseDown );
	container.dom.addEventListener( 'dblclick', function ( event ) {
		if ( event.button !== 0 ) return;
		if ( drawingMode === 'polyline' || drawingMode === 'line' ) finishPolylineDrawing( event );
		else {
			if ( ! confirmPendingDimension() ) return;
			if ( drawingMode === 'measure' ) finishMeasureDrawing( null );
			else if ( drawingMode === 'area' && drawingPoints.length > 0 ) finishAreaMeasurement();
			else if ( drawingMode === 'leader' ) finishPointDrawing( getDrawingPoint( event ) );
			else return;
		}
		event.preventDefault();
		event.stopImmediatePropagation();
	} );
	container.dom.addEventListener( 'click', function ( event ) {
		if ( drawingMode !== 'select' ) {
			event.preventDefault();
			event.stopImmediatePropagation();
		}
	} );
	container.dom.addEventListener( 'contextmenu', function ( event ) {
		if ( drawingMode !== 'select' ) event.preventDefault();
	} );

	function cloneForClipboard( object ) {
		object.updateWorldMatrix( true, false );
		const clone = object.clone( true );
		detachDrawingClipboardVisuals( object, clone );
		if ( object.odaMergedRecord ) {
			clone.visible = true;
			const originalMaterial = object.odaMergedOriginalMaterial;
			if ( originalMaterial ) clone.material = Array.isArray( originalMaterial )
				? originalMaterial.map( material => material?.clone?.() || material )
				: originalMaterial.clone?.() || originalMaterial;
			// Color edits on imported CAD entities live in the merged render buffer,
			// while the hidden source keeps its original material. Copy the current
			// displayed color so a pasted entity matches what was selected.
			const record = object.odaMergedRecord;
			const colors = record.renderObject?.geometry?.getAttribute( 'odaSourceColor' );
			if ( colors && record.vertexCount > 0 ) {
				const color = new THREE.Color( colors.getX( record.vertexOffset ), colors.getY( record.vertexOffset ), colors.getZ( record.vertexOffset ) );
				const materials = Array.isArray( clone.material ) ? clone.material : [ clone.material ];
				for ( const material of materials ) material?.color?.copy( color );
			}
		}
		renewDrawingEntityIdentity( clone );
		clone.traverse( child => {
			if ( child.userData.drawingDescriptor ) {
				const descriptor = JSON.parse( JSON.stringify( child.userData.drawingDescriptor ) );
				const originalHandle = descriptor.source.handle || descriptor.source.originalHandle;
				descriptor.source = { ...descriptor.source, handle: null, originalHandle };
				child.userData.drawingDescriptor = descriptor; child.userData.drawingNativeCopy = originalHandle;
				delete child.userData.drawingGeometryEdit;
			}
			for ( const key of [ 'handle', 'dwgNativeSourceHandle', 'odaSavedEntityKey', 'nativeTextSourceHandle', 'nativeTextBaseMatrix' ] ) delete child.userData[ key ];
			if ( child.userData.extras?.handle !== undefined ) {
				child.userData.extras = { ...child.userData.extras }; delete child.userData.extras.handle;
			}
		} );
		// Clipboard clones are added to the scene root, so preserve the displayed
		// world transform instead of reusing a nested parent's local coordinates.
		object.matrixWorld.decompose( clone.position, clone.quaternion, clone.scale );
		clone.updateMatrix();
		clone.updateMatrixWorld( true );
		return clone;
	}

	function cloneClipboardTargets( targets ) {
		const remaining = new Set( targets ), copies = [];
		for ( const target of targets ) {
			if ( ! remaining.has( target ) ) continue;
			const fragments = getSelectionObjects( target ).filter( source => remaining.has( source ) );
			if ( fragments.length <= 1 ) { copies.push( cloneForClipboard( target ) ); remaining.delete( target ); continue; }
			const group = new THREE.Group();
			group.name = target.name || 'Copied CAD entity';
			group.userData = { drawType: 'cad-entity', drawingLayerName: getDrawingLayerName( target ), drawingLayerId: target.userData.drawingLayerId };
			for ( const source of fragments ) { group.add( cloneForClipboard( source ) ); remaining.delete( source ); }
			renewDrawingEntityIdentity( group ); copies.push( group );
		}
		return copies;
	}
	function clipboardResources( roots ) {
		const resources = new Set();
		for ( const root of roots ) root.traverse( object => {
			if ( object.geometry ) resources.add( object.geometry );
			for ( const material of Array.isArray( object.material ) ? object.material : object.material ? [ object.material ] : [] ) {
				resources.add( material );
				for ( const value of Object.values( material ) ) if ( value?.isTexture ) resources.add( value );
			}
		} );
		return resources;
	}
	function clearClipboardPreview() {
		if ( ! clipboardPreview ) return;
		sceneHelpers.remove( clipboardPreview );
		for ( const resource of clipboardPreview.userData.ownedResources || [] ) resource.dispose();
		clipboardPreview.clear(); clipboardPreview = null;
		render();
	}
	editor.cancelClipboardPreview = clearClipboardPreview;
	function moveClipboardPreview( event ) {
		if ( ! clipboardPreview ) return;
		const point = getDrawingPointFromScreen( event.clientX, event.clientY );
		if ( ! point ) return;
		clipboardPreview.position.copy( point ).sub( clipboardPreview.userData.base );
		clipboardPreview.updateMatrixWorld( true ); render();
	}
	function commitClipboardPreview( event ) {
		moveClipboardPreview( event );
		consumeSnapOverride();
		const offset = clipboardPreview.position.clone();
		const pastedItems = clipboardPreview.children.slice();
		for ( const object of pastedItems ) {
			clipboardPreview.remove( object ); object.position.add( offset );
			if ( object.userData.editData ) addEditHandles( object, object.userData.editData.points, object.userData.editData.type, object.userData.editData.closed );
		}
		clipboardPreview.userData.ownedResources.clear();
		clearClipboardPreview();
		editor.execute( new AddMultipleObjectsCommand( editor, pastedItems ) );
		clipboardPastePoint = null;
	}
	function pasteClipboard() {
		if ( drawingMode !== 'select' || clipboardObjects.length === 0 ) return;
		cancelSelectionGesture(); editor.cancelCadTransform(); clearClipboardPreview();
		const clipboardBounds = new THREE.Box3().makeEmpty();
		for ( const object of clipboardObjects ) {
			object.updateMatrixWorld( true );
			clipboardBounds.union( new THREE.Box3().setFromObject( object ) );
		}
		const pointerPoint = clipboardPastePoint || ( clipboardPointerPosition
			? getDrawingPointFromScreen( clipboardPointerPosition.x, clipboardPointerPosition.y )
			: null );
		const offset = getClipboardPasteOffset( clipboardBounds, 0.1, pointerPoint );
		clipboardPreview = new THREE.Group(); clipboardPreview.name = 'Clipboard preview';
		clipboardPreview.userData.base = clipboardBaseWorld?.clone() || clipboardBounds.getCenter( new THREE.Vector3() );
		if ( pointerPoint && clipboardBaseWorld ) clipboardPreview.position.copy( pointerPoint ).sub( clipboardBaseWorld );
		else clipboardPreview.position.set( offset.x, 0, offset.z );
		const sourceResources = clipboardResources( clipboardObjects );
		for ( const object of clipboardObjects ) clipboardPreview.add( cloneForClipboard( object ) );
		clipboardPreview.userData.ownedResources = new Set( [ ...clipboardResources( clipboardPreview.children ) ].filter( resource => ! sourceResources.has( resource ) ) );
		sceneHelpers.add( clipboardPreview ); render();
		signals.modifyPromptChanged.dispatch( 'PASTE: specify insertion point · Esc to cancel' );
	}
	function cutSelectionToClipboard() {
		const targets = getEditTargets().filter( object => { for ( let p = object; p && p !== scene; p = p.parent ) if ( p.userData?.locked || p.userData?.layerLocked ) return false; return isSelectionSourceVisible( object ); } );
		if ( ! targets.length ) return;
		copySelectionToClipboard( targets );
		editor.execute( new RemoveObjectsCommand( editor, targets ), 'Cut' );
		signals.selectionSetRequested.dispatch( [] );
	}

	let clipboardBaseWorld = null;
	editor.startCopyBase = () => { editor.startCadTransform( 'move' ); cadTransform.clipboardBase = true; transformPrompt( 'COPYBASE: specify base point' ); };
	function copySelectionToClipboard( targets = getEditTargets(), basePoint = null ) {
		clipboardBaseWorld = basePoint?.clone() || null;
		clipboardObjects = cloneClipboardTargets( targets.filter( object => object && object !== scene && object !== camera ) );
		clipboardPastePoint = null;
		signals.clipboardAvailabilityChanged.dispatch( clipboardObjects.length > 0 );
	}

	function getEditTargets() {
		const targets = selectedObjects.length > 0 ? selectedObjects : editor.selected ? [ editor.selected ] : [];
		const selected = new Set( targets );
		return targets.filter( target => {
			for ( let parent = target.parent; parent && parent !== scene; parent = parent.parent ) if ( selected.has( parent ) ) return false;
			return true;
		} );
	}

	function attachTransformToSelection() {
		const version = ++ selectionPivotBuildVersion;
		if ( ! drawingEditMode ) {
			transformControls.detach();
			return;
		}

		const targets = getEditTargets().filter( target => target && target !== scene && target !== camera );
		if ( targets.length === 0 ) {
			transformControls.detach();
			return;
		}

		// Use the visible selection bounds for every selection, including a
		// single layer object whose origin may be far from its drawing geometry.
		const bounds = new THREE.Box3().makeEmpty();
		const addBounds = target => {
			target.updateWorldMatrix( true, false );
			bounds.union( new THREE.Box3().setFromObject( target ) );
		};
		const finish = () => {
			if ( version !== selectionPivotBuildVersion || ! drawingEditMode || bounds.isEmpty() ) return;
			bounds.getCenter( selectionTransformPivot.position );
			selectionTransformPivot.quaternion.identity();
			selectionTransformPivot.scale.set( 1, 1, 1 );
			selectionTransformPivot.updateMatrixWorld( true );
			transformControls.attach( selectionTransformPivot );
			render();
		};
		if ( targets.length <= 128 ) {
			for ( const target of targets ) addBounds( target );
			finish();
			return;
		}
		transformControls.detach();
		let index = 0;
		const processChunk = () => {
			if ( version !== selectionPivotBuildVersion || ! drawingEditMode ) return;
			const startedAt = performance.now();
			while ( index < targets.length && performance.now() - startedAt < 5 ) addBounds( targets[ index++ ] );
			if ( index < targets.length ) requestAnimationFrame( processChunk );
			else finish();
		};
		requestAnimationFrame( processChunk );

	}

	function addClone( source, transform ) {
		const clone = cloneForClipboard( source );
		if ( clone.userData.editData ) addEditHandles( clone, clone.userData.editData.points, clone.userData.editData.type, clone.userData.editData.closed );
		transform( clone );
		clone.updateMatrixWorld( true );
		return clone;
	}

	function runMirror() {
		mirrorTargets = getEditTargets().slice();
		if ( mirrorTargets.length === 0 ) return;
		mirrorAxisStart = null;
		mirrorAxisActive = true;
		render();
	}

	function getPlanarExtent( object, direction ) {

		let min = Infinity;
		let max = - Infinity;
		const addPoint = point => {
			const projection = point.x * direction.x + point.z * direction.z;
			min = Math.min( min, projection );
			max = Math.max( max, projection );
		};

		object.traverse( child => {
			const position = child.geometry?.getAttribute( 'position' );
			if ( ! position ) return;
			for ( let index = 0; index < position.count; index ++ ) {
				addPoint( new THREE.Vector3( position.getX( index ), position.getY( index ), position.getZ( index ) ).applyMatrix4( child.matrixWorld ) );
			}
		} );

		if ( Number.isFinite( min ) ) return { min, max };
		const bounds = new THREE.Box3().setFromObject( object );
		for ( const x of [ bounds.min.x, bounds.max.x ] ) {
			for ( const z of [ bounds.min.z, bounds.max.z ] ) addPoint( new THREE.Vector3( x, 0, z ) );
		}
		return { min, max };

	}

	function reflectionAcrossPlanarAxis( normal, axisOffset ) {

		const normalX = normal.x;
		const normalZ = normal.z;
		return new THREE.Matrix4().set(
			1 - 2 * normalX * normalX, 0, - 2 * normalX * normalZ, 2 * axisOffset * normalX,
			0, 1, 0, 0,
			- 2 * normalX * normalZ, 0, 1 - 2 * normalZ * normalZ, 2 * axisOffset * normalZ,
			0, 0, 0, 1
		);

	}

	function addMirroredClone( source, reflection ) {

		const clone = cloneForClipboard( source );
		if ( clone.userData.editData ) addEditHandles( clone, clone.userData.editData.points, clone.userData.editData.type, clone.userData.editData.closed );
		// A clipboard clone has no parent yet. Start at the source world matrix so
		// a nested or rotated object mirrors from its displayed position. Text keeps
		// its original orientation and is moved to the reflected position so its
		// glyphs and character order remain readable (MIRRTEXT=0 behavior).
		clone.matrix.copy( source.matrixWorld );
		if ( isTextDrawingObject( source ) ) {
			const sourceCenter = new THREE.Box3().setFromObject( source ).getCenter( new THREE.Vector3() );
			const mirroredCenter = sourceCenter.clone().applyMatrix4( reflection );
			const translation = new THREE.Matrix4().makeTranslation(
				mirroredCenter.x - sourceCenter.x,
				mirroredCenter.y - sourceCenter.y,
				mirroredCenter.z - sourceCenter.z
			);
			const offset = mirroredCenter.sub( sourceCenter );
			if ( clone.userData.editData?.points ) {
				clone.userData.editData.points = clone.userData.editData.points.map( point => point.clone().add( offset ) );
			}
			clone.matrix.premultiply( translation );
		} else {
			clone.matrix.premultiply( reflection );
		}
		clone.matrix.decompose( clone.position, clone.quaternion, clone.scale );
		clone.updateMatrixWorld( true );
		return clone;

	}

	function getGeometryPlanarDirection( object ) {

		const points = [];
		object.traverse( child => {
			const position = child.geometry?.getAttribute( 'position' );
			if ( ! position ) return;
			for ( let index = 0; index < position.count; index ++ ) {
				points.push( new THREE.Vector3( position.getX( index ), position.getY( index ), position.getZ( index ) ).applyMatrix4( child.matrixWorld ) );
			}
		} );

		if ( points.length < 2 ) return null;
		const planarPoints = points.map( point => ( { x: point.x, z: point.z } ) )
			.sort( ( first, second ) => first.x - second.x || first.z - second.z );
		const cross = ( origin, first, second ) => ( first.x - origin.x ) * ( second.z - origin.z ) - ( first.z - origin.z ) * ( second.x - origin.x );
		const lower = [];
		for ( const point of planarPoints ) {
			while ( lower.length >= 2 && cross( lower[ lower.length - 2 ], lower[ lower.length - 1 ], point ) <= 0 ) lower.pop();
			lower.push( point );
		}
		const upper = [];
		for ( let index = planarPoints.length - 1; index >= 0; index -- ) {
			const point = planarPoints[ index ];
			while ( upper.length >= 2 && cross( upper[ upper.length - 2 ], upper[ upper.length - 1 ], point ) <= 0 ) upper.pop();
			upper.push( point );
		}
		const hull = lower.slice( 0, - 1 ).concat( upper.slice( 0, - 1 ) );
		let bestDirection = null;
		let bestArea = Infinity;
		for ( let index = 0; index < hull.length; index ++ ) {
			const next = hull[ ( index + 1 ) % hull.length ];
			const direction = new THREE.Vector3( next.x - hull[ index ].x, 0, next.z - hull[ index ].z );
			if ( direction.lengthSq() < 0.000001 ) continue;
			direction.normalize();
			const normal = new THREE.Vector3( - direction.z, 0, direction.x );
			let minDirection = Infinity;
			let maxDirection = - Infinity;
			let minNormal = Infinity;
			let maxNormal = - Infinity;
			for ( const point of hull ) {
				const along = point.x * direction.x + point.z * direction.z;
				const across = point.x * normal.x + point.z * normal.z;
				minDirection = Math.min( minDirection, along );
				maxDirection = Math.max( maxDirection, along );
				minNormal = Math.min( minNormal, across );
				maxNormal = Math.max( maxNormal, across );
			}
			const area = ( maxDirection - minDirection ) * ( maxNormal - minNormal );
			if ( area < bestArea ) {
				bestArea = area;
				bestDirection = direction;
			}
		}
		if ( bestDirection ) return bestDirection;

		// Degenerate geometry has no oriented bounding rectangle. Its first
		// visible edge still carries the drawn rotation.
		for ( let index = 1; index < points.length; index ++ ) {
			const direction = points[ index ].clone().sub( points[ index - 1 ] ).setY( 0 );
			if ( direction.lengthSq() > 0.000001 ) return direction.normalize();
		}
		return null;

	}

	function mirrorAcrossAxis( axis, side = 1 ) {

		const targets = getEditTargets().slice();
		if ( targets.length === 0 ) return;

		const mirroredObjects = targets.map( source => {
			source.updateMatrixWorld( true );
			const geometryDirection = getGeometryPlanarDirection( source );
			const localDirection = new THREE.Vector3( 1, 0, 0 ).transformDirection( source.matrixWorld ).setY( 0 ).normalize();
			const direction = axis === 'x'
				? ( geometryDirection || localDirection )
				: new THREE.Vector3( - ( geometryDirection || localDirection ).z, 0, ( geometryDirection || localDirection ).x );
			const normal = new THREE.Vector3( - direction.z, 0, direction.x ).multiplyScalar( side );
			const extent = getPlanarExtent( source, normal );
			const gap = Math.max( extent.max - extent.min, 0.000001 ) * 0.1;
			const reflection = reflectionAcrossPlanarAxis( normal, extent.max + gap / 2 );
			return addMirroredClone( source, reflection );
		} );
		editor.execute( new AddMultipleObjectsCommand( editor, mirroredObjects ) );
	}

	function completeMirror( axisEnd ) {
		if ( ! mirrorAxisStart || ! axisEnd ) return;
		const axisDirection = axisEnd.clone().sub( mirrorAxisStart );
		const length = Math.hypot( axisDirection.x, axisDirection.z );
		if ( length < 0.001 ) return;
		const unitX = axisDirection.x / length;
		const unitZ = axisDirection.z / length;
		const reflectionX = 2 * unitX * unitX - 1;
		const reflectionXZ = 2 * unitX * unitZ;
		const reflectionZ = 2 * unitZ * unitZ - 1;
		const translationX = mirrorAxisStart.x - ( reflectionX * mirrorAxisStart.x + reflectionXZ * mirrorAxisStart.z );
		const translationZ = mirrorAxisStart.z - ( reflectionXZ * mirrorAxisStart.x + reflectionZ * mirrorAxisStart.z );
		const reflection = new THREE.Matrix4().set(
			reflectionX, 0, reflectionXZ, translationX,
			0, 1, 0, 0,
			reflectionXZ, 0, reflectionZ, translationZ,
			0, 0, 0, 1
		);
		const mirroredObjects = [];
		for ( const source of mirrorTargets ) {
			source.updateMatrixWorld( true );
			mirroredObjects.push( addMirroredClone( source, reflection ) );
		}
		editor.execute( new AddMultipleObjectsCommand( editor, mirroredObjects ) );
		mirrorAxisStart = null;
		mirrorAxisActive = false;
		mirrorTargets = [];
		render();
	}

	function runEditCommand( mode ) {
		const isMirrorCommand = mode === 'mirror' || mode.startsWith( 'mirror-' );
		if ( drawingMode !== 'select' || ( ! drawingEditMode && ! isMirrorCommand ) || getEditTargets().length === 0 ) return;
		if ( mode === 'mirror' ) runMirror();
		if ( mode === 'mirror-x' || mode === 'mirror-x-positive' ) mirrorAcrossAxis( 'x', 1 );
		if ( mode === 'mirror-x-negative' ) mirrorAcrossAxis( 'x', - 1 );
		if ( mode === 'mirror-z' || mode === 'mirror-z-positive' ) mirrorAcrossAxis( 'z', 1 );
		if ( mode === 'mirror-z-negative' ) mirrorAcrossAxis( 'z', - 1 );
	}

	function onKeyDown( event ) {
		if ( event.target.closest?.( 'input, textarea, select, [contenteditable="true"]' ) ) return;
		if ( event.key === 'Tab' && editor.objectSnapMode && lastSnapCursor && snapCycleCandidates.length > 1 ) { snapCycleIndex++; getDrawingPoint( { clientX: lastSnapCursor.x, clientY: lastSnapCursor.y } ); event.preventDefault(); return; }
		if(event.key==='Escape')consumeSnapOverride();
		if ( event.key === 'Escape' && editor.cancelNativeGeometryEdit() ) { event.preventDefault(); return; }
		if ( cadTransform && event.key === 'Escape' ) { editor.cancelCadTransform(); event.preventDefault(); return; }
		if ( cadTransform && event.key === 'Enter' ) { editor.handleCadTransformInput( '' ); event.preventDefault(); return; }
		if ( drawingMode === 'polyline' && event.key.toLowerCase() === 'c' ) {
			if ( drawingPoints.length >= 3 ) {
				const points = drawingPoints.map( point => point.clone() );
				addLine( points.concat( [ points[ 0 ].clone() ] ), 'Polyline', { points, type: 'points', closed: true } );
				commitPendingDrawings();
				drawingPoints = [];
				drawingStart = null;
				clearPreview();
				editor.setDrawingMode( 'select' );
				render();
			}
			event.preventDefault();
			return;
		}
		if ( drawingMode === 'select' && !event.ctrlKey && !event.metaKey ) {
			const command = { }[ event.key.toLowerCase() ];
			if ( command ) {
				runEditCommand( command );
				event.preventDefault();
			}
			return;
		}
		if ( drawingMode !== 'select' || !( event.ctrlKey || event.metaKey ) ) return;
		if ( event.key.toLowerCase() === 'c' && ( selectedObjects.length > 0 || editor.selected ) ) {
			copySelectionToClipboard();
			event.preventDefault();
		}
		if ( event.key.toLowerCase() === 'x' ) { cutSelectionToClipboard(); event.preventDefault(); }
		if ( event.key.toLowerCase() === 'v' ) {
			pasteClipboard();
			event.preventDefault();
		}
	}

	document.addEventListener( 'keydown', onKeyDown );
	signals.clipboardCopyRequested.add( copySelectionToClipboard );
	signals.clipboardCutRequested.add( cutSelectionToClipboard );
	signals.clipboardPasteRequested.add( function ( screenPoint ) {
		if ( screenPoint && Number.isFinite( screenPoint.x ) && Number.isFinite( screenPoint.y ) ) clipboardPastePoint = getDrawingPointFromScreen( screenPoint.x, screenPoint.y );
		pasteClipboard();
	} );
	signals.editCommandRequested.add( runEditCommand );
	container.dom.addEventListener( 'pointerdown', function ( event ) {
		clipboardPointerPosition = { x: event.clientX, y: event.clientY };

		if ( event.button === 0 && ( drawingMode !== 'select' || cadTransform && cadTransform.phase !== 'selecting' || getSelectionCenterHit( event ) ) ) event.stopImmediatePropagation();
	}, true );
	container.dom.addEventListener( 'touchstart', onTouchStart, { passive: false } );
	container.dom.addEventListener( 'mousemove', function ( event ) {
		transformPreviewPointer = { clientX: event.clientX, clientY: event.clientY };
		updateSelectionCursor( event );
		if ( event.buttons & 4 ) return;
		if ( clipboardPreview ) { moveClipboardPreview( event ); return; }
		if ( nativeGeometryGrip || cadTransform && cadTransform.session ) {
			scheduleTransformPreview();
			return;
		}
		if ( ! cadTransform && modifyTools.handles( drawingMode ) ) { modifyTools.move( event ); render(); return; }
		if ( cadTransform || ! drawingStart && drawingMode !== 'select' ) { getDrawingPoint( event ); render(); return; }
		if ( drawingMode === 'offset' && offsetTarget ) {
			const point = getDrawingPoint( event );
			if ( point ) {
				const result = getOffsetGeometry( offsetTarget, point );
				if ( result ) updatePreview( result.points );
				else clearPreview();
			}
			return;
		}
		if ( pendingDimension || ! drawingStart || drawingMode === 'select' ) return;
		const point = getDrawingPoint( event, drawingMode === 'trim' || drawingMode === 'eraser' );
		if ( ! point ) return;
		if ( drawingMode === 'arc' ) {
			const arcPreview = previewArcForPoint( point );
			if ( arcPreview.length >= 2 ) {
				updatePreviewPaths( getArcPreviewPaths( point, arcPreview ) );
				updateArcPreviewAnnotations( arcPreview );
			} else clearPreview();
			return;
		}
		if ( drawingMode === 'eraser' ) { appendEraserPoint( point ); updateEraserPreview( event ); return; }
		if ( drawingMode === 'trim' ) {
			const previous = drawingPoints[ drawingPoints.length - 1 ];
			const minimumSpacing = Math.max( getWorldUnitsPerPixel( camera, point ) * 2.75, 0.001 );
			if ( drawingStart && previous && previous.distanceTo( point ) > minimumSpacing ) {
				collectTrimTargetsForSegment( previous, point );
				drawingPoints.push( point );
				scheduleTrimSweepPreview();
			}
			return;
		}
		livePreviewMeasurements = drawingMode !== 'measure';
		if ( drawingMode === 'pencil' ) drawingPoints.push( point );
		if ( drawingMode === 'line' || drawingMode === 'measure' || drawingMode === 'arrow' ) {
			const measurementPoints = drawingMode === 'arrow' ? [ drawingStart, point ] : drawingPoints.concat( [ point ] );
			const previewGeometry = drawingMode === 'arrow' ? getArrowPoints( drawingStart, point ) : measurementPoints;
			updatePreview( previewGeometry, measurementPoints );
		}
		if ( drawingMode === 'revision-cloud' ) {
			const cloudPoints = getRevisionCloudPoints( drawingStart, point );
			if ( cloudPoints.length ) updatePreview( cloudPoints.concat( [ cloudPoints[ 0 ] ] ) );
		}
		if ( drawingMode === 'dimension' ) updateDimensionPreview( point );
		if ( [ 'wall', 'window', 'door', 'bed', 'sofa', 'table', 'stairs', 'toilet', 'sink', 'bathtub' ].includes( drawingMode ) ) {
			const symbolSegments = getApartmentSymbolSegments( drawingMode, drawingStart, point );
			if ( symbolSegments.length ) updatePreviewPaths( symbolSegments );
		}
		if ( drawingMode === 'box' || drawingMode === 'text' ) updatePreview( [
			new THREE.Vector3( drawingStart.x, 0, drawingStart.z ), new THREE.Vector3( point.x, 0, drawingStart.z ),
			new THREE.Vector3( point.x, 0, drawingStart.z ), new THREE.Vector3( point.x, 0, point.z ),
			new THREE.Vector3( point.x, 0, point.z ), new THREE.Vector3( drawingStart.x, 0, point.z ),
			new THREE.Vector3( drawingStart.x, 0, point.z ), new THREE.Vector3( drawingStart.x, 0, drawingStart.z )
		] );
		if ( drawingMode === 'circle' ) {
			const radius = Math.hypot( point.x - drawingStart.x, point.z - drawingStart.z );
			const circlePoints = [];
			for ( let index = 0; index <= 64; index ++ ) {
				const angle = ( index / 64 ) * Math.PI * 2;
				circlePoints.push( new THREE.Vector3( drawingStart.x + Math.cos( angle ) * radius, 0, drawingStart.z + Math.sin( angle ) * radius ) );
			}
			updatePreview( circlePoints );
		}
		if ( drawingMode === 'ellipse' ) {
			const radiusX = Math.abs( point.x - drawingStart.x );
			const radiusZ = Math.abs( point.z - drawingStart.z );
			const ellipsePoints = [];
			for ( let index = 0; index <= 64; index ++ ) {
				const angle = ( index / 64 ) * Math.PI * 2;
				ellipsePoints.push( new THREE.Vector3( drawingStart.x + Math.cos( angle ) * radiusX, 0, drawingStart.z + Math.sin( angle ) * radiusZ ) );
			}
			updatePreview( ellipsePoints );
		}
		if ( drawingMode === 'pencil' ) updatePreview( drawingPoints );
		if ( drawingMode === 'polygon' ) {
			const polygonPreview = drawingPoints.concat( [ point ] );
			if ( drawingPoints.length >= 2 ) polygonPreview.push( drawingPoints[ 0 ] );
			updatePreview( polygonPreview, drawingPoints.concat( [ point ] ) );
		}
		if ( drawingMode === 'area' ) {
			const liveBoundary = drawingPoints.concat( [ point ] );
			const closedBoundary = drawingPoints.length > 1 ? liveBoundary.concat( [ drawingPoints[ 0 ] ] ) : liveBoundary;
			updatePreview( closedBoundary, liveBoundary );
		}
		if ( drawingMode === 'polyline' || drawingMode === 'spline' || drawingMode === 'arc' ) updatePreview( drawingPoints.concat( [ point ] ) );
		if ( drawingMode === 'leader' ) updatePreview( getLeaderPoints( drawingPoints.concat( [ point ] ) ), drawingPoints.concat( [ point ] ) );
	} );
	container.dom.addEventListener( 'pointermove', function ( event ) {
		transformPreviewPointer = { clientX: event.clientX, clientY: event.clientY };
		clipboardPointerPosition = { x: event.clientX, y: event.clientY };
	} );
	container.dom.addEventListener( 'mouseleave', function () {
		selectionCursor.style.display = 'none';
		eraserCursor.style.display = 'none';
		clearSnapPreview(true);
		if ( renderer ) renderer.domElement.style.cursor = '';
	} );

	// controls need to be added *after* main logic,
	// otherwise controls.enabled doesn't work.

	const controls = new EditorControls( camera, container.dom );
	controls.zoomPlane = drawingPlane;
	controls.addEventListener( 'start', () => { navigationHeld = true; pauseNavigationSnaps(); } );
	controls.addEventListener( 'end', () => { navigationHeld = false; pauseNavigationSnaps(); } );
	controls.navigationMode = 'pan';
	editor.setCameraNavigationMode = function ( mode ) {
		if ( mode !== 'pan' && mode !== 'orbit' ) return;
		controls.navigationMode = mode;
		controls.enableRotate = mode === 'orbit';
	};
	let crosshairLength = 100;
	signals.crosshairLengthChanged.add( function ( value ) {
		crosshairLength = THREE.MathUtils.clamp( Number( value ) || 100, 10, 100 );
	} );
	let textSnapBatchDepth = 0;
	editor.beginTextSnapBatch = () => { textSnapBatchDepth ++; };
	editor.endTextSnapBatch = ( { object } ) => {
		textSnapBatchDepth = Math.max( 0, textSnapBatchDepth - 1 );
		if ( object?.parent ) updateEditorCreatedSnapOverlay( object );
		else updateEditorCreatedSnapOverlay( object, true );
		geometryRevision ++; clearSnapPreview();
	};
	const invalidateObjectSnapPoints = function ( object, command ) {
		if ( textSnapBatchDepth ) return;
		// Appearance-only edits (color, opacity) leave every snap point unchanged.
		// Rebuilding the drawing-wide index after a bulk recolor cost seconds.
		if ( command?.snapNeutral ) return;
		if ( command?.type === 'SetDrawingTextCommand' && updateEditorCreatedSnapOverlay( object ) ) { clearSnapPreview(); return; }
		if ( [ 'SetDrawingTransformCommand', 'RigidTransformRestore' ].includes( command?.type ) && refreshObjectSnapWorldCoordinates() ) {
			objectSnapPointsDirty = false;
			editor.objectSnapIndexReady = true;
			geometryRevision ++; snapCycleIndex = 0; scheduleObjectSnapRebuild();
			refreshSelectionCenter(); render();
			return;
		}
		snapBuildController?.abort();
		objectSnapPointsDirty = true;
		// Prepared snaps are source-local and remain exact across rigid transforms.
		// Keep the upload-time cache so a Move rebuild does not rescan every vertex
		// in the drawing after the user finishes dragging.
		if ( command?.type !== 'SetDrawingTransformCommand' && !command?.preservePreparedSnaps ) preparedSnapDataCache = null;
		editor.objectSnapIndexReady = false;
		geometryRevision ++; snapCycleIndex = 0; scheduleObjectSnapRebuild(); refreshSelectionCenter();
	};
	// SetDrawingTransformCommand emits objectChanged followed by
	// sceneGraphChanged. objectChanged already refreshes this index, so the second
	// notification must not invalidate it and start a drawing-wide rebuild.
	signals.sceneGraphChanged.add( ( object, command ) => {
		if ( skipNextSceneGraphSnapInvalidation && ! object && ! command ) {
			skipNextSceneGraphSnapInvalidation = false;
			return;
		}
		// sceneGraphChanged carries the command as its first signal argument;
		// objectChanged carries it as the second. Handle both shapes explicitly.
		const change = command || object;
		if ( textSnapBatchDepth || change?.snapIndexUpdate || change?.type === 'SetDrawingTextCommand' ) return;
		if ( change?.type === 'SetDrawingTransformCommand' ) return;
		invalidateObjectSnapPoints( object, change );
	} );
	signals.objectAdded.add( object => {
		if ( textSnapBatchDepth ) return;
		if ( updateEditorCreatedSnapOverlay( object ) ) { skipNextSceneGraphSnapInvalidation = true; return; }
		invalidateObjectSnapPoints( object );
	} );
	signals.objectChanged.add( invalidateObjectSnapPoints );
	signals.objectRemoved.add( object => {
		if ( textSnapBatchDepth ) return;
		if ( updateEditorCreatedSnapOverlay( object, true ) ) { skipNextSceneGraphSnapInvalidation = true; return; }
		invalidateObjectSnapPoints( object );
	} );
	signals.historyChanged.add( function () {
		// Undo may be followed immediately by a grip click, before another RAF.
		// Publish the restored bounds and hit rectangle together.
		flushSelectionCenter();
		positionSelectionCenter();
	} );
	signals.selectionSetRequested.add( function ( objects ) {
		editor.cancelNativeGeometryEdit();
		cancelSelectionGesture();
		selectedObjects = [ ...new Set( ( objects || [] ).filter( object => object?.parent ) ) ];
		editor.select( selectedObjects[ selectedObjects.length - 1 ] || null );
		signals.selectionSetChanged.dispatch( selectedObjects.slice() );
		render();
	} );
	signals.drawingModeChanged.add( function ( mode ) {
		editor.cancelNativeGeometryEdit();
		if ( mode !== drawingMode ) {
			clearSnapPreview( true );
			cancelSelectionGesture(); clearClipboardPreview();
			pendingDimension = null;
			dimensionInput.hide();
			if ( drawingMode === 'trim' || drawingMode === 'eraser' ) {
				clearPreview();
				clearEraserPreview();
				trimSpatialCache = null;
				trimPreviewTargets.clear();
				trimPreviewStrokes.clear();
				trimStrokeReleased = false;
				trimPendingStrokePoints = null;
				eraserStrokePoints = [];
				eraserStrokeReleased = false;
				eraserPendingStrokePoints = null;
			}
			finishActiveDrawing();
			cancelDrawings();
			if ( drawingMode === 'offset' ) offsetTarget = null;
			if ( modifyTools.handles( drawingMode ) ) modifyTools.reset();
		}
		if ( mode !== 'select' ) {
			editor.deselect();
			setEditHandlesVisible( null, false );
			transformControls.detach();
		}
		drawingMode = mode;
		if ( mode !== 'eraser' ) hideEraserCursor();
		else buildTrimSpatialCache();
		controls.enabled = true;
	} );
	signals.drawingCoordinateRequested.add( function ( value ) {
		if ( modifyTools.handles( drawingMode ) ) {
			const coordinate = parseDrawingWorldCoordinate( value, modifyTools.anchor() );
			if ( coordinate ) { modifyTools.typedPoint( { x: coordinate.x, z: coordinate.z } ); render(); }
			return;
		}
		const anchor = drawingPoints[ drawingPoints.length - 1 ];
        const coordinate = parseDrawingWorldCoordinate( value, anchor );
		if ( coordinate && acceptDrawingPoint( new THREE.Vector3( coordinate.x, 0, coordinate.z ) ) ) render();
	} );
	signals.drawingCircleSizeRequested.add( function ( radius ) {
		if ( drawingMode !== 'circle' || drawingPoints.length !== 1 || ! Number.isFinite( radius ) || radius <= 0 ) return;
		const center = drawingPoints[ 0 ];
		const edge = center.clone().add( new THREE.Vector3( radius, 0, 0 ) );
		if ( acceptDrawingPoint( edge ) ) render();
	} );
	signals.drawingArcMethodChanged.add( function ( method ) {
		if ( ! [ '3p', 'sce', 'sca', 'scl', 'sea', 'sed', 'ser', 'cse', 'csa', 'csl' ].includes( method ) ) return;
		drawingArcMethod = method;
		continuingArc = false;
		drawingStart = null;
		drawingPoints = [];
		clearPreview();
		render();
	} );
	signals.drawingArcContinueRequested.add( function () {
		if ( drawingMode !== 'arc' ) return;
		if ( ! lastArcContinuation ) {
			continuingArc = false;
			signals.modifyPromptChanged.dispatch( 'ARC: draw an arc first to continue tangentially' );
			return;
		}
		continuingArc = true;
		drawingStart = lastArcContinuation.end.clone();
		drawingPoints = [];
		signals.modifyPromptChanged.dispatch( 'ARC CONTINUE: specify endpoint of tangent arc' );
	} );
	signals.drawingArcValueRequested.add( function ( value ) {
		if ( drawingMode !== 'arc' || drawingPoints.length !== 2 || ! Number.isFinite( value ) || value === 0 ) {
			signals.modifyPromptChanged.dispatch( 'ARC: specify the required points before entering an angle, length, or radius' );
			return;
		}
		const isAngle = drawingArcMethod === 'sca' || drawingArcMethod === 'sea' || drawingArcMethod === 'csa';
		const validRange = isAngle ? Math.abs( value ) < 360 : drawingArcMethod === 'ser' ? value !== 0 : value > 0;
		if ( ! validRange || ! finishConstructedArc( drawingPoints, value ) ) {
			signals.modifyPromptChanged.dispatch( 'ARC: the angle, length, or radius is not valid for these points' );
			return;
		}
		signals.modifyPromptChanged.dispatch( 'ARC: arc created' );
		drawingStart = null;
		drawingPoints = [];
		clearPreview();
		commitPendingDrawings();
		render();
	} );
	signals.selectionChanging.add( function ( previous, next ) {
		if ( drawingEditMode && previous !== next ) {
			preservingTransformModeForSelection = Boolean( activeTransformMode );
			// Commit the old selection while keeping Edit active when selection becomes empty.
			finishDrawingEdit( false, true );
		}
	} );
	signals.drawingStyleChanged.add( function (style) {
		drawingStyle = { ...drawingStyle, ...style };
		drawingPreviewMaterial.color.set( drawingStyle.lineColor );
		drawingPreviewMaterial.opacity = drawingStyle.opacity ?? 1;
		drawingPreviewMaterial.transparent = (drawingStyle.opacity ?? 1) < 1;
		drawingPreviewMaterial.needsUpdate = true;
		for ( const object of pendingDrawings ) applyDrawingStyle( object );
		if ( textInput && ! textEditorObject ) editor.applyActiveTextStyle?.( style );
		render();
	} );
	signals.drawingSaveRequested.add( saveDrawings );
	signals.drawingCancelRequested.add( function () {
		cancelDrawings();
		editor.setDrawingMode( 'select' );
	} );
	signals.drawingEditSaveRequested.add( function () { finishDrawingEdit( false ); } );
	signals.drawingEditCancelRequested.add( function () { finishDrawingEdit( true ); } );
	signals.textEditRequested.add( openTextEditorForObject );
	signals.drawingAppearanceChanged.add( function ( root, style ) {
		if ( ! root || ! style ) return;

		const entityType = String( root.userData.entityType || root.userData.type || '' ).toUpperCase();
		let hasSprite = false;
		root.traverse( object => { if ( object.isSprite ) hasSprite = true; } );
		const isTextObject = root.userData.drawType === 'text' || typeof root.userData.text === 'string' || [ 'TEXT', 'MTEXT', 'ACDBTEXT', 'ACDBMTEXT' ].includes(entityType) || /(^|[^A-Z])(M?TEXT|ANNOTATION)([^A-Z]|$)/i.test( root.name || '' ) || ( ! root.userData.drawType && hasSprite );
		const textLayoutChanged = isTextObject && (
			style.forceTextLayout ||
			( style.textSize !== undefined && Number( style.textSize ) !== Number( root.userData.textSize || 2 ) ) ||
			( style.textAlign !== undefined && style.textAlign !== ( root.userData.textAlign || 'left' ) ) ||
			( style.fontFamily !== undefined && style.fontFamily !== ( root.userData.fontFamily || 'Arial' ) ) ||
			( style.fontWeight !== undefined && style.fontWeight !== ( root.userData.fontWeight || 'normal' ) ) ||
			( style.fontStyle !== undefined && style.fontStyle !== ( root.userData.fontStyle || 'normal' ) ) ||
			( style.fontUnderline !== undefined && Boolean( style.fontUnderline ) !== Boolean( root.userData.fontUnderline ) ) ||
			( style.color !== undefined && style.color !== ( root.userData.textColor || '#ffffff' ) )
		);
		if ( root.userData.richText && textLayoutChanged && textEditorObject !== root ) {
			root.userData.richText = { ...root.userData.richText, paragraphs: root.userData.richText.paragraphs.map( paragraph => ( { ...paragraph, align: style.textAlign !== root.userData.textAlign ? style.textAlign || paragraph.align : paragraph.align, runs: paragraph.runs.map( run => ( { ...run,
				...( style.fontFamily && style.fontFamily !== root.userData.fontFamily ? { fontFamily: style.fontFamily } : {} ),
				...( style.textSize && style.textSize !== root.userData.textSize ? { textSize: style.textSize } : {} ),
				...( style.color && style.color !== root.userData.textColor ? { color: style.color } : {} ),
				...( style.fontWeight !== undefined && style.fontWeight !== root.userData.fontWeight ? { bold: style.fontWeight === 'bold' } : {} ),
				...( style.fontStyle !== undefined && style.fontStyle !== root.userData.fontStyle ? { italic: style.fontStyle === 'italic' } : {} ),
				...( style.fontUnderline !== undefined && style.fontUnderline !== root.userData.fontUnderline ? { underline: Boolean( style.fontUnderline ) } : {} )
			} ) ) } ) ) };
		}
		const previousTextSize = root.userData.textSize || style.textSize || 2;
		if ( style.color ) setDrawingObjectColor( root, style.color );
		if ( isTextObject ) {
			root.userData.textSize = style.textSize || previousTextSize;
			root.userData.textAlign = style.textAlign || root.userData.textAlign || 'left';
			root.userData.textOpacity = style.opacity ?? root.userData.textOpacity ?? 100;
			root.userData.fontFamily = style.fontFamily || root.userData.fontFamily || 'Arial';
			root.userData.fontWeight = style.fontWeight || root.userData.fontWeight;
			root.userData.fontStyle = style.fontStyle || root.userData.fontStyle;
			root.userData.fontUnderline = Boolean( style.fontUnderline );
			if ( textLayoutChanged && typeof root.userData.text === 'string' && root.userData.editData?.points && textEditorObject !== root ) {
				rebuildMarkupText( root, style );
				if ( selectedObjects.includes( root ) ) updateSelectionHighlight( selectedObjects );
			}
			if ( textInput && textEditorObject === root ) {
				textInput.style.color = style.color;
				textInput.style.webkitTextFillColor = style.color;
				textInput.style.webkitTextStroke = '0 transparent';
				textInput.style.caretColor = style.color;
				const editFontSize = getTextFontSizePixels( style.textSize || previousTextSize, textInput._odaTextWorldAnchor );
				textInput.style.font = getTextFontCss( style.fontFamily, style.fontWeight, style.fontStyle, editFontSize );
				textInput.style.lineHeight = `${ Math.ceil( editFontSize * 1.25 ) }px`;
				textInput.style.textAlign = style.textAlign || 'left';
				textInput.style.textDecoration = style.fontUnderline ? 'underline' : 'none';
			}
		}
		root.traverse( object => {
			const materials = Array.isArray( object.material ) ? object.material : object.material ? [ object.material ] : [];
			for ( const material of materials ) if ( material.opacity !== undefined ) {
				material.opacity = Math.max( 0, Math.min( 1, ( style.opacity ?? 100 ) / 100 ) );
				if ( material.opacity < 1 ) material.transparent = true;
				material.needsUpdate = true;
			}
		} );
		render();
	} );
	controls.addEventListener( 'change', function () {

		signals.cameraChanged.dispatch( camera );
		signals.refreshSidebarObject3D.dispatch( camera );

	} );
	viewHelper.center = controls.center;

	// signals

	signals.editorCleared.add( function () {

		controls.center.set( 0, 0, 0 );
		pathtracer.reset();

		initPT();
		render();

	} );

	signals.transformModeChanged.add( function ( mode ) {

		activeTransformMode = drawingEditMode ? ( mode || null ) : null;
		if ( ! activeTransformMode ) {
			selectionPivotBuildVersion ++;
			transformControls.detach();
			setEditHandlesVisible( editor.selected, editor.selected !== null );
			render();
			return;
		}
		transformControls.enabled = true;
		transformControls.setMode( mode );
		transformControls.showX = mode !== 'rotate';
		transformControls.showY = mode === 'rotate';
		transformControls.showZ = mode !== 'rotate';
		// The XZ plane handle is the central square used to move freely in 2D.
		transformControls.showXZ = mode === 'translate';

		if ( drawingEditMode && editor.selected && editor.selected !== scene && editor.selected !== camera ) attachTransformToSelection();
		setEditHandlesVisible( editor.selected, editor.selected !== null );

		render();

	} );

	signals.drawingEditModeChanged.add( function ( enabled ) {

		const nextMode = Boolean( enabled );
		if ( nextMode && ! drawingEditSnapshot ) {
			drawingEditSnapshot = captureDrawingEditSnapshot();
			if ( ! drawingEditSnapshot ) {
				editor.setDrawingEditMode( false );
				return;
			}
		} else if ( ! nextMode && drawingEditSnapshot ) {
			disposeDrawingEditSnapshot( drawingEditSnapshot );
			drawingEditSnapshot = null;
		}
		drawingEditMode = nextMode;
		if ( drawingEditMode ) {
			if ( preservingTransformModeForSelection && activeTransformMode && editor.selected ) attachTransformToSelection();
			preservingTransformModeForSelection = false;
		} else if ( ! preservingTransformModeForSelection ) {
			selectionPivotBuildVersion ++;
			activeTransformMode = null;
			transformControls.detach();
			signals.transformModeChanged.dispatch( null );
		} else {
			transformControls.detach();
		}
		if ( drawingEditMode ) ensureEditHandles( editor.selected );
		setEditHandlesVisible( editor.selected, drawingEditMode && editor.selected !== null );
		if ( isEditableTextDrawingObject( editor.selected ) && editor.selected.userData.editData?.type === 'textBox' ) {
			setTextBoxFrameVisibility( editor.selected, drawingEditMode && ! textInput );
		}
		// The Edit button is an HTML overlay, so render() alone does not
		// reconcile its visibility when edit mode is toggled from the ribbon.
		syncTextEditButton();
		render();

	} );

	signals.snapChanged.add( function ( dist ) {

		transformControls.setTranslationSnap( dist );

	} );

	signals.spaceChanged.add( function ( space ) {

		transformControls.setSpace( space );

	} );

	signals.rendererUpdated.add( function () {

		scene.traverse( function ( child ) {

			if ( child.material !== undefined ) {

				child.material.needsUpdate = true;

			}

		} );

		render();

	} );

	signals.rendererCreated.add( function ( newRenderer ) {

		if ( renderer !== null ) {

			renderer.setAnimationLoop( null );
			renderer.dispose();
			pmremGenerator.dispose();

			container.dom.removeChild( renderer.domElement );

		}

		renderer = newRenderer;

		renderer.setAnimationLoop( animate );
		renderer.setClearColor( 0xaaaaaa );
		updateGridColors( grid1, grid2, GRID_COLORS_DARK );

		renderer.setPixelRatio( window.devicePixelRatio );
		renderer.setSize( container.dom.offsetWidth, container.dom.offsetHeight );

		pmremGenerator = new THREE.PMREMGenerator( renderer );
		pmremGenerator.compileEquirectangularShader();

		pathtracer = new ViewportPathtracer( renderer );

		container.dom.appendChild( renderer.domElement );
		container.dom.appendChild( eraserPreviewSvg );

		render();

	} );

	signals.rendererDetectKTX2Support.add( function ( ktx2Loader ) {

		// During Vue HMR the loader can be recreated before the viewport renderer.
		// KTX2 detection requires a live WebGLRenderer, so do not let that short
		// lifecycle gap abort ODA editor initialisation.
		if ( renderer ) ktx2Loader.detectSupport( renderer );

	} );

	signals.sceneGraphChanged.add( function () {

		initPT();
		render();

	} );

	signals.objectAdded.add( syncMeasureLabelsInObject );

	signals.cameraChanged.add( function () {
		pauseNavigationSnaps();
		cameraRevision ++; snapCycleIndex = 0;
		refreshPointerForView();

		if ( drawingMode === 'trim' && drawingPoints.length ) syncTrimOverlay();
		pathtracer.reset();
		syncEditHandles();
		if ( updateTextInputPosition ) updateTextInputPosition();
		syncTextEditButton();

		render();

	} );

	signals.objectSelected.add( function ( object ) {

		if(activeEdit?.textBoxResize && activeEdit.object!==object)cancelTextWidthHandle();
		if ( object === null ) selectedObjects = [];
		else if ( ! selectedObjects.includes( object ) ) selectedObjects = [ object ];
		if ( drawingEditMode && object && ( ! drawingEditSnapshot || ! drawingEditSnapshot.some( entry => entry.root === object ) ) ) {
			const snapshot = captureDrawingEditSnapshot( [ object ] );
			if ( snapshot ) {
				if ( ! drawingEditSnapshot ) drawingEditSnapshot = [];
				drawingEditSnapshot.push( ...snapshot );
			}
		}
		setEditHandlesVisible( object, object !== null );
		for ( const child of scene.children ) updateTextBoxVisibility( child, false );
		transformControls.detach();

		if ( object !== null && object !== scene && object !== camera ) {
			if ( drawingEditMode ) ensureEditHandles( object );
			// Selection is read-only. Transform sessions own their explicit pivot.
			if ( isEditableTextDrawingObject( object ) && object.userData.editData?.type === 'textBox' && ! textInput ) {
				if ( ! editHandles.some( handle => handle.userData.editObject === object ) ) rebuildEditHandles( object );
				setTextBoxFrameVisibility( object, drawingEditMode );
			} else {
				updateTextBoxVisibility( object, false );
			}
			setEditHandlesVisible( object, object !== null );
			if ( drawingEditMode && activeTransformMode ) attachTransformToSelection();

		}
		updateSelectionHighlight( selectedObjects );
		refreshSelectionCenter();
		syncTextEditButton();

		render();

	} );

	signals.selectionSetChanged.add( function ( objects ) {

		selectedObjects = ( objects || [] ).filter( object => object?.parent );
		updateSelectionHighlight( selectedObjects );
		refreshSelectionCenter();
		syncTextEditButton();

	} );

	function centerObjectPivot( object ) {

		// Picking an imported CAD primitive must not rewrite its source geometry
		// or transform. Native glyphs can share buffers and use scaled/rotated
		// coordinates; rebasing them here displaced the border and text outlines.
		if ( object.odaMergedRecord || object.userData?.dwgNativeSourceHandle ) return;

		if ( centerEditableDrawingGroup( object ) ) return;

		// Selection must preserve text insertion/layout and source-local geometry.
		// Transform sessions support arbitrary pivots without rebasing text.
		if ( object.userData.editData?.type === 'textBox' ) return;

		if ( object.geometry === undefined || object.userData.centeredPivot === true ) return;

		const geometry = object.geometry.clone();
		geometry.computeBoundingBox();

		if ( geometry.boundingBox === null || geometry.boundingBox.isEmpty() ) return;

		const center = geometry.boundingBox.getCenter( new THREE.Vector3() );
		if ( center.lengthSq() === 0 ) {
			object.userData.centeredPivot = true;
			return;
		}

		geometry.translate( - center.x, - center.y, - center.z );
		if ( object.userData.editData ) {
			for ( const point of object.userData.editData.points ) point.sub( center );
		}
		for ( const child of object.children ) child.position.sub( center );
		object.geometry = geometry;
		object.position.add( center.clone().multiply( object.scale ).applyQuaternion( object.quaternion ) );
		object.userData.centeredPivot = true;
		object.updateMatrixWorld( true );
		syncMeasureLabels( object );

	}

	signals.objectFocused.add( function ( object ) {

		controls.focus( object );

	} );

	signals.objectFocusedTop.add( function ( object ) {

		controls.focusTop( object );

	} );

	signals.viewChanged.add( function ( view ) {

		if ( view === 'fit' ) controls.fit( scene );
		if ( view === 'previous' ) controls.previous();
		if ( view === 'remember' ) controls.remember();
		if ( view === 'top' ) controls.focusView( scene, new THREE.Vector3( 0, 1, 0 ), new THREE.Vector3( 0, 0, 1 ) );
		if ( view === 'front' ) controls.focusView( scene, new THREE.Vector3( 0, 0, 1 ), new THREE.Vector3( 0, 1, 0 ) );
		if ( view === 'right' ) controls.focusView( scene, new THREE.Vector3( 1, 0, 0 ), new THREE.Vector3( 0, 1, 0 ) );

	} );

	container.dom.addEventListener( 'dblclick', function ( event ) {
		if ( event.button !== 0 || drawingMode !== 'select' || cadTransform || event.target !== renderer?.domElement && event.target !== container.dom ) return;
		const point = getMousePosition( container.dom, event.clientX, event.clientY );
		const object = getClickBoxObject( new THREE.Vector2( ...point ), source => isEditableTextDrawingObject( getSelectableObject( { object: source } ) ) );
		if ( object ) { event.preventDefault(); openTextEditorForObject( object ); }
	} );

	container.dom.addEventListener( 'auxclick', event => { if ( event.button === 1 ) { event.preventDefault(); if ( event.detail === 2 ) editor.setView( 'fit' ); } } );
	container.dom.addEventListener( 'dblclick', function ( event ) {
		if ( event.button !== 1 || event.target !== renderer?.domElement && event.target !== container.dom ) return;
		event.preventDefault();
		editor.setView( 'fit' );
	} );

	signals.geometryChanged.add( function ( object ) {

		if ( object !== undefined ) {

			box.setFromObject( object, true );

		}

		initPT();
		render();

	} );

	signals.objectChanged.add( function ( object ) {

		syncMeasureLabelsInObject( object );

		if ( editor.selected === object ) {
			// Fast conservative bounds are sufficient for the selection frame. The
			// precise vertex walk made Move commits scan large text meshes twice.
			box.setFromObject( object );

		}

		if ( object.isPerspectiveCamera ) {

			object.updateProjectionMatrix();

		}

		const helper = editor.helpers[ object.id ];

		if ( helper !== undefined && helper.isSkeletonHelper !== true ) {

			helper.update();

		}

		initPT();
		render();

	} );

	signals.objectRemoved.add( function ( object ) {

		controls.enabled = true; // see #14180

		if ( object === transformControls.object ) {

			transformControls.detach();

		}
		removeEditHandles( object );

	} );

	signals.materialChanged.add( function () {

		initPT();
		render();

	} );

	// background

	signals.sceneBackgroundChanged.add( function ( backgroundType, backgroundColor, backgroundTexture, backgroundEquirectangularTexture, backgroundBlurriness, backgroundIntensity, backgroundRotation ) {

		scene.background = null;

		switch ( backgroundType ) {

			case 'Color':

				scene.background = new THREE.Color( backgroundColor );

				break;

			case 'Texture':

				if ( backgroundTexture ) {

					scene.background = backgroundTexture;

				}

				break;

			case 'Equirectangular':

				if ( backgroundEquirectangularTexture ) {

					backgroundEquirectangularTexture.mapping = THREE.EquirectangularReflectionMapping;

					scene.background = backgroundEquirectangularTexture;
					scene.backgroundBlurriness = backgroundBlurriness;
					scene.backgroundIntensity = backgroundIntensity;
					scene.backgroundRotation.y = backgroundRotation * THREE.MathUtils.DEG2RAD;

					if ( useBackgroundAsEnvironment ) {

						scene.environment = scene.background;
						scene.environmentRotation.y = backgroundRotation * THREE.MathUtils.DEG2RAD;

					}


				}

				break;

		}

		updatePTBackground();
		render();

	} );

	// environment

	let useBackgroundAsEnvironment = false;

	signals.sceneEnvironmentChanged.add( function ( environmentType, environmentEquirectangularTexture ) {

		scene.environment = null;

		useBackgroundAsEnvironment = false;

		switch ( environmentType ) {


			case 'Background':

				useBackgroundAsEnvironment = true;

				scene.environment = scene.background;
				if (scene.environment) {
					scene.environment.mapping = THREE.EquirectangularReflectionMapping;
				}
				scene.environmentRotation.y = scene.backgroundRotation.y;

				break;

			case 'Equirectangular':

				if ( environmentEquirectangularTexture ) {

					scene.environment = environmentEquirectangularTexture;
					if (scene.environment) {
						scene.environment.mapping = THREE.EquirectangularReflectionMapping;
					}

				}

				break;

			case 'ModelViewer':

				scene.environment = pmremGenerator.fromScene( new RoomEnvironment(), 0.04 ).texture;

				break;

		}

		updatePTEnvironment();
		render();

	} );

	// fog

	signals.sceneFogChanged.add( function ( fogType, fogColor, fogNear, fogFar, fogDensity ) {

		switch ( fogType ) {

			case 'None':
				scene.fog = null;
				break;
			case 'Fog':
				scene.fog = new THREE.Fog( fogColor, fogNear, fogFar );
				break;
			case 'FogExp2':
				scene.fog = new THREE.FogExp2( fogColor, fogDensity );
				break;

		}

		render();

	} );

	signals.sceneFogSettingsChanged.add( function ( fogType, fogColor, fogNear, fogFar, fogDensity ) {

		switch ( fogType ) {

			case 'Fog':
				scene.fog.color.setHex( fogColor );
				scene.fog.near = fogNear;
				scene.fog.far = fogFar;
				break;
			case 'FogExp2':
				scene.fog.color.setHex( fogColor );
				scene.fog.density = fogDensity;
				break;

		}

		render();

	} );

	signals.viewportCameraChanged.add( function () {

		const viewportCamera = editor.viewportCamera;

		if ( viewportCamera.isPerspectiveCamera ) {

			viewportCamera.aspect = editor.camera.aspect;
			viewportCamera.projectionMatrix.copy( editor.camera.projectionMatrix );

		} else if ( viewportCamera.isOrthographicCamera ) {

			// TODO

		}

		// disable EditorControls when setting a user camera

		controls.enabled = ( viewportCamera === editor.camera );

		render();

	} );

	signals.viewportShadingChanged.add( function () {

		const viewportShading = editor.viewportShading;

		switch ( viewportShading ) {

			case 'realistic':
				pathtracer.init( scene, camera );
				break;

			case 'solid':
				scene.overrideMaterial = null;
				break;

			case 'normals':
				scene.overrideMaterial = new THREE.MeshNormalMaterial();
				break;

			case 'wireframe':
				scene.overrideMaterial = new THREE.MeshBasicMaterial( { color: 0x000000, wireframe: true } );
				break;

		}

		render();

	} );

	//

	signals.windowResize.add( function () {
		viewportRevision ++; snapCycleIndex = 0;

		updateAspectRatio();

		renderer.setSize( container.dom.offsetWidth, container.dom.offsetHeight );
		pathtracer.setSize( container.dom.offsetWidth, container.dom.offsetHeight );
		refreshPointerForView();
		if ( updateTextInputPosition ) updateTextInputPosition();
		syncTextEditButton();

		render();

	} );

	signals.showGridChanged.add( function ( value ) {

		grid.visible = value;

		render();

	} );

	signals.showHelpersChanged.add( function ( value ) {

		sceneHelpers.visible = value;
		transformControls.enabled = value;

		render();

	} );

	signals.cameraResetted.add( updateAspectRatio );

	// animations

	let prevActionsInUse = 0;

	const clock = new THREE.Clock(); // only used for animations

	function animate() {
		if (disposed) return;

		const mixer = editor.mixer;
		const delta = clock.getDelta();

		let needsUpdate = false;

		// Animations

		const actions = mixer.stats.actions;

		if ( actions.inUse > 0 || prevActionsInUse > 0 ) {

			prevActionsInUse = actions.inUse;

			mixer.update( delta );
			needsUpdate = true;

			if ( editor.selected !== null ) {

				editor.selected.updateWorldMatrix( false, true ); // avoid frame late effect for certain skinned meshes (e.g. Michelle.glb)
				selectionBox.box.setFromObject( editor.selected, true ); // selection box should reflect current animation state

			}

		}

		// View Helper

		if ( viewHelper.animating === true ) {

			viewHelper.update( delta );
			needsUpdate = true;

		}

		if ( renderer.xr.isPresenting === true ) {

			needsUpdate = true;

		}

		if ( needsUpdate === true ) render();

		updatePT();

	}

	function initPT() {

		if ( editor.viewportShading === 'realistic' ) {

			pathtracer.init( scene, camera );

		}

	}

	function updatePTBackground() {

		if ( editor.viewportShading === 'realistic' ) {

			pathtracer.setBackground( scene.background, scene.backgroundBlurriness );

		}

	}

	function updatePTEnvironment() {

		if ( editor.viewportShading === 'realistic' ) {

			pathtracer.setEnvironment( scene.environment );

		}

	}

	function updatePT() {

		if ( editor.viewportShading === 'realistic' ) {

			pathtracer.update();

		}

	}

	//

	let startTime = 0;
	let endTime = 0;

	function render() {
		requestDrawingRender();
	}

	function syncSelectionOverlayTransforms() {
		// Publish preview transforms for bounds and contours before render traversal.
		for ( const overlay of selectionHighlight.children ) {
			if ( overlay.odaSyncSelectionBatch ) { overlay.odaSyncSelectionBatch(); continue; }
			const source = overlay.userData.highlightSource || overlay.userData.highlightRoot;
			if ( ! source?.parent ) continue;
			source.updateWorldMatrix( true, false );
			if ( overlay.isBox3Helper ) overlay.box.setFromObject( source );
			else { overlay.matrix.copy( source.matrixWorld ); overlay.matrixWorld.copy( source.matrixWorld ); }
		}

	}

	function renderNow() {
		if ( disposed || ! renderer ) return;
		const frameStarted=performance.now();
		positionSelectionCenter();
		editor.updateCadViewport?.({camera:editor.viewportCamera,width:container.dom.clientWidth,height:container.dom.clientHeight});
		syncEditHandles();
		syncTextWidthGrip();
		syncSelectionSnapGrips();
		syncNativeGeometryGrips();
		syncSelectionOverlayTransforms();

		startTime = performance.now();

		renderer.setViewport( 0, 0, container.dom.offsetWidth, container.dom.offsetHeight );
		if(grid.visible && camera===editor.viewportCamera){
			const background=scene.background,autoClear=renderer.autoClear;
			updateViewportGrid(grid,camera,container.dom.offsetWidth,container.dom.offsetHeight,background);
			if(background?.isColor)renderer.setClearColor(background);
			renderer.clear();renderer.autoClear=false;
			try{renderer.render(grid,camera);scene.background=null;renderer.render(scene,editor.viewportCamera);}finally{scene.background=background;renderer.autoClear=autoClear;}
		}else renderer.render( scene, editor.viewportCamera );
		const submitted={...renderer.info.render};

		if ( camera === editor.viewportCamera ) {

			renderer.autoClear = false;
			if ( sceneHelpers.visible === true ) renderer.render( sceneHelpers, camera );
			if ( renderer.xr.isPresenting !== true ) viewHelper.render( renderer );
			renderer.autoClear = true;

		}

		endTime = performance.now();
		editor.signals.sceneRendered.dispatch( endTime - startTime, { frameMs:endTime-frameStarted, overlayMs:startTime-frameStarted, drawMs:endTime-startTime, calls:submitted.calls, vertices:submitted.triangles*3+submitted.lines*2+submitted.points, triangles:submitted.triangles } );

	}

	container.dispose = function () {
		if (disposed) return;
		disposed = true;
		renderer?.setAnimationLoop(null);
		document.removeEventListener('keydown', onKeyDown);
		document.removeEventListener('mousemove', moveEditHandle);
		document.removeEventListener('mousemove', updateSelectionBox);
		document.removeEventListener('mouseup', endEditHandle);
		document.removeEventListener('mouseup', onMouseUp);
		document.removeEventListener('touchend', onTouchEnd);
		richTextEditor?.destroy();
		richTextEditor = null;
		controls.dispose();
		transformControls.dispose();
		viewHelper.dispose();
		pmremGenerator?.dispose();
		disposeDrawingEditSnapshot(drawingEditSnapshot);
		disposeDrawingResources(scene, sceneHelpers, grid);
		editor.mixer.stopAllAction();
		editor.mixer.uncacheRoot(scene);
		renderer?.renderLists.dispose();
		renderer?.dispose();
		renderer?.forceContextLoss();
		renderer = null;
	};
	return container;

}

function updateGridColors( grid1, grid2, colors ) {

	grid1.material.color.setHex( colors[ 0 ] );
	grid2.material.color.setHex( colors[ 1 ] );

}

export { Viewport };
