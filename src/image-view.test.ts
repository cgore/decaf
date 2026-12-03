import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bytesToBase64, imageMime, imageParts, imageRefusal, toolImages, toolText } from './image-view';

test('an image type is recognized and a large file is refused', () => {
	assert.equal(imageMime('JPG'), 'image/jpeg');
	assert.equal(imageMime('svg'), 'image/svg+xml');
	assert.equal(imageMime('md'), null);
	assert.equal(imageRefusal('png', 4), null);
	assert.equal(imageRefusal('png', 0), 'That image is empty.');
	assert.equal(imageRefusal('txt', 4), 'That file is not an image. Pass png, jpg, gif, webp, svg, or bmp.');
	assert.match(imageRefusal('png', 10 * 1024 * 1024 + 1) ?? '', /10 MB/);
});

test('image bytes become a data url and stay out of the tool text', () => {
	assert.equal(bytesToBase64(new Uint8Array([104, 105])), 'aGk=');
	const output = {
		text: 'Image Ada.png, png, 2 B. It is attached for visual analysis.',
		images: [{ path: 'Ada.png', mime: 'image/png', base64: 'aGk=' }],
	};
	assert.equal(toolText(output), output.text);
	assert.equal(toolText('plain'), 'plain');
	const parts = imageParts(toolImages(output));
	assert.deepEqual(parts, [
		{ type: 'text', text: 'Image Ada.png.' },
		{ type: 'image_url', image_url: { url: 'data:image/png;base64,aGk=' } },
	]);
	assert.equal(output.text.includes('aGk='), false);
});
