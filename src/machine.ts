import { hostname } from 'os';

export const MACHINE_KEY = 'decaf-machine';

export function computerName(): string {
	const name = hostname().trim();
	return name || 'computer';
}

export function machineName(stored: unknown, computer = computerName()): string {
	if (typeof stored === 'string' && stored.trim()) return stored.trim();
	return computer;
}
