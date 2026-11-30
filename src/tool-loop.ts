import { assistantApiMessage, toolApiMessage, type ApiMessage, type AssistantMessage, type ToolCall } from './completion';
import { CONTEXT_LIMIT, capText } from './context';

export const TOOL_ROUND_LIMIT = 32;

export async function runToolLoop(
	messages: ApiMessage[],
	complete: (messages: ApiMessage[], options?: { tools?: boolean }) => Promise<AssistantMessage>,
	callTool: (call: ToolCall) => Promise<string>,
	limit = TOOL_ROUND_LIMIT,
	resultLimit = CONTEXT_LIMIT,
): Promise<string> {
	const history = messages.slice();
	for (let round = 0; round < limit; round += 1) {
		const turn = await complete(history);
		const text = finishedText(turn);
		if (text !== null) return text;
		history.push(assistantApiMessage(turn));
		for (const call of turn.toolCalls) {
			let result: string;
			try {
				result = await callTool(call);
			} catch (error) {
				result = error instanceof Error && error.message ? error.message : 'The tool failed.';
			}
			history.push(toolApiMessage(call, capText(result, resultLimit)));
		}
	}
	history.push({
		role: 'system',
		content: 'The tool round limit is reached. Do not call a tool. Answer from the results above. If a preview is waiting, describe it.',
	});
	const last = await complete(history, { tools: false });
	if (last.refusal) throw new Error(last.refusal);
	if (last.content) return last.content;
	throw new Error(`Stopped after ${limit} tool rounds.`);
}

function finishedText(turn: AssistantMessage): string | null {
	if (turn.refusal) throw new Error(turn.refusal);
	if (turn.toolCalls.length > 0) return null;
	if (!turn.content) throw new Error('The model returned an empty reply.');
	return turn.content;
}
