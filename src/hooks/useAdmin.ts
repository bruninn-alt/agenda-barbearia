'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, errorText } from '@/lib/api';
import { openLive } from '@/lib/live';

/** Leitura do painel que se atualiza sozinha a cada mudança publicada pelo banco. Respostas antigas são descartadas. */
export function useAdmin<T>(path: string | null, live = true) {
  const [data, setData] = useState<T | null>(null); const [error, setError] = useState(''); const [late, setLate] = useState(false); const turn = useRef(0);
  const load = useCallback(async () => {
    if (!path) return; const n = ++turn.current;
    try { const d = await api<T>(`/api/admin/${path}`); if (n === turn.current) { setData(d); setError(''); } } catch (e) {
      if (n !== turn.current) return; if (e instanceof ApiError && (e.code === 'entre_primeiro' || e.code === 'segundo_fator')) { window.location.assign('/admin/entrar'); return; } setError(errorText(e));
    }
  }, [path]);
  useEffect(() => { void load(); if (!live) return; return openLive('/api/admin/events', { event: (e) => { if (e.type !== 'hello') void load(); }, refresh: () => void load(), state: (on) => setLate(!on) }); }, [load, live]);
  return { data, setData, error, late, load };
}