import {
	filterListedModels,
	listedModelCapChoices,
	listedModelColumns,
	modelCapsLabel,
	modelContextLabel,
	modelSizeLabel,
	modelStateLabel,
	nextListedModelSort,
	sortListedModels,
	type ListedModel,
	type ListedModelFilter,
	type ListedModelSort,
	type ListedModelSortColumn,
} from './model-list';
import { listedModelRowKey } from './lmstudio-link';

export interface ServerModelActions {
	busyId?: string;
	onLoad?: (model: ListedModel) => void;
	onUnload?: (model: ListedModel) => void;
}

interface SortButton {
	column: ListedModelSortColumn;
	label: string;
	cell: HTMLTableCellElement;
	button: HTMLButtonElement;
}

export function renderServerModelList(
	parent: HTMLElement,
	models: readonly ListedModel[],
	selectedId: string,
	filter: ListedModelFilter,
	onFilter: (filter: ListedModelFilter) => void,
	sort: ListedModelSort,
	onSort: (sort: ListedModelSort) => void,
	onPick: (model: ListedModel) => void,
	actions?: ServerModelActions,
): HTMLInputElement {
	const current = { ...filter };
	let currentSort = { ...sort };
	const wrap = parent.createDiv({ cls: 'decaf-model-table-wrap' });
	const columns = listedModelColumns(models);
	const caps = listedModelCapChoices(models);
	const table = wrap.createEl('table', { cls: 'decaf-model-table' });
	const head = table.createEl('thead').createEl('tr');
	const sorts: SortButton[] = [];
	const chooseSort = (column: ListedModelSortColumn) => {
		currentSort = nextListedModelSort(currentSort, column);
		onSort({ ...currentSort });
		paintSorts(sorts, currentSort);
		paint();
	};
	const modelFilter = addFilterHeading(head, 'Model', 'model', current.model, currentSort, sorts, chooseSort, (value) => {
		current.model = value;
		onFilter({ ...current });
		paint();
	});
	if (columns.state) {
		addStateHeading(head, current.state, currentSort, sorts, chooseSort, (value) => {
			current.state = value;
			onFilter({ ...current });
			paint();
		});
	}
	if (columns.context) {
		addFilterHeading(head, 'Context', 'context', current.context, currentSort, sorts, chooseSort, (value) => {
			current.context = value;
			onFilter({ ...current });
			paint();
		}, 'At least');
	}
	if (columns.size) {
		addFilterHeading(head, 'Size', 'size', current.size, currentSort, sorts, chooseSort, (value) => {
			current.size = value;
			onFilter({ ...current });
			paint();
		});
	}
	if (caps.tools || caps.vision) {
		addCapsHeading(head, caps, current, currentSort, sorts, chooseSort, () => {
			onFilter({ ...current });
			paint();
		});
	}
	if (columns.machine) {
		addFilterHeading(head, 'Machine', 'machine', current.machine, currentSort, sorts, chooseSort, (value) => {
			current.machine = value;
			onFilter({ ...current });
			paint();
		});
	}
	if (actions?.onLoad || actions?.onUnload) head.createEl('th', { text: '' });
	const body = table.createEl('tbody');
	const empty = wrap.createDiv({ cls: 'decaf-picker-desc', text: 'No models match.' });
	const paint = () => {
		body.empty();
		const shown = sortListedModels(filterListedModels(models, current), currentSort);
		empty.hidden = shown.length > 0;
		for (const model of shown) drawRow(body, columns, model, selectedId, onPick, actions);
	};
	paint();
	return modelFilter;
}

function addFilterHeading(
	row: HTMLTableRowElement,
	label: string,
	column: ListedModelSortColumn,
	value: string,
	sort: ListedModelSort,
	sorts: SortButton[],
	onSort: (column: ListedModelSortColumn) => void,
	onValue: (value: string) => void,
	placeholder = 'Filter',
): HTMLInputElement {
	const cell = row.createEl('th');
	addSortButton(cell, label, column, sort, sorts, onSort);
	const input = cell.createEl('input', {
		cls: 'decaf-model-filter',
		attr: { type: 'search', placeholder, 'aria-label': `Filter ${label.toLowerCase()}` },
	});
	input.value = value;
	input.addEventListener('input', () => onValue(input.value));
	stopRowPick(input);
	return input;
}

