import { assistantApiMessage, toolApiMessage, type ApiMessage, type AssistantMessage, type ToolCall } from './completion';
import { CONTEXT_LIMIT, capText } from './context';

export const TOOL_ROUND_LIMIT = 8;

export async function runToolLoop(
	messages: ApiMessage[],
	complete: (messages: ApiMessage[]) => Promise<AssistantMessage>,
	callTool: (call: ToolCall) => Promise<string>,
	limit = TOOL_ROUND_LIMIT,
	resultLimit = CONTEXT_LIMIT,
): Promise<string> {
	const history = messages.slice();
	for (let round = 0; round < limit; round += 1) {
		const turn = await complete(history);
		if (turn.refusal) throw new Error(turn.refusal);
		if (turn.toolCalls.length === 0) {
			if (!turn.content) throw new Error('The model returned an empty reply.');
			return turn.content;
		}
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
	throw new Error(`Stopped after ${limit} tool rounds.`);
}
