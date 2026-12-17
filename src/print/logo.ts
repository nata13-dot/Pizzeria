import { get } from "../api/client";

/**
 * El logo del negocio como data URL, para meterlo en el ticket (la imagen del ticket no puede
 * cargar archivos de otro sitio). Se pide a la API una sola vez por logo y se guarda en memoria.
 */
const cache = new Map<string, string>();

export async function logoDataUrl(logoUrl: string | null): Promise<string | null> {
  if (!logoUrl) return null;
  const hit = cache.get(logoUrl);
  if (hit) return hit;
  try {
    const r = await get<{ data_url: string | null }>("/business/logo");
    if (!r.data_url) return null;
    cache.set(logoUrl, r.data_url);
    return r.data_url;
  } catch {
    return null; // sin logo el ticket sale igual, con el nombre del negocio
  }
}
