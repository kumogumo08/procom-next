'use client';

import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  CALENDAR_PRO_CATEGORIES, CALENDAR_PRO_LIMIT, calendarProMonthDays,
  calendarProDateRange, calendarProStartKey, streamDayEnd, tokyoDateTime, tokyoInputToUtc,
  validateCalendarProEvents, type CalendarProEvent,
} from '@/lib/calendarPro';
import { cardTitle } from '@/components/ui/cardStyles';
import CalendarProTwitcastingSettings from '@/components/CalendarProTwitcastingSettings';
import CalendarProYouTubeSettings from '@/components/CalendarProYouTubeSettings';
import CalendarProTwitchSettings from '@/components/CalendarProTwitchSettings';
import { twitchIsFresh, type CalendarTwitchEvent, type CalendarTwitchView } from '@/lib/calendarProTwitch';
import { calendarYouTubeIsFresh, calendarYouTubeVideoId, type CalendarYouTubeEvent, type CalendarYouTubeView } from '@/lib/calendarProYouTube';
import { twitcastingIsFresh, type CalendarTwitcastingEvent, type CalendarTwitcastingView } from '@/lib/calendarProTwitcasting';
import styles from './CalendarProBlock.module.css';

const weekdays = ['日', '月', '火', '水', '木', '金', '土'];
function displayDate(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  return `${day.getUTCMonth() + 1}月${day.getUTCDate()}日（${weekdays[day.getUTCDay()]}）`;
}

function formTime(value: string, allDay: boolean): string {
  return allDay ? value : tokyoDateTime(new Date(value));
}

type SampleStream = Omit<CalendarProEvent, 'source' | 'url'> & { source: 'sample'; url?: never };
type DisplayEvent = CalendarProEvent | CalendarTwitcastingEvent | CalendarYouTubeEvent | CalendarTwitchEvent | SampleStream;

const weeklyStreams: Partial<Record<number, [string, string, string]>> = {
  2: ['20:00', '21:00', 'るなのまったり雑談配信'],
  3: ['21:00', '23:00', 'みんなで遊ぼう！参加型ゲーム配信'],
  5: ['21:00', '22:30', 'るなの歌枠ライブ'],
  6: ['20:00', '22:00', 'ホラーゲームに挑戦！'],
  0: ['15:00', '17:00', '休日のスペシャル配信'],
};

function sampleStreams(month: string, today: string): SampleStream[] {
  // 閲覧月に加え、月末・年末でも直近の配信が見つかるよう今日から一週間を含める。
  const days = new Set(calendarProMonthDays(month));
  const day = new Date(today + 'T00:00:00Z');
  for (let i = 0; i < 7; i++) {
    days.add(day.toISOString().slice(0, 10));
    day.setUTCDate(day.getUTCDate() + 1);
  }
  const samples: SampleStream[] = [];
  for (const date of days) {
    if (!date) continue;
    const stream = weeklyStreams[new Date(date).getUTCDay()];
    if (!stream) continue;
    const [start, end, title] = stream;
    samples.push({
      id: date, source: 'sample', category: 'live', allDay: false, title,
      start: tokyoInputToUtc(date + 'T' + start), end: tokyoInputToUtc(date + 'T' + end),
      description: 'こちらはProcomのサンプル配信です。実際の配信は行われません。',
    });
  }
  return samples;
}

function streamDeadline(event: DisplayEvent): number {
  if (event.end && !event.allDay) return Date.parse(event.end);
  return streamDayEnd(Date.parse(event.end ?? event.start));
}

function eventTime(event: DisplayEvent, includeDate = false): string {
  const start = formTime(event.start, event.allDay);
  const end = event.end && formTime(event.end, event.allDay);
  const startDate = start.slice(0, 10);
  const prefix = includeDate ? displayDate(startDate) + ' ' : '';
  if (event.allDay) {
    return end && end !== start ? `終日 · ${displayDate(start)}〜${displayDate(end)}` : prefix + '終日';
  }
  if (!end) return prefix + start.slice(11);
  const endDate = end.slice(0, 10);
  return endDate === startDate
    ? `${prefix}${start.slice(11)}〜${end.slice(11)}`
    : `${displayDate(startDate)} ${start.slice(11)}〜${displayDate(endDate)} ${end.slice(11)}`;
}

