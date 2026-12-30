import { Clientes } from '@/components/admin/Clientes';
import { requireOwner } from '@/server/owner';
export default async function Page() { await requireOwner(); return <Clientes />; }