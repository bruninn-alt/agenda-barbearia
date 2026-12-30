'use client';
import { useMemo, useState } from 'react';

/** Só categorias com foto, contagem visível e ordem de leitura sempre igual à publicada. */
export function useGalleryFilter<T extends { category: string }>(items: T[]) {
  const [category, setCategory] = useState<string | null>(null);
  const categories = useMemo(() => { const m = new Map<string, number>(); for (const i of items) m.set(i.category, (m.get(i.category) ?? 0) + 1); return [...m].map(([name, count]) => ({ name, count })); }, [items]);
  const current = category && categories.some((c) => c.name === category) ? category : null;
  return { category: current, setCategory, categories, list: current ? items.filter((i) => i.category === current) : items };
}