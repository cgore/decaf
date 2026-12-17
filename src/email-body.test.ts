import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderEmailBody } from './email-body';

test('markdown in an email becomes html and plain text', () => {
	const rendered = renderEmailBody([
		'# Hello',
		'',
		'A **bold** and *italic* and ***both*** and ~~gone~~ word.',
		'',
		'See [Ada](https://example.com/ada) and [[Notes/Hello|Hi]].',
		'',
		'- One',
		'- Two',
		'',
		'> Quoted',
		'',
		'`code` and <b>raw</b>',
		'',
		'```',
		'keep <this>',
		'```',
		'',
		'![[Photos/porch.png|Porch|300]]',
		'',
		'![[Notes/brief.pdf]]',
		'',
		'![remote](https://example.com/a.png)',
	].join('\n'));
	assert.match(rendered.html, /<h1>Hello<\/h1>/);
	assert.match(rendered.html, /<strong>bold<\/strong>/);
	assert.match(rendered.html, /<em>italic<\/em>/);
	assert.match(rendered.html, /<strong><em>both<\/em><\/strong>/);
	assert.match(rendered.html, /<s>gone<\/s>/);
	assert.match(rendered.html, /<a href="https:\/\/example.com\/ada">Ada<\/a>/);
	assert.match(rendered.text, /Ada \(https:\/\/example.com\/ada\)/);
	assert.match(rendered.html, /Hi/);
	assert.equal(rendered.html.includes('[['), false);
	assert.match(rendered.html, /<ul><li>One<\/li><li>Two<\/li><\/ul>/);
	assert.match(rendered.html, /<blockquote>/);
	assert.match(rendered.html, /<code>code<\/code>/);
	assert.match(rendered.html, /&lt;b&gt;raw&lt;\/b&gt;/);
	assert.match(rendered.html, /<pre><code>keep &lt;this&gt;<\/code><\/pre>/);
	assert.match(rendered.html, /src="cid:img1@decaf"/);
	assert.match(rendered.html, /alt="Porch"/);
	assert.match(rendered.html, /width="300"/);
	assert.match(rendered.text, /\[image: porch.png\]/);
	assert.equal(rendered.images.length, 1);
	assert.equal(rendered.images[0]?.target, 'Photos/porch.png');
	assert.deepEqual(rendered.embeds, [{ target: 'Notes/brief.pdf', filename: 'brief.pdf' }]);
	assert.match(rendered.html, /src="https:\/\/example.com\/a.png"/);
	assert.equal(rendered.images.length, 1);
});
