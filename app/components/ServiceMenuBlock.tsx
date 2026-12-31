'use client';

import { useState } from 'react';
import Image from 'next/image';
import BlockEditorTabs from './BlockEditorTabs';
import BlockImageField from './BlockImageField';
import { blockImageSrc, releaseIfOrphan } from '@/lib/photoBoardUpload';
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
      {item.imageUrl && <Image src={blockImageSrc(item.imageUrl)} alt="" width={640} height={640} unoptimized />}
      <div className={styles.body}>
        <span className={styles.status} data-status={item.status}>{SERVICE_STATUS[item.status]}</span>
        <h3>{item.name.trim() || 'サービス名'}</h3>
        {price && <strong className={styles.price}><span className="sr-only">料金 </span>{price}</strong>}
        {item.description.trim() && <p>{item.description}</p>}
        {item.delivery.trim() && <small>納期目安　{item.delivery}</small>}
        {link && (
          <a href={item.url.trim()}
            target="_blank" rel="noopener noreferrer ugc nofollow" className={styles.request}>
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
  const index = Math.min(selected, items.length - 1);
  const item = items[index];

  function edit(patch: Partial<ServiceItem>) {
    onChange({ theme, items: items.map((row, i) => i === index ? { ...row, ...patch } : row) });
  }

  function move(delta: number) {
    const next = [...items];
    next.splice(index, 1);
    next.splice(index + delta, 0, item);
    onChange({ theme, items: next });
    setSelected(index + delta);
  }

  function remove() {
    const next = items.filter((_, i) => i !== index);
    onChange({ theme, items: next });
    setSelected(Math.max(0, Math.min(index, next.length - 1)));
    void releaseIfOrphan(item.imageUrl, next);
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
          setSelected(items.length);
        }}>＋ メニューを追加</button>
      </div>
      {!!items.length && <BlockEditorTabs panelId={id} label="メニューを選択" selected={index} onSelect={setSelected}
        tabs={items.map((row, i) => ({ label: `${i + 1}. ${row.name.trim() || '未入力'}` }))} />}
      {item && <div role="tabpanel" id={id} aria-labelledby={id + '-tab-' + index} className={styles.fields}>
        <div className={styles.actions}>
          <button type="button" disabled={index === 0} onClick={() => move(-1)}>← prev</button>
          <button type="button" disabled={index === items.length - 1} onClick={() => move(1)}>next →</button>
          <button type="button" onClick={remove}>メニュー削除</button>
        </div>
        <label>サービス名（必須）
          <input required maxLength={SERVICE_LENGTH.name} placeholder="例：SNSアイコン制作" value={item.name}
            onChange={e => edit({ name: e.target.value })} />
        </label>
        <BlockImageField key={index} label="サービス画像" id="service-menu-image-info"
          imageUrl={item.imageUrl} theme={theme} otherItems={items.filter((_, i) => i !== index)}
          onChange={imageUrl => edit({ imageUrl })} busy={busy} setBusy={setBusy} onUploading={onUploading} />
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
