import { get } from "../api/client";
import type { PosCatalog } from "../api/types";
import { load, save } from "../lib/storage";

const KEY = "pz2.catalog";
/** Catálogo guardado para abrir el punto de venta al instante y aunque falle la red un momento. */
export const cachedCatalog = (): PosCatalog | null => load<PosCatalog | null>(KEY, null);

export async function fetchCatalog(signal?: AbortSignal): Promise<PosCatalog> {
  const catalog = await get<PosCatalog>("/pos/catalog", undefined, signal);
  save(KEY, catalog);
  return catalog;
}
