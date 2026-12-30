'use client';
import { useState, type FormEvent } from 'react';
import { Aviso, Campo, Marca } from '@/components/ui';
import { api, errorText } from '@/lib/api';

type Step = 'senha' | 'codigo' | 'ativar' | 'guardar';
export function EntrarPainel({ inicial }: { inicial: 'senha' | 'ativar' }) {
  const [step, setStep] = useState<Step>(inicial); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [backup, setBackup] = useState(false); const [data, setData] = useState<{ qr: string; secret: string; backupCodes: string[] } | null>(null);
  const run = (work: (d: Record<string, string>) => Promise<void>) => async (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); if (busy) return; setBusy(true); setError(''); try { await work(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>); } catch (x) { setError(errorText(x)); } setBusy(false); };
  const go = () => window.location.assign('/admin');
  const login = run(async (d) => { const r = await api<{ secondFactor: boolean }>('/api/admin/auth/login', { method: 'POST', body: { usuario: d.usuario, senha: d.senha } }); if (r.secondFactor) setStep('codigo'); else window.location.assign('/admin'); });
  const code = run(async (d) => { await api('/api/admin/auth/code', { method: 'POST', body: { code: d.codigo, backup } }); if (step === 'guardar') setData((x) => x && { ...x, qr: '' }); else go(); });
  const enroll = run(async (d) => { setData(await api('/api/admin/auth/enroll', { method: 'POST', body: { senha: d.senha } })); setStep('guardar'); });
  return (
    <>{error && <Aviso tipo="erro">{error}</Aviso>}
      {step === 'senha' && <form className="form" onSubmit={login}><Campo label="Usuário" name="usuario" autoComplete="username" autoCapitalize="none" spellCheck={false} required /><Campo label="Senha" name="senha" type="password" autoComplete="current-password" required /><button className="bt bt-azul" disabled={busy}>Entrar no painel</button></form>}
      {step === 'codigo' && <form className="form" onSubmit={code}><Campo key={String(backup)} label={backup ? 'Código reserva' : 'Código do aplicativo'} name="codigo" inputMode={backup ? 'text' : 'numeric'} autoComplete="one-time-code" autoFocus required /><Marca checked={backup} onChange={(e) => setBackup(e.target.checked)}>Usar um código reserva</Marca><button className="bt bt-azul" disabled={busy}>Confirmar</button></form>}
      {step === 'ativar' && <form className="form" onSubmit={enroll}><p>Antes de usar o painel, ative o segundo fator: um código que muda no seu celular. Tenha um aplicativo autenticador instalado e confirme a senha.</p><Campo label="Senha" name="senha" type="password" autoComplete="current-password" required /><button className="bt bt-azul" disabled={busy}>Continuar</button></form>}
      {step === 'guardar' && data && (data.qr ? <form className="form" onSubmit={code}>
        { }
        <p>1. Leia o QR code no aplicativo autenticador.</p><img src={data.qr} width={220} height={220} alt="QR code do segundo fator" /><p className="nota">Sem câmera? Digite a chave: <code className="chave">{data.secret}</code></p>
        <Campo label="2. Digite o código de 6 números" name="codigo" inputMode="numeric" autoComplete="one-time-code" required /><button className="bt bt-azul" disabled={busy}>Ativar</button></form>
        : <div className="form"><Aviso tipo="certo">Segundo fator ativo.</Aviso><p><strong>Guarde estes códigos reserva fora do celular.</strong> Cada um entra uma vez se você perder o aparelho. Eles não aparecem de novo.</p><ul className="reservas">{data.backupCodes.map((c) => <li key={c}><code>{c}</code></li>)}</ul><button type="button" className="bt bt-azul" onClick={go}>Já guardei, abrir o painel</button></div>)}
    </>
  );
}