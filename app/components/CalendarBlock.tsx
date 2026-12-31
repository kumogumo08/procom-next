'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { BLOCK_LABELS } from '@/lib/blockLayout';
import { CALENDAR_CATEGORIES, CALENDAR_LINK_LABELS, calendarDate, calendarDay, calendarLink, legacyCalendarRows, type CalendarCategory, type CalendarEvent } from '@/lib/calendar';
import { cardTitle } from '@/components/ui/cardStyles';
import { fetchUserApi } from '@/lib/userProfileClient';
import styles from './CalendarBlock.module.css';

type LegacyEvent = CalendarEvent & { row: number; index: number };

const weekdays = ['日', '月', '火', '水', '木', '金', '土'];
const dateLabel = (day: string) => new Intl.DateTimeFormat('ja-JP', {
  month: 'long', day: 'numeric', weekday: 'short', timeZone: 'UTC',
}).format(new Date(day + 'T00:00:00Z'));

const periodDate = new Intl.DateTimeFormat('ja-JP', {
  year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC',
});

function eventPeriod(event: CalendarEvent): string {
  const startDay = periodDate.format(new Date(event.date + 'T00:00:00Z'));
  const start = event.start ? ' ' + event.start : '';
  const end = event.end ? ' ' + event.end : '';
  const timeZone = start || end ? ' JST' : '';
  if (event.endDate) {
    const endDay = periodDate.format(new Date(event.endDate + 'T00:00:00Z'));
    return startDay + start + ' ～ ' + endDay + end + timeZone;
  }
  return startDay + start + (end ? ' ～' + end : '') + timeZone;
}
async function request(url: string, method = 'GET', body?: object) {
  const response = await fetch(url, {
    method, cache: 'no-store',
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error ?? '処理できませんでした。もう一度お試しください。');
  return data;
}

const categoryIcons: Record<CalendarCategory, string> = {
  concert: 'fa-music', dance: 'fa-person-rays', stage: 'fa-masks-theater', event: 'fa-calendar-day',
  exhibition: 'fa-image', fanMeeting: 'fa-people-group', release: 'fa-play', other: 'fa-star',
};

function EventCard({ event, children }: {
  event: CalendarEvent; children?: React.ReactNode;
}) {
  const href = calendarLink(event.url);
  const category = event.category ?? 'other';
  return (
    <article className={styles.event} data-category={category}>
      <div className={styles.meta}>
        <span className={styles.source}>
          <i className={'fa-solid ' + categoryIcons[category]} aria-hidden="true" /> {CALENDAR_CATEGORIES[category]}
        </span>
        {calendarDate(event.date) && <span>{eventPeriod(event)}</span>}
      </div>
      <h4>{event.title}</h4>
      {event.venue && <p className={styles.venue}><i className="fa-solid fa-location-dot" aria-hidden="true" /> {event.venue}</p>}
      {event.description && <p className={styles.description}>{event.description}</p>}
      {href && <a className={styles.eventLink} href={href} target="_blank" rel="noopener noreferrer ugc nofollow">
        {event.linkLabel || '公演詳細'} <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" />
      </a>}
      {children}
    </article>
  );
}

function LinkLabelPicker({ label }: { label?: string }) {
  const preset = CALENDAR_LINK_LABELS.find((choice) => choice === label);
  const [choice, setChoice] = useState<string>(preset ?? (label ? 'custom' : 'イベント詳細'));
  return <>
    <label>リンクボタン
      <select value={choice} onChange={(event) => setChoice(event.target.value)}>
        {CALENDAR_LINK_LABELS.map((option) => <option key={option}>{option}</option>)}
        <option value="custom">その他（自由入力）</option>
      </select>
    </label>
    {choice === 'custom'
      ? <label>ボタン名称<input name="linkLabel" inputMode="text" maxLength={40} defaultValue={preset ? '' : label} /></label>
      : <input type="hidden" name="linkLabel" value={choice} />}
  </>;
}
function showPicker(event: MouseEvent<HTMLInputElement>) {
  try {
    event.currentTarget.showPicker?.();
  } catch {
    // Keep native input and keyboard controls available when the picker cannot open.
  }
}

const timeOptions = Array.from({ length: 24 * 12 }, (_, index) => {
  const hours = Math.floor(index / 12);
  const minutes = (index % 12) * 5;
  return String(hours).padStart(2, '0') + ':' + String(minutes).padStart(2, '0');
});

function TimeOptions({ extra }: { extra?: string }) {
  const choices = extra && !timeOptions.includes(extra) ? [...timeOptions, extra].sort() : timeOptions;
  return <>
    <option value="">未設定</option>
    {choices.map((time) => <option key={time} value={time}>{time}</option>)}
  </>;
}
function PerformanceDates({ date, start, endDate, end }: {
  date: string; start?: string; endDate?: string; end?: string;
}) {
  const startDay = useRef<HTMLInputElement>(null);
  const startTime = useRef<HTMLSelectElement>(null);
  const endDay = useRef<HTMLInputElement>(null);
  const [endValue, setEndValue] = useState(end ?? '');
  const manualEnd = useRef(Boolean(endDate || end));

  function suggestEnd() {
    if (manualEnd.current || !endDay.current) return;
    const day = startDay.current?.value;
    const time = startTime.current?.value;
    if (!calendarDate(day) || !time) {
      endDay.current.value = '';
      setEndValue('');
      return;
    }
    // The fields are wall-clock JST; UTC arithmetic carries the date without using the browser timezone.
    const suggested = new Date(Date.parse(day + 'T' + time + ':00Z') + 3_600_000);
    if (!Number.isFinite(+suggested)) return;
    const nextDay = suggested.toISOString().slice(0, 10);
    if (calendarDate(nextDay)) {
      endDay.current.value = nextDay;
      setEndValue(suggested.toISOString().slice(11, 16));
    }
  }

  function markEndEdited(time = endValue) {
    manualEnd.current = Boolean(endDay.current?.value || time);
  }

  return (
    <div className={styles.dateFields}>
      <div className={styles.dateRow}>
        <label>開始日（必須）
          <input ref={startDay} name="date" type="date" required defaultValue={date} onClick={showPicker} onChange={suggestEnd} />
        </label>
        <label>開始時刻（JST）
          <select ref={startTime} name="start" defaultValue={start ?? ''} onChange={suggestEnd}>
            <TimeOptions extra={start} />
          </select>
        </label>
      </div>
      <div className={styles.dateRow}>
        <label>終了日
          <input ref={endDay} name="endDate" type="date" defaultValue={endDate} onClick={showPicker} onChange={() => markEndEdited()} />
        </label>
        <label>終了時刻（JST）
          <select name="end" value={endValue} onChange={(event) => {
            const time = event.currentTarget.value;
            setEndValue(time);
            markEndEdited(time);
          }}>
            <TimeOptions extra={timeOptions.includes(endValue) ? end : endValue} />
          </select>
        </label>
      </div>
    </div>
  );
}

export type CalendarSample = 'dance' | 'handmade' | 'vtuber' | null;

function sampleEvents(month: string, kind: CalendarSample): CalendarEvent[] {
  if (!kind) return [];
  const [year, number] = month.split('-').map(Number);
  const firstWeekday = new Date(Date.UTC(year, number - 1, 1)).getUTCDay();
  const description = kind === 'vtuber'
    ? 'こちらはProcomのサンプルイベントです。実際の開催は予定しておりません。'
    : 'これは架空のサンプルイベントです。';
  function sample(day: number, title: string, category: CalendarCategory): CalendarEvent {
    const date = month + '-' + String(day).padStart(2, '0');
    return { id: 'sample-' + date + '-' + title, date, title, category, description };
  }
  function nthDay(week: number, weekday: number, title: string, category: CalendarCategory = 'dance') {
    return sample(1 + (weekday - firstWeekday + 7) % 7 + (week - 1) * 7, title, category);
  }
  if (kind === 'vtuber') return [
    nthDay(1, 6, 'オリジナルグッズ公開', 'release'),
    nthDay(2, 0, 'ファン交流イベント', 'fanMeeting'),
    nthDay(3, 3, '歌ってみた動画公開', 'release'),
    nthDay(3, 6, 'VTuberコラボ企画', 'event'),
    nthDay(4, 0, '新衣装お披露目会', 'event'),
    sample(new Date(Date.UTC(year, number, 0)).getUTCDate(), '翌月の活動スケジュール発表', 'release'),
  ];
  if (kind === 'handmade') return [
    nthDay(1, 6, '新作アクセサリー公開', 'release'),
    nthDay(2, 0, 'ハンドメイドマルシェ', 'event'),
    nthDay(3, 3, 'オーダーメイド受付開始', 'event'),
    nthDay(3, 6, 'アクセサリー制作ワークショップ', 'event'),
    nthDay(4, 0, '季節のアクセサリー展示会', 'exhibition'),
    sample(new Date(Date.UTC(year, number, 0)).getUTCDate(), '翌月の新作コレクション発表', 'release'),
  ];
  return [
    nthDay(1, 6, 'HIPHOP DANCE LESSON'),
    nthDay(2, 0, 'K-POP DANCE WORKSHOP'),
    nthDay(3, 3, 'オリジナルダンス動画公開', 'release'),
    nthDay(3, 6, 'Girls HIPHOP LESSON'),
    nthDay(4, 6, 'TOKYO DANCE SHOWCASE'),
    nthDay(4, 0, 'SPECIAL DANCE WORKSHOP'),
  ];
}

function byStart(a: CalendarEvent, b: CalendarEvent) {
  return a.date.localeCompare(b.date) || (a.start ?? '').localeCompare(b.start ?? '');
}

function nextEvent(events: CalendarEvent[], kind: CalendarSample, now: Date) {
  const today = calendarDay(now);
  const month = today.slice(0, 7);
  const [year, number] = month.split('-').map(Number);
  const following = new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 7);
  return [...events, ...sampleEvents(month, kind), ...sampleEvents(following, kind)]
    .filter(event => {
      if (!calendarDate(event.date)) return false;
      const lastDay = event.endDate ?? event.date;
      return event.end ? Date.parse(lastDay + 'T' + event.end + ':00+09:00') > now.getTime() : lastDay >= today;
    }).sort(byStart)[0];
}

