'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { BlockInfoPopup } from './BlockPlacementControls';
import { releaseIfOrphan, uploadBoardPhoto } from '@/lib/photoBoardUpload';
import {
  SERVICE_LENGTH, SERVICE_LIMIT, SERVICE_PRICES, SERVICE_STATUS, SERVICE_THEMES,
  isServiceUrl, newService, serviceItemError, servicePrice, suggestedServiceButton,
  type ServiceItem, type ServiceMenu,
} from '@/lib/serviceMenu';
import styles from './ServiceMenuBlock.module.css';

type Props = {
  value?: ServiceMenu;
  editable: boolean;
  saving: boolean;
  onUploading: (busy: boolean) => void;
  onChange: (menu: ServiceMenu) => void;
};

function ServiceCard({ item }: { item: ServiceItem }) {
  const price = servicePrice(item);
  const link = item.status !== 'paused' && isServiceUrl(item.url);
  return (
    <article className={styles.card}>
      {item.imageUrl && <Image src={item.imageUrl} alt="" width={640} height={640} unoptimized />}
      <div className={styles.body}>
        <span className={styles.status} data-status={item.status}>{SERVICE_STATUS[item.status]}</span>
        <h3>{item.name.trim() || 'サービス名'}</h3>
        {price && <strong className={styles.price}><span className="sr-only">料金 </span>{price}</strong>}
        {item.description.trim() && <p>{item.description}</p>}
        {item.delivery.trim() && <small>納期目安　{item.delivery}</small>}
        {link && (
          <a href={item.url.trim()}
            target="_blank" rel="noopener noreferrer" className={styles.request}>
            {item.button.trim() || suggestedServiceButton(item.url)}
            <span aria-hidden="true">↗</span>
          </a>
        )}
      </div>
    </article>
  );
}

