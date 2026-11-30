// One preview slot. Proposals wait their turn so a later one can say it replaced the earlier one.

export class ProposalGate {
	private proposed = false;
	private tail: Promise<void> = Promise.resolve();

	run<T extends { proposed: boolean }>(work: (already: boolean) => Promise<T> | T): Promise<T> {
		const previous = this.tail;
		let release = (): void => undefined;
		this.tail = new Promise<void>((resolve) => {
			release = resolve;
		});
		return previous.then(async () => {
			try {
				const result = await work(this.proposed);
				if (result.proposed) this.proposed = true;
				return result;
			} finally {
				release();
			}
		});
	}
}
