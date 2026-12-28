// Reads the Gab AI credit balance for one OpenAI-compatible account.
// The account's API key is the bearer. Chat stays on chat completions.

import { requestUrl } from 'obsidian';
import { gabCreditsUrl, gabUsageError, GAB_USAGE_KEY, parseGabCredits, type GabCredits } from './gab-credits';
import type { Connection } from './connections';

export async function readGabCredits(connection: Connection): Promise<GabCredits> {
	const key = connection.apiKey.trim();
	if (!key) throw new Error(GAB_USAGE_KEY);
	let response;
	try {
		response = await requestUrl({
			url: gabCreditsUrl(connection.baseUrl),
			method: 'GET',
			throw: false,
			headers: {
				Authorization: `Bearer ${key}`,
				Accept: 'application/json',
			},
		});
	} catch (error) {
		const message = error instanceof Error && error.message ? error.message : 'Could not reach Gab.';
		throw new Error(message, { cause: error });
	}
	if (response.status < 200 || response.status >= 300) {
		throw new Error(gabUsageError(response.status, response.json));
	}
	return parseGabCredits(response.json);
}
