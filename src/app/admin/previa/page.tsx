import type { Metadata } from 'next';
import { Pagina } from '@/components/home/Pagina';
import { availability } from '@/domain/agenda';
import { activeServices, draftPage } from '@/domain/content';
import { requireOwner } from '@/server/owner';

export const metadata: Metadata = { title: 'Prévia', robots: { index: false, follow: false } };
export default async function Page() { await requireOwner(); const [c, s, a] = await Promise.all([draftPage(), activeServices(), availability(null, 7)]); return <Pagina c={c} services={s} agenda={a} logado={false} />; }