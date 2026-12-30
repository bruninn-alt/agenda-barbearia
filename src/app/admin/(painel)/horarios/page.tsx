import { Horarios } from '@/components/admin/Horarios';
import { availability } from '@/domain/agenda';
import { requireOwner } from '@/server/owner';
import { page } from '@/server/view';
export default async function Page() { await requireOwner(); const [a, c] = await Promise.all([availability(null, 1), page()]); return <Horarios hoje={a.today} expediente={c.hours} />; }