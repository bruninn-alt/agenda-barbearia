import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Casca } from '@/components/admin/Casca';
import { appUrl } from '@/lib/enderecos';
import { requireOwner } from '@/server/owner';
import '@/components/admin/admin.css';

export const metadata: Metadata = { title: 'Painel', robots: { index: false, follow: false } };
export default async function Layout({ children }: { children: ReactNode }) { const o = await requireOwner(); return <Casca site={appUrl()} nome={o.name.split(' ')[0]!}>{children}</Casca>; }