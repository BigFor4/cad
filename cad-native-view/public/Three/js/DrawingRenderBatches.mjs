import * as THREE from '../build/three.module.js'
import { mergeGeometries } from '../examples/jsm/utils/BufferGeometryUtils.js'
import { updateDrawingSourceMatrixWorld, freezeDrawingBatchedGroups } from './DrawingSourceTransforms.mjs'
import { compactDrawingGeometry } from './DrawingCompactGeometry.mjs'
import { getDrawingLineIndices } from './DrawingLineGeometry.mjs'
import { drawingBatchRenderOrder } from './DrawingRenderOrder.mjs'
import { yieldDrawingTask } from './DrawingYield.mjs'

// Ported from the dwg viewer: merge static CAD entities into tile-local GPU
// batches. Sources stay in the scene (hidden) for picking, snaps, edits and
// export; their odaMergedRecord drives per-entity visibility, colour and moves.
	export async function optimizeDrawingScene(editor, layer, reportProgress = () => {}, { canBatch = () => true, renderOrder = drawingBatchRenderOrder, bind = true } = {}) {
		const optimizeStarted = performance.now();
		layer.updateMatrixWorld(true);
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
			if (!canBatch(object)) return;
			candidates.push({
				object,
				primitive,
				// Keep linework visible, but render it behind the text fills.
				renderOrder: renderOrder(object, primitive)
			});
		});
		reportProgress('optimization-candidates', `${candidates.length} sources · ${Math.round(performance.now() - optimizeStarted)}ms`);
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
					console.warn('CAD geometry group could not be merged; leaving its source objects intact.', error);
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
				merged.name = `CAD ${batchSources[0].primitive} group (${sourceObjects.length} entities)`;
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
				if (completedBatches % 25 === 0) reportProgress('optimization-batches', `${completedBatches} batches · ${Math.round(performance.now() - optimizeStarted)}ms`);
			}
			group.forEach(candidate => { if (candidate.geometry !== candidate.object.geometry) candidate.geometry.dispose(); });
			await yieldDrawingTask();
		}
		layer.userData.preparedRenderBatches = true;
		// Read-only display tiles are unloaded often: no edit listeners to leak.
		if (editor && bind) bindDrawingRenderBatches(editor, layer);
		else freezeDrawingBatchedGroups(layer);
	}

export function bindDrawingRenderBatches(editor, layer) {
		freezeDrawingBatchedGroups(layer);
		editor.drawingBatchedLayers ||= new Map();
		editor.drawingBatchedLayers.set(layer,layer.children.filter(object=>object.odaBatchedOnly));
		const updateMergedTransforms = (changedObjects, preview) => {
			if (!changedObjects) return;
			const objects = Array.isArray(changedObjects) ? changedObjects : [ changedObjects ];
			layer.updateWorldMatrix(true, false);
			const normalMatrix = new THREE.Matrix3();
			const processed = new Set(), changedBatches = new Set();
			const updateSource = source => {
				const record = source.odaMergedRecord;
				if (!record || !record.renderObject || processed.has(source) || preview?.covers(source)) return;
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
		const handleObjectChanged = (object,command) => {
			if (bulkChangedObjects.has(object) || command?.affectsGeometry===false) return;
			updateMergedTransforms(object);
		};
		editor.signals.objectsChanged.add(handleObjectsChanged);
		editor.signals.transformsPreviewed?.add((objects, preview) => updateMergedTransforms(objects, preview));
		// Keep the standard single-object path working for history, edits, and
		// property changes outside TransformControls.
		editor.signals.objectChanged.add(handleObjectChanged);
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


// Rebind editable sources to buffers already merged by the server worker.
// No geometry clone, triangulation or vertex merging is needed on this path.
export function restoreDrawingRenderBatches (layer, nodes, descriptors) {
  const batchObjects = new Set()
  for (let index = 0; index < descriptors.length; index++) {
    const data = descriptors[index]
    if (!data) continue
    const source = nodes[index], renderObject = nodes[data.renderObject]
    const position = renderObject?.geometry?.getAttribute('position')
    if (!source?.geometry || !renderObject?.userData.odaMergedRender || !position || !Number.isInteger(data.vertexOffset) || !Number.isInteger(data.vertexCount) || data.vertexOffset < 0 || data.vertexCount < 0 || data.vertexOffset + data.vertexCount > position.count || !['line', 'mesh', 'points'].includes(data.primitive)) throw new Error('Invalid prepared render batch.')
    if (!batchObjects.has(renderObject)) {
      batchObjects.add(renderObject)
      renderObject.material = createVisibilityMaterial(renderObject.material)
      renderObject.odaMergeSources = []
      renderObject.geometry.computeBoundingBox()
      renderObject.geometry.computeBoundingSphere()
    }
    renderObject.odaMergeSources.push(source)
    source.odaMergedOriginalMaterial = source.material
    source.visible = false
    source.updateMatrixWorld = updateDrawingSourceMatrixWorld
    source.odaMergedRecord = {
      renderObject, mergedParent: layer, sourceId: data.sourceId,
      vertexOffset: data.vertexOffset, vertexCount: data.vertexCount, primitive: data.primitive,
      geometryFactory: () => makeBatchSourceGeometry(source, data.primitive),
      lastRelativeMatrix: new THREE.Matrix4().fromArray(data.relativeMatrix),
      bounds: new THREE.Box3(new THREE.Vector3().fromArray(data.bounds[0]), new THREE.Vector3().fromArray(data.bounds[1])),
      lastGeometry: source.geometry,
      lastPositionVersion: source.geometry.attributes.position?.version ?? -1,
      lastNormalVersion: source.geometry.attributes.normal?.version ?? -1,
      visible: data.visible,
      setColor: value => setMergedSourceColor(source, value),
      updateTransform: () => updateMergedSourceTransform(source),
      setVisible: value => setMergedSourceVisibility(source, value)
    }
  }
  if (batchObjects.size) layer.userData.preparedRenderBatches = true
}
