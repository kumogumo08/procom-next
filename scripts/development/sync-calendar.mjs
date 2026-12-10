import { developmentEnv } from './env.mjs';

try {
  if (process.env.NODE_ENV === 'production') throw new Error('本番環境では即時同期できません。');
  const [provider, uid, ...rest] = process.argv.slice(2);
  if (!['youtube', 'twitcasting', 'twitch'].includes(provider) || !uid || !/^[\w-]{1,128}$/.test(uid) || rest.length) {
    throw new Error('npm run dev:sync-calendar -- <youtube|twitcasting|twitch> <ProcomユーザーUID>');
  }
  const env = developmentEnv();
  const response = await fetch('http://localhost:3000/api/internal/calendar-pro-sync-now', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60_000),
    headers: { authorization: `Bearer ${env.CALENDAR_PRO_TWITCASTING_REFRESH_SECRET}`, 'content-type': 'application/json' },
    body: JSON.stringify({ provider, uid }),
  });
  const report = await response.json().catch(() => null);
  if (!response.ok) {
    const retry = typeof report?.retryAt === 'number' ? ` 再試行可能時刻 ${new Date(report.retryAt).toISOString()}` : '';
    throw new Error(`HTTP ${response.status} ${report?.error ?? '同期に失敗しました。'}${retry}`);
  }
  console.log(provider, uid, report);
} catch (error) {
  console.error(`[LIVE CALENDAR] ${error.message}`);
  process.exitCode = 1;
}
