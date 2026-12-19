'use client';
// Case à cocher qui demande confirmation au moment où on la coche (décochée si l'on annule).
import type { ReactNode } from 'react';

export function CaseConfirmee({ name, question, children }: { name: string; question: string; children: ReactNode }) {
  return (
    <label className="case" style={{ margin: 0 }}>
      <input type="checkbox" name={name} onChange={(e) => { if (e.currentTarget.checked && !window.confirm(question)) e.currentTarget.checked = false; }} />
      <span>{children}</span>
    </label>
  );
}
