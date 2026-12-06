// Proposals run one at a time so each one can read the vault before the next is built.

export function queuedPreviewLead(behind: number): string {
	if (behind <= 0) return '';
	if (behind === 1) return 'This preview is queued behind 1 other. ';
	return `This preview is queued behind ${behind} others. `;
}

/** Apply the previews that were open when Accept all was clicked, in order. */
export async function acceptQueued<T>(
	pending: readonly T[],
	front: () => T | undefined,
	apply: (item: T) => Promise<boolean>,
	shift: () => void | Promise<void>,
): Promise<void> {
	for (const item of pending) {
		if (front() !== item) return;
		const applied = await apply(item);
		if (!applied || front() !== item) return;
		await shift();
	}
}

export class ProposalGate {
	private tail: Promise<void> = Promise.resolve();

	run<T>(work: () => Promise<T> | T): Promise<T> {
		const previous = this.tail;
		let release = (): void => undefined;
		this.tail = new Promise<void>((resolve) => {
			release = resolve;
		});
		return previous.then(async () => {
			try {
				return await work();
			} finally {
				release();
			}
		});
	}
}
