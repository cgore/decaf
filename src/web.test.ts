import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatSearchResults, isPrivateAddress, pageText, parseDuckDuckGo, publicUrl, refusePrivateHost, searchUrl, WEB_FETCH_LIMIT } from './web';

const sample = JSON.stringify({
	Heading: 'Ada',
	AbstractText: 'A language.',
	AbstractURL: 'https://example.com/ada',
	RelatedTopics: [
		{ Topics: [{ Text: 'Ada Lovelace - person', FirstURL: 'https://example.com/lovelace' }] },
		{ Text: 'Ada - language', FirstURL: 'https://example.com/ada' },
	],
	Results: [{ Text: 'Other', FirstURL: 'https://example.com/other' }],
});

test('a search keeps the abstract, nested topics, and the first unique urls', () => {
	const hits = parseDuckDuckGo(sample);
	assert.deepEqual(hits.map((hit) => hit.url), ['https://example.com/ada', 'https://example.com/lovelace', 'https://example.com/other']);
	assert.equal(hits[0]?.title, 'Ada');
	assert.equal(hits[1]?.title, 'Ada Lovelace');
	assert.match(formatSearchResults(hits), /^1\. Ada\nhttps:\/\/example\.com\/ada\nA language\./);
	assert.equal(formatSearchResults([]), 'No results');
	assert.match(searchUrl('ada lang'), /q=ada%20lang$/);
});

test('a broken search body fails', () => {
	assert.throws(() => parseDuckDuckGo('{'), /web search failed/);
});

test('a page becomes text and a long page is cut', () => {
	const page = '<html><script>secret()</script><style>x{}</style><h1>Title</h1><p>Hello&nbsp;&amp; welcome</p></html>';
	assert.equal(pageText(page), 'Title\n\nHello & welcome');
	assert.equal(pageText('<p><a href="https://example.com/a.pdf">Worksheet</a></p>'), 'Worksheet (https://example.com/a.pdf)');
	assert.equal(pageText('<p><a href="/file.jsp?id=114613">Worksheet</a></p>', 'https://www.courts.mo.gov/page.jsp?id=638'), 'Worksheet (https://www.courts.mo.gov/file.jsp?id=114613)');
	assert.equal(pageText('<p><a href="javascript:void(0)">Stay</a></p>', 'https://www.courts.mo.gov/page.jsp?id=638'), 'Stay (javascript:void(0))');
	assert.equal(pageText('<html><body> </body></html>'), 'Empty page');
	assert.equal(pageText('plain'), 'plain');
	const long = 'a'.repeat(WEB_FETCH_LIMIT + 1);
	assert.equal(pageText(long), `${'a'.repeat(WEB_FETCH_LIMIT)}\n[truncated]`);
});

test('a fetch accepts a public http address and refuses a private one', async () => {
	const ok = publicUrl('https://example.com/a');
	assert.equal(ok.ok && ok.hostname, 'example.com');
	assert.equal(urlError(''), 'url is empty');
	assert.equal(urlError('file:///C:/note.md'), 'url must be http or https');
	assert.equal(urlError('http://127.0.0.1/'), 'That address is not a public page.');
	assert.equal(urlError('http://[::1]/'), 'That address is not a public page.');
	assert.equal(urlError('http://169.254.169.254/'), 'That address is not a public page.');
	assert.equal(urlError('http://10.1.2.3/'), 'That address is not a public page.');
	assert.equal(urlError('http://localhost/a'), 'That address is not a public page.');
	assert.equal(isPrivateAddress('8.8.8.8'), false);
	assert.equal(await refusePrivateHost('example.com', async () => ['10.0.0.1']), 'That address is not a public page.');
	assert.equal(await refusePrivateHost('example.com', async () => ['8.8.8.8']), null);
	assert.equal(await refusePrivateHost('missing.test', async () => { throw new Error('fail'); }), 'The address could not be resolved.');
});

function urlError(value: string): string {
	const parsed = publicUrl(value);
	return parsed.ok ? '' : parsed.error;
}
