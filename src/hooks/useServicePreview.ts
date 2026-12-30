'use client';
import { useState } from 'react';

/** Apontar, focar ou tocar mostram a mesma ferramenta. É só visual: nada aqui segue para a reserva. */
export function useServicePreview() {
  const [active, setActive] = useState(0);
  return { active, bind: (i: number) => ({ onPointerEnter: () => setActive(i), onFocus: () => setActive(i), onClick: () => setActive(i) }) };
}