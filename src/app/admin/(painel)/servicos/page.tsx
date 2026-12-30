import { Servicos } from '@/components/admin/Servicos';
import { requireOwner } from '@/server/owner';
export default async function Page() { await requireOwner(); return <Servicos />; }