/**
 * Columnas iguales para un ancho dado: cuántas caben de al menos `min` px y el ancho exacto de cada una,
 * para que todas las tarjetas midan lo mismo y la última fila no quede estirada.
 */
export function grid(width: number, min: number, gap: number, maxCols = 8): { cols: number; item: number } {
  const usable = Math.max(0, width);
  const cols = Math.max(1, Math.min(maxCols, Math.floor((usable + gap) / (min + gap))));
  return { cols, item: Math.floor((usable - gap * (cols - 1)) / cols) };
}
