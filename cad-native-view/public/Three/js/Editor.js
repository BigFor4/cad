import * as THREE from '../build/three.module.js';

import { Config } from './Config.js';
import { Loader } from './Loader.js';
import { History as _History } from './History.js';
import { Strings } from './Strings.js';
import { Storage as _Storage } from './Storage.js';
import { Selector } from './Selector.js';
import signals from './libs/signals.min.js';
import { addDefaultModelLighting } from './SceneLighting.mjs';
import { insertChildren, removeChildren } from './DrawingSceneBatch.mjs';

var _DEFAULT_CAMERA = new THREE.PerspectiveCamera(50, 1, 0.01, 1000);
_DEFAULT_CAMERA.name = 'Camera';
_DEFAULT_CAMERA.position.set(0, 5, 10);
_DEFAULT_CAMERA.lookAt(new THREE.Vector3());

function Editor() {

	const Signal = signals.Signal;

	this.dynamicInputEnabled = true;
	this.signals = {
		editScript: new Signal(),
		startPlayer: new Signal(),
		stopPlayer: new Signal(),
		enterXR: new Signal(),
		offerXR: new Signal(),
		leaveXR: new Signal(),
		editorCleared: new Signal(),

		savingStarted: new Signal(),
		savingFinished: new Signal(),

		transformModeChanged: new Signal(),
		snapChanged: new Signal(),
		spaceChanged: new Signal(),
		rendererCreated: new Signal(),
		rendererUpdated: new Signal(),
		rendererDetectKTX2Support: new Signal(),

		sceneBackgroundChanged: new Signal(),
		sceneEnvironmentChanged: new Signal(),
		sceneFogChanged: new Signal(),
		sceneFogSettingsChanged: new Signal(),
		sceneGraphChanged: new Signal(),
		sceneRendered: new Signal(),

		cameraChanged: new Signal(),
		cameraResetted: new Signal(),

		geometryChanged: new Signal(),

		objectSelected: new Signal(),
		selectionSetRequested: new Signal(),
		selectionSetChanged: new Signal(),
		selectionChanging: new Signal(),
		objectFocused: new Signal(),
		objectFocusedTop: new Signal(),
		viewChanged: new Signal(),
		crosshairLengthChanged: new Signal(),
		backToFiles: new Signal(),
		drawingModeChanged: new Signal(),
		dynamicInputChanged: new Signal(),
		drawingCoordinateRequested: new Signal(),
		drawingCircleSizeRequested: new Signal(),
		drawingArcMethodChanged: new Signal(),
		drawingArcContinueRequested: new Signal(),
		drawingArcValueRequested: new Signal(),
		trimResultChanged: new Signal(),
		modifyPromptChanged: new Signal(),
		snapPreparationChanged: new Signal(),
		cadCommandChanged: new Signal(),
		drawingEditModeChanged: new Signal(),
		drawingEditSaveRequested: new Signal(),
		drawingEditCancelRequested: new Signal(),
		textEditRequested: new Signal(),
		drawingAppearanceChanged: new Signal(),
		textInputStateChanged: new Signal(),
		drawingStyleChanged: new Signal(),
		clipboardAvailabilityChanged: new Signal(),
		clipboardCopyRequested: new Signal(),
		clipboardCutRequested: new Signal(),
		clipboardPasteRequested: new Signal(),
		drawingSaveRequested: new Signal(),
		drawingCancelRequested: new Signal(),
		editCommandRequested: new Signal(),

		objectAdded: new Signal(),
		objectChanged: new Signal(),
		objectsChanged: new Signal(),
		transformsPreviewed: new Signal(),
		objectRemoved: new Signal(),

		cameraAdded: new Signal(),
		cameraRemoved: new Signal(),

		helperAdded: new Signal(),
		helperRemoved: new Signal(),

		materialAdded: new Signal(),
		materialChanged: new Signal(),
		materialRemoved: new Signal(),

		scriptAdded: new Signal(),
		scriptChanged: new Signal(),
		scriptRemoved: new Signal(),

		windowResize: new Signal(),

		showGridChanged: new Signal(),
		showHelpersChanged: new Signal(),
		refreshSidebarObject3D: new Signal(),
		refreshSidebarEnvironment: new Signal(),
		historyChanged: new Signal(),

		viewportCameraChanged: new Signal(),
		viewportShadingChanged: new Signal(),

		intersectionsDetected: new Signal(),

	};

	this.config = new Config();
	this.history = new _History(this);
	this.drawingEditMode = false;
	this.selector = new Selector(this);
	this.storage = new _Storage();
	this.strings = new Strings(this.config);

	this.loader = new Loader(this);

	this.camera = _DEFAULT_CAMERA.clone();

	this.scene = new THREE.Scene();
	this.scene.name = 'Scene';
	addDefaultModelLighting( this.scene, THREE );

	this.sceneHelpers = new THREE.Scene();
	this.sceneHelpers.add(new THREE.HemisphereLight(0xffffff, 0x888888, 2));

	this.object = {};
	this.geometries = {};
	this.materials = {};
	this.textures = {};
	this.scripts = {};

	this.materialsRefCounter = new Map(); // tracks how often is a material used by a 3D object

	this.mixer = new THREE.AnimationMixer(this.scene);

	this.selected = null;
	this.helpers = {};

	this.cameras = {};

	this.viewportCamera = this.camera;
	this.viewportShading = 'default';

	this.addCamera(this.camera);

}

