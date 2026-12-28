import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeBase64, defaultImagePath, imageErrorMessage, imageGenerationRequest, imageSavePath, parseImageGeneration, sniffImage, XAI_IMAGE_MODEL } from './image-gen';

test('an xAI account asks grok-imagine-image-2.0 and another account does not', () => {
	const ready = imageGenerationRequest({ baseUrl: 'https://api.x.ai/v1/', apiKey: 'secret', provider: 'xai', auth: 'key' }, '  a red square  ');
	assert.deepEqual(ready, {
		url: 'https://api.x.ai/v1/images/generations',
		model: XAI_IMAGE_MODEL,
		body: { model: XAI_IMAGE_MODEL, prompt: 'a red square', n: 1, response_format: 'b64_json' },
	});
	assert.equal('error' in imageGenerationRequest({ baseUrl: 'http://localhost:1234/v1', apiKey: '', provider: 'compatible', auth: 'none' }, 'a cat'), true);
	assert.equal('error' in imageGenerationRequest({ baseUrl: 'http://localhost:1234/v1', apiKey: '', provider: 'lmstudio', auth: 'none' }, 'a cat'), true);
	assert.equal('error' in imageGenerationRequest({ baseUrl: 'https://api.x.ai/v1', apiKey: 'secret', provider: 'xai', auth: 'key' }, '   '), true);
});

test('a generation response becomes bytes, and the save path stays in the vault', () => {
	assert.deepEqual(parseImageGeneration({ data: [{ b64_json: 'aGk=' }] }), { base64: 'aGk=' });
	assert.deepEqual(parseImageGeneration({ data: [{ url: 'https://example.com/a.jpg' }] }), { url: 'https://example.com/a.jpg' });
	assert.equal('error' in parseImageGeneration({ error: { message: 'nope' } }), true);
	assert.match(imageErrorMessage(404, null), /does not generate/);
	assert.deepEqual(decodeBase64('aGk='), new Uint8Array([104, 105]));
	assert.equal(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0x00]))?.extension, 'jpg');
	assert.equal(sniffImage(new Uint8Array([1, 2, 3])), null);
	assert.deepEqual(imageSavePath('Pictures/Ada', 'png', '.obsidian'), { path: 'Pictures/Ada.png' });
	assert.deepEqual(imageSavePath('Pictures/Ada.png', 'jpg', '.obsidian'), { path: 'Pictures/Ada.jpg' });
	assert.equal('error' in imageSavePath('../Ada.png', 'png', '.obsidian'), true);
	assert.equal('error' in imageSavePath('vault-config/Ada.png', 'png', 'vault-config'), true);
	assert.equal(defaultImagePath('2026-12-03 155200', 'jpeg'), 'Decaf/Decaf Image 2026-12-03 155200.jpg');
});
