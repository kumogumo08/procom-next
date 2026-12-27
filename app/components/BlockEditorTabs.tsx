'use client';

import { useEffect, useRef } from 'react';
import styles from './ServiceMenuBlock.module.css';

type Props = {
  panelId: string;
  label: string;
  tabs: { label: string; error?: string }[];
  selected: number;
  onSelect: (index: number) => void;
};

export default function BlockEditorTabs({ panelId, label, tabs, selected, onSelect }: Props) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const active = list.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (active && list.current) list.current.scrollLeft = active.offsetLeft - list.current.clientWidth / 2 + active.offsetWidth / 2;
  }, [selected]);

  return (
    <div className={styles.tabs} role="tablist" aria-label={label} ref={list}>
      {tabs.map((tab, i) => (
        <button key={i} type="button" id={panelId + '-tab-' + i} role="tab" aria-selected={selected === i}
          tabIndex={selected === i ? 0 : -1} aria-controls={panelId} onClick={() => onSelect(i)}
          title={tab.error || undefined}
          onKeyDown={event => {
            const target = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i + tabs.length - 1) % tabs.length,
              Home: 0, End: tabs.length - 1 }[event.key];
            if (target === undefined) return;
            event.preventDefault();
            onSelect(target);
            list.current?.querySelectorAll('button')[target]?.focus();
          }}>
          {tab.label}
          {tab.error && <span aria-hidden="true">!</span>}
        </button>
      ))}
    </div>
  );
}
