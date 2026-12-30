import { Agenda } from '@/components/admin/Agenda';
import { availability } from '@/domain/agenda';
import { requireOwner } from '@/server/owner';
export default async function Page() { await requireOwner(); return <Agenda hoje={(await availability(null, 1)).today} />; }