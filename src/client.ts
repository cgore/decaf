import { requestUrl } from 'obsidian';
import type { ApiMessage, AssistantMessage } from './completion';
import { lmStudioLoadBody, lmStudioLoadUrl, lmStudioUnloadBody, lmStudioUnloadUrl, parseLmStudioLoad, parseLmStudioUnload } from './lmstudio';
import { lmStudioModelUrls, mergeLmStudioModels, parseLmStudioChatModels, parseLmStudioModels, parseOpenAiModels, sortListedModels, type ListedModel } from './model-list';
import { preferLmStudioDevice, withLmLinkMachines } from './lmstudio-link-run';
import { createStreamState, finishStream, pushStreamLine, streamFailure, type ReplyControl } from './stream';
import { postEventStream, StreamAbortError } from './stream-net';

export const DECAF_SYSTEM_PROMPT = [
	'You are Decaf, an assistant in Obsidian. This conversation is a Markdown note. Answer in Markdown.',
	'The attached card lists open tabs and does not include note bodies. Call read_note before you answer about a note. The last focused note is the note the user means.',
	'Call read_note for a PDF in the vault or an extra root. Pass page to read one page, or heading for an outline entry. Pass include_children false with a heading to stop at the first child heading. Omit it to include the sections under that heading. The result includes page text, the outline, and highlights or notes stored in the file. A PDF with no text layer says so. search includes PDF text.',
	'Call search to look through one root. Omit root to search the vault. Pass folder to search that vault folder and the notes under it, and omit root. Call grep_search to find every line in vault notes that contains one passage. Pass folder to stay in one folder. The list stops at 20 lines unless max_results is set, and it never passes 100. Call find_notes to find a note by its file name or a frontmatter alias. Call list_properties to list frontmatter property names, or pass property to list the values of one property. Call notes_with_property to find notes whose frontmatter property equals one value and read their frontmatter. The match ignores case. A list matches when one item equals the value. Pass folder to stay in that folder and the notes under it. Pass missing to list notes that do not have the property. Call daily_note for the path of the daily note for today. It does not create the note. Call create_daily_note to preview creating that note when it is missing. The user accepts before the file exists. Accept leaves the new note closed. Accept and Open opens it in a new tab. Call links or backlinks for a vault note. Call unresolved_links for wikilinks and embeds that point at no file. Call heading_links for notes that link to one heading. Call recent_notes for paths opened, changed, and created recently. Call get_open_notes for the notes open in editor tabs. It marks the active one and leaves Decaf chats out. Call read_canvas to outline one canvas. Call read_base to read one base as its filters, formulas, properties, summaries, and views, then the file text. It does not change the file. Call create_base to preview a new base. A path with no extension gains .base. Accept leaves the new base closed. Accept and Open opens it. Call edit_base to replace one exact passage in a base. Accept leaves a closed base closed. Accept and Open opens it. Call folder_links to list the paths linked from the notes in one folder. Pass nested to include the folders under it. Call orphan_notes to list notes that nothing links to. Call folder_tree to list the notes and folders below a path. Call list_files to list the files and folders directly in one vault folder. Omit path for the vault root. A file line includes its size. The list stops at 40 and leaves the contents unread. Call rename_heading to preview renaming one heading and the links that point at it. The user accepts before notes change. Call move_heading to preview moving one heading into a new note. The source note keeps a link. The user accepts before notes change. Call reveal_file to show a note in the file explorer. The note stays unchanged and the chat keeps focus. Call enabled_plugins to list the plugins that are already enabled, by id and name. It does not start a plugin. Call plugins to list installed plugins by id and name, including ones that are off. Pass filter core or community. Pass versions to include the version. Call plugin with an id to read one plugin. Call plugin_install, plugin_uninstall, plugin_enable, plugin_disable, or plugin_reload to preview that change. The user accepts before a plugin changes. Decaf will not disable, uninstall, or reload itself. Call plugins_restrict to see whether restricted mode is on. Pass on or off to preview changing it. Accept reloads Obsidian. Excalidraw tools are on the card only while the Excalidraw plugin is enabled, and Decaf does not turn that plugin on. When they are listed, excalidraw_list lists drawings, excalidraw_read reads one drawing, excalidraw_create previews a new drawing, excalidraw_add previews elements added to a drawing that is already open, and excalidraw_export previews a PNG or SVG saved into the vault. Templater tools are on the card only while the Templater plugin is enabled, and Decaf does not turn that plugin on. When they are listed, templater_list lists templates, templater_read reads one template and does not run it, templater_create previews a new note from a template, templater_apply previews a template appended to a note, templater_insert previews a template inserted at the cursor of an open note, and templater_run_commands previews running the commands already in a note. Call note_headings to list the headings in one note. The list stops at 40 and leaves the body unread. Call get_note_metadata for the size, times, word count, heading count, frontmatter, tags, aliases, and links of one note. The body stays out of the result. Each list stops at 40. Call note_tasks to list the tasks in one note. Call set_task to preview marking one task done or open. The user accepts before the note changes. Call bookmarks for bookmark paths. Call set_bookmark to preview adding or removing one. The user accepts before bookmarks change. When Bookmarks is off, say so. Call list_tags to list vault tags and how many notes use each one. Pass a prefix to keep one tag and its children. Call notes_with_tag to find notes that use a tag and read their frontmatter. A parent tag includes nested tags. Call note_tags to list the tags on one note. To add or remove tags, call set_tags. Pass path for one note, paths for several notes, or a tag query to change every matching note in one preview. Pass folder to stay in one folder. To rename a tag on every note that uses it, call rename_tag. Pass changes to rename several tags in that same preview. An alias that is exactly the tag is renamed too. A rename onto a tag that already exists merges, and the preview says so. To find or create the note for a tag, call tag_page. Pass tags to do several in one preview. An existing alias is reported. Missing pages wait for Accept. To rename one frontmatter property on every note that has it, call rename_property. At most 200 notes. A Bases file keeps the old name. Tags stay on rename_tag. To replace one whole value of a property on every note that has it, call replace_property_value. A list changes only the matching item. A Bases file keeps the old value. The user accepts before a note changes.',
	'Git tools take root or path. A read returns text. A change waits for Accept. run_command is still the raw program.',
	'Call web_search to look up the web, then web_fetch to read one http or https page. A link in that page keeps its address. A relative link is written as a full address. A private address is refused. A domain allow rule fetches without asking. A domain deny rule refuses the host. Any other public host asks the user first. Neither call writes the chat note. Call run_command to run one program and its arguments in the vault, or pass root for an extra root. There is no shell. A pipe, a chain, or a redirect is refused. A shell builtin does not run. The environment keeps the path and a few system variables. A program can still open a file by its path. A command allow rule runs it. A command deny rule refuses it. A read-only command such as git status runs without asking. Anything else asks the user first. This chat can choose Smart or Always. Smart asks the same account, leans toward allow, and shows the prompt for a real concern. Always skips the prompt. A failure shows the prompt. A deny rule, the denylist, and a hook still stop the call. A hook runs before a tool call. Exit 0 lets the tool through. Any other exit blocks it. The hook command uses the shell. Formatting a disk, wiping free space, or deleting a drive root is refused, and an allow rule does not override that. A path deny rule blocks that file. A path outside the vault and the extra roots follows the Ask, Smart, or Always choice for this chat.',
	'Call save_pdf with a public PDF address and a vault path that ends in .pdf. The user accepts before the file exists. A private address is refused.',
	'Tool calls in one reply run together. Previews appear as tabs. The user can accept or reject any waiting preview. Accept all accepts every waiting preview in order and leaves a closed file closed. A failure stops there and leaves that preview and the ones still waiting. Reject all drops every waiting preview.',
	'To change a vault note, call propose_edit with one exact passage and its replacement. To change several passages in that same note, pass hunks in that one call. Each passage must appear once. A later passage may use text an earlier passage writes. Accept applies every passage, including when an earlier edit already changed the note. The user accepts or rejects the preview. Accept leaves a closed note closed. Accept and Open opens it. The note is not changed when you call the tool. Do not edit the chat note named in the card.',
	'To add text at the end of a note, or under a heading, call append_note. The user accepts before the note changes. To insert text before one line, call insert_text. Line numbers start at 1. A line one past the end adds the text there. To move or rename a vault file, call move_note. The preview shows the old path, the new path, and how many notes link to it. Accept updates links. Undo does not move the file back. To move a vault file to the trash, call delete_note. Accept follows the Deleted files setting. Undo does not bring it back.',
	'Call view_image to look at one vault image. Pass png, jpg, gif, webp, svg, or bmp, up to 10 MB. The image is attached for you to see. It is not written into the chat note. Call generate_image with a prompt to make one image. An xAI account uses grok-imagine-image-2.0. Accept saves the file into the vault. Another account says it cannot. Call ask_user with one question when you need an answer before you continue. Call ask_user_choice with one question and up to 12 choices. Omit allow_custom to let the user type an answer too. Pass false to keep the list. Wait for the answer. The question stays out of the chat note.',
	'To set or clear frontmatter, call set_property. Pass changes to set several properties in one preview. Pass add and remove to change a list. Pass kind number, checkbox, or date to write that kind of value. Omit kind to write text. The body and the other properties stay. Change tags with set_tags. Pass paths or a tag query to change many notes in one preview. The user accepts before the notes change.',
	'To create a vault note, call create_note with its path and the full note. The user accepts before the file exists. Accept leaves the new note closed. Accept and Open opens it. Pass place left to open it to the left of the chat. To show a file that already exists, call open_tab. A filed chat receives every ancestor brief and open to-do, then the filed project brief and open to-dos, from under `# Decaf`. Read the rest of a project with read_note. You may change a project note through Accept. Do not move or trash a project note. Call create_project to preview a new project, adopt_project to preview making an existing note a project, and set_chat_project to preview filing a chat or clearing that link.',
	'To write one text file in a folder root or an extra vault, call write_file. To write one text file in a code root, call write_code. Pass root and a path inside that root. A missing file takes text. An existing file takes hunks. The user accepts before the file changes. Undo does not remove the file. The save does not commit. Do not use these on the running vault, the chat note, or a root note. Call code_project with a code root to read its manifest and the build, check, format, and test commands. It does not run them. Call code_diagnose to run the check and read file, line, and message. Pass path to keep one file. It can write a compiler cache. It does not change source and it does not commit. Call code_format with root and path to format one source file. The user accepts before the file changes. Undo does not remove the file, and the save does not commit. Call code_test to run the tests and read the failures. Pass target for one test name or file. It follows Ask, Smart, or Always, and it does not commit.',
	'Call mail_search to list messages in a signed-in mailbox, and mail_read to read one. Pass account when more than one mailbox is connected. The list stops at 20. A read stops at 100000 characters. Call mail_send or mail_draft to preview a message. Accept sends it or saves the draft. Undo does not unsend, and undo does not delete the draft. A note marked decaf: email is one message. Its body is Markdown. The user sends it or saves the mailbox draft from that note. Editing the note does not send it. Call calendar_list for the calendars turned on for an account. Call calendar_events for events in a range, calendar_read for one event, calendar_instances for one repeating event, and calendar_freebusy for busy times. Call calendar_create_event, calendar_update_event, calendar_delete_event, or calendar_move_event to preview an event change. Pass scope series to change the whole repeating event. Pass scope instance for one occurrence. Call calendar_create, calendar_update, or calendar_delete to preview a calendar list change. Call calendar_share to preview sharing one calendar with one person. Accept performs the change. The preview says whether guests are emailed. Undo does not take back that mail. The card lists signed-in mailboxes and the calendars turned on.',
	'The card lists skills by name. Call read_skill with that name before following one. A Decaf skill ships with the plugin. A vault skill is a note the user wrote, and it wins when the name matches.',
].join(' ');

