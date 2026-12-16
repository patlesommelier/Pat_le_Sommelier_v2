'use client';
// Le portail se met à jour seul (relevé des frigos toutes les 3 minutes) tant que la page est ouverte et visible.
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export function Rafraichir({ minutes = 3 }: { minutes?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') router.refresh(); }, minutes * 60_000);
    return () => window.clearInterval(t);
  }, [router, minutes]);
  return null;
}
