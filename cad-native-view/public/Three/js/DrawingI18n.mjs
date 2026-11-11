// Runtime UI text goes through the app's i18n (set by src/i18n as globalThis.cadNativeTranslate).
// Without it (Node QA harnesses, tests) the English fallback is used with the same placeholders.
export function tr(key, fallback, values = {}) {
	const translate = globalThis.cadNativeTranslate;
	if (typeof translate === 'function') {
		const text = translate(key, { ...values, defaultValue: fallback });
		if (typeof text === 'string' && text && text !== key) return text;
	}
	return String(fallback).replace(/{{\s*(\w+)\s*}}/g, (match, name) => (name in values ? String(values[name]) : match));
}

const SNAP_FALLBACK = {
	endpoint: 'Endpoint', midpoint: 'Midpoint', center: 'Center', geometricCenter: 'Geometric center',
	quadrant: 'Quadrant', division: 'Division', intersection: 'Intersection', perpendicular: 'Perpendicular',
	tangent: 'Tangent', extension: 'Extension', nearest: 'Nearest', node: 'Node', insertion: 'Insertion',
	parallel: 'Parallel', apparentIntersection: 'Apparent intersection'
};

// Localized object-snap mode name (the same snap.* keys the snap settings menu uses).
export function snapName(type) {
	return tr(`snap.${type}`, SNAP_FALLBACK[type] || String(type));
}

// Labels that must follow a language change while they are on screen. Each target
// (textContent, title, placeholder or an attribute) is [key, fallback, values] or a function.
function applyLabels(element) {
	for (const [target, spec] of Object.entries(element.__cadI18n || {})) {
		const text = typeof spec === 'function' ? spec() : tr(spec[0], spec[1], spec[2]);
		if (target === 'textContent') element.textContent = text;
		else if (target === 'title' || target === 'placeholder') element[target] = text;
		else element.setAttribute(target, text);
	}
}
export function bindText(element, spec) {
	element.__cadI18n = { ...(element.__cadI18n || {}), ...spec };
	element.setAttribute('data-cad-i18n', '');
	applyLabels(element);
	return element;
}
export function relabel(root = globalThis.document) {
	for (const element of root?.querySelectorAll?.('[data-cad-i18n]') || []) applyLabels(element);
	for (const callback of [...relabelListeners]) callback();
}

// Components whose labels live outside the DOM (editor props) re-apply them on relabel().
const relabelListeners = new Set();
export function onRelabel(callback) {
	relabelListeners.add(callback);
	return () => relabelListeners.delete(callback);
}
