import { stepOptions, stepTitle, type ModelChoice, type ModelStep } from './models';

export function renderModelPicker(
	parent: HTMLElement,
	choice: ModelChoice,
	step: ModelStep,
	onPick: (value: string) => void,
	onBack: () => void,
	onCancel: () => void,
): void {
	const panel = append(parent, 'div', 'decaf-picker');
	append(panel, 'div', 'decaf-picker-title', stepTitle(step));
	for (const option of stepOptions(choice, step)) {
		const button = append(panel, 'button', option.selected ? 'decaf-picker-option is-selected' : 'decaf-picker-option', option.label);
		button.type = 'button';
		if (option.description) {
			const description = append(button, 'span', 'decaf-picker-desc', option.description);
			description.addEventListener('click', (event) => event.preventDefault());
		}
		button.addEventListener('click', () => onPick(option.value));
	}
	const actions = append(panel, 'div', 'decaf-picker-actions');
	if (step !== 'model') {
		const back = append(actions, 'button', '', 'Back');
		back.type = 'button';
		back.addEventListener('click', onBack);
	}
	const cancel = append(actions, 'button', '', 'Cancel');
	cancel.type = 'button';
	cancel.addEventListener('click', onCancel);
}

function append<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
	const element = document.createElement(tag);
	if (className) element.className = className;
	if (text) element.appendChild(document.createTextNode(text));
	parent.append(element);
	return element;
}
