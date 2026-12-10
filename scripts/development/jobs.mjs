import { setTimeout as wait } from 'node:timers/promises';
import { developmentEnv } from './env.mjs';

try {
  const env = developmentEnv();
  const loop = process.argv.includes('--watch');
  const jobs = ['listing-sync', 'calendar-pro-youtube-refresh', 'calendar-pro-twitch-refresh'];
  if (env.TWITCASTING_CLIENT_ID?.trim() && env.TWITCASTING_CLIENT_SECRET?.trim()) {
    jobs.push('calendar-pro-twitcasting-refresh');
  }
  do {
    for (const job of jobs) {
      const secret = job === 'listing-sync' ? env.LISTING_SYNC_SECRET : env.CALENDAR_PRO_TWITCASTING_REFRESH_SECRET;
      const response = await fetch(`http://localhost:3000/api/internal/${job}`, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(120_000),
        headers: { authorization: `Bearer ${secret}` },
      });
      if (!response.ok) throw new Error(`${job} HTTP ${response.status}`);
      const report = await response.json();
      const { processed, refreshed, failed, purged, more, retryAt } = report;
      console.log(job, { processed, refreshed, failed, purged, more, retryAt });
      if (job === 'listing-sync' || !more || retryAt) continue;
      for (let page = 1; page < 20; page++) {
        const next = await fetch(`http://localhost:3000/api/internal/${job}`, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(120_000),
          headers: { authorization: `Bearer ${secret}` },
        });
        if (!next.ok) throw new Error(`${job} HTTP ${next.status}`);
        const report = await next.json();
        console.log(job, { refreshed: report.refreshed, failed: report.failed, purged: report.purged });
        if (!report.more || report.retryAt) break;
      }
    }
    if (loop) await wait(30 * 60 * 1000);
  } while (loop);
} catch (error) {
  console.error(`[Procom jobs] ${error.message}`);
  process.exitCode = 1;
}