function EventList({ events, empty, onEdit }: {
  events: readonly DisplayEvent[];
  empty: string;
  onEdit?: (event: CalendarProEvent) => void;
}) {
  if (!events.length) return <p className={styles.emptyState}>{empty}</p>;
  return (
    <ul className={styles.events}>
      {events.map((event) => (
        <li key={`${event.source}:${event.id}`} className={styles.event} data-category={event.category}>
          <div className={styles.eventMeta}>
            <span className={styles.category}>{CALENDAR_PRO_CATEGORIES[event.category]}</span>
            <span className={styles.time}>{eventTime(event)}</span>
            {event.source === 'twitcasting' && <span className={styles.providerSource}>ツイキャス</span>}
            {event.source === 'youtube' && <span className={styles.providerSource}><i className="fa-brands fa-youtube" aria-hidden="true" /> YouTube</span>}
            {event.source === 'twitch' && <span className={styles.providerSource}><i className="fa-brands fa-twitch" aria-hidden="true" /> Twitch</span>}
          </div>
          <div className={styles.eventContent}>
            <strong className={styles.eventTitle}>{event.title}</strong>
            {event.description && <p className={styles.description}>{event.description}</p>}
          </div>
          {(event.url || (onEdit && event.source === 'manual')) && <div className={styles.eventActions}>
            {event.url && (
              <a className={styles.eventLink} href={event.url} target="_blank" rel="noopener noreferrer ugc nofollow">
                {event.source === 'twitcasting' ? 'ツイキャスで見る' : event.source === 'youtube' ? 'YouTubeで見る' :
                  event.source === 'twitch' ? 'Twitchで見る' : '配信・イベントページ'} <span aria-hidden="true">↗</span>
                <span className={styles.srOnly}>（{event.title}、新しいタブ）</span>
              </a>
            )}
            {onEdit && event.source === 'manual' && (
              <button type="button" onClick={() => onEdit(event)} aria-label={`${event.title}を編集`}>編集</button>
            )}
          </div>}
        </li>
      ))}
    </ul>
  );
}

