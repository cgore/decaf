// Reads included plan usage for one xAI account. The sign-in is refreshed
// first. An API key cannot read this figure.

import { requestUrl } from 'obsidian';
import { parseAccountUsage, usageRequestError, XAI_USAGE_SETTINGS_URL, XAI_USAGE_SIGN_IN, XAI_USAGE_URL, type AccountUsage } from './account-usage';
import type { Connection } from './connections';
import { XAI_CLIENT_VERSION } from './oauth';
import { resolveBearer } from './xai-auth';

export async function readAccountUsage(connection: Connection, save: () => Promise<void>): Promise<AccountUsage> {
	if (connection.provider !== 'xai') throw new Error('Usage is available for an xAI account.');
	const bearer = await resolveBearer(connection, save);
	if (bearer.via !== 'oauth') throw new Error(XAI_USAGE_SIGN_IN);
	const billing = await usageGet(XAI_USAGE_URL, bearer.token);
	const settings = await usageGet(XAI_USAGE_SETTINGS_URL, bearer.token, true);
	return parseAccountUsage(billing, settings);
}

async function usageGet(url: string, token: string, optional = false): Promise<unknown> {
	let response;
	try {
		response = await requestUrl({
			url,
			method: 'GET',
			throw: false,
			headers: {
				Authorization: `Bearer ${token}`,
				Accept: 'application/json',
				'X-XAI-Token-Auth': 'xai-grok-cli',
				'x-grok-client-version': XAI_CLIENT_VERSION,
			},
		});
	} catch (error) {
		if (optional) return null;
		const message = error instanceof Error && error.message ? error.message : 'Could not reach xAI.';
		throw new Error(message, { cause: error });
	}
	if (response.status < 200 || response.status >= 300) {
		if (optional) return null;
		throw new Error(usageRequestError(response.status, response.json));
	}
	return response.json;
}
