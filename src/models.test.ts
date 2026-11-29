import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	applyStep,
	choiceAfterModel,
	contextBudget,
	contextBudgetLabel,
	contextBudgetTitle,
	contextLabel,
	estimateConversationTokens,
	estimateTokens,
	normalizeStoredChoice,
	parseContext,
	previousStep,
	resolveChatChoice,
	stepOptions,
	summarizeChoice,
} from './models';

test('window labels use the short form /model accepts', () => {
	assert.equal(contextLabel(256_000), '256k');
	assert.equal(contextLabel(500_000), '500k');
	assert.equal(parseContext('256k'), 256_000);
	assert.equal(parseContext('500,000'), 500_000);
	assert.equal(parseContext('nope'), null);
});

test('the window meter uses binary B, kB, MB, GB, and TB', () => {
	assert.equal(contextBudgetLabel(0), '0 B');
	assert.equal(contextBudgetLabel(400), '400 B');
	assert.equal(contextBudgetLabel(1023), '1023 B');
	assert.equal(contextBudgetLabel(1024), '1.0 kB');
	assert.equal(contextBudgetLabel(1536), '1.5 kB');
	assert.equal(contextBudgetLabel(10 * 1024), '10 kB');
	assert.equal(contextBudgetLabel(256_000), '250 kB');
	assert.equal(contextBudgetLabel(1024 ** 2), '1.0 MB');
	assert.equal(contextBudgetLabel(1.5 * 1024 ** 2), '1.5 MB');
	assert.equal(contextBudgetLabel(10 * 1024 ** 2), '10 MB');
	assert.equal(contextBudgetLabel(1024 ** 3), '1.0 GB');
	assert.equal(contextBudgetLabel(1024 ** 4), '1.0 TB');
	assert.equal(contextBudget(400, 256_000), '400 B / 250 kB');
	assert.equal(contextBudget(400, null), '400 B');
	assert.equal(contextBudgetTitle(137_000, 256_000), 'About 137,000 tokens of 256,000 tokens');
	assert.equal(estimateTokens('abcd'), 1);
	assert.equal(estimateConversationTokens(['abcd']), 5);
});

test('a fresh grok-4.7 choice is 256k and High, and the bar uses the display names', () => {
	const choice = normalizeStoredChoice({ model: 'grok-4.7', context: null, effort: null });
	assert.deepEqual(summarizeChoice(choice), {
		name: 'Grok 4.7',
		context: '256k',
		contextTitle: '256,000 tokens',
		effort: 'High',
	});
	const picked = normalizeStoredChoice({ model: 'Grok 4.7', context: 500_000, effort: 'Extra High' });
	assert.equal(picked.model, 'grok-4.7');
	assert.equal(picked.context, 500_000);
	assert.equal(picked.effort, 'xhigh');
	assert.equal(summarizeChoice(picked).effort, 'Extra High');
});

test('the picker walks model, then tokens, then detail', () => {
	const start = normalizeStoredChoice({ model: 'grok-4.7', context: null, effort: null });
	const modelStep = applyStep(start, 'model', 'grok-4.6');
	assert.equal(modelStep.step, 'context');
	assert.equal(modelStep.choice.model, 'grok-4.6');
	const tokenStep = applyStep(modelStep.choice, 'context', '500000');
	assert.equal(tokenStep.step, 'effort');
	assert.equal(tokenStep.choice.context, 500_000);
	const detail = applyStep(tokenStep.choice, 'effort', 'xhigh');
	assert.equal(detail.step, 'done');
	assert.equal(detail.choice.effort, 'xhigh');
	assert.equal(previousStep(detail.choice, 'effort'), 'context');
	assert.equal(stepOptions(start, 'model').some((option) => option.label === 'Grok 4.7 Fast'), true);
	assert.deepEqual(stepOptions(detail.choice, 'context').map((option) => option.label), ['256k', '500k']);
});

test('a window and an effort carry to the next model only when it lists them', () => {
	const previous = normalizeStoredChoice({ model: 'grok-4.7', context: 500_000, effort: 'xhigh' });
	const kept = choiceAfterModel(previous, 'grok-4.6');
	assert.equal(kept.context, 500_000);
	assert.equal(kept.effort, 'xhigh');
	const dropped = choiceAfterModel(previous, 'grok-4.5');
	assert.equal(dropped.context, 500_000);
	assert.equal(dropped.effort, 'high');
});

test('a chat note overrides the account and drops an effort the model does not list', () => {
	const account = normalizeStoredChoice({ model: 'grok-4.7', context: 256_000, effort: 'high' });
	const choice = resolveChatChoice({ model: 'grok-4.5', context: null, effort: 'xhigh' }, account);
	assert.equal(choice.model, 'grok-4.5');
	assert.equal(choice.context, 256_000);
	assert.equal(choice.effort, 'high');
	const custom = resolveChatChoice({ model: 'local-model', context: 4096, effort: 'high' }, account);
	assert.deepEqual(custom, { model: 'local-model', context: 4096, effort: 'high' });
});