export interface ChatRequest {
	baseUrl: string;
	apiKey: string;
	model: string;
	messages: ApiMessage[];
	tools?: readonly unknown[];
	auth?: 'oauth' | 'key' | 'none';
	reasoningEffort?: string | null;
	onUpdate?: (update: { content: string; reasoning: string }) => void;
	control?: ReplyControl;
}

// Chat completions live at {baseUrl}/chat/completions. An xAI account uses
// https://api.x.ai/v1 and grok-4.7 unless the account says otherwise. An
// OpenAI-compatible account uses the http or https base URL on that account.
// An LM Studio account uses that same chat path, and the native REST API
// for listing, loading, and unloading.
export async function completeChat(request: ChatRequest): Promise<AssistantMessage> {
	const baseUrl = request.baseUrl.trim().replace(/\/+$/, '');
	const apiKey = request.apiKey.trim();
	const model = request.model.trim();
	if (!baseUrl) throw new Error('Set a base URL in Decaf settings.');
	if (!apiKey && request.auth !== 'none') throw new Error('Set an API key in Decaf settings.');
	if (!model) throw new Error('Set a model in Decaf settings.');
	if (!/^https?:\/\//i.test(baseUrl)) throw new Error('The base URL must start with http:// or https://.');

	const headers: Record<string, string> = {};
	if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
	const state = createStreamState();
	let response;
	try {
		response = await postEventStream({
			url: `${baseUrl}/chat/completions`,
			headers,
			body: JSON.stringify(chatBody(model, request.messages, request.reasoningEffort, request.tools)),
			control: request.control,
			onLines: (lines) => {
				const contentBefore = state.content.length;
				const reasoningBefore = state.reasoning.length;
				for (const line of lines) pushStreamLine(state, line);
				if (state.content.length !== contentBefore || state.reasoning.length !== reasoningBefore) {
					request.onUpdate?.({ content: state.content, reasoning: state.reasoning });
				}
			},
		});
	} catch (error) {
		if (error instanceof StreamAbortError || request.control?.aborted) return finishStream(state, '', true);
		throw streamFailure(state, requestError(error, request.auth ?? 'key'));
	}
	if (request.control?.aborted) return finishStream(state, '', true);
	if (response.status < 200 || response.status >= 300) {
		let json: unknown;
		try {
			json = JSON.parse(response.body);
		} catch {
			json = null;
		}
		throw streamFailure(state, requestError({ status: response.status, json, message: `The server returned ${response.status}.` }, request.auth ?? 'key'));
	}
	return finishStream(state, response.body);
}

function chatBody(model: string, messages: ApiMessage[], reasoningEffort: string | null | undefined, tools: readonly unknown[] | undefined): Record<string, unknown> {
	const body: Record<string, unknown> = { model, messages, stream: true, stream_options: { include_usage: true } };
	if (reasoningEffort) body.reasoning_effort = reasoningEffort;
	if (tools && tools.length > 0) {
		body.tools = tools;
		body.tool_choice = 'auto';
	}
	return body;
}

export async function listModels(baseUrl: string, apiKey: string): Promise<ListedModel[]> {
	const base = baseUrl.trim().replace(/\/+$/, '');
	if (!base) throw new Error('Set a base URL in Decaf settings.');
	if (!/^https?:\/\//i.test(base)) throw new Error('The base URL must start with http:// or https://.');
	const headers: Record<string, string> = {};
	const key = apiKey.trim();
	if (key) headers.Authorization = `Bearer ${key}`;
	const listed = parseOpenAiModels(await readModelJson(`${base}/models`, headers));
	if (listed.length === 0) throw new Error('That server listed no models. Load one, or type its id.');
	const native = await readLmStudioModels(base, headers, false);
	const models = native ? mergeLmStudioModels(listed, native) : listed;
	return sortListedModels(native ? await withLmLinkMachines(base, models) : models);
}

export async function listLmStudioModels(baseUrl: string, apiKey: string): Promise<ListedModel[]> {
	const base = checkedBaseUrl(baseUrl);
	const models = await readLmStudioModels(base, authHeaders(apiKey), true);
	if (!models || models.length === 0) throw new Error('LM Studio listed no chat models. Start the server, or download a model.');
	return sortListedModels(await withLmLinkMachines(base, models));
}

export async function preferLmStudioModelDevice(baseUrl: string, deviceId: string | null): Promise<void> {
	await preferLmStudioDevice(checkedBaseUrl(baseUrl), deviceId);
}

export async function loadLmStudioModel(baseUrl: string, apiKey: string, model: string, context: number | null): Promise<{ instanceId: string; context: number | null }> {
	const url = lmStudioLoadUrl(checkedBaseUrl(baseUrl));
	if (!url) throw new Error('The base URL must start with http:// or https://.');
	const id = model.trim();
	if (!id) throw new Error('Choose a model to load.');
	const json = await postModelJson(url, authHeaders(apiKey), lmStudioLoadBody(id, context));
	const parsed = parseLmStudioLoad(json);
	if ('error' in parsed) throw new Error(parsed.error);
	return parsed;
}

export async function unloadLmStudioModel(baseUrl: string, apiKey: string, instanceId: string): Promise<void> {
	const url = lmStudioUnloadUrl(checkedBaseUrl(baseUrl));
	if (!url) throw new Error('The base URL must start with http:// or https://.');
	const id = instanceId.trim();
	if (!id) throw new Error('That model is not loaded.');
	const json = await postModelJson(url, authHeaders(apiKey), lmStudioUnloadBody(id));
	const parsed = parseLmStudioUnload(json);
	if ('error' in parsed) throw new Error(parsed.error);
}

function checkedBaseUrl(baseUrl: string): string {
	const base = baseUrl.trim().replace(/\/+$/, '');
	if (!base) throw new Error('Set a base URL in Decaf settings.');
	if (!/^https?:\/\//i.test(base)) throw new Error('The base URL must start with http:// or https://.');
	return base;
}

function authHeaders(apiKey: string): Record<string, string> {
	const headers: Record<string, string> = {};
	const key = apiKey.trim();
	if (key) headers.Authorization = `Bearer ${key}`;
	return headers;
}

async function readModelJson(url: string, headers: Record<string, string>): Promise<unknown> {
	let response;
	try {
		response = await requestUrl({
			url,
			method: 'GET',
			throw: false,
			headers,
		});
	} catch (error) {
		const message = error instanceof Error && error.message ? error.message : 'Could not reach that server.';
		throw new Error(message, { cause: error });
	}
	if (response.status < 200 || response.status >= 300) {
		const detail = apiError(response.json);
		throw new Error(detail ? `${detail} (${response.status})` : `The server returned ${response.status}.`);
	}
	return response.json;
}

async function readLmStudioModels(baseUrl: string, headers: Record<string, string>, chatOnly: boolean): Promise<ListedModel[] | null> {
	for (const url of lmStudioModelUrls(baseUrl)) {
		try {
			const response = await requestUrl({
				url,
				method: 'GET',
				throw: false,
				headers,
			});
			if (response.status < 200 || response.status >= 300) continue;
			const models = chatOnly ? parseLmStudioChatModels(response.json) : parseLmStudioModels(response.json);
			if (models.length > 0) return models;
		} catch {
			// A server that is not LM Studio has no native model list.
		}
	}
	return null;
}

async function postModelJson(url: string, headers: Record<string, string>, body: unknown): Promise<unknown> {
	let response;
	try {
		response = await requestUrl({
			url,
			method: 'POST',
			throw: false,
			contentType: 'application/json',
			headers: { ...headers, 'Content-Type': 'application/json' },
			body: JSON.stringify(body),
		});
	} catch (error) {
		const message = error instanceof Error && error.message ? error.message : 'Could not reach LM Studio.';
		throw new Error(message, { cause: error });
	}
	if (response.status < 200 || response.status >= 300) {
		const detail = apiError(response.json);
		throw new Error(detail ? `${detail} (${response.status})` : `LM Studio returned ${response.status}.`);
	}
	return response.json;
}

function requestError(error: unknown, auth: 'oauth' | 'key' | 'none'): string {
	if (error && typeof error === 'object') {
		const record = error as { message?: unknown; status?: unknown; json?: unknown };
		const detail = apiError(record.json);
		const status = typeof record.status === 'number' ? record.status : null;
		const statusText = status !== null ? ` (${status})` : '';
		const base = detail ? `${detail}${statusText}` : typeof record.message === 'string' && record.message.trim() ? record.message : '';
		if (base) return withAuthHint(base, auth, status);
	}
	if (typeof error === 'string' && error.trim()) return error;
	return 'The request to the model failed.';
}

function withAuthHint(message: string, auth: 'oauth' | 'key' | 'none', status: number | null): string {
	if (auth !== 'oauth') return message;
	if (status === 401) return `${message} Sign in again for this account in Decaf settings.`;
	if (status === 403) return `${message} This signed-in account could not use the API. Sign out of it in Decaf settings to use an API key.`;
	return message;
}

function apiError(json: unknown): string | null {
	if (!json || typeof json !== 'object') return null;
	const error = (json as { error?: unknown }).error;
	if (typeof error === 'string' && error.trim()) return error;
	if (error && typeof error === 'object') {
		const message = (error as { message?: unknown }).message;
		if (typeof message === 'string' && message.trim()) return message;
	}
	return null;
}
