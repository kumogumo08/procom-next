'use client';

import type { ReactNode } from 'react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  availableBlocksInCategory,
  BLOCK_ADD_CATEGORIES,
  BLOCK_DESCRIPTIONS,
  type BlockAddCategoryId,
} from '@/lib/blockAddCategories';
import { BLOCK_LABELS, FREE_BLOCK_LIMIT, isKnownBlockType, type BlockType } from '@/lib/blockLayout';
import { addCategoryAvailability, isProBlock, PRO_BLOCK_SUMMARY } from '@/lib/proBlocks';

export const PALETTE_DRAG_PREFIX = 'palette:';
export const PROFILE_INSERT_COLUMN_ID = 'profile-insert-column';
export const PROFILE_ADD_PANEL_ID = 'profile-add-panel';

export function paletteDragId(block: string): string {
  return `${PALETTE_DRAG_PREFIX}${block}`;
}

export function blockIdFromPaletteDrag(id: string): string | null {
  if (!id.startsWith(PALETTE_DRAG_PREFIX)) return null;
  const block = id.slice(PALETTE_DRAG_PREFIX.length);
  return isKnownBlockType(block) ? block : null;
}

function focusableIn(root: HTMLElement | null): HTMLElement[] {
  if (!root) return [];
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    )
  ).filter((element) => !element.hasAttribute('disabled'));
}

export function ProfileInsertColumn({
  empty,
  highlighted,
  children,
}: {
  empty: boolean;
  highlighted: boolean;
  children: ReactNode;
}) {
  const { setNodeRef } = useDroppable({ id: PROFILE_INSERT_COLUMN_ID });
  return (
    <div
      ref={setNodeRef}
      className={
        empty
          ? `profile-insert-column block-insert-empty${highlighted ? ' block-insert-empty--active' : ''}`
          : 'profile-insert-column'
      }
    >
      {empty ? <p className="block-insert-empty__label">ここにドロップしてブロックを追加</p> : null}
      {children}
    </div>
  );
}

function positionBlockTooltip(button: HTMLElement, tip: HTMLElement) {
  const anchor = button.getBoundingClientRect();
  const { width, height } = tip.getBoundingClientRect();
  const viewport = document.documentElement;
  const edge = 8;
  const gap = 4;
  let x = anchor.left - width - gap;
  let y = anchor.top + (anchor.height - height) / 2;

  if (x < edge) {
    if (anchor.right + gap + width <= viewport.clientWidth - edge) {
      x = anchor.right + gap;
    } else {
      x = anchor.right - width;
      y = anchor.bottom + gap + height <= viewport.clientHeight - edge
        ? anchor.bottom + gap
        : anchor.top - height - gap;
    }
  }
  tip.style.left = `${Math.max(edge, Math.min(x, viewport.clientWidth - width - edge))}px`;
  tip.style.top = `${Math.max(edge, Math.min(y, viewport.clientHeight - height - edge))}px`;
}

function BlockInfo({ block }: { block: BlockType }) {
  const id = useId();
  const label = BLOCK_LABELS[block];
  return (
    <BlockInfoPopup id={id} label={label}>
      <strong>{label}</strong>
      {BLOCK_DESCRIPTIONS[block]}
    </BlockInfoPopup>
  );
}

