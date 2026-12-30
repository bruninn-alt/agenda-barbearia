'use client';
import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react';

type FieldProps = Omit<ComponentProps<'input'>, 'id'> & { label: string; hint?: string; error?: string };
export function Campo({ label, hint, error, type, ...p }: FieldProps) {
  const id = useId(); const [show, setShow] = useState(false); const secret = type === 'password';
  return (
    <div className="campo" data-erro={error ? '' : undefined}>
      <label htmlFor={id}>{label}</label>
      <div className="campo-caixa">
        <input id={id} type={secret && show ? 'text' : type} aria-invalid={error ? true : undefined} aria-describedby={`${hint ? `${id}-d` : ''} ${error ? `${id}-e` : ''}`.trim() || undefined} {...p} />
        {secret && <button type="button" className="campo-olho" onClick={() => setShow(!show)} aria-pressed={show}>{show ? 'Ocultar' : 'Mostrar'}</button>}
      </div>
      {hint && <p className="campo-dica" id={`${id}-d`}>{hint}</p>}
      {error && <p className="campo-erro" id={`${id}-e`}>{error}</p>}
    </div>
  );
}
export function Marca({ children, ...p }: Omit<ComponentProps<'input'>, 'type'> & { children: ReactNode }) {
  return <label className="marcar"><input type="checkbox" {...p} /><span>{children}</span></label>;
}
export function Aviso({ tipo = 'info', children }: { tipo?: 'info' | 'erro' | 'certo'; children: ReactNode }) {
  return <div className={`aviso aviso-${tipo}`} role={tipo === 'erro' ? 'alert' : 'status'}>{children}</div>;
}

/** Diálogo nativo: prende o foco, fecha com Escape e devolve o foco ao botão que abriu. */
export function Dialogo({ aberto, fechar, titulo, children, largo }: { aberto: boolean; fechar: () => void; titulo: string; children: ReactNode; largo?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null); const id = useId();
  useEffect(() => { const d = ref.current; if (!d) return; if (aberto && !d.open) d.showModal(); if (!aberto && d.open) d.close(); }, [aberto]);
  return (
    <dialog ref={ref} className={`dialogo${largo ? ' dialogo-largo' : ''}`} aria-labelledby={id} onCancel={(e) => { if (e.target === ref.current) { e.preventDefault(); fechar(); } }} onClick={(e) => { if (e.target === ref.current) fechar(); }}>
      {aberto && <div className="dialogo-corpo"><header><h2 id={id}>{titulo}</h2><button type="button" className="bt-icone" onClick={fechar} aria-label="Fechar">✕</button></header>{children}</div>}
    </dialog>
  );
}
export function Filete({ className = '' }: { className?: string }) { return <span className={`filete ${className}`} aria-hidden="true" />; }