export default function CalendarBlock({ isEditable, uid, sampleCalendar }: {
  isEditable: boolean; uid?: string; sampleCalendar: CalendarSample;
}) {
  const [now, setNow] = useState(() => new Date());
  const today = calendarDay(now);
  const schedule = useRef<HTMLElement>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      clearTimeout(timer);
      setNow(new Date());
      timer = setTimeout(refresh, 60_000 - Date.now() % 60_000);
    }
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const [manual, setManual] = useState<(CalendarEvent | LegacyEvent)[]>([]);
  const [editing, setEditing] = useState<CalendarEvent | null>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const dateInteracted = useRef(false);
  const composing = useRef(false);
  const profileUrl = uid ? '/api/user/' + encodeURIComponent(uid) : '';

  const loadManual = useCallback(async (signal?: AbortSignal) => {
    const { profile } = signal
      ? await fetchUserApi(uid ?? '', { caller: 'CalendarBlock' })
      : await request(profileUrl);
    if (!profile) throw new Error('手動予定を読み込めませんでした。');
    const legacy = legacyCalendarRows(profile?.calendarEvents).flatMap(({ date, events }, row) =>
      events.map((title, index) => ({ id: 'legacy-' + row + '-' + index, date, title, row, index })));
    const events: (CalendarEvent | LegacyEvent)[] = [...legacy, ...(Array.isArray(profile?.calendarPerformances) ? profile.calendarPerformances : [])];
    if (!signal?.aborted) setManual(events);
    return events;
  }, [profileUrl, uid]);
  useEffect(() => {
    if (!profileUrl) return;
    const controller = new AbortController();
    dateInteracted.current = false;
    composing.current = false;
    setManual([]);
    setEditing(undefined);
    setNotice('');
    void loadManual(controller.signal).then((events) => {
      if (controller.signal.aborted || dateInteracted.current) return;
      const current = new Date();
      const currentDay = calendarDay(current);
      const event = nextEvent(events, sampleCalendar, current);
      const next = event && event.date > currentDay ? event.date : currentDay;
      setSelected(next);
      setMonth(next.slice(0, 7));
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setNotice(error.message);
    });
    return () => controller.abort();
  }, [profileUrl, loadManual, sampleCalendar]);

  const [year, monthNumber] = month.split('-').map(Number);
  const firstWeekday = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay();
  const samples = sampleEvents(month, sampleCalendar);
  const ordered = [...manual, ...samples].sort(byStart);
  const next = nextEvent(manual, sampleCalendar, now);
  const daysLeft = next ? (Date.parse(next.date) - Date.parse(today)) / 86_400_000 : 0;
  const ongoing = next && (daysLeft < 0 || (next.start && Date.parse(next.date + 'T' + next.start + ':00+09:00') <= now.getTime()));
  const onDay = (day: string) => ordered.filter((event) => event.date <= day && (event.endDate ?? event.date) >= day);
  const selectedEvents = onDay(selected);
  const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();

  function selectDate(date: string) {
    dateInteracted.current = true;
    setMonth(date.slice(0, 7));
    setSelected(date);
  }

  function move(delta: number) {
    const target = new Date(Date.UTC(year, monthNumber - 1 + delta, 1)).toISOString().slice(0, 7);
    selectDate(target + '-01');
  }

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setNotice('');
    try { await action(); } catch (error) { setNotice((error as Error).message); }
    finally { setBusy(false); }
  }

  function savePerformance(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    if (composing.current) return;
    const event = Object.fromEntries(new FormData(formEvent.currentTarget));
    const startDay = String(event.date);
    const endDay = String(event.endDate || event.date);
    if (endDay < startDay || (endDay === startDay && event.start && event.end && String(event.end) < String(event.start))) {
      setNotice('終了日時は開始日時以降にしてください。');
      return;
    }
    void run(async () => {
      await request(profileUrl, 'PATCH', { calendarAction: { type: editing ? 'edit' : 'add', id: editing?.id, event } });
      await loadManual();
      const date = String(event.date);
      selectDate(date);
      setEditing(undefined);
      setNotice('保存しました。');
    });
  }

  function remove(event: CalendarEvent | LegacyEvent) {
    void run(async () => {
      const action = 'row' in event ? { type: 'deleteLegacy', ...event } : { type: 'delete', id: event.id };
      await request(profileUrl, 'PATCH', { calendarAction: action });
      await loadManual();
      setNotice('削除しました。');
    });
  }

  return (
    <div className={styles.block} lang="ja">
      <h2 style={{ ...cardTitle, color: 'inherit' }} data-block-title=""><span>{BLOCK_LABELS.Calendar}</span></h2>
      <div aria-live="polite">
        {next ? (
          <button type="button" className={styles.upcoming} onClick={() => {
            selectDate(daysLeft < 0 ? today : next.date);
            requestAnimationFrame(() => schedule.current?.scrollIntoView({ block: 'nearest' }));
          }}>
            <span className={styles.caption}>次回のイベント</span>
            <span className={styles.countdown}>{daysLeft > 0 ? 'あと' + daysLeft + '日' : ongoing ? '開催中' : '本日'}</span>
            <strong>{next.title}</strong>
            <span className={styles.period}>{eventPeriod(next)}</span>
          </button>
        ) : (
          <div className={styles.upcoming}>
            <span className={styles.caption}>次回のイベント</span>
            <span className={styles.period}>現在予定されているイベントはありません</span>
          </div>
        )}
      </div>
      <div className={styles.layout}>
        <div className={styles.month}>
          <div className={styles.toolbar}>
            <button type="button" onClick={() => move(-1)} aria-label="前の月">‹</button>
            <h3 aria-live="polite">{year}年 {monthNumber}月</h3>
            <button type="button" onClick={() => move(1)} aria-label="次の月">›</button>
          </div>
          <button type="button" className={styles.today} onClick={() => selectDate(today)}>today</button>
          <div className={styles.grid} role="group" aria-label="日付を選択">
            {weekdays.map((day, index) => <span key={day} className={styles.weekday} data-weekday={index}>{day}</span>)}
            {Array.from({ length: firstWeekday }, (_, index) => <span key={'blank-' + index} />)}
            {Array.from({ length: days }, (_, index) => {
              const day = month + '-' + String(index + 1).padStart(2, '0');
              const events = onDay(day);
              const weekday = (firstWeekday + index) % 7;
              const multiDay = events.filter((event) => event.endDate && event.endDate > event.date);
              return <button key={day} type="button" className={styles.day} data-weekday={weekday} aria-pressed={day === selected}
                aria-current={day === today ? 'date' : undefined} aria-label={dateLabel(day) + '、予定' + events.length + '件'}
                onClick={() => selectDate(day)}>
                {index + 1}
                <span className={styles.dots} aria-hidden="true">
                  {events.some((event) => !event.endDate || event.endDate === event.date) && <i className={styles.dot} />}
                  {multiDay.length > 0 && <i className={styles.range}
                    data-from={index > 0 && weekday > 0 && multiDay.some((event) => event.date < day) || undefined}
                    data-to={index + 1 < days && weekday < 6 && multiDay.some((event) => (event.endDate ?? event.date) > day) || undefined} />}
                </span>
              </button>;
            })}
          </div>
        </div>
        {isEditable && editing === undefined && (
          <button type="button" className={styles.primary + ' ' + styles.addEvent}
            onClick={() => { dateInteracted.current = true; composing.current = false; setEditing(null); }}>
            <i className="fa-solid fa-plus" aria-hidden="true" /> 予定追加
          </button>
        )}
        <section ref={schedule} className={styles.schedule} aria-label="選択日の公演・イベント">
          <div className={styles.scheduleHeading}>
            <h3>{dateLabel(selected)}の公演・イベント</h3>
            <span>{selectedEvents.length}件</span>
          </div>
          {selectedEvents.length === 0 && <p className={styles.empty}>この日の予定はありません。</p>}
          {selectedEvents.map((event) => (
            <EventCard key={event.id} event={event}>
              {isEditable && !samples.includes(event) && <div className={styles.actions}>
                {!('row' in event) && <button type="button" disabled={busy} onClick={() => { composing.current = false; setEditing(event); }}>編集</button>}
                <button type="button" disabled={busy} onClick={() => remove(event)}>削除</button>
              </div>}
            </EventCard>
          ))}
        </section>
      </div>
      {isEditable && editing !== undefined && (
        <form className={styles.form + ' ' + styles.panel} key={editing?.id ?? 'new'} onSubmit={savePerformance}
          onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}>
          <h3>{editing ? '公演・イベントを編集' : '予定追加'}</h3>
          <label>イベント名（必須）<input name="title" inputMode="text" required maxLength={160} defaultValue={editing?.title} /></label>
          <label>イベントカテゴリ
            <select name="category" defaultValue={editing?.category ?? 'other'}>
              {Object.entries(CALENDAR_CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <PerformanceDates date={editing?.date ?? selected} start={editing?.start} endDate={editing?.endDate} end={editing?.end} />
          <details className={styles.details} onInvalidCapture={(event) => { event.currentTarget.open = true; }}>
            <summary>詳細設定</summary>
            <div className={styles.detailsFields}>
              <label>会場名<input name="venue" inputMode="text" maxLength={200} defaultValue={editing?.venue} /></label>
              <label>紹介文<textarea name="description" inputMode="text" rows={3} maxLength={1500} defaultValue={editing?.description} /></label>
              <label>外部URL<input name="url" type="url" inputMode="url" autoCapitalize="none" spellCheck={false} maxLength={2048} defaultValue={editing?.url} placeholder="https://…" /></label>
              <LinkLabelPicker label={editing?.linkLabel} />
            </div>
          </details>
          <div className={styles.actions}>
            <button type="submit" className={styles.primary} disabled={busy}>保存</button>
            <button type="button" disabled={busy} onClick={() => setEditing(undefined)}>キャンセル</button>
          </div>
        </form>
      )}
      {notice && <p role="status" className={styles.notice}>{notice}</p>}
    </div>
  );
}
