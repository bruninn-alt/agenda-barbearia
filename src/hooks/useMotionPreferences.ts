'use client';
import { useSyncExternalStore } from 'react';

const KEY = 'ag-movimento'; const subs = new Set<() => void>();
const root = () => document.documentElement;
type Net = { saveData?: boolean; effectiveType?: string; addEventListener?: (t: string, f: () => void) => void };
function decide() {
  let saved: string | null = null; try { saved = localStorage.getItem(KEY); } catch { /* sem armazenamento */ }
  const net = (navigator as Navigator & { connection?: Net }).connection ?? {};
  const off = saved === 'estatico' || (saved !== 'animado' && (matchMedia('(prefers-reduced-motion: reduce)').matches || net.saveData || /2g/.test(net.effectiveType ?? '')));
  root().dataset.movimento = off ? 'estatico' : 'animado'; for (const f of subs) f();
}
function subscribe(f: () => void) {
  subs.add(f); const mq = matchMedia('(prefers-reduced-motion: reduce)');
  // Mudou a preferência do sistema com a página aberta: vale na hora, e a escolha manual antiga cai.
  const change = () => { try { localStorage.removeItem(KEY); } catch { /* idem */ } decide(); };
  mq.addEventListener('change', change); window.addEventListener('storage', decide);
  return () => { subs.delete(f); mq.removeEventListener('change', change); window.removeEventListener('storage', decide); };
}
export function useMotionPreferences() {
  const animated = useSyncExternalStore(subscribe, () => root().dataset.movimento === 'animado', () => false);
  const setAnimated = (on: boolean) => { try { localStorage.setItem(KEY, on ? 'animado' : 'estatico'); } catch { /* vale só nesta visita */ } decide(); };
  return { animated, setAnimated };
}