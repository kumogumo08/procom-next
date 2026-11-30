'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

export default function AccountSettingsForm() {
  const router = useRouter();
  const [message, setMessage] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');

    const res = await fetch('/account/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        newUsername,
        newEmail,
        newPassword,
      }),
    });

    const resultText = await res.text();

    if (res.ok) {
      setMessage('✅ アカウント情報を更新しました');
      const sessionRes = await fetch('/api/session');
      const session = await sessionRes.json();
      if (session.uid) {
        router.refresh();
        setTimeout(() => {
          router.push(`/user/${session.uid}`);
        }, 1000);
      }
    } else {
      setMessage(`❌ ${resultText}`);
    }
  };

  const handleWithdraw = async () => {
    if (withdrawing) return;
    const confirmed = confirm('本当にアカウントを削除しますか？この操作は元に戻せません。PROの継続請求は停止します。契約と請求の記録は残ります。');
    if (!confirmed) return;

    setWithdrawing(true);
    try {
      const res = await fetch('/api/account/delete', { method: 'DELETE' });
      if (res.ok) {
        await fetch('/api/logout').catch(() => undefined);
        alert('退会処理が完了しました。ご利用ありがとうございました。');
        router.push('/deleted');
        return;
      } else {
        const msg = await res.text();
        alert('退会に失敗しました：' + msg);
      }
    } catch (err) {
      alert('退会処理中にエラーが発生しました。');
      console.error(err);
    }
    setWithdrawing(false);
  };

  return (
    <>
      <div className="account-container">
        <h2>アカウント設定</h2>
        {message && <p style={{ textAlign: 'center' }}>{message}</p>}
        <form onSubmit={handleSubmit}>
          <label htmlFor="newUsername">新しいユーザー名</label>
          <input
            type="text"
            id="newUsername"
            value={newUsername}
            onChange={(e) => setNewUsername(e.target.value)}
            placeholder="変更しない場合は空欄"
          />

          <label htmlFor="newEmail">新しいメールアドレス</label>
          <input
            type="email"
            id="newEmail"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            placeholder="変更しない場合は空欄"
          />

          <label htmlFor="newPassword">新しいパスワード</label>
          <div style={{ position: 'relative' }}>
            <input
              type={showPassword ? 'text' : 'password'}
              id="newPassword"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="変更しない場合は空欄"
            />
            <i
              className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}
              onClick={() => setShowPassword(!showPassword)}
              style={{
                position: 'absolute',
                right: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                cursor: 'pointer',
              }}
            ></i>
          </div>

          <button type="submit">保存する</button>
        </form>
      </div>

      <div className="account-container" style={{ marginTop: 24 }}>
        <h2>規約と方針</h2>
        <p>
          <Link href="/terms">利用規約</Link>
        </p>
        <p>
          <Link href="/privacy">プライバシーポリシー</Link>
        </p>
        <p>
          <Link href="/tokusho">特定商取引法に基づく表記</Link>
        </p>
      </div>

      <div className="account-container" style={{ marginTop: 30, borderTop: '2px solid #f55' }}>
        <h2 style={{ color: '#c00' }}>アカウントを削除する</h2>
        <p>この操作は元に戻せません。本当に退会される場合のみ実行してください。</p>
        <p>
          PROを契約中の場合、退会すると継続請求は停止します。アカウントを残したまま期間の終わりに解約する操作は、このページの「契約を管理する」です。退会後も、契約と請求の記録は残ります。
        </p>
        <button
          onClick={handleWithdraw}
          disabled={withdrawing}
          style={{ backgroundColor: '#d9534f', marginTop: 10 }}
        >
          {withdrawing ? '退会処理中...' : '退会する'}
        </button>
      </div>
    </>
  );
}