function Editor({ value, saving, onChange, onUploading }: Props & { value: ServiceMenu }) {
  const { items, theme } = value;
  const id = 'service-menu-panel';
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(false);
  const tabs = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const index = Math.min(selected, items.length - 1);
  const item = items[index];
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      onUploading(false);
    };
  }, [onUploading]);
  useEffect(() => {
    const active = tabs.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (active && tabs.current) tabs.current.scrollLeft = active.offsetLeft - tabs.current.clientWidth / 2 + active.offsetWidth / 2;
  }, [index]);

  function select(i: number) {
    setSelected(i);
    setError('');
  }

  function edit(patch: Partial<ServiceItem>) {
    onChange({ theme, items: items.map((row, i) => i === index ? { ...row, ...patch } : row) });
  }

  function move(delta: number) {
    const next = [...items];
    next.splice(index, 1);
    next.splice(index + delta, 0, item);
    onChange({ theme, items: next });
    select(index + delta);
  }

  function remove() {
    const next = items.filter((_, i) => i !== index);
    onChange({ theme, items: next });
    select(Math.max(0, Math.min(index, next.length - 1)));
    void releaseIfOrphan(item.imageUrl, next);
  }

  function setImage(imageUrl: string) {
    edit({ imageUrl });
    setError('');
    void releaseIfOrphan(item.imageUrl, items.filter((_, i) => i !== index));
  }

  async function upload(input: HTMLInputElement) {
    const image = input.files?.[0];
    input.value = '';
    if (!image || busy) return;
    setBusy(true);
    onUploading(true);
    setError('');
    try {
      const url = await uploadBoardPhoto(image);
      if (mounted.current) setImage(url);
      else void releaseIfOrphan(url, []);
    } catch (err) {
      if (mounted.current) setError(err instanceof Error ? err.message : '画像を追加できませんでした。');
    } finally {
      if (mounted.current) {
        setBusy(false);
        onUploading(false);
      }
    }
  }

  const amountRequired = item?.price === 'fixed' || item?.price === 'from';
  const itemError = item?.name ? serviceItemError(item) : null;
  return (
    <fieldset className={styles.editor} disabled={saving || busy}>
      <div className={styles.themes} role="group" aria-label="SERVICE MENUのテーマ">
        {SERVICE_THEMES.map(name => (
          <button key={name} type="button" data-theme={name} aria-pressed={theme === name}
            onClick={() => onChange({ ...value, theme: name })}>{name}</button>
        ))}
      </div>
      <div className={styles.toolbar}>
        <strong>メニュー {items.length} / {SERVICE_LIMIT}</strong>
        <button type="button" disabled={items.length >= SERVICE_LIMIT} onClick={() => {
          onChange({ theme, items: [...items, newService()] });
          select(items.length);
        }}>＋ メニューを追加</button>
      </div>
      {!!items.length && <div className={styles.tabs} role="tablist" aria-label="メニューを選択" ref={tabs}>
        {items.map((row, i) => (
          <button key={i} type="button" id={id + '-tab-' + i} role="tab" aria-selected={index === i}
            tabIndex={index === i ? 0 : -1} aria-controls={id} onClick={() => select(i)}
            onKeyDown={event => {
              const target = { ArrowRight: (i + 1) % items.length, ArrowLeft: (i + items.length - 1) % items.length,
                Home: 0, End: items.length - 1 }[event.key];
              if (target === undefined) return;
              event.preventDefault();
              select(target);
              tabs.current?.querySelectorAll('button')[target]?.focus();
            }}>
            {i + 1}. {row.name.trim() || '未入力'}
          </button>
        ))}
      </div>}
      {item && <div role="tabpanel" id={id} aria-labelledby={id + '-tab-' + index} className={styles.fields}>
        <div className={styles.actions}>
          <button type="button" disabled={index === 0} onClick={() => move(-1)}>← 前へ</button>
          <button type="button" disabled={index === items.length - 1} onClick={() => move(1)}>後ろへ →</button>
          <button type="button" onClick={remove}>メニュー削除</button>
        </div>
        <label>サービス名（必須）
          <input required maxLength={SERVICE_LENGTH.name} placeholder="例：SNSアイコン制作" value={item.name}
            onChange={e => edit({ name: e.target.value })} />
        </label>
        <div className={styles.imageLabel}>
          サービス画像
          <BlockInfoPopup id="service-menu-image-info" label="サービス画像">
            <strong>推奨画像サイズ：1024 × 1024px（正方形）</strong>
            正方形の画像が表示枠に最適です。縦長・横長の画像も、切り取らずに全体を表示します。
          </BlockInfoPopup>
        </div>
        <div className={styles.imageTools} data-theme={theme}>
          {item.imageUrl && <Image src={item.imageUrl} width={48} height={48} alt="選択中の画像" unoptimized />}
          <input ref={file} type="file" hidden accept="image/jpeg,image/png,image/webp" aria-label="サービス画像"
            onChange={e => void upload(e.currentTarget)} />
          <button type="button" onClick={() => file.current?.click()}>
            {busy ? '追加中…' : item.imageUrl ? '画像を変更' : '＋ 画像を追加'}
          </button>
          {item.imageUrl && <button type="button" onClick={() => setImage('')}>画像を外す</button>}
          {error && <p role="alert">{error}</p>}
        </div>
        <div className={styles.pair}>
          <label>料金
            <select value={item.price} onChange={e => {
              const price = e.target.value as ServiceItem['price'];
              edit({ price, amount: price === 'fixed' || price === 'from' ? item.amount : '' });
            }}>
              {Object.entries(SERVICE_PRICES).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select>
          </label>
          {amountRequired && <label>金額（円）
            <input required inputMode="numeric" maxLength={SERVICE_LENGTH.amount} placeholder="5000" value={item.amount}
              onChange={e => edit({ amount: e.target.value })} />
          </label>}
        </div>
        <label>説明文（{item.description.length} / {SERVICE_LENGTH.description}）
          <textarea rows={3} maxLength={SERVICE_LENGTH.description} value={item.description}
            onChange={e => edit({ description: e.target.value })} />
        </label>
        <div className={styles.pair}>
          <label>納期目安
            <input maxLength={SERVICE_LENGTH.delivery} placeholder="例：2週間" value={item.delivery}
              onChange={e => edit({ delivery: e.target.value })} />
          </label>
          <label>受付状況
            <select value={item.status} onChange={e => edit({ status: e.target.value as ServiceItem['status'] })}>
              {Object.entries(SERVICE_STATUS).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select>
          </label>
        </div>
        <label>依頼先URL（任意）
          <input type="url" maxLength={SERVICE_LENGTH.url} value={item.url} placeholder="https://"
            onChange={e => edit({ url: e.target.value })} />
        </label>
        {item.url.trim() && <label>ボタン名（空欄で自動設定）
          <input maxLength={SERVICE_LENGTH.button} placeholder={suggestedServiceButton(item.url)}
            value={item.button} onChange={e => edit({ button: e.target.value })} />
        </label>}
        {item.status === 'paused' && <small>休止中は依頼ボタンが表示されません。</small>}
        {itemError && <p role="alert">{itemError}</p>}
        <small>選択中のメニューの表示例</small>
        <div className={styles.list} data-theme={theme}><ServiceCard item={item} /></div>
      </div>}
    </fieldset>
  );
}

export default function ServiceMenuBlock(props: Props) {
  const value = props.value ?? { theme: 'SIMPLE', items: [] };
  if (!props.editable && !value.items.length) return null;
  return (
    <section className={styles.root}>
      <h2 data-block-title="">
        <span data-block-handle-slot="" style={{ display: 'contents' }} />
        <span>SERVICE MENU</span>
      </h2>
      {props.editable ? <Editor {...props} value={value} /> : (
        <div className={styles.list} data-theme={value.theme}>
          {value.items.map((item, i) => <ServiceCard key={i} item={item} />)}
        </div>
      )}
    </section>
  );
}
