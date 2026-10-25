export function getTextSpriteLayout ( { boxWidth, worldUnitsPerPixel, fontSize, lineCount, align = 'left' } ) {
	const pixelsPerWorldUnit = 1 / Math.max( worldUnitsPerPixel, Number.EPSILON );
	const canvasWidth = Math.max( 1, Math.ceil( boxWidth * pixelsPerWorldUnit ) );
	// Match the textarea's 1px border and 4px content padding.
	const padding = 5;
	const lineHeight = Math.ceil( fontSize * 1.25 );
	const canvasHeight = Math.max( fontSize + padding * 2, lineCount * lineHeight + padding * 2 );
	const textX = align === 'center' ? canvasWidth / 2 : align === 'right' ? canvasWidth - padding : padding;

	return {
		canvasWidth,
		canvasHeight,
		padding,
		lineHeight,
		textX,
		spriteWidth: boxWidth,
		spriteHeight: canvasHeight * worldUnitsPerPixel
	};
}

export function getTextSpriteBaseline ( { padding, fontSize, lineHeight, fontAscent } ) {
	const browserCanvasBaselineAdjustment = - 2;
	return padding + Math.max( 0, lineHeight - fontSize ) / 2 + fontAscent + browserCanvasBaselineAdjustment;
}