export function BlockInfoPopup({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLSpanElement>(null);
  const hoverTimer = useRef<number | undefined>(undefined);
  const [tooltip, setTooltip] = useState(false);

  const cancelHover = () => window.clearTimeout(hoverTimer.current);
  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);

  useLayoutEffect(() => {
    const button = trigger.current;
    const tip = popup.current;
    if (!tooltip || !button || !tip) return;
    tip.showPopover();
    const update = () => positionBlockTooltip(button, tip);
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      tip.style.removeProperty('top');
      tip.style.removeProperty('left');
    };
  }, [tooltip]);

  function handleLeave(event: React.PointerEvent) {
    if (event.pointerType !== 'mouse') return;
    cancelHover();
    // アイコンと説明の間を移動する時間を確保する。
    if (tooltip && !trigger.current?.matches(':focus-visible')) {
      hoverTimer.current = window.setTimeout(() => popup.current?.hidePopover(), 150);
    }
  }

  return (
    <>
      <button
        type="button"
        ref={trigger}
        className="block-info-trigger"
        aria-label={`${label}の説明`}
        aria-describedby={id}
        popoverTarget={id}
        onPointerEnter={(event) => {
          if (event.pointerType !== 'mouse' || event.buttons) return;
          cancelHover();
          hoverTimer.current = window.setTimeout(() => setTooltip(true), 200);
        }}
        onPointerLeave={handleLeave}
        onFocus={(event) => {
          if (event.currentTarget.matches(':focus-visible')) setTooltip(true);
        }}
        onBlur={() => {
          cancelHover();
          popup.current?.hidePopover();
        }}
        onPointerDown={(event) => {
          cancelHover();
          event.stopPropagation();
        }}
        onClick={(event) => {
          event.stopPropagation();
          // タッチは標準のポップオーバー開閉に任せる。
          if ((event.nativeEvent as PointerEvent).pointerType === 'mouse') {
            event.preventDefault();
            setTooltip(true);
          }
        }}
      >
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          <circle cx="10" cy="10" r="8" />
          <path d="M10 9v5M10 6v.2" strokeLinecap="round" />
        </svg>
      </button>
      <span
        ref={popup}
        id={id}
        popover="auto"
        className="block-info-popup"
        role={tooltip ? 'tooltip' : undefined}
        style={tooltip ? { margin: 0, right: 'auto', bottom: 'auto' } : undefined}
        onToggle={(event) => {
          if (!event.currentTarget.matches(':popover-open')) setTooltip(false);
        }}
        onPointerEnter={cancelHover}
        onPointerLeave={handleLeave}
      >
        {children}
      </span>
    </>
  );
}

function PaletteAddOption({
  block,
  onAdd,
}: {
  block: BlockType;
  onAdd: (block: BlockType) => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: paletteDragId(block),
  });
  const suppressClickRef = useRef(false);
  const label = BLOCK_LABELS[block];

  useEffect(() => {
    if (isDragging) {
      suppressClickRef.current = true;
      return;
    }
    if (!suppressClickRef.current) return;
    const timer = window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 400);
    return () => window.clearTimeout(timer);
  }, [isDragging]);

  return (
    <div ref={setNodeRef} className="block-add-option-row">
      <button
        type="button"
        className={`block-placement-btn block-add-option${isDragging ? ' block-add-option--dragging' : ''}`}
        data-block-add-option
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        onClick={() => {
          if (suppressClickRef.current) {
            suppressClickRef.current = false;
            return;
          }
          onAdd(block);
        }}
      >
        {isProBlock(block) ? <span className="block-add-pro">PRO</span> : null}
        {label}
      </button>
      <BlockInfo block={block} />
    </div>
  );
}

function ProDetailsLink() {
  return <Link href="/pro" className="block-add-locked__link">PROの内容を見る</Link>;
}

function CategoryBlocks({
  blocks,
  available,
  locked,
  onAdd,
}: {
  blocks: readonly BlockType[];
  available: readonly BlockType[];
  locked: readonly BlockType[];
  onAdd: (block: BlockType) => void;
}) {
  const addable = availableBlocksInCategory(blocks, available);
  const lockedSet = new Set<string>(locked);
  const lockedBlocks = blocks.filter((block) => lockedSet.has(block)).filter(isProBlock);
  if (addable.length === 0 && lockedBlocks.length === 0) {
    return <p className="block-placement-note">このカテゴリのブロックはすべて追加済みです。</p>;
  }
  return (
    <>
      {addable.map((block) => (
        <PaletteAddOption key={block} block={block} onAdd={onAdd} />
      ))}
      {lockedBlocks.map((block) => (
        <div key={block} className="block-add-locked" data-pro-locked="" role="group" aria-label="PROのため追加できません">
          <p className="block-add-locked__title">
            <span className="block-add-pro">PRO</span>
            <span>{BLOCK_LABELS[block]}</span>
            <span aria-hidden="true">🔒</span>
            <BlockInfo block={block} />
          </p>
          <p className="block-placement-note">{PRO_BLOCK_SUMMARY[block]}</p>
          <p className="block-placement-note">無料会員は追加できません。説明はここから確認できます。</p>
          <ProDetailsLink />
        </div>
      ))}
    </>
  );
}

