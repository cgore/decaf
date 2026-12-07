import type { App } from 'obsidian';

interface SettingTab {
	setQuery?: (query: string) => void;
}

interface SettingHost {
	open?: () => void | Promise<void>;
	openTabById?: (id: string) => SettingTab | null | undefined;
}

export function openDecafSettings(app: App, pluginId: string): void {
	openSettingTab(app, pluginId);
}

export function openDecafHotkeys(app: App, pluginId: string): void {
	openSettingTab(app, 'hotkeys', pluginId);
}

function openSettingTab(app: App, tabId: string, query?: string): void {
	const setting = (app as { setting?: SettingHost }).setting;
	if (!setting?.open || !setting.openTabById) return;
	const openTab = setting.openTabById;
	const show = () => {
		const tab = openTab.call(setting, tabId);
		if (query && tab && typeof tab.setQuery === 'function') tab.setQuery(query);
	};
	const opened = setting.open();
	if (opened && typeof opened.then === 'function') {
		void opened.then(show);
		return;
	}
	show();
}
