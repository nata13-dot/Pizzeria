/** Avisos entre partes de la app (p. ej. llegó un push: actualizar el tablero de cocina). */
type Listener = (data: Record<string, string>) => void;
const listeners = new Set<Listener>();
export function onAppEvent(listener: Listener): () => void { listeners.add(listener); return () => { listeners.delete(listener); }; }
export function emitAppEvent(data: Record<string, string>): void { for (const l of listeners) l(data); }
