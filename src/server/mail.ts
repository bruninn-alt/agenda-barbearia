import nodemailer, { type Transporter } from 'nodemailer';
import { rows } from './db';

let smtp: Transporter | null = null;
export async function sendMail(to: string, subject: string, body: string) {
  if (process.env.MAIL_TRANSPORT === 'smtp') {
    if (!process.env.SMTP_URL) throw new Error('SMTP_URL não configurada.');
    smtp ??= nodemailer.createTransport(process.env.SMTP_URL);
    // Falha de e-mail não revela cadastro nem derruba a ação principal.
    await smtp.sendMail({ from: process.env.MAIL_FROM, to, subject: `${subject} · Casa Modelo`, text: body }).catch((e: Error) => console.error('[e-mail] falha no envio:', e.name));
    return;
  }
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_LOCAL_TRANSPORT !== 'true') { console.error('[e-mail] transporte não configurado. Defina MAIL_TRANSPORT=smtp.'); return; }
  await rows(`INSERT INTO local_messages (channel, destination, subject, body) VALUES ('email', $1, $2, $3)`, [to, subject, body]);
}
