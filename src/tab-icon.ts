// The short strokes above the cup in the coffee icon.

export interface IconBox {
	y: number;
	width: number;
	height: number;
}

export function isSteamBox(box: IconBox): boolean {
	if (box.height <= 0) return false;
	return box.y <= 5 && box.height <= 4 && box.width <= 4;
}
