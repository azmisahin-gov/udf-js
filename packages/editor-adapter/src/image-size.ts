export interface ImageSize {
  width: number;
  height: number;
}

export interface ImageResizeOptions {
  /** Largest allowed width, usually the page or table-cell content width. */
  maxWidth: number;
  /** Smallest allowed width. Defaults to 16pt. */
  minWidth?: number;
}

/**
 * Resizes an image to a target width while preserving its aspect ratio and
 * clamping the result to the available width.
 */
export function resizeImageWidth(
  current: ImageSize,
  targetWidth: number,
  options: ImageResizeOptions
): ImageSize {
  const minWidth = Math.max(1, options.minWidth ?? 16);
  const maxWidth = Math.max(minWidth, options.maxWidth);
  const width = Math.round(Math.min(maxWidth, Math.max(minWidth, targetWidth)));
  const ratio = current.width > 0 && current.height > 0 ? current.height / current.width : 1;
  return { width, height: Math.max(1, Math.round(width * ratio)) };
}
