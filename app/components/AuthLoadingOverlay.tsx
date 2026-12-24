'use client';

import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

export default function AuthLoadingOverlay({ children }: { children: ReactNode }) {
  // 退会フォームの折りたたみ状態に関係なく画面全体を覆う。
  return createPortal(
    <div className="fixed inset-0 z-[9999] grid place-items-center overflow-y-auto bg-slate-950/30 px-5 py-4">
      <div role="status" aria-live="polite" className="flex w-full max-w-sm flex-col items-center gap-4 rounded-2xl bg-white px-6 py-7 text-center text-sm font-medium leading-6 text-slate-800 shadow-xl">
        <span aria-hidden="true" className="h-7 w-7 animate-spin rounded-full border-[3px] border-blue-100 border-t-blue-600 motion-reduce:animate-none" />
        {children}
      </div>
    </div>,
    document.body,
  );
}
