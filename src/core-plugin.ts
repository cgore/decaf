// Reads a core plugin that is already enabled. This does not start one.

import type { App } from 'obsidian';

export interface CorePlugin {
	enabled: boolean;
	instance: unknown;
}

export function corePlugin(app: App, id: string): CorePlugin {
	const host = app as App & {
		internalPlugins?: { plugins?: Record<string, { enabled?: boolean; instance?: unknown }> };
	};
	const record = host.internalPlugins?.plugins?.[id];
	return { enabled: record?.enabled === true, instance: record?.instance };
}
