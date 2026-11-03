import { attachDrawingEntityDescriptors } from './DrawingEntityDescriptor.mjs';
import { updateDrawingSourceMatrixWorld } from './DrawingSourceTransforms.mjs';
import { packDrawingScene, unpackDrawingScene } from './DrawingPreparedScene.mjs';
import * as THREE from '../build/three.module.js';

import { TGALoader } from '../examples/jsm/loaders/TGALoader.js';
import { mergeGeometries } from '../examples/jsm/utils/BufferGeometryUtils.js';

import { AddObjectCommand } from './commands/AddObjectCommand.js';
import { SetSceneCommand } from './commands/SetSceneCommand.js';

import { LoaderUtils } from './LoaderUtils.js';
import { restoreSavedDrawingEntities } from './DrawingIdentity.mjs';
import { prepareImportedTextRendering } from './DrawingTextRendering.mjs';
import { applyNativeDrawingAppearanceProgressive, attachNativeDrawingTypes } from './DrawingNativeAppearance.mjs';
import { restoreNativeDrawingGeometry } from './DrawingNativeGeometry.mjs';
import { restoreNativeCurveGeometryProgressive } from './DrawingNativeCurves.mjs';
import { restoreCircleBoundaryLineSegments } from './DrawingCircleRecovery.mjs';
import { getConnectedDrawingLinePoints, getDrawingLineIndices } from './DrawingLineGeometry.mjs';
import { compactDrawingGeometry } from './DrawingCompactGeometry.mjs';
import { createDrawingTaskQueue } from './DrawingTaskQueue.mjs';
import { yieldDrawingTask } from './DrawingYield.mjs';
import { isDrawingTextEntity } from './DrawingLayerMetadata.mjs';
import { prepareViewportTextMeshes, removeDegenerateMeshTriangles, removeImportedTextOutlinesProgressive, removeTextAdjacentGeometryArtifacts } from './DrawingTextArtifactFilter.mjs';

import { unzipSync, strFromU8 } from '../examples/jsm/libs/fflate.module.js';
import { captureNativeDrawingSources } from './DrawingNativeSources.mjs';
import { drawingBatchRenderOrder } from './DrawingRenderOrder.mjs';

