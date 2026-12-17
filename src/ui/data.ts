import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, errorMessage, get } from "../api/client";
import type { Page } from "../api/types";

export type Resource<T> = { data: T | null; error: string | null; loading: boolean; reload: () => Promise<void>; setData: (updater: (current: T | null) => T | null) => void };

/**
 * Carga una sección. Si falla, conserva lo último que se mostró y expone el error
 * para que la sección lo muestre con "Intentar de nuevo".
 */
export function useResource<T>(fetcher: ((signal: AbortSignal) => Promise<T>) | null, deps: unknown[]): Resource<T> {
  const [data, setDataState] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!fetcher);
  const ctrl = useRef<AbortController | null>(null);
  const fetchRef = useRef(fetcher); fetchRef.current = fetcher;

  const reload = useCallback(async () => {
    const run = fetchRef.current;
    if (!run) { setLoading(false); return; }
    ctrl.current?.abort();
    const controller = new AbortController();
    ctrl.current = controller;
    setLoading(true);
    try {
      const result = await run(controller.signal);
      if (controller.signal.aborted) return;
      setDataState(result); setError(null);
    } catch (e) {
      if (controller.signal.aborted || (e instanceof ApiError && e.code === "aborted")) return;
      setError(errorMessage(e));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void reload(); return () => ctrl.current?.abort(); }, deps);
  const setData = useCallback((updater: (current: T | null) => T | null) => setDataState((cur) => updater(cur)), []);
  return { data, error, loading, reload, setData };
}

export type Paged<T> = { items: T[]; total: number; error: string | null; loading: boolean; loadingMore: boolean; hasMore: boolean; loadMore: () => void; reload: () => Promise<void> };

/** Lista paginada con "Cargar más". Nunca se queda con una carga incompleta sin avisar. */
export function usePaged<T>(path: string | null, query: Record<string, string | number | boolean | undefined | null>, perPage = 30): Paged<T> {
  const [items, setItems] = useState<T[]>([]);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const [loadingMore, setLoadingMore] = useState(false);
  const key = JSON.stringify([path, query, perPage]);
  const ctrl = useRef<AbortController | null>(null);

  const fetchPage = useCallback(async (n: number) => {
    if (!path) return;
    ctrl.current?.abort();
    const controller = new AbortController();
    ctrl.current = controller;
    if (n === 1) setLoading(true); else setLoadingMore(true);
    try {
      const result = await get<Page<T>>(path, { ...query, page: n, per_page: perPage }, controller.signal);
      if (controller.signal.aborted) return;
      setItems((cur) => (n === 1 ? result.data : [...cur, ...result.data]));
      setPage(result.current_page); setLastPage(result.last_page); setTotal(result.total); setError(null);
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(errorMessage(e));
    } finally {
      if (!controller.signal.aborted) { setLoading(false); setLoadingMore(false); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => { void fetchPage(1); return () => ctrl.current?.abort(); }, [fetchPage]);
  return { items, total, error, loading, loadingMore, hasMore: page < lastPage, loadMore: () => void fetchPage(page + 1), reload: () => fetchPage(1) };
}

/** Errores de la API por campo, con foco en el primero. */
export function useFieldErrors() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const refs = useRef<Record<string, { focus?: () => void } | null>>({});
  const register = (name: string) => (el: { focus?: () => void } | null) => { refs.current[name] = el; };
  /** Muestra los errores y lleva el foco al primer campo registrado que tenga error. */
  const show = (next: Record<string, string>, order: string[] = []) => {
    setErrors(next);
    const first = [...order, ...Object.keys(next)].find((f) => next[f] && refs.current[f]?.focus);
    if (first) setTimeout(() => refs.current[first]?.focus?.(), 50);
  };
  const fromError = (e: unknown, order: string[] = []): boolean => {
    if (!(e instanceof ApiError) || Object.keys(e.errors).length === 0) return false;
    const next: Record<string, string> = {};
    for (const [field, messages] of Object.entries(e.errors)) next[field] = messages[0];
    show(next, order);
    return true;
  };
  const clear = (field?: string) => setErrors((cur) => {
    if (!field) return {};
    if (!cur[field]) return cur;
    const { [field]: _, ...rest } = cur;
    return rest;
  });
  return { errors, setErrors: (next: Record<string, string>) => show(next), fromError, clear, register };
}

/** Trae todas las páginas (para selectores con buscador). Tope de seguridad: 30 páginas. */
export async function fetchAll<T>(path: string, query: Record<string, string | number | boolean | undefined> = {}, signal?: AbortSignal): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; page <= 30; page++) {
    const r = await get<Page<T>>(path, { ...query, page, per_page: 100 }, signal);
    all.push(...r.data);
    if (r.current_page >= r.last_page) break;
  }
  return all;
}
