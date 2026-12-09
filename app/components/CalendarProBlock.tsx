'use client';

import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  CALENDAR_PRO_CATEGORIES, CALENDAR_PRO_LIMIT, calendarProMonthDays,
  calendarProDateRange, calendarProStartKey, tokyoDateTime, tokyoInputToUtc,
  validateCalendarProEvents, type CalendarProEvent,
} from '@/lib/calendarPro';
import { cardTitle } from '@/components/ui/cardStyles';
import CalendarProTwitcastingSettings from '@/components/CalendarProTwitcastingSettings';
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

type DisplayEvent = CalendarProEvent | CalendarTwitcastingEvent;

function eventTime(event: DisplayEvent): string {
  const start = formTime(event.start, event.allDay);
  const end = event.end && formTime(event.end, event.allDay);
  if (event.allDay) {
    return end && end !== start ? `終日 · ${displayDate(start)}〜${displayDate(end)}` : '終日';
  }
  const startDate = start.slice(0, 10);
  if (!end) return start.slice(11);
  const endDate = end.slice(0, 10);
  return endDate === startDate
    ? `${start.slice(11)}〜${end.slice(11)}`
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
          </div>
          <div className={styles.eventContent}>
            <strong className={styles.eventTitle}>{event.title}</strong>
            {event.description && <p className={styles.description}>{event.description}</p>}
          </div>
          {(event.url || (onEdit && event.source === 'manual')) && <div className={styles.eventActions}>
            {event.url && (
              <a className={styles.eventLink} href={event.url} target="_blank" rel="noopener noreferrer">
                {event.source === 'twitcasting' ? 'ツイキャスで見る' : '配信・イベントページ'} <span aria-hidden="true">↗</span>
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
  events, onChange, onPublish, isSaving, initialNow, twitcasting, twitcastingEnabled, onTwitcastingChange,
}: {
  events: readonly CalendarProEvent[];
  onChange?: (events: CalendarProEvent[]) => void;
  onPublish?: () => void;
  isSaving: boolean;
  initialNow: number;
  twitcasting: CalendarTwitcastingView | null;
  twitcastingEnabled: boolean;
  onTwitcastingChange?: (view: CalendarTwitcastingView | null) => void;
}) {
  const [now, setNow] = useState(initialNow);
  const today = tokyoDateTime(new Date(now)).slice(0, 10);
  const [selected, setSelected] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [form, setForm] = useState<{ event: CalendarProEvent | null; date: string } | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const sorted = useMemo(() => [
    ...events,
    ...(twitcastingEnabled && twitcasting && twitcastingIsFresh(twitcasting.checkedAt, now) ? twitcasting.events : []),
  ].map((event) => ({
    event, key: calendarProStartKey(event), range: calendarProDateRange(event),
  })).sort((a, b) => a.key.localeCompare(b.key)), [events, twitcasting, twitcastingEnabled, now]);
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
      <h2 style={cardTitle} data-block-title="">LIVE CALENDAR</h2>
      {onTwitcastingChange && (twitcastingEnabled || twitcasting) && (
        <section className={styles.services} aria-label="配信サービス連携">
          <header className={styles.serviceIntro}>
            <span className={styles.serviceIcon} aria-hidden="true"><i className="fa-solid fa-link" /></span>
            <div>
              <h3>配信サービス連携</h3>
              <p>配信サービスの公開予定をカレンダーに表示できます。</p>
            </div>
          </header>
          <div className={styles.serviceList}>
            <details className={styles.providerSettings}>
              <summary className={styles.providerToggle}>
                <span className={styles.broadcastIcon} aria-hidden="true"><i className="fa-solid fa-tower-broadcast" /></span>
                <span className={styles.providerInfo}>
                  <span className={styles.providerName}>
                    ツイキャス
                    <span className={styles.providerStatus} data-linked={Boolean(twitcasting)}>
                      {twitcasting ? '連携済み' : '未連携'}
                    </span>
                  </span>
                  <span className={styles.providerDescription}>{twitcastingEnabled ? '公開予定を自動で取得します。' : '自動更新は停止中です。'}</span>
                </span>
                <i className="fa-solid fa-chevron-down" aria-hidden="true" />
              </summary>
              <CalendarProTwitcastingSettings account={twitcasting} enabled={twitcastingEnabled} onChange={onTwitcastingChange} />
            </details>
          </div>
        </section>
      )}
      {onPublish && (
        <div className={styles.actions}>
          <p className={styles.empty}>現在は非公開です。公開を選んで「変更を保存」を押すと公開されます。</p>
          <button type="button" disabled={isSaving} onClick={onPublish}>LIVE CALENDARを公開する</button>
        </div>
      )}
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
                <i className="fa-regular fa-calendar" aria-hidden="true" /> 今日に戻る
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
      <section className={styles.selected}>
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
          {onChange && <p className={styles.empty}>予定と公開設定は「変更を保存」で反映されます。</p>}
        </div>
      </section>
      <p className={styles.empty}>日本時間（Asia/Tokyo）</p>
    </section>
  );
}
