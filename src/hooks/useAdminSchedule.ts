'use client';
import { useState } from 'react';
import type { adminDay, weekSummary } from '@/domain/agenda';
import { api, errorText } from '@/lib/api';
import { useAdmin } from './useAdmin';

export type Day = Awaited<ReturnType<typeof adminDay>>; type Week = Awaited<ReturnType<typeof weekSummary>>;
/** Um dia do painel: alternância imediata, volta atrás em erro e reconciliação com o que o servidor tem. */
export function useAdminSchedule(date: string, week: string) {
  const { data, setData, error, late, load } = useAdmin<{ day: Day; week: Week }>(`horarios?date=${date}&semana=${week}`);
  const [saving, setSaving] = useState<Set<number>>(new Set()); const [fault, setFault] = useState('');
  const toggle = async (hour: number) => {
    const s = data?.day.slots[hour]; if (!s || saving.has(hour)) return; const open = s.state !== 'livre'; const before = data!;
    setFault(''); setSaving((x) => new Set(x).add(hour)); setData({ ...before, day: { ...before.day, slots: before.day.slots.map((x) => (x.hour === hour ? { ...x, state: open ? 'livre' : 'fechado' } : x)) } });
    try { const r = await api<{ day: Day }>('/api/admin/horarios/vaga', { method: 'POST', body: { date, hour, open, version: s.version } }); setData((d) => (d && d.day.date === r.day.date ? { ...d, day: r.day } : d)); } catch (e) { setFault(errorText(e)); setData((d) => (d && d.day.date === before.day.date ? before : d)); } finally { setSaving((x) => { const n = new Set(x); n.delete(hour); return n; }); void load(); }
  };
  return { day: data?.day.date === date ? data.day : null, week: data?.week ?? [], saving, toggle, load, late, error: fault || error, clear: () => setFault('') };
}