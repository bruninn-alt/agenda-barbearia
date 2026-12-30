'use client';
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import type { Availability, FreeSlot } from '@/domain/agenda';
import { api } from '@/lib/api';
import { openLive } from '@/lib/live';

export type LiveState = Omit<Availability, 'days'> & { slots: Record<string, FreeSlot[]>; status: 'ao-vivo' | 'atualizando' | 'sem-conexao'; loading: boolean };

// Um só estado por aba: a página inicial e a reserva leem os mesmos dados.
let state: LiveState | null = null; let users = 0; let close: (() => void) | null = null; let from: string | null = null;
let asked = 0, applied = 0, running = false, again = false, live = false; let expiry: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>(); const contentListeners = new Set<() => void>();
const set = (n: LiveState) => { state = n; for (const l of listeners) l(); };

const seed = (a: Availability): LiveState => ({ ...a, slots: Object.fromEntries(a.days.map((d) => [d.date, d.slots])), status: 'ao-vivo', loading: false });
function apply(a: Availability, order: number) {
  // Resposta mais antiga que a já exibida é descartada, por versão e por ordem de pedido.
  if (order < applied || (state && a.version < state.version)) return;
  applied = order; const next = seed(a);
  set({ ...next, slots: state && state.version === a.version ? { ...state.slots, ...next.slots } : next.slots, status: live ? 'ao-vivo' : 'atualizando' });
  clearTimeout(expiry);
  // A hora sai da tela sozinha quando começa.
  if (a.next) expiry = setTimeout(() => void refresh(), Math.min(Math.max(new Date(a.next.startsAt).getTime() - new Date(a.now).getTime(), 0) + 400, 2 ** 31 - 1));
}
async function refresh(): Promise<void> {
  if (running) { again = true; return; }
  running = true; const order = ++asked;
  try { apply(await api<Availability>(`/api/availability?days=7${from ? `&from=${from}` : ''}`), order); } catch { if (state) set({ ...state, loading: false, status: navigator.onLine ? 'atualizando' : 'sem-conexao' }); }
  running = false; if (again) { again = false; await refresh(); }
}
function start(initial: Availability) {
  if (!state || initial.version >= state.version) { if (!state) from = initial.from; state = { ...seed(initial), status: state?.status ?? 'ao-vivo' }; }
  if (++users === 1) close = openLive('/api/events', {
    refresh: () => void refresh(),
    state: (on) => { live = on; if (state) set({ ...state, status: on ? 'ao-vivo' : navigator.onLine ? 'atualizando' : 'sem-conexao' }); },
    event: (e) => { if (e.type === 'content') { for (const l of contentListeners) l(); } if (e.type === 'resync' || (e.type === 'agenda' && (e.version ?? 0) > (state?.version ?? 0))) void refresh(); },
  });
  else void refresh();
  return () => { if (--users === 0) { close?.(); close = null; clearTimeout(expiry); } };
}

export function useLiveAvailability(initial: Availability) {
  const current = useSyncExternalStore(useCallback((l) => { listeners.add(l); return () => listeners.delete(l); }, []), () => state, () => null);
  const first = useMemo(() => seed(initial), [initial]);
  // A primeira pintura usa o servidor; daí em diante vale o estado compartilhado.
  useEffect(() => { const stop = start(initial); for (const l of listeners) l(); return stop; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const show = useCallback((date: string) => { from = date; if (state) set({ ...state, from: date, loading: !(date in state.slots) }); void refresh(); }, []);
  return { ...(current ?? first), show, refresh };
}
/** Preço ou página publicados em outra aba. */
export function onContentChange(l: () => void) { contentListeners.add(l); return () => { contentListeners.delete(l); }; }