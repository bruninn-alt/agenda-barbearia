import { cache } from 'react';
import { headers } from 'next/headers';
import { one } from './db';
import { customerSession } from './auth';
import { publishedPage } from '@/domain/content';

export const page = cache(publishedPage);
export const me = cache(async () => customerSession(await headers()));
export const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** Hora pedida pelo endereço. Só data, hora e se continua livre. */
export async function requestedSlot(id: unknown) {
  if (!isUuid(id)) return null;
  const r = await one<{ id: string; date: string; hour: number; starts_at: Date; version: number; free: boolean }>(
    'SELECT s.id, s.local_date AS date, s.local_hour AS hour, s.starts_at, s.version, EXISTS (SELECT 1 FROM free_slots f WHERE f.id = s.id) AS free FROM slots s WHERE s.id = $1', [id]);
  return r && { slot: { id: r.id, date: r.date, hour: r.hour, startsAt: r.starts_at.toISOString(), version: r.version }, free: r.free };
}