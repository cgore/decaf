import { assistantApiMessage, toolApiMessage, type ApiMessage, type AssistantMessage, type ToolCall } from './completion';
import { CONTEXT_LIMIT, capText } from './context';
import { imageParts, toolImages, toolText, type ToolImage, type ToolOutput } from './image-view';

export const TOOL_ROUND_LIMIT = 32;

export async function runToolLoop(
	messages: ApiMessage[],
	complete: (messages: ApiMessage[], options?: { tools?: boolean }) => Promise<AssistantMessage>,
	callTool: (call: ToolCall) => Promise<ToolOutput>,
	limit = TOOL_ROUND_LIMIT,
	resultLimit = CONTEXT_LIMIT,
	shouldStop?: () => boolean,
): Promise<string> {
	const history = messages.slice();
	const spoken: string[] = [];
	for (let round = 0; round < limit; round += 1) {
		if (shouldStop?.()) return joinSpoken(spoken);
		const turn = await complete(history);
		if (turn.stopped || shouldStop?.()) {
			if (turn.content) spoken.push(turn.content);
			return joinSpoken(spoken);
		}
		const text = finishedText(turn);
		if (text !== null) {
			if (text) spoken.push(text);
			return joinSpoken(spoken);
		}
		if (turn.content) spoken.push(turn.content);
		history.push(assistantApiMessage(turn));
		const outcomes = await Promise.all(turn.toolCalls.map(async (call) => {
			if (shouldStop?.()) return { call, stopped: true as const, text: '', images: [] as ReturnType<typeof toolImages> };
			try {
				const output = await callTool(call);
				return { call, stopped: false as const, text: toolText(output), images: toolImages(output) };
			} catch (error) {
				const text = error instanceof Error && error.message ? error.message : 'The tool failed.';
				return { call, stopped: false as const, text, images: [] as ReturnType<typeof toolImages> };
			}
		}));
		if (shouldStop?.()) return joinSpoken(spoken);
		const images: ToolImage[] = [];
		for (const outcome of outcomes) {
			if (outcome.stopped) return joinSpoken(spoken);
			history.push(toolApiMessage(outcome.call, capText(outcome.text, resultLimit)));
			images.push(...outcome.images);
		}
		const parts = imageParts(images);
		if (parts.length > 0) history.push({ role: 'user', content: parts });
	}
	if (shouldStop?.()) return joinSpoken(spoken);
	history.push({
		role: 'system',
		content: 'The tool round limit is reached. Do not call a tool. Answer from the results above. If a preview is waiting, describe it.',
	});
	const last = await complete(history, { tools: false });
	if (last.stopped || shouldStop?.()) {
		if (last.content) spoken.push(last.content);
		return joinSpoken(spoken);
	}
	if (last.refusal) throw new Error(last.refusal);
	if (last.content) spoken.push(last.content);
	if (spoken.length > 0) return joinSpoken(spoken);
	throw new Error(`Stopped after ${limit} tool rounds.`);
}

function joinSpoken(parts: string[]): string {
	return parts.map((part) => part.trim()).filter((part) => part.length > 0).join('\n\n');
}

function finishedText(turn: AssistantMessage): string | null {
	if (turn.refusal) throw new Error(turn.refusal);
	if (turn.toolCalls.length > 0) return null;
	if (!turn.content) {
		if (turn.reasoning) return '';
		throw new Error('The model returned an empty reply.');
	}
	return turn.content;
}
