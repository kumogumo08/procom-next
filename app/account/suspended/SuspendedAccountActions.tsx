'use client';

import WithdrawForm from '../WithdrawForm';

export default function SuspendedAccountActions() {
  return (
    <div className="mt-8 flex flex-col gap-3">
      <WithdrawForm
        buttonClassName="inline-flex min-h-11 w-full items-center justify-center rounded bg-red-700 px-4 text-sm font-medium text-white disabled:opacity-60"
        buttonLabel="アカウントを削除する"
        confirmation="本当にアカウントを削除しますか？この操作は元に戻せません。"
      />
      <form action="/api/logout" method="POST">
        <button
          type="submit"
          className="inline-flex min-h-11 w-full items-center justify-center rounded border border-neutral-300 bg-white px-4 text-sm"
        >
          ログアウト
        </button>
      </form>
    </div>
  );
}
