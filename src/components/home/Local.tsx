'use client';
import { useEffect, useState } from 'react';
import type { PageContent } from '@/lib/content';
import { localDate, localMinutes, weekday } from '@/lib/time';

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const isOpen = (h: PageContent['hours'], now: Date) => { const d = h.find((x) => x.day === weekday(localDate(now))); const m = localMinutes(now); return Boolean(d?.open && m >= mins(d.open) && m < mins(d.close!)); };
/** Expediente da loja. Não diz nada sobre haver hora livre. */
export function Aberto({ hours, now }: { hours: PageContent['hours']; now: string }) {
  const [open, setOpen] = useState(() => isOpen(hours, new Date(now)));
  useEffect(() => { const skew = new Date(now).getTime() - Date.now(); const t = setInterval(() => setOpen(isOpen(hours, new Date(Date.now() + skew))), 30000); return () => clearInterval(t); }, [hours, now]);
  return <p className="aberto" data-aberto={open || undefined}>{open ? 'Loja aberta agora' : 'Loja fechada agora'}</p>;
}
export function Copiar({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return <button type="button" className="bt bt-linha" onClick={async () => { try { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 2500); } catch { /* o endereço continua selecionável */ } }}><span role="status">{ok ? 'Endereço copiado' : 'Copiar endereço'}</span></button>;
}