function EventForm({ event, date, disabled, onApply, onDelete, onCancel }: {
  event: CalendarProEvent | null;
  date: string;
  disabled: boolean;
  onApply: (event: CalendarProEvent) => void;
  onDelete: (id: string) => void;
  onCancel: () => void;
}) {
  const checkboxId = useId();
  const [{ allDay, start, end }, setDateFields] = useState(() => ({
    allDay: event?.allDay ?? false,
    start: event ? formTime(event.start, event.allDay) : `${date}T19:00`,
    end: event?.end ? formTime(event.end, event.allDay) : '',
  }));
  const [startLimit, setStartLimit] = useState(start);
  const clock = useRef({ start: '00:00', end: '00:00' });
  const [error, setError] = useState('');

  function changeAllDay(e: ChangeEvent<HTMLInputElement>) {
    const { checked, form } = e.currentTarget;
    if (!form) return;
    const data = new FormData(form);
    const currentStart = String(data.get('start') ?? '');
    const currentEnd = String(data.get('end') ?? '');
    if (checked) {
      clock.current = {
        start: currentStart.slice(11) || '00:00',
        end: currentEnd.slice(11) || '00:00',
      };
    }
    const nextStart = currentStart && (checked ? currentStart.slice(0, 10) : `${currentStart}T${clock.current.start}`);
    const nextEnd = currentEnd && (checked ? currentEnd.slice(0, 10) : `${currentEnd}T${clock.current.end}`);
    setDateFields({ allDay: checked, start: nextStart, end: nextEnd });
    setStartLimit(nextStart);
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const url = String(data.get('url') ?? '').trim();
    const selectedStart = String(data.get('start') ?? '');
    const selectedEnd = String(data.get('end') ?? '');
    const result = validateCalendarProEvents([{
      id: event?.id ?? crypto.randomUUID(),
      source: 'manual',
      allDay,
      title: data.get('title'),
      description: data.get('description'),
      category: data.get('category'),
      start: allDay ? selectedStart : tokyoInputToUtc(selectedStart),
      ...(selectedEnd ? { end: allDay ? selectedEnd : tokyoInputToUtc(selectedEnd) } : {}),
      ...(url ? { url } : {}),
    }]);
    if ('error' in result) {
      setError(result.error);
      return;
    }
    onApply(result.events[0]);
  }

  return (
    <form method="post" data-profile-draft-form="" onSubmit={submit} className={styles.form}>
      <fieldset disabled={disabled}>
        <legend>{event ? '予定を編集' : '予定を追加'}</legend>
        <label>タイトル（50文字まで）<input name="title" required autoFocus defaultValue={event?.title} /></label>
        <label>カテゴリ
          <select name="category" defaultValue={event?.category ?? 'live'}>
            {Object.entries(CALENDAR_PRO_CATEGORIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <div className={styles.checkbox}>
          <input id={checkboxId} type="checkbox" checked={allDay} onChange={changeAllDay} />
          <label htmlFor={checkboxId}>終日</label>
        </div>
        <div className={styles.times} key={allDay ? 'date' : 'datetime-local'}>
          <label>開始{allDay ? '日' : '日時'}
            <input name="start" type={allDay ? 'date' : 'datetime-local'} required defaultValue={start}
              onInput={(e) => setStartLimit(e.currentTarget.value)} />
          </label>
          <label>終了{allDay ? '日' : '日時'}（任意）
            <input name="end" type={allDay ? 'date' : 'datetime-local'} min={startLimit || undefined} defaultValue={end} />
          </label>
        </div>
        <label>リンク（任意）<input name="url" type="url" maxLength={2048} placeholder="https://" defaultValue={event?.url} /></label>
        <label>説明（200文字まで・任意）<textarea name="description" rows={3} defaultValue={event?.description} /></label>
        {error && <p role="alert">{error}</p>}
        <div className={styles.actions}>
          <button type="submit">下書きに反映</button>
          <button type="button" onClick={onCancel}>キャンセル</button>
          {event && <button type="button" onClick={() => onDelete(event.id)}>削除</button>}
        </div>
      </fieldset>
    </form>
  );
}

export default function CalendarProBlock({
  showSampleStreams,
  events, onChange, isSaving, initialNow, twitcasting, twitcastingEnabled, onTwitcastingChange,
  youtube, youtubeEnabled, onYouTubeChange,
  twitch, twitchEnabled, onTwitchChange,
}: {
  showSampleStreams: boolean;
  events: readonly CalendarProEvent[];
  onChange?: (events: CalendarProEvent[]) => void;
  isSaving: boolean;
  initialNow: number;
  twitcasting: CalendarTwitcastingView | null;
  twitcastingEnabled: boolean;
  onTwitcastingChange?: (view: CalendarTwitcastingView | null) => void;
  youtube: CalendarYouTubeView | null;
  youtubeEnabled: boolean;
  onYouTubeChange?: (view: CalendarYouTubeView | null) => void;
  twitch: CalendarTwitchView | null;
  twitchEnabled: boolean;
  onTwitchChange?: (view: CalendarTwitchView | null) => void;
}) {
  const [now, setNow] = useState(initialNow);
  const today = tokyoDateTime(new Date(now)).slice(0, 10);
  const [selected, setSelected] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [form, setForm] = useState<{ event: CalendarProEvent | null; date: string } | null>(null);
  const details = useRef<HTMLElement>(null);
  const samples = useMemo(() => showSampleStreams ? sampleStreams(month, today) : [], [showSampleStreams, month, today]);

  const sorted = useMemo(() => {
    const manualVideoIds = new Set(events.map((event) => calendarYouTubeVideoId(event.url)));
    const youtubeEvents = youtubeEnabled && youtube && calendarYouTubeIsFresh(youtube.checkedAt, now)
      ? youtube.events.filter((event) => !manualVideoIds.has(event.id)) : [];
    return [
      ...events,
      ...samples,
      ...(twitcastingEnabled && twitcasting && twitcastingIsFresh(twitcasting.checkedAt, now) ? twitcasting.events : []),
      ...youtubeEvents,
      ...(twitchEnabled && twitch ? twitch.events.filter((event) => twitchIsFresh(event, now)) : []),
    ].map((event) => ({
      event, range: calendarProDateRange(event),
      startAt: Date.parse(event.allDay ? event.start + 'T00:00:00+09:00' : event.start),
    })).sort((a, b) => a.startAt - b.startAt);
  }, [events, samples, twitcasting, twitcastingEnabled, youtube, youtubeEnabled, twitch, twitchEnabled, now]);
  const next = sorted.find(({ event }) => event.category === 'live' && streamDeadline(event) > now);
  const daysLeft = next ? (Date.parse(next.range[0]) - Date.parse(today)) / 86_400_000 : 0;
  const deadline = next ? streamDeadline(next.event) : Infinity;

  useEffect(() => {
    const refresh = () => setNow(Date.now());
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, []);
  useEffect(() => {
    // 既存の鮮度チェックを30秒境界に合わせ、配信の終了時刻にも更新する。
    const wake = Math.min(now + 30_000 - now % 30_000, deadline);
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, wake - Date.now()));
    return () => window.clearTimeout(timer);
  }, [now, deadline]);
  const serviceId = useId();
  const [selectedService, setSelectedService] = useState<string | null>(null);
  const services = [
    { id: 'twitcasting', name: 'ツイキャス', icon: (
      <svg className={styles.twitcastingIcon} viewBox="0 0 24 24" fill="none" focusable="false">
        <rect x="2" y="5" width="15" height="14" rx="3" stroke="currentColor" strokeWidth="2" />
        <path d="m17 10 4-2v8l-4-2" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        <circle cx="9.5" cy="12" r="2.2" fill="currentColor" />
      </svg>
    ), linked: !!twitcasting,
      settings: onTwitcastingChange && (twitcastingEnabled || twitcasting) &&
        <CalendarProTwitcastingSettings account={twitcasting} enabled={twitcastingEnabled} onChange={onTwitcastingChange} /> },
    { id: 'youtube', name: 'YouTube', icon: <i className="fa-brands fa-youtube" />, linked: !!youtube,
      settings: onYouTubeChange && (youtubeEnabled || youtube) &&
        <CalendarProYouTubeSettings account={youtube} enabled={youtubeEnabled} onChange={onYouTubeChange} /> },
    { id: 'twitch', name: 'Twitch', icon: <i className="fa-brands fa-twitch" />, linked: !!twitch,
      settings: onTwitchChange && (twitchEnabled || twitch) &&
        <CalendarProTwitchSettings account={twitch} enabled={twitchEnabled} onChange={onTwitchChange} /> },
  ].filter((service) => service.settings);
  const eventsOn = (day: string) => sorted.filter(({ range: [start, end] }) => start <= day && day <= end)
    .map(({ event }) => event);
  const todayEvents = eventsOn(today);
  const selectedEvents = eventsOn(selected);
  const edit = onChange && !isSaving ? (event: CalendarProEvent) => setForm({ event, date: selected }) : undefined;

  function moveMonth(delta: number) {
    const first = new Date(`${month}-01T00:00:00Z`);
    first.setUTCMonth(first.getUTCMonth() + delta);
    const nextMonth = first.toISOString().slice(0, 7);
    setMonth(nextMonth);
    setSelected(today.startsWith(nextMonth) ? today : `${nextMonth}-01`);
  }

  return (
    <section className={styles.block} aria-label="LIVE CALENDAR">
      <h2 style={{ ...cardTitle, color: 'var(--profile-page-ink, #0f172a)' }} data-block-title="" data-page-title="">
        <span data-block-handle-slot="" style={{ display: 'contents' }} />
        <span>LIVE CALENDAR</span>
      </h2>
      {services.length > 0 && (
        <section className={styles.services} aria-label="配信サービス連携">
          <header className={styles.serviceIntro}>
            <h3>配信サービス連携</h3>
            {(twitcastingEnabled || youtubeEnabled || twitchEnabled) && (
              <p>連携後、配信予定が表示されるまで時間がかかる場合があります。初回取得は30〜40分程度が目安です。その後は約6時間ごとに自動更新されます。</p>
            )}
            <button type="button" className={styles.serviceHelp} popoverTarget={`${serviceId}-help`}>
              自動連携について
            </button>
            <div id={`${serviceId}-help`} popover="auto" className={styles.servicePopover}>
              <p>直前の変更は各サービスでご確認ください。</p>
              <button type="button" popoverTarget={`${serviceId}-help`} popoverTargetAction="hide">close</button>
            </div>
          </header>
          <div className={styles.serviceList} role="group" aria-label="サービスを選択">
            {services.map((service) => (
              <button key={service.id} type="button" className={styles.serviceButton} data-provider={service.id}
                aria-expanded={selectedService === service.id} aria-controls={`${serviceId}-${service.id}`}
                onClick={() => setSelectedService(selectedService === service.id ? null : service.id)}>
                <span className={styles.serviceIcon} aria-hidden="true">{service.icon}</span>
                <span className={styles.serviceName}>{service.name}</span>
                <span className={styles.providerStatus} data-linked={service.linked}>{service.linked ? '連携済み' : '未連携'}</span>
              </button>
            ))}
          </div>
          {services.map((service) => (
            <div key={service.id} id={`${serviceId}-${service.id}`} className={styles.serviceSettings}
              hidden={selectedService !== service.id}>
              {service.settings}
            </div>
          ))}
        </section>
      )}
      <div className={styles.upcoming} aria-live="polite">
        {next ? (
          <button type="button" className={styles.streamCard} onClick={() => {
            const date = next.range[0] < today ? today : next.range[0];
            setMonth(date.slice(0, 7));
            setSelected(date);
            requestAnimationFrame(() => details.current?.scrollIntoView({ block: 'nearest' }));
          }}>
            <span className={styles.streamLabel}>次回配信予定</span>
            <span className={styles.countdown}>{daysLeft > 0 ? `あと${daysLeft}日` : '本日'}</span>
            <strong className={styles.eventTitle}>{next.event.title}</strong>
            <span className={styles.streamTime}>
              {eventTime(next.event, true)}{!next.event.allDay && ' JST'}
            </span>
          </button>
        ) : (
          <div className={styles.streamCard}>
            <span className={styles.streamLabel}>次回配信予定</span>
            <span className={styles.streamTime}>現在予定されている配信はありません</span>
          </div>
        )}
      </div>
      <section className={styles.today}>
        <header className={styles.todayHeader}>
          <span className={styles.calendarIcon} aria-hidden="true"><i className="fa-regular fa-calendar-days" /></span>
          <div>
            <h3>TODAY</h3>
            <p>本日の予定</p>
          </div>
        </header>
        <time className={styles.todayDate} dateTime={today}>{displayDate(today)}</time>
        <EventList events={todayEvents} empty="今日の予定はありません" />
      </section>
      <div className={styles.calendar}>
        <div className={styles.calendarGrid}>
          <div className={styles.navigation}>
            <button type="button" className={styles.monthArrow} onClick={() => moveMonth(-1)} aria-label="前月">‹</button>
            <div className={styles.monthHeading}>
              <h3 aria-live="polite">{month.slice(0, 4)}年{Number(month.slice(5))}月</h3>
              <button type="button" className={styles.todayButton} onClick={() => { setMonth(today.slice(0, 7)); setSelected(today); }}>
                <i className="fa-regular fa-calendar" aria-hidden="true" /> today
              </button>
            </div>
            <button type="button" className={styles.monthArrow} onClick={() => moveMonth(1)} aria-label="翌月">›</button>
          </div>
          <div className={styles.grid}>
            {weekdays.map((day) => <span className={styles.weekday} key={day}>{day}</span>)}
            {calendarProMonthDays(month).map((day, index) => {
              if (!day) return <span key={index} aria-hidden="true" />;
              const dayEvents = eventsOn(day);
              const categories = [...new Set(dayEvents.map((event) => event.category))];
              return (
                <button key={day} type="button" className={styles.day} aria-current={day === today ? 'date' : undefined}
                  aria-pressed={day === selected} aria-label={`${day}、予定${dayEvents.length}件`} onClick={() => setSelected(day)}>
                  {Number(day.slice(-2))}
                  <span className={styles.dots} aria-hidden="true">
                    {categories.map((category) => <span key={category} data-category={category} />)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <aside className={styles.calendarSidebar}>
          {onChange && !form && <button type="button" className={styles.addEvent} disabled={isSaving || events.length >= CALENDAR_PRO_LIMIT}
            onClick={() => setForm({ event: null, date: selected })}><span aria-hidden="true">＋</span> 予定を追加</button>}
          <div className={styles.legend}>
            <h3>予定の色分け</h3>
            <ul>
              {Object.entries(CALENDAR_PRO_CATEGORIES).map(([category, label]) => (
                <li key={category} data-category={category}><span aria-hidden="true" />{label}</li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
      <section ref={details} className={styles.selected}>
        <header className={styles.selectedHeader}>
          <h3 aria-live="polite"><i className="fa-regular fa-calendar-days" aria-hidden="true" />{displayDate(selected)}の予定</h3>
          <p className={styles.eventCount}>{selectedEvents.length}件の予定</p>
        </header>
        <div className={styles.selectedBody}>
          <EventList events={selectedEvents} empty="この日の予定はありません" onEdit={edit} />
          {onChange && events.length >= CALENDAR_PRO_LIMIT && <p>登録上限の100件に達しました。</p>}
          {onChange && form && (
            <EventForm key={form.event?.id ?? 'new'} event={form.event} date={form.date} disabled={isSaving}
              onCancel={() => setForm(null)}
              onDelete={(id) => { onChange(events.filter((event) => event.id !== id)); setForm(null); }}
              onApply={(event) => {
                onChange(form.event ? events.map((item) => item.id === event.id ? event : item) : [...events, event]);
                const date = calendarProStartKey(event).slice(0, 10);
                setSelected(date);
                setMonth(date.slice(0, 7));
                setForm(null);
              }}
            />
          )}
          {onChange && <p className={styles.empty}>予定の変更は「変更を保存」で反映されます。</p>}
        </div>
      </section>
      <p className={styles.empty} data-page-caption="">日本時間（Asia/Tokyo）</p>
    </section>
  );
}