function Loader(editor) {

	const scope = this;

	this.texturePath = '';
	this.attachCdaTreeToScene = function (layer, cdaTree) {
		attachCdaTree(layer, cdaTree);
	};

	this.loadItemList = function (items) {

		LoaderUtils.getFilesFromItemList(items, function (files, filesMap) {

			scope.loadFiles(files, filesMap);

		});

	};

	this.loadFiles = function (files, filesMap) {

		if (files.length > 0) {

			filesMap = filesMap || LoaderUtils.createFilesMap(files);

			const manager = new THREE.LoadingManager();
			manager.setURLModifier(function (url) {

				url = url.replace(/^(\.?\/)/, ''); // remove './'

				const file = filesMap[url];

				if (file) {

					console.log('Loading', url);

					return URL.createObjectURL(file);

				}

				return url;

			});

			manager.addHandler(/\.tga$/i, new TGALoader());

			for (let i = 0; i < files.length; i++) {

				scope.loadFile(files[i], manager);

			}

		}

	};

	this.loadGltfFromUrls = async function (gltfUrl, binUrl, filename = 'Open Cloud geometry', cdaTree = null) {
		const [gltfResponse, binResponse] = await Promise.all([
			fetch(gltfUrl),
			binUrl ? fetch(binUrl) : Promise.resolve(null)
		]);

		if (!gltfResponse.ok) throw new Error(`Failed to load GLTF (${gltfResponse.status})`);
		if (binResponse && !binResponse.ok) throw new Error(`Failed to load BIN (${binResponse.status})`);

		const gltfContents = await gltfResponse.arrayBuffer();
		const binContents = binResponse ? await binResponse.arrayBuffer() : null;
		const manager = new THREE.LoadingManager();
		const binName = binUrl ? new URL(binUrl, window.location.href).pathname.split('/').pop() : null;
		const binObjectUrl = binContents ? URL.createObjectURL(new Blob([binContents])) : null;

		manager.setURLModifier(function (url) {
			if (binObjectUrl && (!binName || url.endsWith(binName))) return binObjectUrl;
			return url;
		});

		try {
			const loader = await createGLTFLoader(manager);
			await new Promise((resolve, reject) => {
				loader.parse(gltfContents, gltfUrl, async function (result) {
					try {
					const scene = result.scene;
					removeImportedCameras(scene);
					scene.name = filename;
					attachCdaTree(scene, cdaTree);
					scene.animations.push(...result.animations);
					compactImportedAccessors(scene);
					await prepareCircleBoundaries(scene);
					normalizeLayerPivot(scene);
					await optimizeGltfScene(scene);
					editor.addObject(scene);
						captureNativeDrawingSources(scene);
					editor.focusTop(scene);
					resolve(scene);
					} catch (error) {
						reject(error);
					}
				}, reject);
			});
		} finally {
			if (binObjectUrl) URL.revokeObjectURL(binObjectUrl);
		}
	};

	this.loadPreparedDrawing = async function (snapshot, filename, signal) {
		const started = performance.now();
		const report = phase => {
			if (signal?.aborted) throw new DOMException('Drawing load cancelled', 'AbortError');
			if (/odaPerf=1/.test(window.location.search)) console.info(`[ODA prepared load] ${phase} ${Math.round(performance.now() - started)}ms`);
		};
		const scene = await unpackDrawingScene(snapshot, signal);
		report('scene-restored');
		scene.name = filename;
		await optimizeGltfScene(scene, report, null, false, true);
		report('optimization-finished');
		scene.userData.dwgPreparedImport = true;
		editor.addObject(scene);
		editor.scene.background = new THREE.Color(scene.userData.odaDrawingBackground ?? 0x212830);
		captureNativeDrawingSources(scene);
		editor.focusTop(scene);
		report('scene-focused');
		return scene;
	};

	this.loadGltfFromBuffers = async function (gltfContents, binContents, binName, filename = 'Open Cloud geometry', cdaTree = null, onBuffersConsumed = null, nativeAppearance = null, signal = null, onPrepared = null) {
		if ( gltfContents == null ) {
			throw new Error( `GLTF data for ${ filename } is unavailable. Reopen the drawing and wait for it to finish loading.` );
		}
		const loadStarted = performance.now();
		const reportLoadPhase = (phase, detail = '') => {
			if (signal?.aborted) throw new DOMException('Drawing load cancelled', 'AbortError');
			if (!/odaPerf=1/.test(window.location.search)) return;
			console.info(`[ODA GLTF load] ${phase} ${Math.round(performance.now() - loadStarted)}ms ${detail}`);
		};
		reportLoadPhase('begin', `${filename} Â· GLTF ${gltfContents?.byteLength || 0} bytes Â· BIN ${binContents?.byteLength || 0} bytes`);
		const manager = new THREE.LoadingManager();
		const binObjectUrl = binContents ? URL.createObjectURL(new Blob([binContents])) : null;
		// Blob owns the BIN bytes now. Drop the original ArrayBuffer instead of
		// retaining a second 161 MB copy for the entire scene optimization pass.
		binContents = null;

		manager.setURLModifier(function (url) {
			if (binObjectUrl && binName && url.split('/').pop() === binName) return binObjectUrl;
			return url;
		});

		try {
			// JSON GLTF can be parsed once here and passed directly to GLTFLoader.
			// Plain CAD files need none of the compressed texture/mesh decoders.
			if (gltfContents instanceof ArrayBuffer && new DataView(gltfContents).getUint32(0, true) !== 0x46546c67) {
				gltfContents = JSON.parse(new TextDecoder().decode(gltfContents));
			} else if (typeof gltfContents === 'string') gltfContents = JSON.parse(gltfContents);
			const extensions = gltfContents instanceof ArrayBuffer ? null : [ ...(gltfContents.extensionsUsed || []), ...(gltfContents.extensionsRequired || []) ];
			const loader = await createGLTFLoader(manager, extensions);
			if (gltfContents.nodes?.length > 20000) {
				loader.register(parser => {
					const queue = createDrawingTaskQueue();
					return { name: 'ODA_responsive_mesh_loading', loadMesh: index => queue.run(() => {
						if (signal?.aborted) throw new DOMException('Drawing load cancelled', 'AbortError');
						return parser.loadMesh(index);
					}) };
				});
			}
			reportLoadPhase('parser-started');
			return await new Promise((resolve, reject) => {
				loader.parse(gltfContents, '', async function (result) {
					try {
					reportLoadPhase('parser-finished', `${result.scene.children.length} roots`);
					gltfContents = null;
					onBuffersConsumed?.();
					const parser = result.parser;
					const animations = result.animations;
					result.parser = null;
					result.scenes = null;
					result.cameras = null;
					result.userData = null;
					if (parser) {
						parser.json = null;
						parser.cache?.removeAll();
						parser.cache = null;
						parser.associations?.clear();
						parser.associations = null;
						for (const key of ['primitiveCache', 'nodeCache', 'meshCache', 'cameraCache', 'lightCache', 'sourceCache', 'textureCache', 'nodeNamesUsed']) parser[key] = null;
					}
					reportLoadPhase('parser-cache-released');
					const scene = result.scene;
					removeImportedCameras(scene);
					scene.name = filename;
					attachCdaTree(scene, cdaTree);
					scene.animations.push(...animations);
					nativeAppearance = await nativeAppearance;
					reportLoadPhase('appearance-ready');
					attachNativeDrawingTypes(scene, nativeAppearance);
					await restoreNativeCurveGeometryProgressive(scene, nativeAppearance, reportLoadPhase);
					reportLoadPhase('source-geometry-compacted', `${compactImportedAccessors(scene)} nodes`);
					const normalizeStarted = performance.now();
					reportLoadPhase('pivot-normalization-started');
					await prepareCircleBoundaries(scene, reportLoadPhase);
					normalizeLayerPivot(scene, reportLoadPhase);
					restoreNativeDrawingGeometry(scene, nativeAppearance);
					reportLoadPhase('pivot-normalization-finished', `${Math.round(performance.now() - normalizeStarted)}ms`);
					const optimizeStarted = performance.now();
					await optimizeGltfScene(scene, reportLoadPhase, nativeAppearance, false, onPrepared);
					reportLoadPhase('optimization-finished', `${Math.round(performance.now() - optimizeStarted)}ms`);
					const addSceneStarted = performance.now();
					// OpenCloud imports clear the editor history after loading. Avoid
					// wrapping this 88k-node scene in a command that may serialize it.
					editor.addObject(scene);
					if (nativeAppearance) editor.scene.background = new THREE.Color(scene.userData.odaDrawingBackground);
					attachDrawingEntityDescriptors(scene, nativeAppearance);
						captureNativeDrawingSources(scene);
					reportLoadPhase('scene-registered', `${Math.round(performance.now() - addSceneStarted)}ms`);
					editor.focusTop(scene);
					reportLoadPhase('scene-focused', `${Math.round(performance.now() - addSceneStarted)}ms`);
					resolve(scene);
					} catch (error) {
						reject(error);
					}
				}, reject);
			});
		} finally {
			if (binObjectUrl) URL.revokeObjectURL(binObjectUrl);
		}
	};

	this.loadNativeDwgScene = async function (scene, appearance) {
		// Native SVG vectors already contain final curves/fills. GLTF artifact
		// recovery must not reinterpret or remove genuine CAD strokes here.
		await applyNativeDrawingAppearanceProgressive(scene, appearance);
		await optimizeGltfScene(scene, () => {}, null, true);
		editor.addObject(scene);
		editor.scene.background = new THREE.Color(scene.userData.odaDrawingBackground);
		attachDrawingEntityDescriptors(scene, appearance);
		captureNativeDrawingSources(scene);
		if ( scene.userData.preparedSnapData ) editor.setPreparedSnapData?.( scene, scene.userData.preparedSnapData );
		editor.focusTop(scene);
		return scene;
	};
	this.optimizeNativeDisplay = async function (scene) {
		await optimizeGltfScene(scene, () => {}, null, true, true);
	};

	this.loadFile = function (file, manager) {

		try {
			const filename = file.name;
			const extension = filename.split('.').pop().toLowerCase();

			const reader = new FileReader();
			reader.addEventListener('progress', function (event) {

				const size = '(' + Math.floor(event.total / 1000).format() + ' KB)';
				const progress = Math.floor((event.loaded / event.total) * 100) + '%';

				console.log('Loading', filename, size, progress);

			});

			switch (extension) {

				case '3dm':

					{

						reader.addEventListener('load', async function (event) {

							const contents = event.target.result;

							const { Rhino3dmLoader } = await import('../examples/jsm/loaders/3DMLoader.js');

							const loader = new Rhino3dmLoader();
							loader.setLibraryPath('./examples/jsm/libs/rhino3dm/');
							loader.parse(contents, function (object) {

								object.name = filename;

								editor.execute(new AddObjectCommand(editor, object));

							}, function (error) {

								console.error(error)

							});

						}, false);
						reader.readAsArrayBuffer(file);

						break;

					}

				case '3ds':

					{

						reader.addEventListener('load', async function (event) {

							const { TDSLoader } = await import('../examples/jsm/loaders/TDSLoader.js');

							const loader = new TDSLoader();
							const object = loader.parse(event.target.result);

							editor.execute(new AddObjectCommand(editor, object));

						}, false);
						reader.readAsArrayBuffer(file);

						break;

					}

				case '3mf':

					{

						reader.addEventListener('load', async function (event) {

							const { ThreeMFLoader } = await import('../examples/jsm/loaders/3MFLoader.js');

							const loader = new ThreeMFLoader();
							const object = loader.parse(event.target.result);

							editor.execute(new AddObjectCommand(editor, object));

						}, false);
						reader.readAsArrayBuffer(file);

						break;

					}

				case 'amf':

					{

						reader.addEventListener('load', async function (event) {

							const { AMFLoader } = await import('../examples/jsm/loaders/AMFLoader.js');

							const loader = new AMFLoader();
							const amfobject = loader.parse(event.target.result);

							editor.execute(new AddObjectCommand(editor, amfobject));

						}, false);
						reader.readAsArrayBuffer(file);

						break;

					}

				case 'dae':

					{

						reader.addEventListener('load', async function (event) {

							const contents = event.target.result;

							const { ColladaLoader } = await import('../examples/jsm/loaders/ColladaLoader.js');

							const loader = new ColladaLoader(manager);
							const collada = loader.parse(contents);

							collada.scene.name = filename;

							editor.execute(new AddObjectCommand(editor, collada.scene));

						}, false);
						reader.readAsText(file);

						break;

					}

				case 'drc':

					{

						reader.addEventListener('load', async function (event) {

							const contents = event.target.result;

							const { DRACOLoader } = await import('../examples/jsm/loaders/DRACOLoader.js');

							const loader = new DRACOLoader();
							loader.setDecoderPath('./examples/jsm/libs/draco/');
							loader.parse(contents, function (geometry) {

								let object;

								if (geometry.index !== null) {

									const material = new THREE.MeshStandardMaterial();

									object = new THREE.Mesh(geometry, material);
									object.name = filename;

								} else {

									const material = new THREE.PointsMaterial({ size: 0.01 });
									material.vertexColors = geometry.hasAttribute('color');

									object = new THREE.Points(geometry, material);
									object.name = filename;

								}

								loader.dispose();
								editor.execute(new AddObjectCommand(editor, object));

							});

						}, false);
						reader.readAsArrayBuffer(file);

						break;

					}

				case 'fbx':

					{

						reader.addEventListener('load', async function (event) {

							const contents = event.target.result;

							const { FBXLoader } = await import('../examples/jsm/loaders/FBXLoader.js');

							const loader = new FBXLoader(manager);
							const object = loader.parse(contents);

							editor.execute(new AddObjectCommand(editor, object));

						}, false);
						reader.readAsArrayBuffer(file);

						break;

					}

				case 'glb':

					{

						reader.addEventListener('load', async function (event) {

							const contents = event.target.result;

							const loader = await createGLTFLoader();

							loader.parse(contents, '', async function (result) {

								const scene = result.scene;
								removeImportedCameras(scene);
								scene.name = filename;
								normalizeLayerPivot(scene);
								await optimizeGltfScene(scene);

								scene.animations.push(...result.animations);
								editor.execute(new AddObjectCommand(editor, scene));
								editor.deselect();
								editor.focusTop(scene);

								loader.dracoLoader.dispose();
								loader.ktx2Loader.dispose();

							});

						}, false);
						reader.readAsArrayBuffer(file);

						break;

					}

				case 'gltf':

					{

						reader.addEventListener('load', async function (event) {

							const contents = event.target.result;

							const loader = await createGLTFLoader(manager);

							loader.parse(contents, '', async function (result) {

								const scene = result.scene;
								removeImportedCameras(scene);
								scene.name = filename;
								normalizeLayerPivot(scene);
								await optimizeGltfScene(scene);

								scene.animations.push(...result.animations);
								editor.execute(new AddObjectCommand(editor, scene));
								editor.deselect();
								editor.focusTop(scene);

								loader.dracoLoader.dispose();
								loader.ktx2Loader.dispose();

							});

						}, false);
						reader.readAsArrayBuffer(file);

						break;

					}

				case 'js':
				case 'json':

					{

						reader.addEventListener('load', function (event) {

							const contents = event.target.result;

							// 2.0

							if (contents.indexOf('postMessage') !== - 1) {

								const blob = new Blob([contents], { type: 'text/javascript' });
								const url = URL.createObjectURL(blob);

								const worker = new Worker(url);

								worker.onmessage = function (event) {

									event.data.metadata = { version: 2 };
									handleJSON(event.data);

								};

								worker.postMessage(Date.now());

								return;

							}

							// >= 3.0

							let data;

							try {

								data = JSON.parse(contents);

							} catch (error) {

								alert(error);
								return;

							}

							handleJSON(data);

						}, false);
						reader.readAsText(file);

						break;

					}

				case 'kmz':

					{

						reader.addEventListener('load', async function (event) {

							const { KMZLoader } = await import('../examples/jsm/loaders/KMZLoader.js');

							const loader = new KMZLoader();
							const collada = loader.parse(event.target.result);

							collada.scene.name = filename;

							editor.execute(new AddObjectCommand(editor, collada.scene));

						}, false);
						reader.readAsArrayBuffer(file);

						break;

					}

				case 'ldr':
				case 'mpd':

					{

						reader.addEventListener('load', async function (event) {

							const { LDrawLoader } = await import('../examples/jsm/loaders/LDrawLoader.js');

							const loader = new LDrawLoader();
							loader.setPath('../../examples/models/ldraw/officialLibrary/');
							loader.parse(event.target.result, function (group) {

								group.name = filename;
								// Convert from LDraw coordinates: rotate 180 degrees around OX
								group.rotation.x = Math.PI;

								editor.execute(new AddObjectCommand(editor, group));

							});

						}, false);
						reader.readAsText(file);

						break;

					}

				case 'md2':

					{

						reader.addEventListener('load', async function (event) {

							const contents = event.target.result;

							const { MD2Loader } = await import('../examples/jsm/loaders/MD2Loader.js');

							const geometry = new MD2Loader().parse(contents);
							const material = new THREE.MeshStandardMaterial();

							const mesh = new THREE.Mesh(geometry, material);
							mesh.mixer = new THREE.AnimationMixer(mesh);
							mesh.name = filename;

							mesh.animations.push(...geometry.animations);
							editor.execute(new AddObjectCommand(editor, mesh));

						}, false);
						reader.readAsArrayBuffer(file);

						break;

					}

				case 'obj':

					{

						reader.addEventListener('load', async function (event) {

							const contents = event.target.result;

							const { OBJLoader } = await import('../examples/jsm/loaders/OBJLoader.js');

							const object = new OBJLoader().parse(contents);
							object.name = filename;

							editor.execute(new AddObjectCommand(editor, object));

						}, false);
						reader.readAsText(file);

						break;

					}

				case 'pcd':

					{

						reader.addEventListener('load', async function (event) {

							const contents = event.target.result;

							const { PCDLoader } = await import('../examples/jsm/loaders/PCDLoader.js');

							const points = new PCDLoader().parse(contents);
							points.name = filename;

							editor.execute(new AddObjectCommand(editor, points));

						}, false);
						reader.readAsArrayBuffer(file);

						break;

					}

				case 'ply':

					{

						reader.addEventListener('load', async function (event) {

							const contents = event.target.result;

							const { PLYLoader } = await import('../examples/jsm/loaders/PLYLoader.js');

							const geometry = new PLYLoader().parse(contents);
							let object;

							if (geometry.index !== null) {

								const material = new THREE.MeshStandardMaterial();

								object = new THREE.Mesh(geometry, material);
								object.name = filename;

							} else {

								const material = new THREE.PointsMaterial({ size: 0.01 });
								material.vertexColors = geometry.hasAttribute('color');

								object = new THREE.Points(geometry, material);
								object.name = filename;

							}

							editor.execute(new AddObjectCommand(editor, object));

						}, false);
						reader.readAsArrayBuffer(file);

						break;

					}

				case 'stl':

					{

						reader.addEventListener('load', async function (event) {

							const contents = event.target.result;

							const { STLLoader } = await import('../examples/jsm/loaders/STLLoader.js');

							const geometry = new STLLoader().parse(contents);
							const material = new THREE.MeshStandardMaterial();

							const mesh = new THREE.Mesh(geometry, material);
							mesh.name = filename;

							editor.execute(new AddObjectCommand(editor, mesh));

						}, false);

						if (reader.readAsBinaryString !== undefined) {

							reader.readAsBinaryString(file);

						} else {

							reader.readAsArrayBuffer(file);

						}

						break;

					}

				case 'svg':

					{

						reader.addEventListener('load', async function (event) {

							const contents = event.target.result;

							const { SVGLoader } = await import('../examples/jsm/loaders/SVGLoader.js');

							const loader = new SVGLoader();
							const paths = loader.parse(contents).paths;

							//

							const group = new THREE.Group();
							group.scale.multiplyScalar(0.1);
							group.scale.y *= - 1;

							for (let i = 0; i < paths.length; i++) {

								const path = paths[i];

								const material = new THREE.MeshBasicMaterial({
									color: path.color,
									depthWrite: false
								});

								const shapes = SVGLoader.createShapes(path);

								for (let j = 0; j < shapes.length; j++) {

									const shape = shapes[j];

									const geometry = new THREE.ShapeGeometry(shape);
									const mesh = new THREE.Mesh(geometry, material);

									group.add(mesh);

								}

							}

							editor.execute(new AddObjectCommand(editor, group));

						}, false);
						reader.readAsText(file);

						break;

					}

				case 'usdz':

					{

						reader.addEventListener('load', async function (event) {

							const contents = event.target.result;

							const { USDZLoader } = await import('../examples/jsm/loaders/USDZLoader.js');

							const group = new USDZLoader().parse(contents);
							if (group) {
								group.name = filename;

								editor.execute(new AddObjectCommand(editor, group));
							}

						}, false);
						reader.readAsArrayBuffer(file);

						break;

					}

				case 'vox':

					{

						reader.addEventListener('load', async function (event) {

							const contents = event.target.result;

							const { VOXLoader, VOXMesh } = await import('../examples/jsm/loaders/VOXLoader.js');

							const chunks = new VOXLoader().parse(contents);

							const group = new THREE.Group();
							group.name = filename;

							for (let i = 0; i < chunks.length; i++) {

								const chunk = chunks[i];

								const mesh = new VOXMesh(chunk);
								group.add(mesh);

							}

							editor.execute(new AddObjectCommand(editor, group));

						}, false);
						reader.readAsArrayBuffer(file);

						break;

					}

				case 'vtk':
				case 'vtp':

					{

						reader.addEventListener('load', async function (event) {

							const contents = event.target.result;

							const { VTKLoader } = await import('../examples/jsm/loaders/VTKLoader.js');

							const geometry = new VTKLoader().parse(contents);
							const material = new THREE.MeshStandardMaterial();

							const mesh = new THREE.Mesh(geometry, material);
							mesh.name = filename;

							editor.execute(new AddObjectCommand(editor, mesh));

						}, false);
						reader.readAsArrayBuffer(file);

						break;

					}

				case 'wrl':

					{

						reader.addEventListener('load', async function (event) {

							const contents = event.target.result;

							const { VRMLLoader } = await import('../examples/jsm/loaders/VRMLLoader.js');

							const result = new VRMLLoader().parse(contents);

							editor.execute(new SetSceneCommand(editor, result));

						}, false);
						reader.readAsText(file);

						break;

					}

				case 'xyz':

					{

						reader.addEventListener('load', async function (event) {

							const contents = event.target.result;

							const { XYZLoader } = await import('../examples/jsm/loaders/XYZLoader.js');

							const geometry = new XYZLoader().parse(contents);

							const material = new THREE.PointsMaterial();
							material.vertexColors = geometry.hasAttribute('color');

							const points = new THREE.Points(geometry, material);
							points.name = filename;

							editor.execute(new AddObjectCommand(editor, points));

						}, false);
						reader.readAsText(file);

						break;

					}

				case 'zip':

					{

						reader.addEventListener('load', function (event) {

							handleZIP(event.target.result);

						}, false);
						reader.readAsArrayBuffer(file);

						break;

					}

				default:

					console.error('Unsupported file format (' + extension + ').');

					break;

			}
		} catch (error) {
			console.log(error);
		}

	};

	function handleJSON(data) {

		if (data.metadata === undefined) { // 2.0

			data.metadata = { type: 'Geometry' };

		}

		if (data.metadata.type === undefined) { // 3.0

			data.metadata.type = 'Geometry';

		}

		if (data.metadata.formatVersion !== undefined) {

			data.metadata.version = data.metadata.formatVersion;

		}

		switch (data.metadata.type.toLowerCase()) {

			case 'buffergeometry':

				{

					const loader = new THREE.BufferGeometryLoader();
					const result = loader.parse(data);

					const mesh = new THREE.Mesh(result);

					editor.execute(new AddObjectCommand(editor, mesh));

					break;

				}

			case 'geometry':

				console.error('Loader: "Geometry" is no longer supported.');

				break;

			case 'object':

				{

					const loader = new THREE.ObjectLoader();
					loader.setResourcePath(scope.texturePath);

					loader.parse(data, function (result) {

						if (result.isScene) {

							editor.execute(new SetSceneCommand(editor, result));

						} else {

							editor.execute(new AddObjectCommand(editor, result));

						}

					});

					break;

				}

			case 'app':

				editor.fromJSON(data);

				break;

		}

	}

	async function handleZIP(contents) {

		const zip = unzipSync(new Uint8Array(contents));

		// Poly

		if (zip['model.obj'] && zip['materials.mtl']) {

			const { MTLLoader } = await import('../examples/jsm/loaders/MTLLoader.js');
			const { OBJLoader } = await import('../examples/jsm/loaders/OBJLoader.js');

			const materials = new MTLLoader().parse(strFromU8(zip['materials.mtl']));
			const object = new OBJLoader().setMaterials(materials).parse(strFromU8(zip['model.obj']));
			editor.execute(new AddObjectCommand(editor, object));

		}

		//

		for (const path in zip) {

			const file = zip[path];

			const manager = new THREE.LoadingManager();
			manager.setURLModifier(function (url) {

				const file = zip[url];

				if (file) {

					console.log('Loading', url);

					const blob = new Blob([file.buffer], { type: 'application/octet-stream' });
					return URL.createObjectURL(blob);

				}

				return url;

			});

			const extension = path.split('.').pop().toLowerCase();

			switch (extension) {

				case 'fbx':

					{

						const { FBXLoader } = await import('../examples/jsm/loaders/FBXLoader.js');

						const loader = new FBXLoader(manager);
						const object = loader.parse(file.buffer);

						editor.execute(new AddObjectCommand(editor, object));

						break;

					}

				case 'glb':

					{

						const loader = await createGLTFLoader();

						loader.parse(file.buffer, '', async function (result) {

							const scene = result.scene;
							removeImportedCameras(scene);
							normalizeLayerPivot(scene);
							await optimizeGltfScene(scene);

							scene.animations.push(...result.animations);
							editor.execute(new AddObjectCommand(editor, scene));
							editor.deselect();
							editor.focusTop(scene);

							loader.dracoLoader.dispose();
							loader.ktx2Loader.dispose();

						});

						break;

					}

				case 'gltf':

					{

						const loader = await createGLTFLoader(manager);

						loader.parse(strFromU8(file), '', async function (result) {

							const scene = result.scene;
							removeImportedCameras(scene);
							normalizeLayerPivot(scene);
							await optimizeGltfScene(scene);

							scene.animations.push(...result.animations);
							editor.execute(new AddObjectCommand(editor, scene));
							editor.deselect();
							editor.focusTop(scene);

							loader.dracoLoader.dispose();
							loader.ktx2Loader.dispose();

						});

						break;

					}

			}

		}

	}

	async function createGLTFLoader(manager, extensions = null) {

		const needs = name => !extensions || extensions.includes(name);
		const [ { GLTFLoader }, draco, ktx2, meshopt ] = await Promise.all([
			import('../examples/jsm/loaders/GLTFLoader.js'),
			needs('KHR_draco_mesh_compression') ? import('../examples/jsm/loaders/DRACOLoader.js') : null,
			needs('KHR_texture_basisu') ? import('../examples/jsm/loaders/KTX2Loader.js') : null,
			needs('EXT_meshopt_compression') ? import('../examples/jsm/libs/meshopt_decoder.module.js') : null
		]);
		const loader = new GLTFLoader(manager);
		if (draco) {
			const decoder = new draco.DRACOLoader();
			decoder.setDecoderPath('./examples/jsm/libs/draco/gltf/');
			loader.setDRACOLoader(decoder);
		}
		if (ktx2) {
			const decoder = new ktx2.KTX2Loader(manager);
			decoder.setTranscoderPath('./examples/jsm/libs/basis/');
			editor.signals.rendererDetectKTX2Support.dispatch(decoder);
			loader.setKTX2Loader(decoder);
		}
		if (meshopt) loader.setMeshoptDecoder(meshopt.MeshoptDecoder);

		return loader;

	}

	const connectedLinePointsCache = new WeakMap();
	const importedCurveTypeCache = new WeakMap();
	const checkedCircleBoundaries = new WeakSet();

	async function prepareCircleBoundaries(layer, reportProgress = () => {}) {
		if (layer.children.length < 10000 || typeof Worker === 'undefined') return;
		const objects = [], data = [], copies = new WeakMap(), transfers = new Set();
		const copyForWorker = array => {
			if (!array) return undefined;
			if (!copies.has(array)) {
				const copy = array.slice();
				copies.set(array, copy);
				transfers.add(copy.buffer);
			}
			return copies.get(array);
		};
		layer.traverse(object => {
			if (!object.isLine || object.userData.importedCurveType || isDrawingTextEntity(object)) return;
			const position = object.geometry?.getAttribute('position');
			if (!position || position.isInterleavedBufferAttribute || position.itemSize !== 3 || position.count > 512 || position.count < 6) return;
			if ((object.geometry.index?.count ?? position.count) > 512) return;
			const type = getImportedCurveType(object);
			if (type === 'LINE' || type === 'POLYLINE') return;
			objects.push(object);
			data.push({ positions: copyForWorker(position.array), indices: copyForWorker(object.geometry.index?.array), normalized: position.normalized, segments: Boolean(object.isLineSegments), loop: Boolean(object.isLineLoop), start: object.geometry.drawRange.start, count: object.geometry.drawRange.count });
		});
		if (!objects.length) return;
		reportProgress('circle-worker-started', `${objects.length} candidates`);
		let worker, timeout;
		try {
			worker = new Worker('/Three/js/DrawingCircleWorker.js', { type: 'module' });
			const updates = await new Promise((resolve, reject) => {
				const watchProgress = () => {
					clearTimeout(timeout);
					timeout = setTimeout(() => reject(new Error('Circle worker stopped making progress')), 120000);
				};
				watchProgress();
				worker.onmessage = ({ data: result }) => {
					watchProgress();
					if (result.error) reject(new Error(result.error));
					else if (result.updates) resolve(result.updates);
					else reportProgress('circle-worker-progress', `${result.progress}/${result.total}`);
				};
				worker.onerror = event => reject(new Error(event.message || 'Circle worker failed'));
				worker.postMessage(data, [...transfers]);
			});
			objects.forEach(object => checkedCircleBoundaries.add(object));
			for (const update of updates) {
				const object = objects[update.index];
				object.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(update.positions, 3));
				object.isLineSegments = true; object.isLineLoop = false; object.type = 'LineSegments';
				Object.assign(object.userData, { importedCurveType: 'CIRCLE_BOUNDARY', importedCircleSource: 'closed-segment-contours', importedCircleCount: update.circleCount });
			}
			reportProgress('circle-worker-finished', `${updates.length} restored sources`);
		} catch (error) {
			console.warn('Circle worker unavailable; restoring curves in the loader.', error);
		} finally { clearTimeout(timeout); worker?.terminate(); }
	}

	function compactImportedAccessors(layer) {
		const cache = new WeakMap();
		let changed = 0;
		layer.traverse(object => {
			const geometry = object.geometry;
			if (!geometry?.index || object.isSkinnedMesh || object.isInstancedMesh || geometry.isInstancedBufferGeometry ||
				Object.keys(geometry.morphAttributes || {}).length) return;
			if (!cache.has(geometry)) cache.set(geometry, compactDrawingGeometry(geometry, THREE));
			const compact = cache.get(geometry);
			if (compact !== geometry) { object.geometry = compact; changed++; }
		});
		return changed;
	}

	function normalizeLayerPivot(layer, reportProgress = () => {}) {
		restoreSavedDrawingEntities(layer);
		reportProgress('saved-entities-restored');
		restoreImportedCircles(layer);
		reportProgress('circles-restored');
		restoreImportedLineStrips(layer);
		reportProgress('line-strips-restored');
		restoreImportedArcs(layer);
		reportProgress('arcs-restored');
		// Pivot-centering each entity would clone accessors shared across this
		// many GLTF nodes. Large CAD scenes are merged in world space below, so
		// keep their source buffers shared and avoid a multi-gigabyte clone spike.
		if (layer.children.length > 1000) return;

		const geometryReferences = new WeakMap();
		const attributeReferences = new WeakMap();
		layer.traverse(function (object) {
			const geometry = object.geometry;
			if (!geometry) return;
			geometryReferences.set(geometry, (geometryReferences.get(geometry) || 0) + 1);
			const attributes = [geometry.index, ...Object.values(geometry.attributes), ...Object.values(geometry.morphAttributes || {}).flat()];
			for (const attribute of attributes) {
				if (attribute) attributeReferences.set(attribute, (attributeReferences.get(attribute) || 0) + 1);
			}
		});
		const centeredSharedGeometries = new WeakMap();
		layer.traverse(function (object) {
			if (!object.geometry || object.userData.normalizedLayerPivot === true) return;

			const geometry = object.geometry;
			if (!geometry.boundingBox) geometry.computeBoundingBox();
			if (!geometry.boundingBox || geometry.boundingBox.isEmpty()) return;

			const center = geometry.boundingBox.getCenter(new THREE.Vector3());
			if (center.lengthSq() === 0) {
				object.userData.normalizedLayerPivot = true;
				return;
			}
			// Cloning a CAD-wide buffer just to move its edit pivot doubles peak
			// memory for the largest imported objects. Keep their original local
			// origin; their world transform and rendered coordinates stay intact.
			if (geometry.getAttribute('position').count > 100000) {
				object.userData.normalizedLayerPivot = true;
				return;
			}

			const attributes = [geometry.index, ...Object.values(geometry.attributes), ...Object.values(geometry.morphAttributes || {}).flat()];
			const isExclusiveGeometry = geometryReferences.get(geometry) === 1 && attributes.every(attribute => !attribute || attributeReferences.get(attribute) === 1);
			if (!isExclusiveGeometry) {
				let centeredGeometry = centeredSharedGeometries.get(geometry);
				if (!centeredGeometry) {
					centeredGeometry = geometry.clone();
					centeredGeometry.translate(-center.x, -center.y, -center.z);
					centeredSharedGeometries.set(geometry, centeredGeometry);
				}
				object.geometry = centeredGeometry;
			} else {
				// Mutate buffers in place only when no other object or geometry shares
				// them. This avoids cloning tens of thousands of CAD parts safely.
				geometry.translate(-center.x, -center.y, -center.z);
			}
			object.position.add(center);
			object.userData.normalizedLayerPivot = true;
		});

		layer.updateMatrixWorld(true);
	}

	function attachCdaTree(layer, cdaTree) {
		if (!Array.isArray(cdaTree) || cdaTree.length === 0) return;
		// GLTFLoader already copies glTF `extras.handle` into userData. Keep the
		// server tree beside the scene so the editor can resolve a semantic node
		// to its handle and every descendant handle, just like WebViewer select2.
		layer.userData.cdaTree = cdaTree;
		const textHandles = new Map();
		const collectTextHandles = nodes => {
			if (!Array.isArray(nodes)) return;
			for (const node of nodes) {
				const entityName = String(node?.name || '').trim().toUpperCase();
				if (/^M?TEXT$/.test(entityName) && node.handle !== undefined && node.handle !== null) {
					textHandles.set(String(node.handle), entityName);
				}
				collectTextHandles(node?.children);
			}
		};
		collectTextHandles(cdaTree);
		layer.traverse(object => {
			const entityType = textHandles.get(String(object.userData?.handle ?? ''));
			if (entityType && !object.userData.entityType) object.userData.entityType = entityType;
		});
	}

	// Mirror WebViewer's post-load optimization: merge by primitive class and
	// material, retain each source entity for layer operations and selection, and
	// keep per-entity visibility in a GPU attribute on the merged geometry.
	async function optimizeGltfScene(layer, reportProgress = () => {}, nativeAppearance = null, nativeVectors = false, prepared = false, onPrepared = null) {
		const optimizeStarted = performance.now();
		layer.updateMatrixWorld(true);
		if (!prepared) {
		attachNativeDrawingTypes(layer, nativeAppearance);
		if (!nativeVectors) {
		prepareImportedTextRendering(layer);
		const removedTextOutlines = await removeImportedTextOutlinesProgressive(layer);
		if (removedTextOutlines) reportProgress('text-outlines-removed', `${removedTextOutlines} dark outline geometries`);
		const removedTextArtifacts = removeTextAdjacentGeometryArtifacts(layer);
		if (removedTextArtifacts) reportProgress('text-artifacts-removed', `${removedTextArtifacts} small geometries near text`);
		const removedDegenerateTriangles = removeDegenerateMeshTriangles(layer);
		if (removedDegenerateTriangles) reportProgress('degenerate-triangles-removed', `${removedDegenerateTriangles} zero-area mesh faces`);
		const preparedTextMeshes = prepareViewportTextMeshes(layer);
		await applyNativeDrawingAppearanceProgressive(layer, nativeAppearance);
		if (preparedTextMeshes) reportProgress('text-meshes-prepared', `${preparedTextMeshes} viewport text meshes`);
		if (onPrepared) onPrepared(packDrawingScene(layer));
		}
		}
		const candidates = [];
		const isEffectivelyVisible = object => {
			for (let current = object; current && current !== layer.parent; current = current.parent) {
				if (!current.visible) return false;
				if (current === layer) break;
			}
			return true;
		};
		layer.traverse(object => {
			const primitive = object.isMesh ? 'mesh' : object.isLineSegments || object.isLine ? 'line' : object.isPoints ? 'points' : null;
			if (!primitive || object.isSkinnedMesh || object.isInstancedMesh || object.geometry?.isInstancedBufferGeometry || object.morphTargetInfluences || !object.geometry?.getAttribute('position')) return;
			// Text retains its source identity and renderOrder in the same batches;
			// masks and glyphs remain separated by render/material state below.
			if (Object.keys(object.geometry.morphAttributes || {}).length > 0) return;
			if (!isEffectivelyVisible(object) || !object.material || Array.isArray(object.material) || object.material.visible === false) return;
			if (object.material.transparent && object.material.opacity < 0.01) return;
			const drawRange = object.geometry.drawRange;
			const elementCount = object.geometry.index?.count ?? object.geometry.getAttribute('position').count;
			if (drawRange.start !== 0 || (drawRange.count !== Infinity && drawRange.count < elementCount)) return;
			candidates.push({
				object,
				primitive,
				// Keep linework visible, but render it behind the text fills.
                renderOrder: drawingBatchRenderOrder(object, primitive)
			});
		});
		reportProgress('optimization-candidates', `${candidates.length} sources Â· ${Math.round(performance.now() - optimizeStarted)}ms`);
		if (candidates.length < 2) return;

		const groups = new Map();
		const drawingBounds = new THREE.Box3().setFromObject(layer);
		const drawingSize = drawingBounds.getSize(new THREE.Vector3());
		const tileSize = Math.max(drawingSize.x, drawingSize.y, drawingSize.z) / 16;
		const tileCenter = new THREE.Vector3();
		const attributeSignature = geometry => Object.keys(geometry.attributes).sort()
			.map(name => {
				const attribute = geometry.attributes[name];
				return `${name}:${attribute.itemSize}:${attribute.normalized ? 1 : 0}:${attribute.array.constructor.name}:${attribute.gpuType || ''}`;
			}).join('|');
		const textureSignature = texture => texture ? `${texture.uuid}:${texture.channel || 0}` : '';
		const materialSignatures = new WeakMap();
		const materialSignature = material => {
			if (materialSignatures.has(material)) return materialSignatures.get(material);
			const signature = JSON.stringify({
			type: material.type,
			// Base color is already stored per entity in odaSourceColor.
			emissive: material.emissive?.getHex(),
			emissiveIntensity: material.emissiveIntensity,
			roughness: material.roughness,
			metalness: material.metalness,
			specular: material.specular?.getHex(),
			shininess: material.shininess,
			vertexColors: material.vertexColors,
			vertexAlphas: material.vertexAlphas,
			flatShading: material.flatShading,
			wireframe: material.wireframe,
			wireframeLinewidth: material.wireframeLinewidth,
			linewidth: material.linewidth,
			size: material.size,
			sizeAttenuation: material.sizeAttenuation,
			transparent: material.transparent,
			opacity: material.opacity,
			alphaTest: material.alphaTest,
			alphaHash: material.alphaHash,
			depthTest: material.depthTest,
			depthWrite: material.depthWrite,
			colorWrite: material.colorWrite,
			fog: material.fog,
			toneMapped: material.toneMapped,
			side: material.side,
			blending: material.blending,
			blendSrc: material.blendSrc,
			blendDst: material.blendDst,
			blendEquation: material.blendEquation,
			polygonOffset: material.polygonOffset,
			polygonOffsetFactor: material.polygonOffsetFactor,
			polygonOffsetUnits: material.polygonOffsetUnits,
			visible: material.visible,
			map: textureSignature(material.map),
			alphaMap: textureSignature(material.alphaMap),
			colorMap: textureSignature(material.colorMap),
			emissiveMap: textureSignature(material.emissiveMap),
			normalMap: textureSignature(material.normalMap),
			bumpMap: textureSignature(material.bumpMap),
			roughnessMap: textureSignature(material.roughnessMap),
			metalnessMap: textureSignature(material.metalnessMap),
			lightMap: textureSignature(material.lightMap),
			aoMap: textureSignature(material.aoMap),
			displacementMap: textureSignature(material.displacementMap),
			customProgramCacheKey: material.customProgramCacheKey?.()
			});
			materialSignatures.set(material, signature);
			return signature;
		};
		for (const candidate of candidates) {
			const { object, primitive } = candidate;
			const geometry = makeBatchSourceGeometry(object, primitive);
			candidate.geometry = geometry;
			const renderState = JSON.stringify({
				layers: object.layers.mask,
				renderOrder: candidate.renderOrder,
				castShadow: object.castShadow,
				receiveShadow: object.receiveShadow
			});
			if (!geometry.boundingBox) geometry.computeBoundingBox();
			geometry.boundingBox.getCenter(tileCenter).applyMatrix4(object.matrixWorld);
			// Keep batches local so zooming into a small part of a large drawing
			// can cull the other regions without submitting their vertices to GPU.
			const tile = tileSize > 0 ? [tileCenter.x, tileCenter.y, tileCenter.z].map(value => Math.floor(value / tileSize)).join(',') : '0';
			const key = `${tile}|${primitive}|${renderState}|${materialSignature(object.material)}|${Boolean(geometry.index)}|${attributeSignature(geometry)}`;
			if (!groups.has(key)) groups.set(key, []);
			groups.get(key).push(candidate);
		}
		reportProgress('optimization-groups', `${groups.size} groups`);

		const sourceMaterialClones = new WeakMap();
		let completedBatches = 0;
		for (const group of groups.values()) {
			if (group.length < 2) continue;
			// WebViewer merges by primitive and material, yielding between bounded
			// chunks so a large CAD drawing does not monopolize the UI thread.
			const batches = [];
			let chunk = [];
			let vertices = 0;
			for (const candidate of group) {
				const count = candidate.geometry.getAttribute('position').count;
				if (chunk.length && (vertices + count > 100000 || chunk.length >= 10000)) {
					batches.push(chunk);
					chunk = [];
					vertices = 0;
				}
				chunk.push(candidate);
				vertices += count;
			}
			if (chunk.length) batches.push(chunk);

			for (const batchSources of batches) {
				if (batchSources.length < 2) continue;
				const sourceObjects = batchSources.map(candidate => candidate.object);
				const parentInverse = new THREE.Matrix4().copy(layer.matrixWorld).invert();
				const geometries = batchSources.map(candidate => {
					const geometry = candidate.geometry.clone();
					candidate.object.updateWorldMatrix(true, false);
					const relativeMatrix = parentInverse.clone().multiply(candidate.object.matrixWorld);
					candidate.relativeMatrix = relativeMatrix.clone();
					geometry.applyMatrix4(relativeMatrix);
					return geometry;
				});
				let mergedGeometry;
				try {
					mergedGeometry = mergeGeometries(geometries, false);
				} catch (error) {
					console.warn('OpenCloud geometry group could not be merged; leaving its source objects intact.', error);
					continue;
				} finally {
					geometries.forEach(geometry => geometry.dispose());
				}
				if (!mergedGeometry) continue;
				const totalVertices = mergedGeometry.getAttribute('position').count;
				const sourceIds = new Float32Array(totalVertices);
				// These shader attributes contain binary flags. Bytes preserve the
				// exact 0/1 values while reducing allocation and GPU upload by 75%.
				const visibility = new Uint8Array(totalVertices).fill(1);
				const sourceColors = new Float32Array(totalVertices * 3);
				const sources = [];
				let vertexOffset = 0;
				batchSources.forEach((candidate, sourceId) => {
					const source = candidate.object;
					const count = candidate.geometry.getAttribute('position').count;
					sourceIds.fill(sourceId, vertexOffset, vertexOffset + count);
					const sourceMaterial = Array.isArray(source.material) ? source.material[0] : source.material;
					const sourceColor = sourceMaterial?.color || new THREE.Color(0xffffff);
					for (let vertex = vertexOffset; vertex < vertexOffset + count; vertex++) sourceColors.set([sourceColor.r, sourceColor.g, sourceColor.b], vertex * 3);
					sources.push(source);
					source.odaMergedRecord = {
						renderObject: null,
						mergedParent: layer,
						sourceId,
						vertexOffset,
						vertexCount: count,
						primitive: candidate.primitive,
						geometryFactory: () => makeBatchSourceGeometry(source, candidate.primitive),
						lastRelativeMatrix: candidate.relativeMatrix?.clone() || new THREE.Matrix4(),
						bounds: candidate.geometry.boundingBox?.clone().applyMatrix4(candidate.relativeMatrix || new THREE.Matrix4()) || new THREE.Box3(),
						lastGeometry: source.geometry,
						lastPositionVersion: source.geometry?.attributes?.position?.version ?? -1,
						lastNormalVersion: source.geometry?.attributes?.normal?.version ?? -1,
						visible: true,
						setColor: value => setMergedSourceColor(source, value),
						updateTransform: () => updateMergedSourceTransform(source),
						setVisible: value => setMergedSourceVisibility(source, value)
					};
					// Keep the renderable source material available for copy/paste and
					// editing. The source object is hidden after batching, but a cloned
					// entity must be visible when it is added back to the scene.
					source.odaMergedOriginalMaterial = source.material;
					vertexOffset += count;
				});
				mergedGeometry.setAttribute('odaSourceId', new THREE.BufferAttribute(sourceIds, 1));
				mergedGeometry.setAttribute('odaVisibility', new THREE.BufferAttribute(visibility, 1));
				mergedGeometry.setAttribute('odaSelection', new THREE.BufferAttribute(new Uint8Array(totalVertices), 1));
				mergedGeometry.setAttribute('odaTransformWeight', new THREE.BufferAttribute(new Uint8Array(totalVertices), 1));
				mergedGeometry.setAttribute('odaSourceColor', new THREE.BufferAttribute(sourceColors, 3));
				for (const name of ['position', 'normal', 'odaVisibility', 'odaSelection', 'odaTransformWeight', 'odaSourceColor']) {
					mergedGeometry.getAttribute(name)?.setUsage?.(THREE.DynamicDrawUsage);
				}
				const outputMaterial = createVisibilityMaterial(batchSources[0].object.material);
				let merged;
				if (batchSources[0].primitive === 'mesh') merged = new THREE.Mesh(mergedGeometry, outputMaterial);
				else if (batchSources[0].primitive === 'points') merged = new THREE.Points(mergedGeometry, outputMaterial);
				else merged = new THREE.LineSegments(mergedGeometry, outputMaterial);
				merged.name = `OpenCloud ${batchSources[0].primitive} group (${sourceObjects.length} entities)`;
				merged.renderOrder = batchSources[0].renderOrder;
				merged.layers.mask = sourceObjects[0].layers.mask;
				merged.userData.odaMergedRender = true;
				merged.odaMergeSources = sources;
				merged.frustumCulled = true;
				layer.add(merged);
				sources.forEach(source => {
					source.odaMergedRecord.renderObject = merged;
					let invisibleMaterial = sourceMaterialClones.get(source.material);
					if (!invisibleMaterial) {
						invisibleMaterial = source.material.clone();
						invisibleMaterial.colorWrite = false;
						sourceMaterialClones.set(source.material, invisibleMaterial);
					}
					source.material = invisibleMaterial;
					source.visible = false;
					source.updateMatrixWorld = updateDrawingSourceMatrixWorld;
				});
				mergedGeometry.computeBoundingBox();
				mergedGeometry.computeBoundingSphere();
				await yieldDrawingTask();
				completedBatches++;
				if (completedBatches % 25 === 0) reportProgress('optimization-batches', `${completedBatches} batches Â· ${Math.round(performance.now() - optimizeStarted)}ms`);
			}
			group.forEach(candidate => { if (candidate.geometry !== candidate.object.geometry) candidate.geometry.dispose(); });
			await yieldDrawingTask();
		}
		const updateMergedTransforms = (changedObjects, preview) => {
			if (!changedObjects) return;
			const objects = Array.isArray(changedObjects) ? changedObjects : [ changedObjects ];
			layer.updateWorldMatrix(true, false);
			const normalMatrix = new THREE.Matrix3();
			const processed = new Set(), changedBatches = new Set();
			const updateSource = source => {
				const record = source.odaMergedRecord;
				if (!record || record.mergedParent !== layer || !record.renderObject || processed.has(source) || preview?.covers(source)) return;
				processed.add(source);
				source.updateWorldMatrix(true, false);
				const relativeMatrix = new THREE.Matrix4().copy(layer.matrixWorld).invert().multiply(source.matrixWorld);
				const destination = record.renderObject.geometry;
				changedBatches.add(record.renderObject);
				const sourceGeometry = source.geometry;
				const sourcePositionVersion=sourceGeometry?.attributes?.position?.version??-1,sourceNormalVersion=sourceGeometry?.attributes?.normal?.version??-1;
				const unchangedSource=record.lastGeometry===sourceGeometry&&record.lastPositionVersion===sourcePositionVersion&&record.lastNormalVersion===sourceNormalVersion;
				// For a rigid object transform the merged buffer already contains this
				// source in its previous relative transform. Apply only the matrix delta
				// to those vertices; cloning/repacking the source geometry on every Move
				// made start/end latency scale with the source mesh allocation.
				const geometry = unchangedSource ? null : record.geometryFactory();
				const deltaMatrix = unchangedSource
					? relativeMatrix.clone().multiply(record.lastRelativeMatrix.clone().invert())
					: relativeMatrix;
				const position = geometry?.getAttribute('position');
				const targetPosition = destination.getAttribute('position');
				if (targetPosition && ( unchangedSource || position && position.count === record.vertexCount )) {
					const elements = deltaMatrix.elements;
					let minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity;
					for (let vertex = 0; vertex < record.vertexCount; vertex++) {
						const offset = record.vertexOffset + vertex;
						const x = unchangedSource ? targetPosition.getX(offset) : position.getX(vertex), y = unchangedSource ? targetPosition.getY(offset) : position.getY(vertex), z = unchangedSource ? targetPosition.getZ(offset) : position.getZ(vertex);
						const px=elements[0]*x+elements[4]*y+elements[8]*z+elements[12],py=elements[1]*x+elements[5]*y+elements[9]*z+elements[13],pz=elements[2]*x+elements[6]*y+elements[10]*z+elements[14];
						targetPosition.setXYZ(offset,px,py,pz);
						minX=Math.min(minX,px);minY=Math.min(minY,py);minZ=Math.min(minZ,pz);maxX=Math.max(maxX,px);maxY=Math.max(maxY,py);maxZ=Math.max(maxZ,pz);
					}
					if(Number.isFinite(minX)){record.bounds.min.set(minX,minY,minZ);record.bounds.max.set(maxX,maxY,maxZ)}
					targetPosition.addUpdateRange(record.vertexOffset * 3, record.vertexCount * 3);
					targetPosition.needsUpdate = true;
				}
				const targetNormals = destination.getAttribute('normal');
				const normals = unchangedSource ? targetNormals : geometry?.getAttribute('normal');
				const normalTransform = unchangedSource ? deltaMatrix : relativeMatrix;
				const previousElements=record.lastRelativeMatrix?.elements,currentElements=relativeMatrix.elements;
				const linearTransformChanged=!previousElements||[0,1,2,4,5,6,8,9,10].some(index=>Math.abs(previousElements[index]-currentElements[index])>1e-12);
				const sourceGeometryChanged=record.lastGeometry!==sourceGeometry||record.lastPositionVersion!==sourcePositionVersion||record.lastNormalVersion!==sourceNormalVersion;
				if ((linearTransformChanged||sourceGeometryChanged) && normals && targetNormals && ( unchangedSource ? targetNormals.count >= record.vertexOffset + record.vertexCount : normals.count === record.vertexCount )) {
					normalMatrix.getNormalMatrix(normalTransform);
					const elements = normalMatrix.elements;
					for (let vertex = 0; vertex < record.vertexCount; vertex++) {
						const inputOffset = unchangedSource ? record.vertexOffset + vertex : vertex;
						const x = normals.getX(inputOffset), y = normals.getY(inputOffset), z = normals.getZ(inputOffset);
						const nx = elements[0] * x + elements[3] * y + elements[6] * z;
						const ny = elements[1] * x + elements[4] * y + elements[7] * z;
						const nz = elements[2] * x + elements[5] * y + elements[8] * z;
						const length = Math.hypot(nx, ny, nz) || 1;
						targetNormals.setXYZ(record.vertexOffset + vertex, nx / length, ny / length, nz / length);
					}
					targetNormals.addUpdateRange(record.vertexOffset * 3, record.vertexCount * 3);
					targetNormals.needsUpdate = true;
				}
				record.lastRelativeMatrix.copy(relativeMatrix);
				record.lastGeometry=sourceGeometry;record.lastPositionVersion=sourcePositionVersion;record.lastNormalVersion=sourceNormalVersion;
				if (geometry && geometry !== source.geometry) geometry.dispose();
			};
			for (const object of objects) {
				// Batches are children of this import root. Moving the whole root
				// already moves them through its matrix; their local vertices stay
				// unchanged and do not need a full drawing buffer rewrite.
				if (object === layer) continue;
				updateSource(object);
				object.traverse?.(updateSource);
			}
			for (const batch of changedBatches) {
				const bounds=new THREE.Box3().makeEmpty();
				for(const source of batch.odaMergeSources||[])if(source.odaMergedRecord?.bounds)bounds.union(source.odaMergedRecord.bounds);
				if(!bounds.isEmpty()){
					batch.geometry.boundingBox ||= new THREE.Box3();batch.geometry.boundingBox.copy(bounds);
					batch.geometry.boundingSphere ||= new THREE.Sphere();bounds.getBoundingSphere(batch.geometry.boundingSphere);
				}
			}
		};
		// Multi-object edit commands also emit objectChanged for the last object
		// for UI panels. That object has already been transformed above; uploading
		// its merged vertices and recomputing its tile bounds a second time makes
		// finishing Move needlessly synchronous on large selections.
		const bulkChangedObjects = new Set();
		let clearBulkChangedObjectsQueued = false;
		const handleObjectsChanged = changedObjects => {
			const objects = Array.isArray(changedObjects) ? changedObjects : [ changedObjects ];
			updateMergedTransforms(objects);
			for (const object of objects) if (object) bulkChangedObjects.add(object);
			if (!clearBulkChangedObjectsQueued) {
				clearBulkChangedObjectsQueued = true;
				queueMicrotask(() => { bulkChangedObjects.clear(); clearBulkChangedObjectsQueued = false; });
			}
		};
		const handleObjectChanged = object => {
			if (bulkChangedObjects.has(object)) return;
			updateMergedTransforms(object);
		};
		editor.signals.objectsChanged.add(handleObjectsChanged);
		const handlePreview = (objects, preview) => updateMergedTransforms(objects, preview);
		editor.signals.transformsPreviewed?.add(handlePreview);
		// Keep the standard single-object path working for history, edits, and
		// property changes outside TransformControls.
		editor.signals.objectChanged.add(handleObjectChanged);
		layer.userData.disposeCadBatches = () => {
			editor.signals.objectsChanged.remove(handleObjectsChanged);
			editor.signals.transformsPreviewed?.remove(handlePreview);
			editor.signals.objectChanged.remove(handleObjectChanged);
		};
		layer.updateMatrixWorld(true);
	}

	function makeBatchSourceGeometry(object, primitive) {
		const source = primitive === 'line' ? makeLineSegmentsGeometry(object) : object.geometry;
		const result = compactDrawingGeometry(source, THREE);
		if (source !== object.geometry && result !== source) source.dispose();
		return result;
	}

	function makeLineSegmentsGeometry(object) {
		const source = object.geometry;
		const edges = new Uint32Array(getDrawingLineIndices(object));
		const geometry = new THREE.BufferGeometry();
		// Reuse source attributes and encode line connectivity as indices. Expanding
		// millions of line vertices into fresh position/color/uv arrays was the
		// loader's largest avoidable allocation.
		for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute);
		geometry.setIndex(new THREE.BufferAttribute(edges, 1));
		return geometry;
	}

	function createVisibilityMaterial(sourceMaterial) {
		const material = sourceMaterial.clone();
		material.color.set(0xffffff);
		material.odaSelectionOverride = { value: 0 };
		material.odaPreviewMatrix = { value: new THREE.Matrix4() };
		const originalCompile = material.onBeforeCompile;
		const originalCacheKey = material.customProgramCacheKey?.bind(material);
		material.onBeforeCompile = function (shader, renderer) {
			originalCompile?.call(this, shader, renderer);
			shader.uniforms.odaSelectionOverride = material.odaSelectionOverride;
			shader.uniforms.odaPreviewMatrix = material.odaPreviewMatrix;
			shader.vertexShader = shader.vertexShader
				.replace('#include <common>', '#include <common>\nuniform mat4 odaPreviewMatrix;\nattribute float odaTransformWeight;\nattribute float odaVisibility;\nattribute float odaSelection;\nattribute vec3 odaSourceColor;\nvarying float vOdaSelection;\nvarying float vOdaVisibility;\nvarying vec3 vOdaSourceColor;')
				.replace('#include <begin_vertex>', '#include <begin_vertex>\nif (odaTransformWeight > 0.5) transformed = (odaPreviewMatrix * vec4(transformed, 1.0)).xyz;\nvOdaVisibility = odaVisibility;\nvOdaSelection = odaSelection;\nvOdaSourceColor = odaSourceColor;');
			shader.fragmentShader = shader.fragmentShader
				.replace('#include <common>', '#include <common>\nuniform float odaSelectionOverride;\nvarying float vOdaVisibility;\nvarying float vOdaSelection;')
				.replace('#include <common>', '#include <common>\nvarying vec3 vOdaSourceColor;')
				.replace('void main() {', 'void main() {\nif (vOdaVisibility < 0.5) discard;')
				.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vOdaSourceColor;\nif (odaSelectionOverride > 0.5 || vOdaSelection > 0.5) diffuseColor.rgb = vec3(1.0, 0.1946, 0.0);');
		};
		material.customProgramCacheKey = () => `${originalCacheKey?.() || ''}|oda-merged-visibility-color-selection-transform`;
		material.needsUpdate = true;
		return material;
	}

	function setMergedSourceVisibility(object, visible) {
		const record = object?.odaMergedRecord;
		if (!record) return false;
		if (record.visible === Boolean(visible)) return true;
		record.visible = Boolean(visible);
		const attribute = record.renderObject.geometry.getAttribute('odaVisibility');
		attribute.array.fill(record.visible ? 1 : 0, record.vertexOffset, record.vertexOffset + record.vertexCount);
		attribute.addUpdateRange(record.vertexOffset, record.vertexCount);
		attribute.needsUpdate = true;
		return true;
	}

	function setMergedSourceColor(object, value) {
		const record = object?.odaMergedRecord;
		if (!record) return false;
		const color = new THREE.Color(value);
		const attribute = record.renderObject.geometry.getAttribute('odaSourceColor');
		for (let vertex = record.vertexOffset; vertex < record.vertexOffset + record.vertexCount; vertex++) attribute.array.set([color.r, color.g, color.b], vertex * 3);
		attribute.clearUpdateRanges();
		attribute.addUpdateRange(record.vertexOffset * 3, record.vertexCount * 3);
		attribute.needsUpdate = true;
		// A property color replaces the imported vertex RGB. Multiplying a new
		// tint by black glyph vertices would keep the text black.
		const vertexColors = record.renderObject.geometry.getAttribute('color');
		if (vertexColors) {
			for (let vertex = record.vertexOffset; vertex < record.vertexOffset + record.vertexCount; vertex++) vertexColors.setXYZ(vertex, 1, 1, 1);
			vertexColors.addUpdateRange(record.vertexOffset * vertexColors.itemSize, record.vertexCount * vertexColors.itemSize);
			vertexColors.needsUpdate = true;
		}
		return true;
	}

	function updateMergedSourceTransform(object) {
		const record = object?.odaMergedRecord;
		if (!record?.renderObject?.geometry) return false;
		object.updateWorldMatrix(true, false);
		const sourceGeometry = record.geometryFactory();
		const geometry = sourceGeometry.clone();
		if (sourceGeometry !== object.geometry) sourceGeometry.dispose();
		const parentInverse = new THREE.Matrix4().copy(record.mergedParent.matrixWorld).invert();
		geometry.applyMatrix4(parentInverse.multiply(object.matrixWorld));
		const sourcePosition = geometry.getAttribute('position');
		const targetPosition = record.renderObject.geometry.getAttribute('position');
		for (let index = 0; index < record.vertexCount; index++) {
			targetPosition.setXYZ(record.vertexOffset + index, sourcePosition.getX(index), sourcePosition.getY(index), sourcePosition.getZ(index));
		}
		targetPosition.addUpdateRange(record.vertexOffset * 3, record.vertexCount * 3);
		targetPosition.needsUpdate = true;
		geometry.dispose();
		record.renderObject.geometry.computeBoundingBox();
		record.renderObject.geometry.computeBoundingSphere();
		return true;
	}

	function logImportedGltfLineMetadata(layer) {
		const lineObjects = [];
		const rows = [];
		layer.traverse(function (object) {
			if (!object.isLine) return;
			const geometry = object.geometry;
			const material = Array.isArray(object.material) ? object.material[0] : object.material;
			lineObjects.push(object);
			rows.push({
				name: object.name || '(unnamed)',
				type: object.type,
				lineSegments: Boolean(object.isLineSegments),
				lineLoop: Boolean(object.isLineLoop),
				vertices: geometry?.getAttribute('position')?.count || 0,
				indexed: Boolean(geometry?.index),
				geometryType: geometry?.type || '',
				objectUserDataKeys: Object.keys(object.userData || {}).join(', '),
				geometryUserDataKeys: Object.keys(geometry?.userData || {}).join(', '),
				materialName: material?.name || '',
				materialType: material?.type || '',
				materialUserDataKeys: Object.keys(material?.userData || {}).join(', ')
			});
		});
		if (lineObjects.length === 0) return;
		console.groupCollapsed(`[ODA GLTF] source line properties (${lineObjects.length})`);
		console.table(rows);
		console.log('[ODA GLTF] inspect these source objects for extras/userData:', lineObjects);
		console.groupEnd();
	}

	// ODA may encode one continuous curve as glTF LINES. Three.js renders that
	// primitive as independent pairs, which makes circles and arcs appear dashed.
	// Turn only a single connected chain into LINE_STRIP; branched linework is
	// deliberately left untouched.
	function restoreImportedLineStrips(layer) {
		layer.traverse(function (object) {
			if (!object.isLineSegments || object.userData.importedLineStrip || isDrawingTextEntity(object)) return;
			if (object.userData.importedCurveType === 'CIRCLE_BOUNDARY') return;
			if (object.userData.importedCurveType === 'CIRCLE') {
				object.isLineSegments = false;
				object.type = 'Line';
				return;
			}
			const curveType = getImportedCurveType(object);
			const position = object.geometry?.getAttribute('position');
			// Large untyped linework is usually a drawing, not one curve. Avoid
			// expensive topology inference and preserve its original segments.
			if (!curveType && position && position.count > 32) return;
			const points = getConnectedLinePoints(object);
			if (!points || points.length < 3) return;
			const arc = curveType === 'LINE' || curveType === 'POLYLINE'
				? null
				: getImportedArc(points);
			object.geometry = new THREE.BufferGeometry().setFromPoints(arc ? arc.points : points);
			object.isLineSegments = false;
			object.type = 'Line';
			object.userData.importedLineStrip = true;
			object.userData.importedCurveType = arc ? 'ARC' : (curveType || 'LINE');
		});
	}

	// glTF has no native CIRCLE primitive. ODA commonly exports circles as a
	// short LINE_STRIP, with the original entity type stored in node extras
	// (loaded by GLTFLoader into userData). When that metadata is absent, accept
	// only a closed, planar and near-perfect radial polyline as a circle.
	function restoreImportedCircles(layer) {
		layer.traverse(function (object) {
			if (!object.isLine || object.userData.importedCurveType || isDrawingTextEntity(object)) return;
			const position = object.geometry?.getAttribute('position');
			const curveType = getImportedCurveType(object);
			if (curveType === 'LINE' || curveType === 'POLYLINE') return;
			if (checkedCircleBoundaries.has(object) && curveType !== 'CIRCLE') return;
			if (!curveType && (object.geometry.index?.count ?? position?.count ?? 0) > 512) return;
			// A circle can arrive as a branched LINES primitive when the source
			// exporter mixed its perimeter with triangle tessellation edges. The
			// connected-chain path cannot restore those; infer the circular outer
			// ring from the segment endpoints and replace only its perimeter.
			if (!checkedCircleBoundaries.has(object) && position && position.count <= 512 && restoreCircleBoundaryLineSegments(object, THREE)) return;
			const circle = getImportedCircle(object);
			if (!circle) return;

			const points = [];
			for (let index = 0; index <= 64; index++) {
				const angle = circle.startAngle + (index / 64) * Math.PI * 2;
				points.push(circle.center.clone()
					.addScaledVector(circle.axisU, Math.cos(angle) * circle.radius)
					.addScaledVector(circle.axisV, Math.sin(angle) * circle.radius));
			}
			object.geometry = new THREE.BufferGeometry().setFromPoints(points);
			object.userData.importedCurveType = 'CIRCLE';
			object.userData.importedCircleSource = circle.source;
		});
	}

	function restoreImportedArcs(layer) {
		layer.traverse(function (object) {
			if (!object.isLine || object.isLineSegments || object.isLineLoop || object.userData.importedCurveType || isDrawingTextEntity(object)) return;
			if (getImportedCurveType(object) === 'LINE' || getImportedCurveType(object) === 'POLYLINE') return;
			const points = getConnectedLinePoints(object);
			const arc = points && getImportedArc(points);
			if (!arc) return;
			object.geometry = new THREE.BufferGeometry().setFromPoints(arc.points);
			object.userData.importedCurveType = 'ARC';
			object.userData.importedArcSource = 'geometry';
		});
	}

	function getImportedCircle(object) {
		const position = object.geometry?.getAttribute('position');
		if (!position || position.count < 7) return null;

		const points = getConnectedLinePoints(object);
		if (!points || points.length < 7) return null;
		const extent = new THREE.Box3().setFromPoints(points).getSize(new THREE.Vector3()).length();
		const closeTolerance = Math.max(extent * 1e-4, 1e-7);
		const closed = object.isLineLoop || points[0].distanceTo(points[points.length - 1]) <= closeTolerance;
		if (!closed) return null;
		if (points[0].distanceTo(points[points.length - 1]) <= closeTolerance) points.pop();
		if (points.length < 6) return null;

		const declaredCircle = hasCircleMetadata(object);
		const center = points.reduce((sum, point) => sum.add(point), new THREE.Vector3()).multiplyScalar(1 / points.length);
		const firstRadius = points[0].clone().sub(center);
		if (firstRadius.lengthSq() <= 1e-12) return null;

		let normal = new THREE.Vector3();
		for (let index = 1; index < points.length - 1; index++) {
			const candidate = firstRadius.clone().cross(points[index].clone().sub(center));
			if (candidate.lengthSq() > normal.lengthSq()) normal = candidate;
		}
		if (normal.lengthSq() <= 1e-12) return null;
		normal.normalize();

		const radii = points.map(point => point.clone().sub(center));
		const radius = radii.reduce((sum, point) => sum + point.length(), 0) / radii.length;
		if (radius <= 1e-7) return null;
		const isPlanar = radii.every(point => Math.abs(point.dot(normal)) <= radius * 0.02);
		const isCircular = radii.every(point => Math.abs(point.length() - radius) <= radius * 0.035);
		if (!declaredCircle && (!isPlanar || !isCircular)) return null;
		if (!isPlanar) return null;

		const axisU = firstRadius.clone().normalize();
		const axisV = normal.clone().cross(axisU).normalize();
		const angles = radii.map(point => Math.atan2(point.dot(axisV), point.dot(axisU))).sort((a, b) => a - b);
		const expectedGap = (Math.PI * 2) / angles.length;
		const isEvenlyDistributed = angles.every((angle, index) => {
			const next = index === angles.length - 1 ? angles[0] + Math.PI * 2 : angles[index + 1];
			return Math.abs((next - angle) - expectedGap) <= expectedGap * 0.35;
		});
		if (!declaredCircle && !isEvenlyDistributed) return null;

		return {
			center,
			radius,
			axisU,
			axisV,
			startAngle: 0,
			source: declaredCircle ? 'metadata' : 'geometry'
		};
	}

	function getConnectedLinePoints(object) {
		const geometry = object.geometry;
		const cached = connectedLinePointsCache.get(object);
		if (cached?.geometry === geometry) return cached.points ? cached.points.slice() : null;
		const points = getConnectedDrawingLinePoints(object);
		connectedLinePointsCache.set(object, { geometry, points });
		return points ? points.slice() : null;
	}

	function getImportedArc(points) {
		if (points.length < 4) return null;
		const start = points[0];
		const middle = points[Math.floor(points.length / 2)];
		const end = points[points.length - 1];
		const firstEdge = middle.clone().sub(start);
		const lastEdge = end.clone().sub(start);
		const normal = firstEdge.clone().cross(lastEdge);
		if (firstEdge.lengthSq() <= 1e-12 || normal.lengthSq() <= 1e-12) return null;
		normal.normalize();
		const axisU = firstEdge.normalize();
		const axisV = normal.clone().cross(axisU).normalize();
		const middleX = middle.clone().sub(start).dot(axisU);
		const endVector = end.clone().sub(start);
		const endX = endVector.dot(axisU);
		const endY = endVector.dot(axisV);
		if (Math.abs(endY) <= 1e-8) return null;

		const centerX = middleX / 2;
		const centerY = (endX * endX + endY * endY - middleX * endX) / (2 * endY);
		const center = start.clone().addScaledVector(axisU, centerX).addScaledVector(axisV, centerY);
		const radius = center.distanceTo(start);
		if (radius <= 1e-7) return null;
		const radial = points.map(point => point.clone().sub(center));
		if (!radial.every(point => Math.abs(point.dot(normal)) <= radius * 0.02 && Math.abs(point.length() - radius) <= radius * 0.035)) return null;

		const angles = radial.map(point => Math.atan2(point.dot(axisV), point.dot(axisU)));
		for (let index = 1; index < angles.length; index++) {
			let delta = angles[index] - angles[index - 1];
			while (delta > Math.PI) delta -= Math.PI * 2;
			while (delta < -Math.PI) delta += Math.PI * 2;
			if (Math.abs(delta) <= 1e-5) return null;
			angles[index] = angles[index - 1] + delta;
		}
		const sweep = angles[angles.length - 1] - angles[0];
		if (Math.abs(sweep) < 0.05 || Math.abs(sweep) >= Math.PI * 2 * 0.98) return null;
		const direction = Math.sign(sweep);
		for (let index = 1; index < angles.length - 1; index++) {
			if (Math.sign(angles[index + 1] - angles[index]) !== direction) return null;
		}

		const segmentCount = Math.max(8, Math.ceil(Math.abs(sweep) / (Math.PI * 2) * 64));
		const arcPoints = [];
		for (let index = 0; index <= segmentCount; index++) {
			const angle = angles[0] + sweep * (index / segmentCount);
			arcPoints.push(center.clone()
				.addScaledVector(axisU, Math.cos(angle) * radius)
				.addScaledVector(axisV, Math.sin(angle) * radius));
		}
		return { points: arcPoints };
	}

	function hasCircleMetadata(object) {
		return getImportedCurveType(object) === 'CIRCLE';
	}

	function getImportedCurveType(object) {
		if (object.userData?.importedCurveType) return object.userData.importedCurveType;
		// Native polylines already contain their tessellated straight/bulged
		// segments. Fitting their corners to an arc can turn a rectangular CAD
		// frame into a large circle crossing unrelated drawing content.
		const nativeType = { AcDbLine: 'LINE', AcDbPolyline: 'POLYLINE', AcDb2dPolyline: 'POLYLINE', AcDb3dPolyline: 'POLYLINE', AcDbCircle: 'CIRCLE', AcDbArc: 'ARC' }[object.userData?.dwgEntityType];
		if (nativeType) return nativeType;
		if (importedCurveTypeCache.has(object)) return importedCurveTypeCache.get(object);
		const values = [object.name];
		const collect = (value, depth = 0) => {
			if (typeof value === 'string' || typeof value === 'number') values.push(String(value));
			if (!value || typeof value !== 'object' || depth >= 2) return;
			for (const [key, child] of Object.entries(value)) {
				values.push(key);
				collect(child, depth + 1);
			}
		};
		collect(object.userData);
		const metadata = values.join(' ');
		if (/(?:^|[^a-z])(?:circle|acdbcircle)(?:$|[^a-z])/i.test(metadata)) {
			importedCurveTypeCache.set(object, 'CIRCLE');
			return 'CIRCLE';
		}
		if (/(?:^|[^a-z])(?:arc|acdbarc)(?:$|[^a-z])/i.test(metadata)) {
			importedCurveTypeCache.set(object, 'ARC');
			return 'ARC';
		}
		if (/(?:^|[^a-z])(?:line|acdbline|linesegment|polyline|acdbpolyline|acdb2dpolyline|acdb3dpolyline)(?:$|[^a-z])/i.test(metadata)) {
			const type = /polyline/i.test(metadata) ? 'POLYLINE' : 'LINE';
			importedCurveTypeCache.set(object, type);
			return type;
		}
		importedCurveTypeCache.set(object, null);
		return null;
	}

	function removeImportedCameras(layer) {
		const cameras = [];
		layer.traverse(function (object) {
			if (object.isCamera || object.isCameraHelper || /camera|perspective/i.test(object.name || '')) cameras.push(object);
		});
		for (const camera of cameras) {
			if (camera.parent) camera.parent.remove(camera);
		}
	}

}

export { Loader };
