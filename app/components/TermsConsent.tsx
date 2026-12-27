'use client';

import { useEffect, useRef, useState } from 'react';
import type { ConsentTerms } from '@/lib/terms';

export default function TermsConsent({ uid, terms, onLater, onDone, checkout = false }: {
  checkout?: boolean;
  uid: string;
  terms: ConsentTerms & { required: boolean };
  onLater: () => void;
  onDone: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sending = useRef(false);

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);

  async function accept() {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/terms/consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid, version: terms.version, accepted: true }),
        signal: AbortSignal.timeout(20000),
      });
      if (response.status === 409 || response.status === 401) {
        window.location.reload();
        return;
      }
      if (!response.ok || !(await response.json()).ok) throw new Error();
      onDone();
    } catch {
      setError('同意を記録できませんでした。通信環境を確認し、もう一度お試しください。');
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="terms-heading" onCancel={event => { event.preventDefault(); if (!terms.required && !busy) onLater(); }}
      className="m-auto w-[92%] max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl bg-white p-5 text-sm leading-6 text-[#38385a] shadow-xl backdrop:bg-slate-950/50 sm:p-8">
      <h2 id="terms-heading" className="text-xl font-bold">利用規約の確認</h2>
      {checkout && <p className="mt-2 font-semibold">PROの新規申込みには同意が必要です。同意後、もう一度申込みボタンを押してください。</p>}
      {terms.currentVersion === terms.version ? (
        <p className="mt-2">{terms.effective}から利用規約（{terms.version}）が適用されています。</p>
      ) : (
        <p className="mt-2">
          <a className="text-blue-700 underline" href={'/terms?version=' + terms.currentVersion} target="_blank" rel="noopener noreferrer">現行版（{terms.currentVersion}）</a>
          は改訂版（{terms.version}）の効力発生まで適用されます。効力発生日は{terms.effective ?? '未定'}です。
          事前に同意すると、効力発生日に再度同意する必要はありません。
        </p>
      )}
      <div className="my-4 rounded-xl bg-[#f4f4f8] p-4">
        <p className="font-semibold">主な改訂内容</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {terms.summary.map(item => <li key={item}>{item}</li>)}
        </ul>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-blue-700">
        <a className="underline" href={'/terms?version=' + terms.version} target="_blank" rel="noopener noreferrer">利用規約（{terms.version}）の全文 ↗</a>
        <a className="underline" href="/privacy" target="_blank" rel="noopener noreferrer">プライバシーポリシー ↗</a>
      </div>
      <p className="mt-3 text-xs leading-5">同意しない場合もPRO契約は自動解約されません。更新を希望しない場合は、次回更新前に解約を予約してください。</p>
      {error && <p role="alert" className="mt-3 text-red-700">{error}</p>}
      <button type="button" disabled={busy} onClick={accept}
        className="my-4 w-full rounded-lg bg-blue-600 px-3 py-3 font-bold text-white disabled:opacity-60">
        {busy ? '記録しています…' : '利用規約（' + terms.version + '）に同意する'}
      </button>
      {(checkout || !terms.required) && (
        <button type="button" disabled={busy} className="mb-4 w-full rounded-lg border py-2" onClick={onLater}>{checkout ? '申込みに戻る' : 'あとで確認する'}</button>
      )}
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-2 underline">
        <a href="/account">PRO解約・退会</a>
        <a href="/help">お問い合わせ</a>
        <form method="post" action="/api/logout"><button type="submit" className="underline">ログアウト</button></form>
      </div>
    </dialog>
  );
}