Editor.prototype = {

	setScene: function (scene) {

		this.scene.uuid = scene.uuid;
		this.scene.name = scene.name;

		this.scene.background = scene.background;
		this.scene.environment = scene.environment;
		this.scene.fog = scene.fog;
		this.scene.backgroundBlurriness = scene.backgroundBlurriness;
		this.scene.backgroundIntensity = scene.backgroundIntensity;

		this.scene.userData = JSON.parse(JSON.stringify(scene.userData));

		// avoid render per object

		this.signals.sceneGraphChanged.active = false;

		while (scene.children.length > 0) {

			this.addObject(scene.children[0]);

		}

		this.signals.sceneGraphChanged.active = true;
		this.signals.sceneGraphChanged.dispatch();

	},

	//

	addObject: function (object, parent, index) {

		var scope = this;

		object.traverse(function (child) {

			if (child.geometry !== undefined) scope.addGeometry(child.geometry);
			if (child.material !== undefined) scope.addMaterial(child.material);
			// Imported render batches already start visible. Rewriting each source's
			// visibility range here can touch millions of GPU-buffer entries; only
			// restore sources hidden by an earlier undo/remove operation.
			if (child.odaMergedRecord?.visible === false) child.odaMergedRecord.setVisible(true);

			scope.addCamera(child);
			scope.addHelper(child);

		});

		if (parent === undefined) {

			this.scene.add(object);

		} else {

			parent.children.splice(index, 0, object);
			object.parent = parent;

		}

		this.signals.objectAdded.dispatch(object);
		this.signals.sceneGraphChanged.dispatch();

	},

	moveObject: function (object, parent, before) {

		if (parent === undefined) {

			parent = this.scene;

		}

		parent.add(object);

		// sort children array

		if (before !== undefined) {

			var index = parent.children.indexOf(before);
			parent.children.splice(index, 0, object);
			parent.children.pop();

		}

		this.signals.sceneGraphChanged.dispatch();

	},

	nameObject: function (object, name) {

		object.name = name;
		this.signals.sceneGraphChanged.dispatch();

	},

	removeObject: function (object) {

		if (object.parent === null) return; // avoid deleting the camera or scene

		var scope = this;

		object.traverse(function (child) {

			scope.removeCamera(child);
			scope.removeHelper(child);
			if (child.odaMergedRecord?.setVisible) child.odaMergedRecord.setVisible(false);

			if (child.material !== undefined) scope.removeMaterial(child.material);

		});

		object.parent.remove(object);

		this.signals.objectRemoved.dispatch(object);
		this.signals.sceneGraphChanged.dispatch();

	},

	// Bulk variant of removeObject. Each parent's child list is rewritten once
	// (Object3D.remove is an indexOf + splice per object, quadratic for a bulk
	// erase of siblings). Returns { object, parent, index } records that
	// addObjects() uses to restore the exact original child order.
	removeObjects: function (objects) {

		var scope = this;
		var byParent = new Map();

		for (const object of objects) {

			if (!object || object.parent === null) continue; // avoid deleting the camera or scene
			let members = byParent.get(object.parent);
			if (!members) byParent.set(object.parent, members = new Set());
			members.add(object);

		}

		var records = [];

		for (const [parent, members] of byParent) {

			for (const object of members) {

				object.traverse(function (child) {

					scope.removeCamera(child);
					scope.removeHelper(child);
					if (child.odaMergedRecord?.setVisible) child.odaMergedRecord.setVisible(false);
					if (child.material !== undefined) scope.removeMaterial(child.material);

				});

			}

			for (const entry of removeChildren(parent, members)) records.push({ object: entry.object, parent, index: entry.index });

		}

		for (const record of records) this.signals.objectRemoved.dispatch(record.object);
		if (records.length) this.signals.sceneGraphChanged.dispatch();
		return records;

	},

	// Bulk variant of addObject(object, parent, index) for removeObjects() records.
	addObjects: function (records) {

		var scope = this;
		var byParent = new Map();

		for (const record of records) {

			const parent = record.parent || this.scene;
			let entries = byParent.get(parent);
			if (!entries) byParent.set(parent, entries = []);
			entries.push({ object: record.object, index: Number.isInteger(record.index) ? record.index : parent.children.length });

		}

		for (const [parent, entries] of byParent) {

			for (const { object } of entries) {

				object.traverse(function (child) {

					if (child.geometry !== undefined) scope.addGeometry(child.geometry);
					if (child.material !== undefined) scope.addMaterial(child.material);
					if (child.odaMergedRecord?.visible === false) child.odaMergedRecord.setVisible(true);
					scope.addCamera(child);
					scope.addHelper(child);

				});

			}

			insertChildren(parent, entries);

		}

		for (const record of records) this.signals.objectAdded.dispatch(record.object);
		if (records.length) this.signals.sceneGraphChanged.dispatch();

	},

	addGeometry: function (geometry) {

		this.geometries[geometry.uuid] = geometry;

	},

	setGeometryName: function (geometry, name) {

		geometry.name = name;
		this.signals.sceneGraphChanged.dispatch();

	},

	addMaterial: function (material) {

		var added = false;

		if (Array.isArray(material)) {

			for (var i = 0, l = material.length; i < l; i++) {

				added = this.addMaterialToRefCounter(material[i]) || added;

			}

		} else {

			added = this.addMaterialToRefCounter(material);

		}

		// The material browser only needs refreshing when its list changes. A
		// large imported scene can reference the same material thousands of times.
		if (added) this.signals.materialAdded.dispatch();

	},

	addMaterialToRefCounter: function (material) {

		var materialsRefCounter = this.materialsRefCounter;

		var count = materialsRefCounter.get(material);

		if (count === undefined) {

			materialsRefCounter.set(material, 1);
			this.materials[material.uuid] = material;
			return true;

		} else {

			count++;
			materialsRefCounter.set(material, count);
			return false;

		}

	},

	removeMaterial: function (material) {

		var removed = false;

		if (Array.isArray(material)) {

			for (var i = 0, l = material.length; i < l; i++) {

				removed = this.removeMaterialFromRefCounter(material[i]) || removed;

			}

		} else {

			removed = this.removeMaterialFromRefCounter(material);

		}

		if (removed) this.signals.materialRemoved.dispatch();

	},

	removeMaterialFromRefCounter: function (material) {

		var materialsRefCounter = this.materialsRefCounter;

		var count = materialsRefCounter.get(material);
		count--;

		if (count === 0) {

			materialsRefCounter.delete(material);
			delete this.materials[material.uuid];
			return true;

		} else {

			materialsRefCounter.set(material, count);
			return false;

		}

	},

	getMaterialById: function (id) {

		var material;
		var materials = Object.values(this.materials);

		for (var i = 0; i < materials.length; i++) {

			if (materials[i].id === id) {

				material = materials[i];
				break;

			}

		}

		return material;

	},

	setMaterialName: function (material, name) {

		material.name = name;
		this.signals.sceneGraphChanged.dispatch();

	},

	addTexture: function (texture) {

		this.textures[texture.uuid] = texture;

	},

	//

	addCamera: function (camera) {

		if (camera.isCamera) {

			this.cameras[camera.uuid] = camera;

			this.signals.cameraAdded.dispatch(camera);

		}

	},

	removeCamera: function (camera) {

		if (this.cameras[camera.uuid] !== undefined) {

			delete this.cameras[camera.uuid];

			this.signals.cameraRemoved.dispatch(camera);

		}

	},

	//

	addHelper: function () {

		var geometry = new THREE.SphereGeometry(2, 4, 2);
		var material = new THREE.MeshBasicMaterial({ color: 0xff0000, visible: false });

		return function (object, helper) {

			if (helper === undefined) {

				if (object.isCamera) {

					helper = new THREE.CameraHelper(object);

				} else if (object.isPointLight) {

					helper = new THREE.PointLightHelper(object, 1);

				} else if (object.isDirectionalLight) {

					helper = new THREE.DirectionalLightHelper(object, 1);

				} else if (object.isSpotLight) {

					helper = new THREE.SpotLightHelper(object);

				} else if (object.isHemisphereLight) {

					helper = new THREE.HemisphereLightHelper(object, 1);

				} else if (object.isSkinnedMesh) {

					helper = new THREE.SkeletonHelper(object.skeleton.bones[0]);

				} else if (object.isBone === true && object.parent && object.parent.isBone !== true) {

					helper = new THREE.SkeletonHelper(object);

				} else {

					// no helper for this object type
					return;

				}

				const picker = new THREE.Mesh(geometry, material);
				picker.name = 'picker';
				picker.userData.object = object;
				helper.add(picker);

			}

			this.sceneHelpers.add(helper);
			this.helpers[object.id] = helper;

			this.signals.helperAdded.dispatch(helper);

		};

	}(),

	removeHelper: function (object) {

		if (this.helpers[object.id] !== undefined) {

			var helper = this.helpers[object.id];
			helper.parent.remove(helper);

			delete this.helpers[object.id];

			this.signals.helperRemoved.dispatch(helper);

		}

	},

	//

	addScript: function (object, script) {

		if (this.scripts[object.uuid] === undefined) {

			this.scripts[object.uuid] = [];

		}

		this.scripts[object.uuid].push(script);

		this.signals.scriptAdded.dispatch(script);

	},

	removeScript: function (object, script) {

		if (this.scripts[object.uuid] === undefined) return;

		var index = this.scripts[object.uuid].indexOf(script);

		if (index !== - 1) {

			this.scripts[object.uuid].splice(index, 1);

		}

		this.signals.scriptRemoved.dispatch(script);

	},

	getObjectMaterial: function (object, slot) {

		var material = object.material;

		if (Array.isArray(material) && slot !== undefined) {

			material = material[slot];

		}

		return material;

	},

	setObjectMaterial: function (object, slot, newMaterial) {

		if (Array.isArray(object.material) && slot !== undefined) {

			object.material[slot] = newMaterial;

		} else {

			object.material = newMaterial;

		}

	},

	setViewportCamera: function (uuid) {

		this.viewportCamera = this.cameras[uuid];
		this.signals.viewportCameraChanged.dispatch();

	},

	setViewportShading: function (value) {

		this.viewportShading = value;
		this.signals.viewportShadingChanged.dispatch();

	},

	//

	select: function (object) {

		this.selector.select(object);

	},

	selectObjects: function (objects) {
		this.signals.selectionSetRequested.dispatch( objects );
	},

	selectById: function (id) {

		if (id === this.camera.id) {

			this.select(this.camera);
			return;

		}

		this.select(this.scene.getObjectById(id));

	},

	selectByUuid: function (uuid) {

		var scope = this;

		this.scene.traverse(function (child) {

			if (child.uuid === uuid) {

				scope.select(child);

			}

		});

	},

	deselect: function () {

		this.selector.deselect();

	},

	focus: function (object) {

		if (object !== undefined) {

			this.signals.objectFocused.dispatch(object);

		}

	},

	focusTop: function (object) {

		this.signals.objectFocusedTop.dispatch(object);

	},

	setView: function (view) {

		this.signals.viewChanged.dispatch(view);

	},

	setDynamicInputEnabled: function (enabled) {
		this.dynamicInputEnabled = Boolean(enabled);
		this.signals.dynamicInputChanged.dispatch(this.dynamicInputEnabled);
	},

	setDrawingMode: function (mode) {

		this.signals.drawingModeChanged.dispatch(mode);

	},

	setDrawingEditMode: function (enabled) {

		this.drawingEditMode = Boolean(enabled);
		this.signals.drawingEditModeChanged.dispatch(this.drawingEditMode);

	},

	setDrawingStyle: function (style) {

		this.signals.drawingStyleChanged.dispatch(style);

	},

	requestBackToFiles: function () {

		this.signals.backToFiles.dispatch();

	},

	focusById: function (id) {

		this.focus(this.scene.getObjectById(id));

	},

	clear: function () {

		this.history.clear();
		this.storage.clear();

		this.camera.copy(_DEFAULT_CAMERA);
		this.signals.cameraResetted.dispatch();

		this.scene.name = 'Scene';
		this.scene.userData = {};
		this.scene.background = null;
		this.scene.environment = null;
		this.scene.fog = null;

		var objects = this.scene.children;

		this.signals.sceneGraphChanged.active = false;

		while (objects.length > 0) {

			this.removeObject(objects[0]);

		}

		this.signals.sceneGraphChanged.active = true;

		this.geometries = {};
		this.materials = {};
		this.textures = {};
		this.scripts = {};

		this.materialsRefCounter.clear();

		this.animations = {};
		this.mixer.stopAllAction();

		this.deselect();

		this.signals.editorCleared.dispatch();

	},

	//

	fromJSON: async function (json) {

		var loader = new THREE.ObjectLoader();
		var camera = await loader.parseAsync(json.camera);

		this.camera.copy(camera);
		this.signals.cameraResetted.dispatch();

		this.history.fromJSON(json.history);
		this.scripts = json.scripts || {};

		this.setScene(await loader.parseAsync(json.scene));

		if (json.environment === 'ModelViewer') {

			this.signals.sceneEnvironmentChanged.dispatch(json.environment);
			this.signals.refreshSidebarEnvironment.dispatch();

		}

	},

	toJSON: function () {

		// scripts clean up

		var scene = this.scene;
		var scripts = this.scripts;

		for (var key in scripts) {

			var script = scripts[key];

			if (script.length === 0 || scene.getObjectByProperty('uuid', key) === undefined) {

				delete scripts[key];

			}

		}

		// honor modelviewer environment

		let environment = null;

		if (this.scene.environment !== null && this.scene.environment.isRenderTargetTexture === true) {

			environment = 'ModelViewer';

		}

		//

		return {

			metadata: {},
			project: {
				shadows: this.config.getKey('project/renderer/shadows'),
				shadowType: this.config.getKey('project/renderer/shadowType'),
				toneMapping: this.config.getKey('project/renderer/toneMapping'),
				toneMappingExposure: this.config.getKey('project/renderer/toneMappingExposure')
			},
			camera: this.viewportCamera.toJSON(),
			scene: this.scene.toJSON(),
			scripts: this.scripts,
			history: this.history.toJSON(),
			environment: environment

		};

	},

	objectByUuid: function (uuid) {

		return this.scene.getObjectByProperty('uuid', uuid, true);

	},

	execute: function (cmd, optionalName) {

		this.history.execute(cmd, optionalName);

	},

	undo: function () {

		this.history.undo();

	},

	redo: function () {

		this.history.redo();

	},

	utils: {

		save: save,
		saveArrayBuffer: saveArrayBuffer,
		saveString: saveString

	}

};

const link = document.createElement('a');

function save(blob, filename) {

	if (link.href) {

		URL.revokeObjectURL(link.href);

	}

	link.href = URL.createObjectURL(blob);
	link.download = filename || 'data.json';
	link.dispatchEvent(new MouseEvent('click'));

}

function saveArrayBuffer(buffer, filename) {

	save(new Blob([buffer], { type: 'application/octet-stream' }), filename);

}

function saveString(text, filename) {

	save(new Blob([text], { type: 'text/plain' }), filename);

}

export { Editor };
