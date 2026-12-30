// Reads LM Link machine names from the lms program on this computer.
// A remote LM Studio URL is left alone, because that lms describes this computer.

import { execFile } from 'child_process';
import { existsSync } from 'fs';
import { homedir } from 'os';
import path from 'path';
import {
	attachLmLinkMachines,
	collapseListedModels,
	isLoopbackLmStudioUrl,
	parseLmLinkLoaded,
	parseLmLinkModels,
	parseLmLinkStatus,
	parseLmsJson,
	type LmLinkStatus,
} from './lmstudio-link';
import type { ListedModel } from './model-list';

const LMS_TIMEOUT_MS = 15_000;

export async function withLmLinkMachines(baseUrl: string, models: readonly ListedModel[]): Promise<ListedModel[]> {
	if (!isLoopbackLmStudioUrl(baseUrl)) return collapseListedModels(models);
	const snapshot = await readLmLinkSnapshot();
	if (!snapshot) return collapseListedModels(models);
	const attached = attachLmLinkMachines(models, snapshot.models, snapshot.status, snapshot.loaded);
	if (!attached.some((model) => model.machine)) return collapseListedModels(models);
	return attached;
}

export async function preferLmStudioDevice(baseUrl: string, deviceId: string | null): Promise<void> {
	if (!isLoopbackLmStudioUrl(baseUrl)) return;
	const statusText = await runLms(['link', 'status', '--json']);
	const status = parseLmLinkStatus(parseLmsJson(statusText));
	const identifier = deviceId ?? status?.localId ?? null;
	if (!identifier) throw new Error('LM Studio did not name that machine.');
	await runLms(['link', 'set-preferred-device', identifier]);
}

async function readLmLinkSnapshot(): Promise<{ models: ReturnType<typeof parseLmLinkModels>; status: LmLinkStatus; loaded: ReturnType<typeof parseLmLinkLoaded> | null } | null> {
	try {
		const [listedText, statusText] = await Promise.all([
			runLms(['ls', '--json']),
			runLms(['link', 'status', '--json']),
		]);
		const status = parseLmLinkStatus(parseLmsJson(statusText));
		const models = parseLmLinkModels(parseLmsJson(listedText));
		if (!status || models.length === 0) return null;
		let loaded: ReturnType<typeof parseLmLinkLoaded> | null = null;
		try {
			loaded = parseLmLinkLoaded(parseLmsJson(await runLms(['ps', '--json'])));
		} catch {
			loaded = null;
		}
		return { models, status, loaded };
	} catch {
		return null;
	}
}

function runLms(args: readonly string[]): Promise<string> {
	const program = lmsProgram();
	return new Promise((resolve, reject) => {
		execFile(program, [...args], {
			windowsHide: true,
			timeout: LMS_TIMEOUT_MS,
			maxBuffer: 4_000_000,
			encoding: 'utf8',
			shell: false,
			env: process.env,
		}, (error, stdout, stderr) => {
			const out = typeof stdout === 'string' ? stdout : '';
			if (error) {
				const detail = typeof stderr === 'string' && stderr.trim() ? stderr.trim() : error.message;
				reject(new Error(detail || 'lms did not answer.'));
				return;
			}
			const err = typeof stderr === 'string' ? stderr : '';
			resolve(err ? `${out}\n${err}` : out);
		});
	});
}

function lmsProgram(): string {
	const names = process.platform === 'win32' ? ['lms.exe', 'lms.cmd', 'lms'] : ['lms'];
	const folder = path.join(homedir(), '.lmstudio', 'bin');
	for (const name of names) {
		const candidate = path.join(folder, name);
		if (existsSync(candidate)) return candidate;
	}
	return process.platform === 'win32' ? 'lms.exe' : 'lms';
}