function addStateHeading(
	row: HTMLTableRowElement,
	value: ListedModelFilter['state'],
	sort: ListedModelSort,
	sorts: SortButton[],
	onSort: (column: ListedModelSortColumn) => void,
	onValue: (value: ListedModelFilter['state']) => void,
): void {
	const cell = row.createEl('th');
	addSortButton(cell, 'State', 'state', sort, sorts, onSort);
	const select = cell.createEl('select', {
		cls: 'decaf-model-filter',
		attr: { 'aria-label': 'Filter state' },
	});
	select.createEl('option', { text: 'Any', attr: { value: '' } });
	select.createEl('option', { text: 'Loaded', attr: { value: 'loaded' } });
	select.createEl('option', { text: 'Not loaded', attr: { value: 'unloaded' } });
	select.value = value;
	select.addEventListener('change', () => {
		onValue(select.value === 'loaded' || select.value === 'unloaded' ? select.value : '');
	});
	stopRowPick(select);
}

function addCapsHeading(
	row: HTMLTableRowElement,
	caps: { tools: boolean; vision: boolean },
	current: ListedModelFilter,
	sort: ListedModelSort,
	sorts: SortButton[],
	onSort: (column: ListedModelSortColumn) => void,
	onChange: () => void,
): void {
	const cell = row.createEl('th');
	addSortButton(cell, 'Can use', 'caps', sort, sorts, onSort);
	if (caps.tools) addCapCheck(cell, 'Tools', current.tools, (checked) => {
		current.tools = checked;
		onChange();
	});
	if (caps.vision) addCapCheck(cell, 'Vision', current.vision, (checked) => {
		current.vision = checked;
		onChange();
	});
}

function addSortButton(
	cell: HTMLTableCellElement,
	label: string,
	column: ListedModelSortColumn,
	sort: ListedModelSort,
	sorts: SortButton[],
	onSort: (column: ListedModelSortColumn) => void,
): void {
	const button = cell.createEl('button', {
		cls: 'decaf-model-sort',
		attr: { type: 'button', 'aria-label': `Sort ${label.toLowerCase()}` },
	});
	sorts.push({ column, label, cell, button });
	paintSortButton({ column, label, cell, button }, sort);
	button.addEventListener('click', (event) => {
		event.preventDefault();
		onSort(column);
	});
	stopRowPick(button);
}

function paintSorts(sorts: readonly SortButton[], sort: ListedModelSort): void {
	for (const item of sorts) paintSortButton(item, sort);
}

function paintSortButton(item: SortButton, sort: ListedModelSort): void {
	const active = sort.column === item.column;
	item.cell.setAttr('aria-sort', active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none');
	item.button.setText(active ? `${item.label} ${sort.direction === 'asc' ? '▲' : '▼'}` : item.label);
	item.button.toggleClass('is-active', active);
}

function addCapCheck(cell: HTMLTableCellElement, label: string, checked: boolean, onChange: (checked: boolean) => void): void {
	const row = cell.createEl('label', { cls: 'decaf-model-check' });
	const box = row.createEl('input', { attr: { type: 'checkbox', 'aria-label': `Filter ${label.toLowerCase()}` } });
	box.checked = checked;
	row.createSpan({ text: label });
	box.addEventListener('change', () => onChange(box.checked));
	stopRowPick(row);
	stopRowPick(box);
}

function stopRowPick(node: HTMLElement): void {
	node.addEventListener('click', (event) => event.stopPropagation());
	node.addEventListener('keydown', (event) => event.stopPropagation());
}

function drawRow(
	body: HTMLTableSectionElement,
	columns: ReturnType<typeof listedModelColumns>,
	model: ListedModel,
	selectedId: string,
	onPick: (model: ListedModel) => void,
	actions?: ServerModelActions,
): void {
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
	if (columns.machine) row.createEl('td', { text: model.machine ?? '' });
	if (actions?.onLoad || actions?.onUnload) drawActions(row, model, actions);
	const pick = () => onPick(model);
	row.addEventListener('click', pick);
	row.addEventListener('keydown', (event) => {
		if (event.key !== 'Enter' && event.key !== ' ') return;
		event.preventDefault();
		pick();
	});
}

function drawActions(row: HTMLTableRowElement, model: ListedModel, actions: ServerModelActions): void {
	const cell = row.createEl('td', { cls: 'decaf-model-table-actions' });
	const busy = actions.busyId === listedModelRowKey(model);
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
