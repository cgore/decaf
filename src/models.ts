// The xAI choices /model offers: model, then context window, then reasoning effort.
// Window labels match the short form that command accepts, such as 256k and 500k.

export interface EffortOption {
	id: string;
	label: string;
	description: string;
}

export interface ModelOption {
	id: string;
	name: string;
	description: string;
	contextWindows: readonly number[];
	defaultContext: number;
	efforts: readonly EffortOption[];
	defaultEffort: string;
}

export interface ModelChoice {
	model: string;
	context: number | null;
	effort: string | null;
}

export type ModelStep = 'model' | 'context' | 'effort';

export interface StepOption {
	value: string;
	label: string;
	description: string;
	selected: boolean;
}

const HIGH = { id: 'high', label: 'High', description: 'Thorough reasoning and quality. Recommended.' };
const MEDIUM = { id: 'medium', label: 'Medium', description: 'Strong quality with a faster turnaround.' };
const LOW = { id: 'low', label: 'Low', description: 'Fastest responses. Best for simple tasks.' };
const EXTRA_HIGH = { id: 'xhigh', label: 'Extra High', description: 'Maximum reasoning for the hardest tasks.' };

const WINDOWS = [256_000, 500_000] as const;

export const XAI_MODELS: readonly ModelOption[] = [
	{
		id: 'grok-4.7',
		name: 'Grok 4.7',
		description: "SpaceXAI's latest frontier model",
		contextWindows: WINDOWS,
		defaultContext: 256_000,
		efforts: [EXTRA_HIGH, HIGH, MEDIUM, LOW],
		defaultEffort: 'high',
	},
	{
		id: 'grok-4.7-build-fast',
		name: 'Grok 4.7 Fast',
		description: 'Fast variant. 2x the price.',
		contextWindows: WINDOWS,
		defaultContext: 256_000,
		efforts: [EXTRA_HIGH, HIGH, MEDIUM, LOW],
		defaultEffort: 'high',
	},
	{
		id: 'grok-4.6',
		name: 'Grok 4.6',
		description: '',
		contextWindows: WINDOWS,
		defaultContext: 256_000,
		efforts: [
			{ id: 'xhigh', label: 'Extra High', description: 'Highest effort and reasoning level' },
			{ id: 'high', label: 'High', description: 'Higher implementation quality with extensive reasoning' },
			{ id: 'medium', label: 'Medium', description: 'Balanced effort with standard implementation and testing' },
			{ id: 'low', label: 'Low', description: 'Quick, fast implementations' },
		],
		defaultEffort: 'high',
	},
	{
		id: 'grok-4.5',
		name: 'Grok 4.5',
		description: '',
		contextWindows: WINDOWS,
		defaultContext: 256_000,
		efforts: [
			{ id: 'high', label: 'High', description: 'Highest implementation quality with extensive reasoning' },
			{ id: 'medium', label: 'Medium', description: 'Balanced effort with standard implementation and testing' },
			{ id: 'low', label: 'Low', description: 'Quick, fast implementations' },
		],
		defaultEffort: 'high',
	},
];

export function modelById(id: string): ModelOption | null {
	return XAI_MODELS.find((model) => model.id === id) ?? null;
}

export function contextLabel(tokens: number): string {
	if (tokens >= 1000 && tokens % 1000 === 0) return `${tokens / 1000}k`;
	return String(tokens);
}

export function contextDetail(tokens: number): string {
	const grouped = String(tokens).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
	return `${grouped} tokens`;
}

// Grok has no local tokenizer. Four characters per token is the usual average for this bar.
export function estimateTokens(text: string): number {
	if (!text) return 0;
	return Math.ceil(text.length / 4);
}

// Each part is one message, plus a few tokens of role framing.
export function estimateConversationTokens(contents: readonly string[]): number {
	let tokens = 0;
	for (const content of contents) tokens += estimateTokens(content) + 4;
	return tokens;
}

// Binary steps: 1 kB = 1024 B, then MB, GB, and TB. Below one kB the label is just B.
const BUDGET_UNITS = ['B', 'kB', 'MB', 'GB', 'TB'] as const;

export function contextBudgetLabel(tokens: number): string {
	if (!Number.isFinite(tokens) || tokens < 1) return '0 B';
	let value = tokens;
	let unit = 0;
	while (unit < BUDGET_UNITS.length - 1 && value >= 1024) {
		value /= 1024;
		unit += 1;
	}
	const name = BUDGET_UNITS[unit] ?? 'B';
	if (unit === 0) return `${Math.round(value)} ${name}`;
	if (value < 10) return `${(Math.round(value * 10) / 10).toFixed(1)} ${name}`;
	return `${Math.round(value)} ${name}`;
}

export function contextBudget(used: number, limit: number | null): string {
	const usedLabel = contextBudgetLabel(used);
	if (limit === null || limit <= 0) return usedLabel;
	return `${usedLabel} / ${contextBudgetLabel(limit)}`;
}

export function contextBudgetTitle(used: number, limit: number | null): string {
	const about = `About ${contextDetail(Math.max(0, Math.round(used)))}`;
	if (limit === null || limit <= 0) return about;
	return `${about} of ${contextDetail(limit)}`;
}

export function parseContext(value: string | null | undefined): number | null {
	if (!value) return null;
	const trimmed = value.trim().toLowerCase().replace(/,/g, '').replace(/ tokens$/, '');
	const kilo = /^(\d+)k$/.exec(trimmed);
	const digits = kilo?.[1] ?? (/^\d+$/.test(trimmed) ? trimmed : '');
	if (!digits) return null;
	const tokens = Number(digits) * (kilo ? 1000 : 1);
	return Number.isSafeInteger(tokens) && tokens > 0 ? tokens : null;
}

