import { myBooking } from '@/domain/bookings';
import { publishedPage } from '@/domain/content';
import { calendarFile } from '@/lib/ics';
import { appUrl } from '@/server/auth';
import { customerRoute } from '@/server/http';

export const GET = customerRoute(async ({ me, params }) => {
  const [b, page] = await Promise.all([myBooking(me.accountId, params.id!), publishedPage()]);
  return new Response(calendarFile(b, page, appUrl()), { headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': `attachment; filename="agenda-barbearia-${b.date}.ics"`, 'cache-control': 'private, no-store' } });
});