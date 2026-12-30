'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { onContentChange } from '@/hooks/useLiveAvailability';

/** Reconsulta o conteúdo publicado sem desmontar a tela: quem está reservando não perde a escolha. */
export function Atualiza() { const router = useRouter(); useEffect(() => onContentChange(() => router.refresh()), [router]); return null; }