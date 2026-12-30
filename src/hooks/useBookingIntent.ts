'use client';
import { useCallback } from 'react';
import { newKey } from '@/lib/api';

const NAME = 'ag-intencao'; const VALID = 30 * 60_000;
type Intent = { scope: string; key: string; at: number };
/**
 * Uma chave por intenção (quem, qual hora, qual versão). Recarregar ou repetir depois de perder a resposta
 * reaproveita a chave, e o servidor devolve a mesma reserva. Guarda só um número aleatório.
 */
export function useBookingIntent() {
  const keyFor = useCallback((scope: string) => {
    try {
      const old = JSON.parse(sessionStorage.getItem(NAME) ?? 'null') as Intent | null;
      if (old?.scope === scope && Date.now() - old.at < VALID) return old.key;
      const made: Intent = { scope, key: newKey(), at: Date.now() }; sessionStorage.setItem(NAME, JSON.stringify(made)); return made.key;
    } catch { return newKey(); }
  }, []);
  const clear = useCallback(() => { try { sessionStorage.removeItem(NAME); } catch { /* sem armazenamento */ } }, []);
  return { keyFor, clear };
}