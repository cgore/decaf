import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	describeScene,
	drawingTarget,
	exportFormat,
	exportScale,
	exportTarget,
	formatDrawingList,
	parseScene,
	pngBytes,
	summarizeDrawing,
	svgMarkup,
	EXPORT_SAVE_ERROR,
	SCENE_LIMIT,
} from './excalidraw';
import { activeTools, isExcalidrawTool, toolReminder, toolStatus, DECAF_TOOLS } from './tools';

function sceneError(value: unknown): string {
	const scene = parseScene(value);
	return 'error' in scene ? scene.error : '';
}

function pathError(value: { path: string } | { error: string }): string {
	return 'error' in value ? value.error : '';
}

function failure(value: unknown): string {
	if (!value || typeof value !== 'object' || !('error' in value)) return '';
	const error = (value as { error?: unknown }).error;
	return typeof error === 'string' ? error : '';
}

test('a scene places omitted coordinates under the previous element', () => {
	const scene = parseScene([
		{ type: 'text', text: 'Hello' },
		{ type: 'rect' },
		{ type: 'arrow' },
	]);
	if ('error' in scene) throw new Error(scene.error);
	assert.deepEqual(scene.elements.map((element) => [element.type, element.x, element.y]), [
		['text', 0, 0],
		['rect', 0, 80],
		['arrow', 0, 240],
	]);
	assert.deepEqual(scene.elements[1], {
		type: 'rect',
		text: '',
		x: 0,
		y: 80,
		width: 240,
		height: 120,
		box: false,
		points: [],
	});
	assert.deepEqual(scene.elements[2]?.points, [[0, 240], [240, 240]]);
	assert.match(describeScene(scene.elements), /1\. text "Hello" at 0, 0/);
	assert.match(describeScene(scene.elements), /rectangle 240 by 120 at 0, 80/);
	assert.match(describeScene(scene.elements), /arrow from 0, 240 to 240, 240/);
});

test('explicit coordinates and a boxed label stay where they were set', () => {
	const scene = parseScene([
		{ type: 'text', text: '  Label  ', x: 10, y: 20, box: true, width: 180 },
		{ type: 'ellipse', x: 4, y: 6, width: 30, height: 40 },
		{ type: 'diamond' },
		{ type: 'line', points: [[1, 2], [3, 9]] },
		{ type: 'rectangle', x: 0, y: 0 },
	]);
	if ('error' in scene) throw new Error(scene.error);
	assert.equal(scene.elements[0]?.text, 'Label');
	assert.equal(scene.elements[0]?.box, true);
	assert.equal(scene.elements[0]?.width, 180);
	assert.equal(scene.elements[0]?.x, 10);
	assert.equal(scene.elements[0]?.y, 20);
	assert.equal(scene.elements[1]?.type, 'ellipse');
	assert.equal(scene.elements[1]?.width, 30);
	assert.equal(scene.elements[1]?.height, 40);
	assert.equal(scene.elements[2]?.type, 'diamond');
	assert.deepEqual(scene.elements[3]?.points, [[1, 2], [3, 9]]);
	assert.equal(scene.elements[4]?.type, 'rect');
	assert.equal(scene.elements[4]?.y, 0);
	assert.equal(describeScene([]), '');
});

test('a scene refuses a bad element', () => {
	assert.deepEqual(parseScene(undefined), { elements: [] });
	assert.equal('error' in parseScene('nope'), true);
	assert.match(sceneError(Array.from({ length: SCENE_LIMIT + 1 }, () => ({ type: 'rect' }))), /at most 40/);
	assert.match(sceneError([{ type: 'freedraw' }]), /Element 1 type/);
	assert.match(sceneError([{ type: 'text', text: 'Hi', x: Number.NaN }]), /finite x/);
	assert.match(sceneError([{ type: 'text' }]), /needs text/);
	assert.match(sceneError([{ type: 'text', text: 'x'.repeat(2001) }]), /too long/);
	assert.match(sceneError([{ type: 'line', points: [[0, 0]] }]), /at least two points/);
	assert.match(sceneError([{ type: 'arrow', points: [[0, 'a'], [1, 1]] }]), /finite number/);
	assert.match(sceneError([{ type: 'rect', width: 0 }]), /width greater than 0/);
	assert.match(sceneError([null]), /not an object/);
	assert.equal('error' in parseScene([{ type: 'text', text: 'Hi', box: 'box' }]), true);
});

test('a drawing path keeps the folder and the excalidraw name', () => {
	assert.deepEqual(drawingTarget('Notes/Foo.excalidraw.md', '.obsidian'), { path: 'Notes/Foo.excalidraw.md' });
	assert.deepEqual(drawingTarget('[[Notes/Foo.excalidraw]]', '.obsidian'), { path: 'Notes/Foo.excalidraw.md' });
	assert.deepEqual(drawingTarget('Foo.md', '.obsidian'), { path: 'Foo.excalidraw.md' });
	assert.match(pathError(drawingTarget('../Foo', '.obsidian')), /outside the vault/);
	assert.match(pathError(drawingTarget('C:/Vault/Foo', '.obsidian')), /inside the vault/);
	assert.match(pathError(drawingTarget('.obsidian/Foo', '.obsidian')), /configuration folder/);
	assert.match(pathError(drawingTarget('.hidden', '.obsidian')), /visible path/);
	assert.match(pathError(drawingTarget('', '.obsidian')), /Name a drawing/);
});

