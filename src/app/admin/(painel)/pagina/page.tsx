import { EditorPagina } from '@/components/admin/EditorPagina';
import { requireOwner } from '@/server/owner';
export default async function Page() { await requireOwner(); return <EditorPagina />; }