export function BlockAddControl({
  freeBlockCount,
  available,
  locked = [],
  onAdd,
  closeTick = 0,
  dragActive = false,
}: {
  freeBlockCount: number | null;
  available: readonly BlockType[];
  locked?: readonly BlockType[];
  onAdd: (block: BlockType) => void;
  closeTick?: number;
  dragActive?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [categoryId, setCategoryId] = useState<BlockAddCategoryId | null>(null);
  const panelId = useId();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreCategoryRef = useRef<BlockAddCategoryId | null>(null);
  const { setNodeRef: setPanelDropRef } = useDroppable({ id: PROFILE_ADD_PANEL_ID });
  const setPanelNodeRef = useCallback((node: HTMLDivElement | null) => {
    panelRef.current = node;
    setPanelDropRef(node);
  }, [setPanelDropRef]);
  const fabRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);
  const closeTickRef = useRef(closeTick);
  const selectedCategory = BLOCK_ADD_CATEGORIES.find((category) => category.id === categoryId) ?? null;

  const closePanel = useCallback(() => {
    restoreCategoryRef.current = null;
    setCategoryId(null);
    setOpen(false);
  }, []);

  const backToCategories = useCallback(() => {
    restoreCategoryRef.current = categoryId;
    setCategoryId(null);
  }, [categoryId]);

  useEffect(() => {
    if (closeTickRef.current === closeTick) return;
    closeTickRef.current = closeTick;
    restoreCategoryRef.current = null;
    setCategoryId(null);
    setOpen(false);
  }, [closeTick]);

  useEffect(() => {
    if (!open) {
      restoreCategoryRef.current = null;
      setCategoryId(null);
      if (wasOpenRef.current) fabRef.current?.focus();
      wasOpenRef.current = false;
      return;
    }
    wasOpenRef.current = true;
    if (categoryId == null && restoreCategoryRef.current) {
      const id = restoreCategoryRef.current;
      restoreCategoryRef.current = null;
      const returning = Array.from(
        panelRef.current?.querySelectorAll<HTMLButtonElement>('[data-block-add-category]') ?? []
      ).find((button) => button.dataset.blockAddCategory === id);
      if (returning && !returning.disabled) {
        returning.focus();
        return;
      }
    }
    const option = panelRef.current?.querySelector<HTMLButtonElement>(
      '[data-block-add-option]:not([disabled])'
    );
    const back = panelRef.current?.querySelector<HTMLButtonElement>('[data-block-add-back]');
    const close = panelRef.current?.querySelector<HTMLButtonElement>('[data-block-add-close]');
    (option ?? back ?? close)?.focus();
  }, [open, categoryId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (panelRef.current?.querySelector('.block-info-popup:popover-open')) return;
        event.preventDefault();
        closePanel();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusableIn(panelRef.current);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closePanel, open]);

  return (
    <>
      {open ? (
        <div className="block-add-layer">
          <div
            className={`block-add-backdrop${dragActive ? ' block-add-backdrop--passthrough' : ''}`}
            onMouseDown={closePanel}
          />
          <div
            id={panelId}
            ref={setPanelNodeRef}
            className={`block-add-panel${dragActive ? ' block-add-panel--parked' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
          >
            <div className="block-add-panel__header">
              {selectedCategory ? (
                <button
                  type="button"
                  className="block-placement-btn block-add-back"
                  data-block-add-back
                  onClick={backToCategories}
                >
                  <span aria-hidden="true">←</span>
                  戻る
                </button>
              ) : (
                <h2 id={titleId} className="block-add-panel__title">
                  ブロックを追加
                </h2>
              )}
              <button
                type="button"
                className="block-placement-btn"
                data-block-add-close
                onClick={closePanel}
              >
                閉じる
              </button>
            </div>
            {selectedCategory ? (
              <h2 id={titleId} className="block-add-panel__title">
                {selectedCategory.label}
              </h2>
            ) : null}
            {freeBlockCount !== null ? (
              <p className="block-placement-note" role="status">
                配置数 <strong>{freeBlockCount} / {FREE_BLOCK_LIMIT}</strong>
              </p>
            ) : null}
            <div className="block-add-panel__list">
              {freeBlockCount !== null && freeBlockCount >= FREE_BLOCK_LIMIT ? (
                <div className="block-add-locked">
                  <p className="block-add-locked__title">無料プランの上限に達しました</p>
                  <p className="block-placement-note">無料プランでは最大{FREE_BLOCK_LIMIT}個のブロックを配置できます。</p>
                  <p className="block-placement-note">
                    PROに加入すると、配置数の上限がなくなり、さらに自由にプロフィールをカスタマイズできます。
                  </p>
                  <p className="block-placement-note">配置済みのブロックは引き続き編集・並べ替えできます。</p>
                  <ProDetailsLink />
                </div>
              ) : available.length === 0 && locked.length === 0 ? (
                <p className="block-placement-note">
                  追加できるブロックはありません。すべての種類が配置済みです。
                </p>
              ) : selectedCategory ? (
                <CategoryBlocks
                  blocks={selectedCategory.blocks}
                  available={available}
                  locked={locked}
                  onAdd={(next) => {
                    onAdd(next);
                    closePanel();
                  }}
                />
              ) : (
                BLOCK_ADD_CATEGORIES.map((category) => {
                  const state = addCategoryAvailability(category.blocks, available, locked);
                  const placed = state === 'placed';
                  return (
                    <button
                      key={category.id}
                      type="button"
                      className={`block-add-category${placed ? ' block-add-category--empty' : ''}`}
                      data-category={category.id}
                      data-block-add-category={category.id}
                      data-block-add-option={placed ? undefined : ''}
                      data-pro-locked={state === 'locked' ? '' : undefined}
                      disabled={placed}
                      onClick={() => setCategoryId(category.id)}
                    >
                      <span className="block-add-category__text">
                        <span className="block-add-category__label">
                          {category.label}
                          {state === 'locked' ? <span className="block-add-pro">PRO</span> : null}
                        </span>
                        <span className="block-add-category__description">
                          {placed ? 'すべて追加済み' : category.description}
                        </span>
                      </span>
                      {placed ? null : (
                        <span className="block-add-category__arrow" aria-hidden="true">
                          →
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      ) : null}
      <button
        ref={fabRef}
        type="button"
        className={`block-add-fab${dragActive ? ' block-add-fab--passthrough' : ''}`}
        aria-label="ブロックを追加"
        aria-expanded={open}
        aria-controls={panelId}
        aria-hidden={open || undefined}
        tabIndex={open ? -1 : 0}
        onMouseDown={(event) => {
          if (!open) return;
          event.preventDefault();
        }}
        onClick={() => {
          if (open) return;
          setCategoryId(null);
          setOpen(true);
        }}
      >
        <span className="block-add-fab__icon" aria-hidden="true">
          ＋
        </span>
        <span className="block-add-fab__label">ブロック追加</span>
      </button>
    </>
  );
}

function GripIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="9" cy="5" r="1.6" fill="currentColor" />
      <circle cx="15" cy="5" r="1.6" fill="currentColor" />
      <circle cx="9" cy="12" r="1.6" fill="currentColor" />
      <circle cx="15" cy="12" r="1.6" fill="currentColor" />
      <circle cx="9" cy="19" r="1.6" fill="currentColor" />
      <circle cx="15" cy="19" r="1.6" fill="currentColor" />
    </svg>
  );
}

export function SortableProfileBlock({
  id,
  label,
  onDetach,
  insertEdge = null,
  justAdded = false,
  children,
}: {
  id: string;
  label: string;
  onDetach: () => void;
  insertEdge?: 'before' | 'after' | null;
  justAdded?: boolean;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id });
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [titleNode, setTitleNode] = useState<HTMLElement | null>(null);
  const [placed, setPlaced] = useState(false);
  const insertClass =
    insertEdge === 'before'
      ? ' block-edit-frame--insert-before'
      : insertEdge === 'after'
        ? ' block-edit-frame--insert-after'
        : '';

  const setFrameRef = (node: HTMLDivElement | null) => {
    frameRef.current = node;
    setNodeRef(node);
  };

  useLayoutEffect(() => {
    const title = frameRef.current?.querySelector<HTMLElement>('[data-block-title]');
    const next = title?.querySelector<HTMLElement>('[data-block-handle-slot]') ?? title ?? null;
    setTitleNode((current) => (current === next ? current : next));
    setPlaced(true);
  });

  const handle = (
    <button
      type="button"
      className={`block-drag-handle${isDragging ? ' block-drag-handle--active' : ''}`}
      data-block-drag-handle
      ref={setActivatorNodeRef}
      {...attributes}
      {...listeners}
      aria-label={`${label}を並び替える`}
      onContextMenu={(event) => event.preventDefault()}
    >
      <GripIcon />
    </button>
  );

  return (
    <div
      ref={setFrameRef}
      data-block-id={id}
      className={`block-edit-frame${isDragging ? ' block-edit-frame--dragging' : ''}${justAdded ? ' block-edit-frame--just-added' : ''}${insertClass}`}
      style={{
        // Overlay がある間、掴んでいる本体には移動 transform を載せない
        transform: isDragging ? undefined : CSS.Transform.toString(transform),
        transition: isDragging ? undefined : transition,
      }}
    >
      {placed ? (
        titleNode ? (
          createPortal(handle, titleNode)
        ) : (
          <div className="block-drag-fallback">
            {handle}
            <span className="block-drag-fallback__label">{label}</span>
          </div>
        )
      ) : null}
      <BlockDetachControl label={label} onDetach={onDetach} />
      {children}
    </div>
  );
}

const BLOCK_DRAG_MARK: Record<BlockType, string> = {
  YouTube: '▶',
  X: 'X',
  Instagram: 'IG',
  TikTok: 'TT',
  Facebook: 'f',
  Bio: '紹',
  BannerLinks: 'URL',
  AppProjects: 'App',
  SNSButtons: 'SNS',
  Calendar: '📅',
  CalendarPro: '📅',
  ProductGallery: '品',
  BaseProducts: 'B',
  StoresProducts: 'S',
  ServiceMenu: '📋',
  Music: '♫',
  MusicPro: '♬',
  WORKS: '💼',
  FAQ: '💬',
  Countdown: '⏳', Countdown2: '⏳', Countdown3: '⏳',
  PhotoBoard: '📌',
  GalleryPro: '🖼️',
};

export function BlockDragPreview({ id }: { id: string }) {
  const label = isKnownBlockType(id) ? BLOCK_LABELS[id] : id;
  const mark = isKnownBlockType(id) ? BLOCK_DRAG_MARK[id] : '≡';

  return (
    <div className="block-drag-preview" role="presentation">
      <span className="block-drag-preview__mark" aria-hidden="true">
        {mark}
      </span>
      <span className="block-drag-preview__label">{label}</span>
    </div>
  );
}

export function BlockDetachControl({ label, onDetach }: { label: string; onDetach: () => void }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const closeMenu = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) closeMenu(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMenu(true);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [closeMenu, open]);

  useEffect(() => {
    if (!open) return;
    rootRef.current?.querySelector<HTMLButtonElement>('[data-block-menu-action]')?.focus();
  }, [open]);

  return (
    <div className="block-edit-menu" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="block-edit-menu__trigger"
        aria-label={`${label}の操作`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => {
          if (open) closeMenu(false);
          else setOpen(true);
        }}
      >
        <span aria-hidden="true">…</span>
      </button>
      {open ? (
        <div id={menuId} className="block-edit-menu__panel" role="menu" aria-label={`${label}の操作`}>
          <button
            type="button"
            className="block-placement-btn"
            data-block-menu-action
            role="menuitem"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onDetach();
            }}
          >
            ブロックを外す
          </button>
        </div>
      ) : null}
    </div>
  );
}