test('an export path has to match the format', () => {
	assert.deepEqual(exportTarget('Images/Foo.png', 'png', '.obsidian'), { path: 'Images/Foo.png' });
	assert.match(pathError(exportTarget('Images/Foo.png', 'svg', '.obsidian')), /must end in \.svg/);
	assert.match(pathError(exportTarget('Images/Foo', 'png', '.obsidian')), /must end in \.png/);
	assert.equal(exportFormat(' PNG '), 'png');
	assert.equal(exportFormat('svg'), 'svg');
	assert.match(failure(exportFormat('pdf')), /png or svg/);
	assert.equal(exportScale(undefined), 1);
	assert.equal(exportScale(2), 2);
	assert.match(failure(exportScale(0)), /greater than 0/);
	assert.match(failure(exportScale(5)), /at most 4/);
});

test('a drawing summary skips deleted elements and caps the lists', () => {
	const summary = summarizeDrawing([
		{ type: 'text', rawText: 'Hello', isDeleted: false },
		{ type: 'text', text: 'Gone', isDeleted: true },
		{ type: 'rectangle' },
		{ type: 'frame', name: 'Intro' },
		null,
	]);
	assert.match(summary, /^3 elements: 1 text, 1 rectangle, 1 frame/);
	assert.match(summary, /Text:\n- Hello/);
	assert.match(summary, /Frames:\n- Intro/);
	assert.equal(summary.includes('Gone'), false);
	assert.equal(summarizeDrawing([{ type: 'text', text: 'x', isDeleted: true }]), '0 elements.');
	const many = summarizeDrawing(Array.from({ length: 41 }, (_, index) => ({ type: 'text', text: `t${index}` })));
	assert.match(many, /41 elements: 41 text/);
	assert.match(many, /1 more text element is not listed/);
	const frames = summarizeDrawing([
		{ type: 'frame', name: 'A' },
		{ type: 'frame', name: 'B' },
	]);
	assert.match(frames, /Frames:\n- A\n- B/);
});

test('a drawing list caps the paths', () => {
	assert.equal(formatDrawingList([], ''), 'No Excalidraw drawings.');
	assert.equal(formatDrawingList([], 'Notes'), 'No Excalidraw drawings in Notes.');
	const paths = Array.from({ length: 41 }, (_, index) => `D${index}.excalidraw.md`);
	const list = formatDrawingList(paths, '');
	assert.match(list, /^- D0\.excalidraw\.md/m);
	assert.equal(list.includes('D40.excalidraw.md'), false);
	assert.match(list, /1 more drawing is not listed/);
});

test('export bytes accept a png or an svg', () => {
	const bytes = pngBytes('data:image/png;base64,YQ==');
	assert.ok(bytes instanceof Uint8Array);
	assert.equal(bytes[0], 'a'.charCodeAt(0));
	assert.deepEqual(pngBytes(Uint8Array.from([1, 2])), Uint8Array.from([1, 2]));
	const bad = pngBytes('nope');
	assert.equal('error' in bad ? bad.error : '', EXPORT_SAVE_ERROR);
	const svg = svgMarkup({ outerHTML: '<svg><g></g></svg>' });
	assert.equal(svg, '<svg><g></g></svg>');
	assert.match(failure(svgMarkup('<div></div>')), /cannot save/);
	assert.match(failure(svgMarkup({})), /cannot save/);
});

test('excalidraw tools are offered only while the plugin is enabled', () => {
	const off = activeTools(false);
	const on = activeTools(true);
	assert.equal(off.length, DECAF_TOOLS.length);
	assert.equal(off.some((tool) => tool.function.name === 'excalidraw_list'), false);
	for (const name of ['excalidraw_list', 'excalidraw_read', 'excalidraw_create', 'excalidraw_add', 'excalidraw_export']) {
		assert.equal(on.some((tool) => tool.function.name === name), true);
		assert.equal(isExcalidrawTool(name), true);
	}
	assert.equal(isExcalidrawTool('read_note'), false);
	assert.equal(toolReminder().includes('excalidraw_list'), false);
	assert.equal(toolReminder(on).includes('excalidraw_add'), true);
	assert.match(toolStatus('excalidraw_read', '{"path":"Notes/A.excalidraw.md"}'), /Reading drawing Notes\/A\.excalidraw\.md/);
	assert.match(toolStatus('excalidraw_list', '{}'), /Listing drawings/);
	assert.match(toolStatus('excalidraw_create', '{"path":"A"}'), /Preparing drawing A/);
	assert.match(toolStatus('excalidraw_export', '{"path":"A.excalidraw.md"}'), /Preparing to export A\.excalidraw\.md/);
});