export function normalizeStoredChoice(input: { model: string; context: number | null; effort: string | null }): ModelChoice {
	const named = modelById(input.model.trim()) ?? modelByName(input.model);
	if (!named) {
		const model = input.model.trim() || 'grok-4.7';
		const fallback = modelById(model);
		if (!fallback) return { model, context: positive(input.context), effort: plainEffort(input.effort) };
		return fill(fallback, input.context, input.effort);
	}
	return fill(named, input.context, input.effort);
}

export function choiceAfterModel(previous: ModelChoice, modelValue: string): ModelChoice {
	const named = modelById(modelValue.trim()) ?? modelByName(modelValue);
	if (!named) return { model: modelValue.trim() || previous.model, context: previous.context, effort: null };
	const context = previous.context !== null && named.contextWindows.includes(previous.context) ? previous.context : named.defaultContext;
	const effort = previous.effort && named.efforts.some((item) => item.id === previous.effort) ? previous.effort : named.defaultEffort;
	return { model: named.id, context, effort };
}

export function resolveChatChoice(
	note: { model: string | null; context: number | null; effort: string | null },
	account: ModelChoice,
): ModelChoice {
	let choice = account.model.trim()
		? normalizeStoredChoice(account)
		: { model: '', context: positive(account.context), effort: null };
	if (note.model) choice = choiceAfterModel(choice, note.model);
	if (note.context !== null) {
		const named = modelById(choice.model);
		if (!named || named.contextWindows.includes(note.context)) choice = { ...choice, context: note.context };
	}
	if (note.effort) {
		const named = modelById(choice.model);
		const matched = named ? matchEffort(named, note.effort) : plainEffort(note.effort);
		if (matched) choice = { ...choice, effort: matched };
	}
	return choice;
}

export function applyStep(draft: ModelChoice, step: ModelStep, value: string): { choice: ModelChoice; step: ModelStep | 'done' } {
	if (step === 'model') {
		const choice = choiceAfterModel(draft, value);
		return { choice, step: stepAfter(choice, 'model') };
	}
	if (step === 'context') {
		const choice = { ...draft, context: parseContext(value) };
		return { choice, step: stepAfter(choice, 'context') };
	}
	const named = modelById(draft.model);
	const effort = named ? matchEffort(named, value) : plainEffort(value);
	return { choice: { ...draft, effort }, step: 'done' };
}

export function previousStep(choice: ModelChoice, step: ModelStep): ModelStep | null {
	if (step === 'model') return null;
	if (step === 'context') return 'model';
	const named = modelById(choice.model);
	if (named && named.contextWindows.length > 1) return 'context';
	return 'model';
}

export function stepTitle(step: ModelStep): string {
	if (step === 'model') return 'Model';
	if (step === 'context') return 'Tokens';
	return 'Detail';
}

export function stepOptions(choice: ModelChoice, step: ModelStep): StepOption[] {
	if (step === 'model') {
		return XAI_MODELS.map((model) => ({
			value: model.id,
			label: model.name,
			description: model.description,
			selected: model.id === choice.model,
		}));
	}
	const named = modelById(choice.model);
	if (step === 'context') {
		return (named?.contextWindows ?? []).map((tokens) => ({
			value: String(tokens),
			label: contextLabel(tokens),
			description: contextDetail(tokens),
			selected: tokens === choice.context,
		}));
	}
	return (named?.efforts ?? []).map((effort) => ({
		value: effort.id,
		label: effort.label,
		description: effort.description,
		selected: effort.id === choice.effort,
	}));
}

export function summarizeChoice(choice: ModelChoice): { name: string; context: string | null; contextTitle: string | null; effort: string | null } {
	const named = modelById(choice.model);
	const effort = named?.efforts.find((item) => item.id === choice.effort);
	return {
		name: named?.name ?? choice.model,
		context: choice.context ? contextLabel(choice.context) : null,
		contextTitle: choice.context ? contextDetail(choice.context) : null,
		effort: effort?.label ?? choice.effort,
	};
}

export function catalogEffort(modelId: string, effort: string | null): string | null {
	const named = modelById(modelId);
	if (!named || !effort) return null;
	return named.efforts.some((item) => item.id === effort) ? effort : null;
}

function fill(model: ModelOption, context: number | null, effort: string | null): ModelChoice {
	const window = context !== null && model.contextWindows.includes(context) ? context : model.defaultContext;
	return {
		model: model.id,
		context: model.contextWindows.length > 0 ? window : null,
		effort: matchEffort(model, effort ?? '') ?? model.defaultEffort,
	};
}

function stepAfter(choice: ModelChoice, step: ModelStep): ModelStep | 'done' {
	const named = modelById(choice.model);
	if (step === 'model' && named && named.contextWindows.length > 1) return 'context';
	if (step !== 'effort' && named && named.efforts.length > 0) return 'effort';
	return 'done';
}

function modelByName(value: string): ModelOption | null {
	const token = value.trim().toLowerCase();
	if (!token) return null;
	const found = XAI_MODELS.filter((model) => model.name.toLowerCase() === token);
	return found.length === 1 ? found[0] ?? null : null;
}

function matchEffort(model: ModelOption, value: string): string | null {
	const token = value.trim().toLowerCase();
	if (!token) return null;
	return model.efforts.find((effort) => effort.id === token || effort.label.toLowerCase() === token)?.id ?? null;
}

function plainEffort(value: string | null): string | null {
	const token = value?.trim().toLowerCase() ?? '';
	return /^[a-z0-9_-]+$/.test(token) ? token : null;
}

function positive(value: number | null): number | null {
	return value !== null && Number.isSafeInteger(value) && value > 0 ? value : null;
}
