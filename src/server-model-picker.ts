import {
	filterListedModels,
	listedModelColumns,
	modelCapsLabel,
	modelContextLabel,
	modelSizeLabel,
	modelStateLabel,
	type ListedModel,
} from './model-list';

export interface ServerModelActions {
	busyId?: string;
	onLoad?: (model: ListedModel) => void;
	onUnload?: (model: ListedModel) => void;
}

export function renderServerModelList(
	parent: HTMLElement,
	models: readonly ListedModel[],
	selectedId: string,
	query: string,
	onQuery: (query: string) => void,
	onPick: (model: ListedModel) => void,
	actions?: ServerModelActions,
): HTMLInputElement {
	const search = parent.createEl('input', {
		cls: 'decaf-model-search',
		attr: { type: 'search', placeholder: 'Search models', 'aria-label': 'Search models' },
	});
	search.value = query;
	const wrap = parent.createDiv({ cls: 'decaf-model-table-wrap' });
	const paint = () => {
		wrap.empty();
		const shown = filterListedModels(models, search.value);
		if (shown.length === 0) {
			wrap.createDiv({ cls: 'decaf-picker-desc', text: 'No models match.' });
			return;
		}
		drawTable(wrap, models, shown, selectedId, onPick, actions);
	};
	search.addEventListener('input', () => {
		onQuery(search.value);
		paint();
	});
	paint();
	return search;
}

function drawTable(
	parent: HTMLElement,
	all: readonly ListedModel[],
	shown: readonly ListedModel[],
	selectedId: string,
	onPick: (model: ListedModel) => void,
	actions?: ServerModelActions,
): void {
	const columns = listedModelColumns(all);
	const table = parent.createEl('table', { cls: 'decaf-model-table' });
	const head = table.createEl('thead').createEl('tr');
	head.createEl('th', { text: 'Model' });
	if (columns.state) head.createEl('th', { text: 'State' });
	if (columns.context) head.createEl('th', { text: 'Context' });
	if (columns.size) head.createEl('th', { text: 'Size' });
	if (columns.caps) head.createEl('th', { text: 'Can use' });
	if (actions?.onLoad || actions?.onUnload) head.createEl('th', { text: '' });
	const body = table.createEl('tbody');
	for (const model of shown) {
		const row = body.createEl('tr', {
			cls: model.id === selectedId ? 'is-selected' : '',
			attr: { tabindex: '0' },
		});
		const name = row.createEl('td');
		name.createDiv({ cls: 'decaf-model-table-name', text: model.name ?? model.id });
		if (model.name && model.name !== model.id) name.createDiv({ cls: 'decaf-picker-desc', text: model.id });
		else if (model.kind) name.createDiv({ cls: 'decaf-picker-desc', text: model.kind });
		if (model.name && model.name !== model.id && model.kind) name.createDiv({ cls: 'decaf-picker-desc', text: model.kind });
		if (columns.state) row.createEl('td', { text: modelStateLabel(model) });
		if (columns.context) {
			const cell = row.createEl('td', { text: modelContextLabel(model) });
			if (model.maxContext !== null && model.context !== null && model.maxContext !== model.context) {
				cell.setAttr('title', `Loaded ${model.context} of ${model.maxContext}`);
			}
		}
		if (columns.size) row.createEl('td', { text: modelSizeLabel(model) });
		if (columns.caps) row.createEl('td', { text: modelCapsLabel(model) });
		if (actions?.onLoad || actions?.onUnload) drawActions(row, model, actions);
		const pick = () => onPick(model);
		row.addEventListener('click', pick);
		row.addEventListener('keydown', (event) => {
			if (event.key !== 'Enter' && event.key !== ' ') return;
			event.preventDefault();
			pick();
		});
	}
}

function drawActions(row: HTMLTableRowElement, model: ListedModel, actions: ServerModelActions): void {
	const cell = row.createEl('td', { cls: 'decaf-model-table-actions' });
	const busy = actions.busyId === model.id;
	if (model.loaded === true && actions.onUnload) {
		const button = cell.createEl('button', { text: busy ? 'Unloading…' : 'Unload', attr: { type: 'button' } });
		button.disabled = busy;
		button.addEventListener('click', (event) => {
			event.preventDefault();
			event.stopPropagation();
			if (!busy) actions.onUnload?.(model);
		});
		return;
	}
	if (actions.onLoad) {
		const button = cell.createEl('button', { text: busy ? 'Loading…' : 'Load', attr: { type: 'button' } });
		button.disabled = busy;
		button.addEventListener('click', (event) => {
			event.preventDefault();
			event.stopPropagation();
			if (!busy) actions.onLoad?.(model);
		});
	}
}
