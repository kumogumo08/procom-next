'use client';

import ProfileDesignEditor, { designStyle, TrialDialog, trialMessage } from './ProfileDesignEditor';
import designStyles from './ProfileDesignEditor.module.css';
import { decoratedThemes, needsPro, type Design } from '@/lib/profileDesign';
import type { JSX } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { Photo } from './PhotoSliderBlock';
import { photosChanged, prepareProfilePhotos } from '@/lib/profilePhotoDraft';
import CalendarProBlock from '@/components/CalendarProBlock';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
  type Modifier,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { getEventCoordinates } from '@dnd-kit/utilities';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  type SortingStrategy,
} from '@dnd-kit/sortable';
import { buttonPrimary } from '@/components/ui/cardStyles';
import type { DraftSaveError } from './UnsavedChangesLeaveGuard';
import OshiButton from '@/components/OshiButton';
import DraftProfilePreview, { type DraftPreviewOptions } from './DraftProfilePreview';
import { PreviewIcon } from './PublicProfilePreviewLink';
import ContactButtonBlock, { WorkRequestButton } from '@/components/ContactButtonBlock';
import { CONTACT_EMAIL_ERROR, normalizeContactEmail } from '@/lib/contactEmail';
import XShareButton from '@/components/XShareButton';
import UserProfileSection from '@/components/UserProfileSection';
import BioBlock from '@/components/BioBlock';
import ProfileHeader from '@/components/ProfileHeader';
import UserPageClient from '@/components/UserPageClient';
import YouTubeEmbedBlock from '@/components/YouTubeEmbedBlock';
import XEmbed from '@/components/XEmbed';
import InstagramEmbed from '@/components/InstagramEmbed';
import TikTokEmbed from '@/components/TikTokEmbed';
import FacebookEmbedBlock from '@/components/FacebookEmbedBlock';
import QRCodeBlock from '@/components/QRCodeBlock';
import BannerLinksBlock from '@/components/BannerLinksBlock';
import UserPageClientWrapper from '@/components/UserPageClientWrapper';
import AppProjectBlock from '@/components/AppProjectBlock';
import CalendarBlock from '@/components/CalendarBlock';
import { CALENDAR_PRO_PLACEMENT_VERSION, EMPTY_CALENDAR_PRO_EVENTS, type CalendarProEvent } from '@/lib/calendarPro';
import type { CalendarTwitcastingView } from '@/lib/calendarProTwitcasting';
import type { CalendarYouTubeView } from '@/lib/calendarProYouTube';
import type { CalendarTwitchView } from '@/lib/calendarProTwitch';
import {
  BlockAddControl,
  BlockDragPreview,
  PALETTE_DRAG_PREFIX,
  PROFILE_ADD_PANEL_ID,
  PROFILE_INSERT_COLUMN_ID,
  ProfileInsertColumn,
  SortableProfileBlock,
  blockIdFromPaletteDrag,
} from '@/components/BlockPlacementControls';
import { appProjectsContentEqual, type AppProject } from '@/lib/appProjects';
import {
  browserStorageBucket,
  coerceProductGallery,
  coerceProductGallerySettings,
  productGalleryContentEqual,
  type ProductGalleryItem,
  type ProductGallerySettings,
} from '@/lib/productGallery';
import {
  coerceBaseProducts,
  coerceBaseProductsSettings,
  type BaseProductsSettings,
  type VerifiedBaseEmbed,
} from '@/lib/baseProducts';
import {
  coerceStoresProducts,
  coerceStoresProductsSettings,
  emptyStoresShopSettings,
  sameStoresProducts,
  type StoresProduct,
  type StoresProductsSettings,
} from '@/lib/storesProducts';
import {
  coercePhotoBoard,
  samePhotoBoardItems,
  type PhotoBoard,
  type PhotoBoardItem,
  type PhotoBoardTheme,
} from '@/lib/photoBoard';
import {
  availableBlocks,
  BLOCK_LABELS,
  blockLayoutMode,
  comparableLayoutFields,
  editBlockPlacement,
  FREE_BLOCK_LIMIT,
  isKnownBlockType,
  layoutFieldsForSave,
  placedBlocks,
  resolveSectionOrder,
  resolveVisibleSectionOrder,
  sectionOrderDraftFromReorder,
  showsFixedCalendar,
  type BlockPlacementEdit,
} from '@/lib/blockLayout';

// 配置されているブロックはSSRし、未配置のブロックのコードは読み込まない。
const ProductGalleryBlock = dynamic(() => import('@/components/ProductGalleryBlock'));
const BaseProductsBlock = dynamic(() => import('@/components/BaseProductsBlock'));
const StoresProductsBlock = dynamic(() => import('@/components/StoresProductsBlock'));
import { COUNTDOWN_IDS, isCountdown, validateCountdowns, type Countdowns } from '@/lib/countdown';
import { EMPTY_GALLERY, type GalleryPro } from '@/lib/galleryPro';
import { automaticTitles, trackVideoId, newMusicPro, validateMusicPro, type MusicPro, type VideoMap } from '@/lib/musicPro';
import { newMusic, validateMusic, type Music } from '@/lib/music';
import { newService, validateServiceMenu, type ServiceMenu } from '@/lib/serviceMenu';
import { isProBlock } from '@/lib/proBlocks';
import { validateFaq, type Faq } from '@/lib/faq';
import { validateWorks, type Works } from '@/lib/works';
import WorksBlock from './WorksBlock';
import FaqBlock from './FaqBlock';
import CountdownBlock from './CountdownBlock';

const GalleryProBlock = dynamic(() => import('@/components/GalleryProBlock'));
const MusicProBlock = dynamic(() => import('@/components/MusicProBlock'));
const MusicBlock = dynamic(() => import('@/components/MusicBlock'));
const ServiceMenuBlock = dynamic(() => import('@/components/ServiceMenuBlock'));
const PhotoBoardBlock = dynamic(() => import('@/components/PhotoBoardBlock'));
const UnsavedChangesLeaveGuard = dynamic(() => import('@/components/UnsavedChangesLeaveGuard'));

const PhotoSliderBlock = dynamic(() => import('@/components/PhotoSliderBlock'));

type BannerLink = { imageUrl: string; linkUrl: string; visible?: boolean };
type CustomLink = { label: string; url: string; color?: string; icon?: string };

type Profile = {
  name?: string;
  title?: string;
  bio?: string;
  emailForContact?: string | null;
  photos?: Photo[];
  youtubeMode?: 'latest' | 'manual';
  youtubeChannelId?: string;
  manualYouTubeUrls?: string[];
  xUsername?: string;
  instagramPostUrl?: string;
  tiktokUrls?: string[];
  calendarEvents?: { date: string; events: string[] }[];
  facebookUrl?: string;
  facebookUsername?: string;
  facebookPageUrl?: string;
  apps?: AppProject[];
  productGallery?: ProductGalleryItem[];
  productGallerySettings?: ProductGallerySettings;
  baseProducts?: string[];
  baseProductsSettings?: BaseProductsSettings;
  storesProducts?: StoresProduct[];
  storesProductsSettings?: StoresProductsSettings;
  works?: Works;
  faq?: Faq;
  countdowns?: Countdowns;
  galleryPro?: GalleryPro;
  serviceMenu?: ServiceMenu;
  musicPro?: MusicPro;
  music?: Music;
  photoBoard?: PhotoBoard;
  calendarPro?: CalendarProEvent[];
  bannerLinks?: BannerLink[];
  customLinks?: CustomLink[];
  settings?: {
    showYouTube?: boolean;
    showX?: boolean;
    showApps?: boolean;
    showInstagram?: boolean;
    showTikTok?: boolean;
    showFacebook?: boolean;
    showBanners?: boolean;
    sectionOrder?: string[];
    blockLayoutVersion?: number;
    calendarLayout?: 'section';
    bioDismissed?: boolean;
  };
};

function isUploadedBannerUrl(url: string | undefined): boolean {
  const trimmed = url?.trim() ?? '';
  return trimmed !== '' && !trimmed.startsWith('data:');
}

function withProductGallery(profile: Profile, uid: string): Profile {
  const hasItems = Object.prototype.hasOwnProperty.call(profile, 'productGallery');
  const hasSettings = Object.prototype.hasOwnProperty.call(profile, 'productGallerySettings');
  if (!hasItems && !hasSettings) return profile;
  const next: Profile = { ...profile };
  if (hasItems) {
    next.productGallery = coerceProductGallery(profile.productGallery, uid, browserStorageBucket());
  }
  if (hasSettings) {
    const settings = coerceProductGallerySettings(profile.productGallerySettings);
    if (settings) next.productGallerySettings = settings;
    else delete next.productGallerySettings;
  }
  return next;
}

function withBaseProducts(profile: Profile): Profile {
  const hasUrls = Object.prototype.hasOwnProperty.call(profile, 'baseProducts');
  const hasSettings = Object.prototype.hasOwnProperty.call(profile, 'baseProductsSettings');
  if (!hasUrls && !hasSettings) return profile;
  const next: Profile = { ...profile };
  if (hasUrls) next.baseProducts = coerceBaseProducts(profile.baseProducts);
  if (hasSettings) {
    next.baseProductsSettings = coerceBaseProductsSettings(profile.baseProductsSettings) ?? {
      description: '',
      shopUrl: '',
    };
  }
  return next;
}

function withStoresProducts(profile: Profile): Profile {
  const hasProducts = Object.prototype.hasOwnProperty.call(profile, 'storesProducts');
  const hasSettings = Object.prototype.hasOwnProperty.call(profile, 'storesProductsSettings');
  if (!hasProducts && !hasSettings) return profile;
  const next: Profile = { ...profile };
  if (hasProducts) next.storesProducts = coerceStoresProducts(profile.storesProducts);
  if (hasSettings) {
    next.storesProductsSettings =
      coerceStoresProductsSettings(profile.storesProductsSettings) ?? emptyStoresShopSettings();
  }
  return next;
}

function withPhotoBoard(profile: Profile, uid: string): Profile {
  if (!Object.prototype.hasOwnProperty.call(profile, 'photoBoard')) return profile;
  return { ...profile, photoBoard: coercePhotoBoard(profile.photoBoard, uid, browserStorageBucket()) };
}

/** photos / calendarEvents は含めない。data URL のバナーは除外する */
function buildDraftSavePayload(
  draft: Profile,
  fallbacks: { apps: AppProject[]; sectionOrder: string[] },
  includePhotoBoard: boolean,
  includeCalendarPro: boolean
) {
  const settings = draft.settings ?? {};
  const payload: Record<string, unknown> = {
    name: draft.name ?? '',
    title: draft.title ?? '',
    bio: draft.bio ?? '',
    emailForContact: draft.emailForContact ?? '',
    youtubeMode: draft.youtubeMode ?? 'latest',
    youtubeChannelId: draft.youtubeChannelId ?? '',
    manualYouTubeUrls: draft.manualYouTubeUrls ?? [],
    xUsername: draft.xUsername ?? '',
    instagramPostUrl: draft.instagramPostUrl ?? '',
    facebookUrl: draft.facebookUrl ?? '',
    facebookUsername: draft.facebookUsername ?? '',
    tiktokUrls: draft.tiktokUrls ?? [],
    apps: Array.isArray(draft.apps) ? draft.apps : fallbacks.apps,
    customLinks: Array.isArray(draft.customLinks) ? draft.customLinks : [],
    settings: {
      showYouTube: settings.showYouTube,
      showX: settings.showX,
      showInstagram: settings.showInstagram,
      showFacebook: settings.showFacebook,
      showTikTok: settings.showTikTok,
      showApps: settings.showApps,
      showBanners: settings.showBanners,
      ...(includeCalendarPro ? { liveCalendarPlacementVersion: CALENDAR_PRO_PLACEMENT_VERSION } : {}),
      ...layoutFieldsForSave(settings, fallbacks.sectionOrder),
      ...(settings.calendarLayout === 'section' ? { calendarLayout: 'section' as const } : {}),
      ...(settings.bioDismissed === true || settings.bioDismissed === false
        ? { bioDismissed: settings.bioDismissed }
        : {}),
    },
  };

  if (Array.isArray(draft.bannerLinks)) {
    payload.bannerLinks = draft.bannerLinks.filter((b) => isUploadedBannerUrl(b.imageUrl));
  }
  if (Array.isArray(draft.productGallery)) {
    payload.productGallery = draft.productGallery;
  }
  if (Object.prototype.hasOwnProperty.call(draft, 'productGallerySettings')) {
    payload.productGallerySettings = draft.productGallerySettings ?? { description: '', shopUrl: '' };
  }
  if (Object.prototype.hasOwnProperty.call(draft, 'baseProducts')) {
    payload.baseProducts = Array.isArray(draft.baseProducts) ? draft.baseProducts : [];
  }
  if (Object.prototype.hasOwnProperty.call(draft, 'baseProductsSettings')) {
    payload.baseProductsSettings = draft.baseProductsSettings ?? { description: '', shopUrl: '' };
  }
  if (Object.prototype.hasOwnProperty.call(draft, 'storesProducts')) {
    payload.storesProducts = Array.isArray(draft.storesProducts) ? draft.storesProducts : [];
  }
  if (Object.prototype.hasOwnProperty.call(draft, 'storesProductsSettings')) {
    payload.storesProductsSettings = draft.storesProductsSettings ?? { description: '', shopUrl: '' };
  }
  if (includePhotoBoard && draft.musicPro) payload.musicPro = draft.musicPro;
  if (draft.music) payload.music = draft.music;
  if (draft.works) payload.works = draft.works;
  if (includePhotoBoard && draft.galleryPro) payload.galleryPro = draft.galleryPro;
  if (includePhotoBoard && draft.serviceMenu) payload.serviceMenu = draft.serviceMenu;
  if (includePhotoBoard && draft.faq) payload.faq = draft.faq;
  if (includePhotoBoard && draft.countdowns) payload.countdowns = draft.countdowns;
  if (includePhotoBoard && Object.prototype.hasOwnProperty.call(draft, 'photoBoard')) {
    payload.photoBoard = draft.photoBoard ?? { items: [] };
  }
  if (includeCalendarPro && draft.calendarPro !== undefined) {
    payload.calendarPro = draft.calendarPro;
  }

  return payload;
}

const SHOW_FLAG_DEFAULT = true;
const BLOCK_DRAG_PREVIEW_WIDTH = 220;
const BLOCK_DRAG_PREVIEW_HEIGHT = 76;
const BLOCK_DRAG_PREVIEW_STYLE = {
  width: `min(${BLOCK_DRAG_PREVIEW_WIDTH}px, calc(100vw - 32px))`,
  height: BLOCK_DRAG_PREVIEW_HEIGHT,
  pointerEvents: 'none' as const,
};
/** 動画の高さでは動かさない。隙間が分かる程度だけ隣をずらす */
const INSERT_NUDGE_PX = 36;
const INSERT_ADOPT_PX = 28;
const INSERT_HYSTERESIS_PX = 10;
const ADDED_BLOCK_HIGHLIGHT_MS = 1500;

type LayoutRow = { id: string; top: number; bottom: number };
type InsertGap = { y: number; upper: number | null; lower: number | null };
type InsertGuide = { lineId: string; edge: 'before' | 'after' };

/**
 * プレビュー中心がブロック境界の近くに来たときだけ挿入先を切り替える。
 * 掴んだ直後はブロック内側なので、上の境界へは飛ばない。
 */
function pickBlockInsertion(
  rows: LayoutRow[],
  activeId: string,
  y: number,
  previousGapIndex: number | null
): { overId: string; guide: InsertGuide | null; gapIndex: number | null } {
  const activeIndex = rows.findIndex((row) => row.id === activeId);
  if (activeIndex < 0 || rows.length === 0) {
    return { overId: activeId, guide: null, gapIndex: null };
  }

  const active = rows[activeIndex];
  const gaps: InsertGap[] = [{ y: rows[0].top, upper: null, lower: 0 }];
  for (let index = 0; index < rows.length - 1; index += 1) {
    gaps.push({
      y: (rows[index].bottom + rows[index + 1].top) / 2,
      upper: index,
      lower: index + 1,
    });
  }
  gaps.push({
    y: rows[rows.length - 1].bottom,
    upper: rows.length - 1,
    lower: null,
  });

  let nearest = 0;
  let nearestDist = Math.abs(y - gaps[0].y);
  for (let index = 1; index < gaps.length; index += 1) {
    const dist = Math.abs(y - gaps[index].y);
    if (dist < nearestDist) {
      nearest = index;
      nearestDist = dist;
    }
  }

  const insideActive = y >= active.top && y <= active.bottom;
  let chosen: number | null = previousGapIndex;
  if (nearestDist <= INSERT_ADOPT_PX) {
    chosen = nearest;
    if (
      previousGapIndex != null &&
      previousGapIndex !== nearest &&
      previousGapIndex >= 0 &&
      previousGapIndex < gaps.length &&
      Math.abs(y - gaps[previousGapIndex].y) <= nearestDist + INSERT_HYSTERESIS_PX
    ) {
      chosen = previousGapIndex;
    }
  } else if (
    previousGapIndex != null &&
    previousGapIndex >= 0 &&
    previousGapIndex < gaps.length &&
    Math.abs(y - gaps[previousGapIndex].y) <= INSERT_ADOPT_PX + INSERT_HYSTERESIS_PX
  ) {
    chosen = previousGapIndex;
  } else if (insideActive) {
    chosen = null;
  } else if (previousGapIndex == null) {
    chosen = nearest;
  }

  if (chosen == null) {
    return { overId: activeId, guide: null, gapIndex: null };
  }

  const gap = gaps[chosen];
  const target = insertionTargetIndex(activeIndex, gap, rows.length);
  const overId = rows[target].id;
  if (target === activeIndex) {
    return { overId, guide: null, gapIndex: chosen };
  }
  return { overId, guide: insertionGuide(rows, activeId, gap), gapIndex: chosen };
}

function insertionTargetIndex(activeIndex: number, gap: InsertGap, count: number): number {
  if (gap.upper == null && gap.lower != null) return 0;
  if (gap.lower == null && gap.upper != null) return count - 1;
  if (gap.upper == null || gap.lower == null) return activeIndex;
  if (activeIndex <= gap.upper) {
    return activeIndex === gap.upper ? gap.lower : gap.upper;
  }
  return activeIndex === gap.lower ? gap.upper : gap.lower;
}

function insertionGuide(rows: LayoutRow[], activeId: string, gap: InsertGap): InsertGuide | null {
  if (gap.upper == null && gap.lower != null) {
    return { lineId: rows[gap.lower].id, edge: 'before' };
  }
  if (gap.lower == null && gap.upper != null) {
    return { lineId: rows[gap.upper].id, edge: 'after' };
  }
  if (gap.lower != null && rows[gap.lower].id !== activeId) {
    return { lineId: rows[gap.lower].id, edge: 'before' };
  }
  if (gap.upper != null) {
    return { lineId: rows[gap.upper].id, edge: 'after' };
  }
  return null;
}

const sectionSortingStrategy: SortingStrategy = ({ activeIndex, index, overIndex }) => {
  const idle = { x: 0, y: 0, scaleX: 1, scaleY: 1 };
  if (activeIndex < 0 || overIndex < 0 || index === activeIndex || activeIndex === overIndex) {
    return idle;
  }
  if (index > activeIndex && index <= overIndex) {
    return { x: 0, y: -INSERT_NUDGE_PX, scaleX: 1, scaleY: 1 };
  }
  if (index < activeIndex && index >= overIndex) {
    return { x: 0, y: INSERT_NUDGE_PX, scaleX: 1, scaleY: 1 };
  }
  return idle;
};

const restrictPlacedBlockAxis: Modifier = (args) => {
  const id = args.active == null ? '' : String(args.active.id);
  if (id.startsWith(PALETTE_DRAG_PREFIX)) return args.transform;
  return restrictToVerticalAxis(args);
};

/**
 * オーバーレイはドラッグ元矩形の左上に出る。
 * 小さいプレビューの中心を、掴んだ座標へ一度だけ寄せる。
 */
const anchorDragPreviewToPointer: Modifier = (() => {
  let source: Event | null = null;
  let shiftX = 0;
  let shiftY = 0;
  return (args) => {
    const { activatorEvent, activeNodeRect, transform } = args;
    if (!activatorEvent || !activeNodeRect) return transform;
    if (source !== activatorEvent) {
      const point = getEventCoordinates(activatorEvent);
      source = activatorEvent;
      if (!point) {
        shiftX = 0;
        shiftY = 0;
      } else {
        const previewWidth = Math.min(BLOCK_DRAG_PREVIEW_WIDTH, window.innerWidth - 32);
        shiftX = point.x - activeNodeRect.left - previewWidth / 2;
        shiftY = point.y - activeNodeRect.top - BLOCK_DRAG_PREVIEW_HEIGHT / 2;
      }
    }
    return {
      ...transform,
      x: transform.x + shiftX,
      y: transform.y + shiftY,
    };
  };
})();

function placedLayoutRows(
  containers: { id: UniqueIdentifier }[],
  rects: { get: (id: UniqueIdentifier) => { top: number; bottom: number } | null | undefined }
): LayoutRow[] {
  const rows: LayoutRow[] = [];
  for (const container of containers) {
    const id = String(container.id);
    if (
      id === PROFILE_INSERT_COLUMN_ID ||
      id === PROFILE_ADD_PANEL_ID ||
      id.startsWith(PALETTE_DRAG_PREFIX)
    ) {
      continue;
    }
    const rect = rects.get(container.id);
    if (!rect) continue;
    rows.push({ id, top: rect.top, bottom: rect.bottom });
  }
  rows.sort((left, right) => left.top - right.top || left.id.localeCompare(right.id));
  return rows;
}

function guideForNewBlock(rows: LayoutRow[], gapIndex: number): InsertGuide | null {
  if (rows.length === 0) return { lineId: '__empty__', edge: 'before' };
  if (gapIndex <= 0) return { lineId: rows[0].id, edge: 'before' };
  if (gapIndex >= rows.length) return { lineId: rows[rows.length - 1].id, edge: 'after' };
  return { lineId: rows[gapIndex].id, edge: 'before' };
}

/** 追加パネルからのドラッグ。プロフィール列の中に入ったときだけ、境目へ挿入する */
function pickPaletteInsertion(
  rows: LayoutRow[],
  x: number,
  y: number,
  column: { left: number; right: number; top: number; bottom: number } | null,
  panel: { left: number; right: number; top: number; bottom: number } | null,
  previousGapIndex: number | null
): { index: number; guide: InsertGuide | null; gapIndex: number | null } | null {
  if (panel && x >= panel.left && x <= panel.right && y >= panel.top && y <= panel.bottom) return null;
  if (!column) return null;
  const xInside = x >= column.left && x <= column.right;
  const yInside = y >= column.top - 40 && y <= column.bottom + 40;
  if (!xInside || !yInside) return null;
  if (rows.length === 0) {
    const yInside = y >= column.top - 24 && y <= column.bottom + 48;
    if (!yInside) return null;
    return { index: 0, guide: guideForNewBlock(rows, 0), gapIndex: 0 };
  }

  const gaps: InsertGap[] = [{ y: rows[0].top, upper: null, lower: 0 }];
  for (let index = 0; index < rows.length - 1; index += 1) {
    gaps.push({
      y: (rows[index].bottom + rows[index + 1].top) / 2,
      upper: index,
      lower: index + 1,
    });
  }
  gaps.push({
    y: rows[rows.length - 1].bottom,
    upper: rows.length - 1,
    lower: null,
  });

  let nearest = 0;
  let nearestDist = Math.abs(y - gaps[0].y);
  for (let index = 1; index < gaps.length; index += 1) {
    const dist = Math.abs(y - gaps[index].y);
    if (dist < nearestDist) {
      nearest = index;
      nearestDist = dist;
    }
  }

  let chosen: number | null = previousGapIndex;
  if (nearestDist <= INSERT_ADOPT_PX) {
    chosen = nearest;
    if (
      previousGapIndex != null &&
      previousGapIndex !== nearest &&
      previousGapIndex >= 0 &&
      previousGapIndex < gaps.length &&
      Math.abs(y - gaps[previousGapIndex].y) <= nearestDist + INSERT_HYSTERESIS_PX
    ) {
      chosen = previousGapIndex;
    }
  } else if (
    previousGapIndex != null &&
    previousGapIndex >= 0 &&
    previousGapIndex < gaps.length &&
    Math.abs(y - gaps[previousGapIndex].y) <= INSERT_ADOPT_PX + INSERT_HYSTERESIS_PX
  ) {
    chosen = previousGapIndex;
  } else if (previousGapIndex == null) {
    chosen = nearest;
  }

  if (chosen == null) return null;
  const index = Math.min(Math.max(chosen, 0), rows.length);
  return { index, guide: guideForNewBlock(rows, index), gapIndex: chosen };
}

/** buildDraftSavePayload と同じ形を、未指定の表示フラグと bannerLinks 欠落だけ揃えて比較する */
function normalizePayloadForCompare(payload: Record<string, unknown>) {
  const settings = (payload.settings ?? {}) as Record<string, unknown>;
  const bannerLinks = Array.isArray(payload.bannerLinks)
    ? (payload.bannerLinks as BannerLink[]).map((b) => ({
        imageUrl: b.imageUrl ?? '',
        linkUrl: b.linkUrl ?? '',
        visible: b.visible ?? true,
      }))
    : [];
  return {
    ...payload,
    bannerLinks,
    settings: {
      showYouTube: settings.showYouTube ?? SHOW_FLAG_DEFAULT,
      showX: settings.showX ?? SHOW_FLAG_DEFAULT,
      showInstagram: settings.showInstagram ?? SHOW_FLAG_DEFAULT,
      showFacebook: settings.showFacebook ?? SHOW_FLAG_DEFAULT,
      showTikTok: settings.showTikTok ?? SHOW_FLAG_DEFAULT,
      showApps: settings.showApps ?? SHOW_FLAG_DEFAULT,
      showBanners: settings.showBanners ?? SHOW_FLAG_DEFAULT,
      ...comparableLayoutFields(settings),
    },
  };
}

function isDraftDirty(
  saved: Profile,
  draft: Profile,
  fallbacks: { apps: AppProject[]; sectionOrder: string[] },
  includePhotoBoard: boolean,
  includeCalendarPro: boolean
) {
  const savedPayload = normalizePayloadForCompare(
    buildDraftSavePayload(
      saved,
      {
        apps: fallbacks.apps,
        sectionOrder: resolveSectionOrder(
          saved.settings?.sectionOrder,
          saved.settings?.blockLayoutVersion
        ),
      },
      includePhotoBoard,
      includeCalendarPro
    )
  );
  const draftPayload = normalizePayloadForCompare(
    buildDraftSavePayload(
      draft,
      {
        apps: fallbacks.apps,
        sectionOrder: fallbacks.sectionOrder,
      },
      includePhotoBoard,
      includeCalendarPro
    )
  );
  return JSON.stringify(savedPayload) !== JSON.stringify(draftPayload);
}

export default function UserPageSectionsClient({
  draftPreview,
  isOwner,
  uid,
  isEditable,
  initialDesign,
  initialProfile,
  initialSectionOrder,
  hasFreeBlockLimit,
  initialApps,
  verifiedBaseProducts = [],
  verifiedBaseShopUrl = null,
  photoBoardEnabled,
  photoBoardVisible,
  calendarProEnabled,
  calendarProVisible,
  calendarProInitialNow,
  calendarProTwitcastingEnabled,
  initialCalendarProTwitcasting,
  calendarProYouTubeEnabled,
  initialMusicVideos,
  initialCalendarProYouTube,
  calendarProTwitchEnabled,
  initialCalendarProTwitch,
}: {
  uid: string;
  draftPreview?: DraftPreviewOptions;
  isOwner: boolean;
  isEditable: boolean;
  photoBoardEnabled: boolean;
  photoBoardVisible: boolean;
  calendarProEnabled: boolean;
  calendarProVisible: boolean;
  calendarProInitialNow: number;
  calendarProTwitcastingEnabled: boolean;
  initialCalendarProTwitcasting: CalendarTwitcastingView | null;
  calendarProYouTubeEnabled: boolean;
  initialMusicVideos: VideoMap;
  initialCalendarProYouTube: CalendarYouTubeView | null;
  calendarProTwitchEnabled: boolean;
  initialCalendarProTwitch: CalendarTwitchView | null;
  initialDesign: Design;
  initialProfile: Profile;
  initialSectionOrder: string[];
  hasFreeBlockLimit: boolean;
  initialApps: AppProject[];
  verifiedBaseProducts?: readonly VerifiedBaseEmbed[];
  verifiedBaseShopUrl?: string | null;
}) {
  const [calendarProTwitcasting, setCalendarProTwitcasting] = useState(initialCalendarProTwitcasting);
  const [musicVideos, setMusicVideos] = useState(initialMusicVideos);
  useEffect(() => {
    const expiry = Math.min(...Object.values(musicVideos).map(item => item.expiresAt));
    if (!Number.isFinite(expiry)) return;
    const purge = () => {
      if (Date.now() >= expiry) setMusicVideos(prev =>
        Object.fromEntries(Object.entries(prev).filter(([, item]) => item.expiresAt > Date.now())));
    };
    const timer = setTimeout(purge, Math.max(0, expiry - Date.now() + 1));
    document.addEventListener('visibilitychange', purge);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', purge);
    };
  }, [musicVideos]);
  const [calendarProYouTube, setCalendarProYouTube] = useState(initialCalendarProYouTube);
  const [calendarProTwitch, setCalendarProTwitch] = useState(initialCalendarProTwitch);
  /** 最後に保存成功した状態（savedProfile） */
  const [profile, setProfile] = useState<Profile>(() =>
    withPhotoBoard(withStoresProducts(withBaseProducts(withProductGallery({ ...initialProfile, apps: initialApps }, uid))), uid)
  );
  /** 編集途中状態 */
  const [draftProfile, setDraftProfile] = useState<Profile>(() =>
    withPhotoBoard(withStoresProducts(withBaseProducts(withProductGallery({ ...initialProfile, apps: initialApps }, uid))), uid)
  );
  const draftProfileRef = useRef(draftProfile);
  draftProfileRef.current = draftProfile;
  const saveErrorRef = useRef('');

  const [sectionOrder, setSectionOrder] = useState<string[]>(() =>
    resolveSectionOrder(initialSectionOrder, initialProfile?.settings?.blockLayoutVersion)
  );
  const [apps, setApps] = useState<AppProject[]>(initialApps);
  const [savedPhotos, setSavedPhotos] = useState<Photo[]>(() => draftPreview?.photos ?? []);
  const [photos, setPhotos] = useState(savedPhotos);
  const [addingPhotos, setAddingPhotos] = useState(false);
  const photosDirty = photosChanged(savedPhotos, photos);
  const designDialog = useRef<HTMLDialogElement>(null);
  const trialDialog = useRef<HTMLDialogElement>(null);
  const showTrialDialog = () => trialDialog.current?.showModal();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [galleryUploading, setGalleryUploading] = useState(false);
  const musicProErrorRef = useRef<((index?: number) => void) | null>(null);
  const [musicProUploading, setMusicProUploading] = useState(false);
  const [musicUploading, setMusicUploading] = useState(false);
  const [menuUploading, setMenuUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formEpoch, setFormEpoch] = useState(0);
  const savingLockRef = useRef(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveMessageTone, setSaveMessageTone] = useState<'ok' | 'error'>('ok');
  const [draggingBlockId, setDraggingBlockId] = useState<string | null>(null);
  const [paletteDrag, setPaletteDrag] = useState(false);
  const [addPanelCloseTick, setAddPanelCloseTick] = useState(0);
  const [insertGuide, setInsertGuide] = useState<InsertGuide | null>(null);
  const [justAddedBlockId, setJustAddedBlockId] = useState<string | null>(null);
  const layoutSnapshotRef = useRef<{ anchorId: string; anchorTop: number; rows: LayoutRow[] } | null>(
    null
  );
  const gapIndexRef = useRef<number | null>(null);
  const paletteGapRef = useRef<number | null>(null);
  const paletteInsertRef = useRef<number | null>(null);
  const insertGuideRef = useRef<InsertGuide | null>(null);

  const updateDraftProfile = useCallback((patch: Partial<Profile>) => {
    setDraftProfile((prev) => {
      const next = { ...prev, ...patch };
      draftProfileRef.current = next;
      return next;
    });
  }, []);

  const updateDraftSettings = useCallback((patch: NonNullable<Profile['settings']>) => {
    setDraftProfile((prev) => ({
      ...prev,
      settings: {
        ...(prev.settings ?? {}),
        ...patch,
      },
    }));
  }, []);

  const visibleOrder = useMemo(
    () =>
      resolveVisibleSectionOrder(
        sectionOrder,
        draftProfile.settings?.blockLayoutVersion,
        draftProfile.settings?.bioDismissed === true
      ),
    [draftProfile.settings?.bioDismissed, draftProfile.settings?.blockLayoutVersion, sectionOrder]
  );
  const freeBlockCount = hasFreeBlockLimit
    ? placedBlocks({ ...draftProfile.settings, sectionOrder }).length
    : null;

  const applyBlockEdit = useCallback(
    (edit: BlockPlacementEdit) => {
      if (edit.op === 'add' && freeBlockCount !== null && freeBlockCount >= FREE_BLOCK_LIMIT) return false;
      if (!photoBoardEnabled && edit.op === 'add' && isProBlock(edit.block)) return false;
      if (!calendarProEnabled && edit.op === 'add' && edit.block === 'CalendarPro') return false;
      const current = draftProfileRef.current.settings;
      const next = editBlockPlacement({ ...current, sectionOrder: visibleOrder }, edit);
      if (!next) return false;
      const sameOrder = JSON.stringify(next.sectionOrder) === JSON.stringify(current?.sectionOrder ?? []);
      const sameVersion = next.blockLayoutVersion === current?.blockLayoutVersion;
      const sameBio =
        next.bioDismissed === undefined || next.bioDismissed === (current?.bioDismissed === true);
      if (sameOrder && sameVersion && sameBio) return false;
      if (edit.op === 'remove' && edit.block === 'WORKS') {
        updateDraftProfile({ works: { theme: 'modern', items: [] } });
      }
      if (edit.block === 'GalleryPro') {
        updateDraftProfile({ galleryPro: edit.op === 'add' ? EMPTY_GALLERY : undefined });
      }
      if (edit.block === 'MusicPro') {
        updateDraftProfile({ musicPro: edit.op === 'add' ? newMusicPro() : undefined });
      }
      if (edit.block === 'Music') {
        updateDraftProfile({ music: edit.op === 'add' ? newMusic() : undefined });
      }
      if (edit.block === 'ServiceMenu') {
        updateDraftProfile({ serviceMenu: edit.op === 'add' ? { theme: 'SIMPLE', items: [newService()] } : undefined });
      }
      if (edit.op === 'remove' && edit.block === 'FAQ') {
        updateDraftProfile({ faq: { theme: 'modern', items: [] } });
      }
      if (edit.op === 'remove' && isCountdown(edit.block)) {
        const countdowns = { ...draftProfileRef.current.countdowns };
        delete countdowns[edit.block];
        updateDraftProfile({ countdowns });
      }
      setSectionOrder(next.sectionOrder);
      updateDraftSettings({
        sectionOrder: next.sectionOrder,
        blockLayoutVersion: next.blockLayoutVersion,
        ...(edit.block === 'Calendar' ? { calendarLayout: 'section' as const } : {}),
        ...(next.bioDismissed !== undefined ? { bioDismissed: next.bioDismissed } : {}),
      });
      if (edit.op === 'add') setJustAddedBlockId(edit.block);
      return true;
    },
    [calendarProEnabled, freeBlockCount, photoBoardEnabled, updateDraftProfile, updateDraftSettings, visibleOrder]
  );

  useEffect(() => {
    if (!justAddedBlockId) return;
    const blockId = justAddedBlockId;
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        const target = document.querySelector<HTMLElement>(
          `[data-block-id="${CSS.escape(blockId)}"]`
        );
        target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      });
    });
    const timer = window.setTimeout(() => {
      setJustAddedBlockId((current) => (current === blockId ? null : current));
    }, ADDED_BLOCK_HIGHLIGHT_MS);
    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
      window.clearTimeout(timer);
    };
  }, [justAddedBlockId]);

  const [savedDesign, setSavedDesign] = useState(initialDesign);
  const [design, setDesign] = useState(initialDesign);
  // 試着は未保存判定・保存データのどちらにも含めない。
  const [trial, setTrial] = useState<Design | null>(null);
  const activeDesign = trial ?? design;
  const wall = useMemo(() => designStyle(activeDesign), [activeDesign]);
  const designDirty = (Object.keys(design) as (keyof Design)[]).some(key => design[key] !== savedDesign[key]);

  const discardDraft = useCallback(() => {
    setTrial(null);
    setDesign(savedDesign);
    setDraftProfile(profile);
    setPhotos(savedPhotos);
    setApps(Array.isArray(profile.apps) ? profile.apps : initialApps);
    setSectionOrder(
      resolveSectionOrder(profile.settings?.sectionOrder, profile.settings?.blockLayoutVersion)
    );
    setFormEpoch((current) => current + 1);
  }, [initialApps, profile, savedPhotos, savedDesign]);

  const onSectionOrderDraftChange = useCallback(
    (nextOrder: string[]) => {
      const version = draftProfileRef.current.settings?.blockLayoutVersion;
      const normalized = sectionOrderDraftFromReorder(nextOrder, version);
      if (normalized == null) return;
      setSectionOrder(normalized);
      updateDraftSettings({ sectionOrder: normalized });
    },
    [updateDraftSettings]
  );

  const onAppsDraftChange = useCallback((draft: { apps: AppProject[]; showApps: boolean }) => {
    setDraftProfile((prev) => {
      const prevApps = Array.isArray(prev.apps) ? prev.apps : [];
      const prevShow = prev.settings?.showApps ?? true;
      if (prevShow === draft.showApps && appProjectsContentEqual(prevApps, draft.apps)) {
        return prev;
      }
      return {
        ...prev,
        apps: draft.apps,
        settings: {
          ...(prev.settings ?? {}),
          showApps: draft.showApps,
        },
      };
    });
  }, []);

  const onYouTubeDraftChange = useCallback(
    (draft: {
      youtubeMode: 'latest' | 'manual';
      youtubeChannelId: string;
      manualYouTubeUrls: string[];
      showYouTube?: boolean;
    }) => {
      updateDraftProfile({
        youtubeMode: draft.youtubeMode,
        youtubeChannelId: draft.youtubeChannelId,
        manualYouTubeUrls: draft.manualYouTubeUrls,
      });
      updateDraftSettings({ showYouTube: draft.showYouTube });
    },
    [updateDraftProfile, updateDraftSettings]
  );

  const onXDraftChange = useCallback(
    (draft: { xUsername: string; showX: boolean }) => {
      updateDraftProfile({ xUsername: draft.xUsername });
      updateDraftSettings({ showX: draft.showX });
    },
    [updateDraftProfile, updateDraftSettings]
  );

  const onInstagramDraftChange = useCallback(
    (draft: { instagramPostUrl: string; showInstagram: boolean }) => {
      updateDraftProfile({ instagramPostUrl: draft.instagramPostUrl });
      updateDraftSettings({ showInstagram: draft.showInstagram });
    },
    [updateDraftProfile, updateDraftSettings]
  );

  const onFacebookDraftChange = useCallback(
    (draft: { facebookUrl: string; facebookUsername: string; showFacebook: boolean }) => {
      updateDraftProfile({
        facebookUrl: draft.facebookUrl,
        facebookUsername: draft.facebookUsername,
      });
      updateDraftSettings({ showFacebook: draft.showFacebook });
    },
    [updateDraftProfile, updateDraftSettings]
  );

  const onTikTokDraftChange = useCallback(
    (draft: { tiktokUrls: string[]; showTikTok: boolean }) => {
      updateDraftProfile({ tiktokUrls: draft.tiktokUrls });
      updateDraftSettings({ showTikTok: draft.showTikTok });
    },
    [updateDraftProfile, updateDraftSettings]
  );

  const onHeaderDraftChange = useCallback(
    (draft: { name: string; title: string }) => {
      updateDraftProfile(draft);
    },
    [updateDraftProfile]
  );

  const onBioDraftChange = useCallback(
    (bio: string) => {
      updateDraftProfile({ bio });
    },
    [updateDraftProfile]
  );

  const onContactDraftChange = useCallback(
    (emailForContact: string) => {
      updateDraftProfile({ emailForContact });
    },
    [updateDraftProfile]
  );

  const onProductGalleryDraftChange = useCallback((productGallery: ProductGalleryItem[]) => {
    setDraftProfile((prev) => {
      const prevItems = Array.isArray(prev.productGallery) ? prev.productGallery : [];
      if (productGalleryContentEqual(prevItems, productGallery)) return prev;
      return { ...prev, productGallery };
    });
  }, []);

  const onProductGallerySettingsChange = useCallback((productGallerySettings: ProductGallerySettings) => {
    setDraftProfile((prev) => {
      const current = prev.productGallerySettings;
      if (
        (current?.description ?? '') === productGallerySettings.description &&
        (current?.shopUrl ?? '') === productGallerySettings.shopUrl &&
        Object.prototype.hasOwnProperty.call(prev, 'productGallerySettings')
      ) {
        return prev;
      }
      return { ...prev, productGallerySettings };
    });
  }, []);

  const onBaseProductsSettingsChange = useCallback((baseProductsSettings: BaseProductsSettings) => {
    setDraftProfile((prev) => {
      const current = prev.baseProductsSettings;
      if (
        (current?.description ?? '') === baseProductsSettings.description &&
        (current?.shopUrl ?? '') === baseProductsSettings.shopUrl &&
        Object.prototype.hasOwnProperty.call(prev, 'baseProductsSettings')
      ) {
        return prev;
      }
      return { ...prev, baseProductsSettings };
    });
  }, []);

  const onStoresProductsSettingsChange = useCallback((storesProductsSettings: StoresProductsSettings) => {
    setDraftProfile((prev) => {
      const current = prev.storesProductsSettings;
      if (
        (current?.description ?? '') === storesProductsSettings.description &&
        (current?.shopUrl ?? '') === storesProductsSettings.shopUrl &&
        Object.prototype.hasOwnProperty.call(prev, 'storesProductsSettings')
      ) {
        return prev;
      }
      return { ...prev, storesProductsSettings };
    });
  }, []);

  const onStoresProductsDraftChange = useCallback((storesProducts: StoresProduct[]) => {
    setDraftProfile((prev) => {
      const prevItems = Array.isArray(prev.storesProducts) ? prev.storesProducts : [];
      const had = Object.prototype.hasOwnProperty.call(prev, 'storesProducts');
      if (had && sameStoresProducts(prevItems, storesProducts)) return prev;
      return { ...prev, storesProducts };
    });
  }, []);

  const onPhotoBoardDraftChange = useCallback((items: PhotoBoardItem[], theme: PhotoBoardTheme) => {
    setDraftProfile((prev) => {
      const prevItems = prev.photoBoard?.items ?? [];
      const prevTheme = prev.photoBoard?.theme ?? 'simple';
      if (
        Object.prototype.hasOwnProperty.call(prev, 'photoBoard') &&
        samePhotoBoardItems(prevItems, items) &&
        prevTheme === theme
      ) {
        return prev;
      }
      return { ...prev, photoBoard: { items, theme } };
    });
  }, []);

  const onCalendarProDraftChange = useCallback((events: CalendarProEvent[]) => {
    setDraftProfile((prev) => ({ ...prev, calendarPro: events }));
  }, []);

  const onBaseProductsDraftChange = useCallback((baseProducts: string[]) => {
    setDraftProfile((prev) => {
      const prevUrls = Array.isArray(prev.baseProducts) ? prev.baseProducts : [];
      const had = Object.prototype.hasOwnProperty.call(prev, 'baseProducts');
      if (
        had &&
        prevUrls.length === baseProducts.length &&
        prevUrls.every((url, index) => url === baseProducts[index])
      ) {
        return prev;
      }
      return { ...prev, baseProducts };
    });
  }, []);

  const onBannerDraftChange = useCallback(
    (draft: { bannerLinks: BannerLink[]; showBanners: boolean }) => {
      updateDraftProfile({ bannerLinks: draft.bannerLinks });
      updateDraftSettings({ showBanners: draft.showBanners });
    },
    [updateDraftProfile, updateDraftSettings]
  );

  const onCustomLinksDraftChange = useCallback(
    (customLinks: CustomLink[]) => {
      updateDraftProfile({ customLinks });
    },
    [updateDraftProfile]
  );

  const payloadFallbacks = useMemo(
    () => ({ apps, sectionOrder }),
    [apps, sectionOrder]
  );

  const profileDirty = useMemo(
    () => (isEditable ? isDraftDirty(profile, draftProfile, payloadFallbacks, photoBoardEnabled, calendarProEnabled) : false),
    [calendarProEnabled, draftProfile, isEditable, payloadFallbacks, photoBoardEnabled, profile]
  );

  const isDirty = profileDirty || photosDirty || addingPhotos || designDirty;
  const uploading = galleryUploading || musicProUploading || musicUploading || menuUploading || addingPhotos;

  const saveDraftProfile = useCallback(async (
    onError?: (error: DraftSaveError) => void,
    photosOnly = photosDirty && !profileDirty && !designDirty
  ): Promise<boolean> => {
    if (savingLockRef.current || uploading) {
      onError?.({ kind: 'save', message: '処理が完了してから、もう一度保存してください。' });
      return false;
    }
    const fail = (error: DraftSaveError) => {
      saveErrorRef.current = error.message;
      if (onError) {
        onError(error);
      } else {
        setSaveMessageTone('error');
        setSaveMessage(error.message);
      }
      return false;
    };
    savingLockRef.current = true;
    saveErrorRef.current = '';
    setIsSaving(true);
    setSaveMessage(null);
    try {
      const draft = draftProfileRef.current;
      const designOnly = designDirty && !profileDirty && !photosDirty && !photosOnly;
      const profilePayload: Record<string, unknown> = photosOnly || designOnly
        ? {}
        : buildDraftSavePayload(draft, { apps, sectionOrder }, photoBoardEnabled, calendarProEnabled);
      if (!photosOnly && !designOnly) {
        const worksError = validateWorks(profilePayload.works, draft.settings?.sectionOrder ?? sectionOrder, profile.works);
        if (worksError) return fail({ kind: 'validation', message: worksError, blockName: BLOCK_LABELS.WORKS });
        const faqError = validateFaq(profilePayload.faq, draft.settings?.sectionOrder);
        if (faqError) return fail({ kind: 'validation', message: faqError, blockName: BLOCK_LABELS.FAQ });
        if (photoBoardEnabled && draft.musicPro) {
          const titles = automaticTitles(draft.musicPro.tracks, profile.musicPro, musicVideos);
          const error = validateMusicPro(draft.musicPro, titles);
          if (error) {
            setPreviewOpen(false);
            musicProErrorRef.current?.();
            return fail({ kind: 'validation', message: error, blockName: BLOCK_LABELS.MusicPro });
          }
        }
        if (draft.music) {
          const error = validateMusic(draft.music, profile.music);
          if (error) return fail({ kind: 'validation', message: error, blockName: BLOCK_LABELS.Music });
        }
        if (photoBoardEnabled && draft.serviceMenu) {
          const menuError = validateServiceMenu(draft.serviceMenu);
          if (menuError) return fail({ kind: 'validation', message: menuError, blockName: BLOCK_LABELS.ServiceMenu });
        }
        const countdownError = validateCountdowns(profilePayload.countdowns, draft.settings?.sectionOrder);
        if (countdownError) return fail({ kind: 'validation', message: countdownError, blockName: BLOCK_LABELS.Countdown });
        const rawEmail = typeof profilePayload.emailForContact === 'string' ? profilePayload.emailForContact : '';
        const normalizedEmail = normalizeContactEmail(rawEmail);
        if (normalizedEmail == null) {
          const savedEmail = typeof profile.emailForContact === 'string' ? profile.emailForContact : '';
          if (rawEmail.trim() === savedEmail.trim()) {
            delete profilePayload.emailForContact;
          } else {
            return fail({ kind: 'validation', message: CONTACT_EMAIL_ERROR });
          }
        } else {
          profilePayload.emailForContact = normalizedEmail;
        }
      }
      // 未変更の写真は送らず、本文と同時に編集した場合も保存は1回にまとめる。
      if (designDirty && !photosOnly) {
        profilePayload.design = {
          ...design,
          image: design.image && design.image === savedDesign.image ? 'keep' : design.image,
        };
      }
      const nextPhotos = photosDirty ? await prepareProfilePhotos(photos) : undefined;
      if (nextPhotos) profilePayload.photos = nextPhotos;
      const res = await fetch(`/api/user/${uid}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ profile: profilePayload, clearPhotos: nextPhotos?.length === 0 || undefined }),
      });
      const data = (await res.json()) as {
        design?: Design;
        error?: string;
        apps?: AppProject[];
        productGallery?: ProductGalleryItem[];
        productGallerySettings?: ProductGallerySettings;
        baseProducts?: string[];
        baseProductsSettings?: BaseProductsSettings;
        storesProducts?: StoresProduct[];
        storesProductsSettings?: StoresProductsSettings;
        galleryPro?: GalleryPro;
        serviceMenu?: ServiceMenu;
        musicPro?: MusicPro;
        musicProMissingTitle?: number;
        music?: Music;
        photoBoard?: PhotoBoard;
        calendarPro?: CalendarProEvent[];
      };
      if (!res.ok) {
        const missing = data.musicProMissingTitle;
        if (typeof missing === 'number' && draft.musicPro?.tracks[missing]) {
          const id = trackVideoId(draft.musicPro.tracks[missing]);
          if (id) setMusicVideos(prev => {
            const next = { ...prev };
            delete next[id];
            return next;
          });
          setPreviewOpen(false);
          musicProErrorRef.current?.(missing);
        }
        return fail({
          kind: res.status === 400 || res.status === 422 ? 'validation' : 'save',
          message: typeof data.error === 'string' ? data.error : '保存に失敗しました',
        });
      }

      if (nextPhotos) {
        setSavedPhotos(nextPhotos);
        setPhotos(nextPhotos);
      }
      if (data.design) {
        setSavedDesign(data.design);
        setDesign(data.design);
      }
      if (designOnly) {
        setSaveMessageTone('ok');
        setSaveMessage('デザインを保存しました');
        return true;
      }
      if (photosOnly) {
        setSaveMessageTone('ok');
        setSaveMessage('写真を保存しました');
        return true;
      }

      const savedApps = Array.isArray(data.apps) ? data.apps : (profilePayload.apps as AppProject[]);
      const savedSettings = {
        ...(profile.settings ?? {}),
        ...(draft.settings ?? {}),
        ...((profilePayload.settings as Profile['settings']) ?? {}),
      };
      const savedProfile: Profile = {
        ...profile,
        name: profilePayload.name as string,
        title: profilePayload.title as string,
        bio: profilePayload.bio as string,
        emailForContact: Object.prototype.hasOwnProperty.call(profilePayload, 'emailForContact')
          ? (profilePayload.emailForContact as string)
          : (profile.emailForContact ?? ''),
        youtubeMode: profilePayload.youtubeMode as Profile['youtubeMode'],
        youtubeChannelId: profilePayload.youtubeChannelId as string,
        manualYouTubeUrls: profilePayload.manualYouTubeUrls as string[],
        xUsername: profilePayload.xUsername as string,
        instagramPostUrl: profilePayload.instagramPostUrl as string,
        facebookUrl: profilePayload.facebookUrl as string,
        facebookUsername: profilePayload.facebookUsername as string,
        tiktokUrls: profilePayload.tiktokUrls as string[],
        apps: savedApps,
        customLinks: profilePayload.customLinks as CustomLink[],
        settings: savedSettings,
        ...(Array.isArray(profilePayload.bannerLinks)
          ? { bannerLinks: profilePayload.bannerLinks as BannerLink[] }
          : {}),
        ...(Array.isArray(data.productGallery)
          ? { productGallery: data.productGallery }
          : Array.isArray(profilePayload.productGallery)
            ? { productGallery: profilePayload.productGallery as ProductGalleryItem[] }
            : {}),
      };
      if (Object.prototype.hasOwnProperty.call(profilePayload, 'productGallerySettings')) {
        if (data.productGallerySettings) savedProfile.productGallerySettings = data.productGallerySettings;
        else delete savedProfile.productGallerySettings;
      }
      if (Object.prototype.hasOwnProperty.call(profilePayload, 'baseProducts')) {
        savedProfile.baseProducts = Array.isArray(data.baseProducts)
          ? data.baseProducts
          : (profilePayload.baseProducts as string[]);
      }
      if (Object.prototype.hasOwnProperty.call(profilePayload, 'baseProductsSettings')) {
        savedProfile.baseProductsSettings =
          data.baseProductsSettings ?? (profilePayload.baseProductsSettings as BaseProductsSettings);
      }
      if (Object.prototype.hasOwnProperty.call(profilePayload, 'storesProducts')) {
        savedProfile.storesProducts = Array.isArray(data.storesProducts)
          ? data.storesProducts
          : (profilePayload.storesProducts as StoresProduct[]);
      }
      if (Object.prototype.hasOwnProperty.call(profilePayload, 'storesProductsSettings')) {
        savedProfile.storesProductsSettings =
          data.storesProductsSettings ?? (profilePayload.storesProductsSettings as StoresProductsSettings);
      }
      if (Object.prototype.hasOwnProperty.call(profilePayload, 'photoBoard')) {
        const returned = data.photoBoard;
        savedProfile.photoBoard =
          returned && Array.isArray(returned.items) ? returned : (profilePayload.photoBoard as PhotoBoard);
      }
      if (draft.works) savedProfile.works = draft.works;
      if (data.galleryPro) savedProfile.galleryPro = data.galleryPro;
      else if (!draft.galleryPro) delete savedProfile.galleryPro;
      if (data.musicPro) savedProfile.musicPro = data.musicPro;
      else if (!draft.musicPro) delete savedProfile.musicPro;
      if (data.music) savedProfile.music = data.music;
      else if (!draft.music) delete savedProfile.music;
      if (data.serviceMenu) savedProfile.serviceMenu = data.serviceMenu;
      else if (!draft.serviceMenu) delete savedProfile.serviceMenu;
      if (draft.faq) savedProfile.faq = draft.faq;
      if (draft.countdowns) savedProfile.countdowns = draft.countdowns;
      if (data.calendarPro) savedProfile.calendarPro = data.calendarPro;

      setProfile(savedProfile);
      setDraftProfile(savedProfile);
      setApps(savedApps);
      if (Array.isArray(savedSettings.sectionOrder)) {
        setSectionOrder(
          resolveSectionOrder(savedSettings.sectionOrder, savedSettings.blockLayoutVersion)
        );
      }
      saveErrorRef.current = '';
      setSaveMessageTone('ok');
      setSaveMessage('保存しました');
      return true;
    } catch (err) {
      return fail({
        kind: 'save',
        message: err instanceof TypeError || err instanceof SyntaxError
          ? '通信に失敗しました。接続を確認してから、もう一度保存してください。'
          : err instanceof Error ? err.message : '保存に失敗しました',
      });
    } finally {
      savingLockRef.current = false;
      setIsSaving(false);
    }
  }, [design, designDirty, savedDesign, apps, calendarProEnabled, photos, photosDirty, profileDirty, uploading, photoBoardEnabled, profile, musicVideos, sectionOrder, uid]);

  useEffect(() => {
    if (isDirty && saveMessageTone === 'ok') {
      setSaveMessage(null);
    }
    if (!isDirty && saveMessageTone === 'error') {
      setSaveMessage(null);
    }
  }, [isDirty, saveMessageTone]);

  useEffect(() => {
    if (!saveMessage || saveMessageTone !== 'ok') return;
    const timer = window.setTimeout(() => setSaveMessage(null), 2000);
    return () => window.clearTimeout(timer);
  }, [saveMessage, saveMessageTone]);

  const showSaveBar = isEditable && (isDirty || isSaving || Boolean(saveMessage) || !!trial);

  const buildSectionMap = useCallback(
    (isEditable: boolean, preview?: DraftPreviewOptions): Record<string, JSX.Element | null> => ({
      YouTube: (
        <YouTubeEmbedBlock
          uid={uid}
          isEditable={isEditable}
          hasInitialProfile
          initialMode={draftProfile?.youtubeMode}
          initialChannelId={draftProfile?.youtubeChannelId}
          initialManualUrls={draftProfile?.manualYouTubeUrls}
          initialShowYouTube={draftProfile?.settings?.showYouTube}
          onDraftChange={isEditable ? onYouTubeDraftChange : undefined}
        />
      ),
      X: (
        <XEmbed
          uid={uid}
          isEditable={isEditable}
          hasInitialProfile
          initialUsername={draftProfile?.xUsername}
          initialShowX={draftProfile?.settings?.showX}
          onDraftChange={isEditable ? onXDraftChange : undefined}
        />
      ),
      Instagram: (
        <InstagramEmbed
          uid={uid}
          isEditable={isEditable}
          hasInitialProfile
          initialInstagramUrl={draftProfile?.instagramPostUrl}
          initialShowInstagram={draftProfile?.settings?.showInstagram}
          onDraftChange={isEditable ? onInstagramDraftChange : undefined}
        />
      ),
      TikTok: (
        <TikTokEmbed
          uid={uid}
          isEditable={isEditable}
          hasInitialProfile
          initialUrls={draftProfile?.tiktokUrls}
          initialShowTikTok={draftProfile?.settings?.showTikTok}
          onDraftChange={isEditable ? onTikTokDraftChange : undefined}
        />
      ),
      Facebook: (
        <FacebookEmbedBlock
          uid={uid}
          isEditable={isEditable}
          hasInitialProfile
          initialUrl={draftProfile?.facebookUrl}
          initialFacebookUsername={draftProfile?.facebookUsername}
          initialShowFacebook={draftProfile?.settings?.showFacebook}
          onDraftChange={isEditable ? onFacebookDraftChange : undefined}
        />
      ),
      Bio: (
        <BioBlock
          bio={(preview ? draftProfile.bio : profile.bio) ?? ''}
          isEditable={isEditable}
          isSaving={isSaving}
          onDraftChange={isEditable ? onBioDraftChange : undefined}
          onSave={isEditable ? saveDraftProfile : undefined}
          readSaveError={() => saveErrorRef.current}
        />
      ),
      BannerLinks: (
        <BannerLinksBlock
          uid={uid}
          isEditable={isEditable}
          {...(Array.isArray(draftProfile.bannerLinks)
            ? {
                initialBannerLinks: draftProfile.bannerLinks,
                initialShowBanners: draftProfile.settings?.showBanners,
              }
            : {})}
          onDraftChange={isEditable ? onBannerDraftChange : undefined}
        />
      ),
      AppProjects: (
        <AppProjectBlock
          uid={uid}
          initialApps={Array.isArray(draftProfile.apps) ? draftProfile.apps : apps}
          initialShowApps={draftProfile?.settings?.showApps}
          isEditable={isEditable}
          onDraftChange={isEditable ? onAppsDraftChange : undefined}
        />
      ),
      SNSButtons: (
        <UserPageClientWrapper
          uid={uid}
          profile={draftProfile}
          isEditable={isEditable}
          onCustomLinksChange={isEditable ? onCustomLinksDraftChange : undefined}
        />
      ),
      Calendar: <CalendarBlock isEditable={isEditable} uid={uid} />,
      CalendarPro: (preview?.calendarProVisible ?? calendarProVisible) ? (
        <CalendarProBlock
          events={draftProfile.calendarPro ?? EMPTY_CALENDAR_PRO_EVENTS}
          onChange={isEditable && calendarProEnabled ? onCalendarProDraftChange : undefined}
          isSaving={isSaving}
          initialNow={calendarProInitialNow}
          twitcasting={preview && !calendarProTwitcastingEnabled ? null : calendarProTwitcasting}
          twitcastingEnabled={calendarProTwitcastingEnabled}
          onTwitcastingChange={isEditable && calendarProEnabled ? setCalendarProTwitcasting : undefined}
          youtube={preview && !calendarProYouTubeEnabled ? null : calendarProYouTube}
          youtubeEnabled={calendarProYouTubeEnabled}
          onYouTubeChange={isEditable && calendarProEnabled ? setCalendarProYouTube : undefined}
          twitch={preview && !calendarProTwitchEnabled ? null : calendarProTwitch}
          twitchEnabled={calendarProTwitchEnabled}
          onTwitchChange={isEditable && calendarProEnabled ? setCalendarProTwitch : undefined}
        />
      ) : null,
      ProductGallery: (
        <ProductGalleryBlock
          isEditable={isEditable}
          initialItems={draftProfile.productGallery}
          initialSettings={draftProfile.productGallerySettings}
          onDraftChange={isEditable ? onProductGalleryDraftChange : undefined}
          onSettingsChange={isEditable ? onProductGallerySettingsChange : undefined}
        />
      ),
      BaseProducts: (
        <BaseProductsBlock
          uid={uid}
          isEditable={isEditable}
          initialUrls={draftProfile.baseProducts}
          initialSettings={draftProfile.baseProductsSettings}
          verifiedEmbeds={verifiedBaseProducts}
          verifiedShopUrl={verifiedBaseShopUrl}
          onDraftChange={isEditable ? onBaseProductsDraftChange : undefined}
          onSettingsChange={isEditable ? onBaseProductsSettingsChange : undefined}
        />
      ),
      StoresProducts: (
        <StoresProductsBlock
          isEditable={isEditable}
          initialProducts={draftProfile.storesProducts}
          initialSettings={draftProfile.storesProductsSettings}
          onDraftChange={isEditable ? onStoresProductsDraftChange : undefined}
          onSettingsChange={isEditable ? onStoresProductsSettingsChange : undefined}
        />
      ),
      ...Object.fromEntries(COUNTDOWN_IDS.map(id => [id, (preview?.photoBoardVisible ?? photoBoardVisible) ? (
        <CountdownBlock
          item={draftProfile.countdowns?.[id]}
          editable={isEditable && photoBoardEnabled}
          onChange={item => updateDraftProfile({ countdowns: { ...draftProfile.countdowns, [id]: item } })}
        />
      ) : null])),
      WORKS: (
        <WorksBlock value={draftProfile.works} editable={isEditable}
          onChange={works => updateDraftProfile({ works })} />
      ),
      FAQ: (preview?.photoBoardVisible ?? photoBoardVisible) ? (
        <FaqBlock value={draftProfile.faq} editable={isEditable && photoBoardEnabled}
          onChange={faq => updateDraftProfile({ faq })} />
      ) : null,
      MusicPro: (preview?.photoBoardVisible ?? photoBoardVisible) ? (
        <MusicProBlock value={draftProfile.musicPro} saved={profile.musicPro} videos={musicVideos} setVideos={setMusicVideos} editable={isEditable && photoBoardEnabled}
          showErrorRef={isEditable ? musicProErrorRef : undefined}
          saving={isSaving} onUploading={setMusicProUploading}
          onChange={musicPro => updateDraftProfile({ musicPro })} />
      ) : null,
      Music: (
        <MusicBlock value={draftProfile.music} editable={isEditable}
          saving={isSaving} onUploading={setMusicUploading}
          onChange={music => updateDraftProfile({ music })} />
      ),
      ServiceMenu: (preview?.photoBoardVisible ?? photoBoardVisible) ? (
        <ServiceMenuBlock value={draftProfile.serviceMenu} editable={isEditable && photoBoardEnabled}
          saving={isSaving} onUploading={setMenuUploading}
          onChange={serviceMenu => updateDraftProfile({ serviceMenu })} />
      ) : null,
      GalleryPro: (preview?.photoBoardVisible ?? photoBoardVisible) ? (
        <GalleryProBlock value={draftProfile.galleryPro} preview={!!preview} editable={isEditable && photoBoardEnabled}
          saving={isSaving} onUploading={setGalleryUploading}
          onChange={galleryPro => updateDraftProfile({ galleryPro })} />
      ) : null,
      PhotoBoard: (preview?.photoBoardVisible ?? photoBoardVisible) ? (
        <PhotoBoardBlock
          isEditable={isEditable && photoBoardEnabled}
          initialItems={draftProfile.photoBoard?.items}
          initialTheme={draftProfile.photoBoard?.theme}
          onDraftChange={isEditable && photoBoardEnabled ? onPhotoBoardDraftChange : undefined}
        />
      ) : null,
    }),
    [
      apps,
      onAppsDraftChange,
      onBannerDraftChange,
      onCustomLinksDraftChange,
      onBioDraftChange,
      onFacebookDraftChange,
      onInstagramDraftChange,
      onProductGalleryDraftChange,
      onProductGallerySettingsChange,
      onBaseProductsDraftChange,
      onBaseProductsSettingsChange,
      onStoresProductsDraftChange,
      onStoresProductsSettingsChange,
      updateDraftProfile,
      onPhotoBoardDraftChange,
      onCalendarProDraftChange,
      calendarProEnabled,
      calendarProVisible,
      calendarProInitialNow,
      calendarProTwitcasting,
      calendarProTwitcastingEnabled,
      calendarProYouTube,
      calendarProYouTubeEnabled,
      calendarProTwitch,
      calendarProTwitchEnabled,
      photoBoardEnabled,
      musicVideos,
      photoBoardVisible,
      verifiedBaseProducts,
      verifiedBaseShopUrl,
      onTikTokDraftChange,
      onXDraftChange,
      onYouTubeDraftChange,
      draftProfile,
      isSaving,
      profile.bio,
      profile.musicPro,
      saveDraftProfile,
      uid,
    ]
  );

  /** Phase1: 常にワンカラム縦積み（PC で隣接セクションを横並びにしない） */
  const layoutMode = blockLayoutMode(draftProfile.settings?.blockLayoutVersion);
  const canEditBlocks = isEditable && layoutMode !== 'unsupported';

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 12 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const clearDragVisual = useCallback(() => {
    layoutSnapshotRef.current = null;
    gapIndexRef.current = null;
    paletteGapRef.current = null;
    paletteInsertRef.current = null;
    insertGuideRef.current = null;
    setDraggingBlockId(null);
    setPaletteDrag(false);
    setInsertGuide(null);
  }, []);

  const publishInsertGuide = useCallback(() => {
    const next = insertGuideRef.current;
    setInsertGuide((prev) => {
      if (prev?.lineId === next?.lineId && prev?.edge === next?.edge) return prev;
      if (!prev && !next) return prev;
      return next;
    });
  }, []);

  const sectionCollisionDetection = useCallback<CollisionDetection>((args) => {
    const activeId = String(args.active.id);
    const previewHeight =
      args.collisionRect.height > BLOCK_DRAG_PREVIEW_HEIGHT + 8
        ? BLOCK_DRAG_PREVIEW_HEIGHT
        : args.collisionRect.height;
    const previewWidth =
      args.collisionRect.width > BLOCK_DRAG_PREVIEW_WIDTH + 8
        ? BLOCK_DRAG_PREVIEW_WIDTH
        : args.collisionRect.width;
    const y = args.pointerCoordinates?.y ?? args.collisionRect.top + previewHeight / 2;
    const x = args.pointerCoordinates?.x ?? args.collisionRect.left + previewWidth / 2;

    if (activeId.startsWith(PALETTE_DRAG_PREFIX)) {
      const rows = placedLayoutRows(args.droppableContainers, args.droppableRects);
      const column = args.droppableRects.get(PROFILE_INSERT_COLUMN_ID) ?? null;
      const measuredPanel = args.droppableRects.get(PROFILE_ADD_PANEL_ID) ?? null;
      // この幅ではパネルを transform で画面外へ出す。計測矩形は残るので挿入判定から外す
      const panel = window.matchMedia('(max-width: 640px)').matches ? null : measuredPanel;
      const picked = pickPaletteInsertion(rows, x, y, column, panel, paletteGapRef.current);
      paletteGapRef.current = picked?.gapIndex ?? null;
      paletteInsertRef.current = picked?.index ?? null;
      insertGuideRef.current = picked?.guide ?? null;
      return [{ id: picked ? PROFILE_INSERT_COLUMN_ID : activeId }];
    }

    const activeRect = args.droppableRects.get(args.active.id);
    let snapshot = layoutSnapshotRef.current;
    if (!snapshot || snapshot.anchorId !== activeId) {
      const rows = placedLayoutRows(args.droppableContainers, args.droppableRects);
      if (activeRect && rows.length > 0) {
        snapshot = { anchorId: activeId, anchorTop: activeRect.top, rows };
        layoutSnapshotRef.current = snapshot;
      }
    }

    const scrollDelta = snapshot && activeRect ? activeRect.top - snapshot.anchorTop : 0;
    const rows =
      snapshot?.rows.map((row) => ({
        ...row,
        top: row.top + scrollDelta,
        bottom: row.bottom + scrollDelta,
      })) ?? [];
    const picked = pickBlockInsertion(rows, activeId, y, gapIndexRef.current);
    gapIndexRef.current = picked.gapIndex;
    insertGuideRef.current = picked.guide;
    paletteInsertRef.current = null;
    return [{ id: picked.overId }];
  }, []);

  const handleSectionDragStart = useCallback((event: DragStartEvent) => {
    const activeId = String(event.active.id);
    const paletteBlock = blockIdFromPaletteDrag(activeId);
    layoutSnapshotRef.current = null;
    gapIndexRef.current = null;
    paletteGapRef.current = null;
    paletteInsertRef.current = null;
    insertGuideRef.current = null;
    setInsertGuide(null);
    setPaletteDrag(paletteBlock != null);
    setDraggingBlockId(paletteBlock ?? activeId);
  }, []);

  const handleSectionDragCancel = useCallback(() => {
    clearDragVisual();
  }, [clearDragVisual]);

  const handleSectionDragEnd = useCallback(
    (event: DragEndEvent) => {
      const activeId = String(event.active.id);
      const paletteBlock = blockIdFromPaletteDrag(activeId);
      if (paletteBlock) {
        const index = paletteInsertRef.current;
        clearDragVisual();
        if (index == null) return;
        const added = applyBlockEdit({ op: 'add', block: paletteBlock, index });
        if (added) setAddPanelCloseTick((current) => current + 1);
        return;
      }

      clearDragVisual();
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const oldIndex = visibleOrder.indexOf(String(active.id));
      const newIndex = visibleOrder.indexOf(String(over.id));
      if (oldIndex < 0 || newIndex < 0) return;
      onSectionOrderDraftChange(arrayMove(visibleOrder, oldIndex, newIndex));
    },
    [applyBlockEdit, clearDragVisual, onSectionOrderDraftChange, visibleOrder]
  );

  const sectionMap = useMemo(() => buildSectionMap(isEditable), [buildSectionMap, isEditable]);
  const visibleSectionIds = visibleOrder.filter((key) => Boolean(sectionMap[key]));
  const remaining = availableBlocks(visibleOrder);
  const nextCountdown = remaining.find(isCountdown);
  const unplacedBlocks = remaining.filter(id => !isCountdown(id) || id === nextCountdown);
  const lockedBlocks = unplacedBlocks.filter((block) =>
    (isProBlock(block) && !photoBoardEnabled) || (block === 'CalendarPro' && !calendarProEnabled)
  );

  function renderSections(sections: ReturnType<typeof buildSectionMap>, editable: boolean, preview: boolean) {
    return visibleOrder.map((key) => {
      const node = sections[key];
      if (!node) return null;
      if (key === 'Bio' && !editable && !(draftProfile.bio ?? '').trim()) return null;
      const label = isKnownBlockType(key) ? BLOCK_LABELS[key] : key;
      return (
        <div className="user-page-section" key={`${key}-${formEpoch}`} inert={preview && key !== 'GalleryPro' && key !== 'Music' && key !== 'MusicPro' && key !== 'YouTube'}>
          {editable && canEditBlocks ? (
            <SortableProfileBlock
              id={key}
              label={label}
              justAdded={justAddedBlockId === key}
              insertEdge={insertGuide?.lineId === key ? insertGuide.edge : null}
              onDetach={() => applyBlockEdit({ op: 'remove', block: key })}
            >
              {node}
            </SortableProfileBlock>
          ) : (
            node
          )}
        </div>
      );
    });
  }

  function renderProfile(preview?: DraftPreviewOptions) {
    const editable = isEditable && !preview;
    const display = preview ? draftProfile : profile;
    const tools = editable && (
      <>
        <button type="button" aria-label="デザイン設定" title="デザイン設定" aria-haspopup="dialog"
          className={trial ? 'profile-toolbar__trial' : undefined}
          disabled={isSaving} onClick={() => designDialog.current?.show()}>
          <i className={designStyles.palette} aria-hidden="true" />
          {trial && <span>試着中</span>}
        </button>
        <button type="button" aria-label="プレビュー" title="プレビュー" aria-haspopup="dialog"
          disabled={isSaving || uploading} onClick={() => setPreviewOpen(true)}>
          <PreviewIcon />
        </button>
      </>
    );
    const staticPreview = (content: React.ReactNode) =>
      preview ? <div inert style={{ display: 'contents' }}>{content}</div> : content;
    const renderedSections = renderSections(preview ? buildSectionMap(false, preview) : sectionMap, editable, !!preview);
    return (
      <>
        {staticPreview(<ProfileHeader
          key={formEpoch}
          name={display.name ?? ''}
          title={display.title ?? ''}
          isEditable={editable}
          isSaving={isSaving}
          onChange={onHeaderDraftChange}
          onSave={saveDraftProfile}
          readSaveError={() => saveErrorRef.current}
        />)}

        <main>
          {staticPreview(<>
            <div className="profile-action-row">
              <OshiButton uid={uid} readOnly={isOwner} />
              {editable ? (
                <ContactButtonBlock
                  key={`contact-${formEpoch}`}
                  uid={uid}
                  isEditable
                  initialEmail={display.emailForContact ?? undefined}
                  savedEmail={display.emailForContact ?? ''}
                  onDraftChange={onContactDraftChange}
                />
              ) : typeof display.emailForContact === 'string' && display.emailForContact.trim() ? (
                <WorkRequestButton email={display.emailForContact} />
              ) : null}
            </div>
            <XShareButton uid={uid} name={display.name} />

            <UserProfileSection
              key={`profile-${formEpoch}`}
              uid={uid}
              isEditable={editable}
              showFixedCalendar={showsFixedCalendar(draftProfile.settings?.calendarLayout, visibleOrder)}
            />
          </>)}

          {!preview && (
            <UserPageClient
              key={`effects-${formEpoch}`}
              uid={uid}
              profile={profile}
              isEditable={editable}
            />
          )}

          {editable && canEditBlocks ? (
            <DndContext
              id="profile-block-placement"
              sensors={sensors}
              collisionDetection={sectionCollisionDetection}
              modifiers={[restrictPlacedBlockAxis]}
              onDragStart={handleSectionDragStart}
              onDragMove={publishInsertGuide}
              onDragCancel={handleSectionDragCancel}
              onDragEnd={handleSectionDragEnd}
            >
              <ProfileInsertColumn
                empty={visibleSectionIds.length === 0}
                highlighted={insertGuide?.lineId === '__empty__'}
              >
                <SortableContext items={visibleSectionIds} strategy={sectionSortingStrategy}>
                  {renderedSections}
                </SortableContext>
              </ProfileInsertColumn>
              <DragOverlay
                adjustScale={false}
                dropAnimation={null}
                modifiers={[restrictPlacedBlockAxis, anchorDragPreviewToPointer]}
                zIndex={paletteDrag ? 1080 : 900}
                style={BLOCK_DRAG_PREVIEW_STYLE}
              >
                {draggingBlockId ? <BlockDragPreview id={draggingBlockId} /> : null}
              </DragOverlay>
              <BlockAddControl
                freeBlockCount={freeBlockCount}
                available={unplacedBlocks.filter((block) => !lockedBlocks.includes(block))}
                locked={lockedBlocks}
                closeTick={addPanelCloseTick}
                dragActive={paletteDrag}
                onAdd={(block) => applyBlockEdit({ op: 'add', block })}
              >
                {tools}
              </BlockAddControl>
            </DndContext>
          ) : (
            <>
              {renderedSections}
              {editable && <div className="profile-toolbar" role="group" aria-label="プロフィール編集">{tools}</div>}
            </>
          )}

          <div className="user-page-section" inert={!!preview}>
            <QRCodeBlock uid={uid} initialName={display.name} />
          </div>
        </main>
      </>
    );
  }

  return (
    <div
      style={wall}
      data-design={decoratedThemes.includes(activeDesign.theme) ? activeDesign.theme : undefined}
      data-custom-background={activeDesign.background !== 'theme' || undefined}
      className={[
        wall && designStyles.wall,
        isEditable && 'profile-edit-with-save-bar',
        showSaveBar && 'profile-save-bar-open',
      ].filter(Boolean).join(' ') || undefined}
    >
      {isEditable && (
        <div inert={isSaving}>
          <PhotoSliderBlock
            key={formEpoch}
            uid={uid}
            photos={photos}
            setPhotos={setPhotos}
            isDirty={photosDirty}
            isSaving={isSaving}
            isAdding={addingPhotos}
            setIsAdding={setAddingPhotos}
            onSave={() => void saveDraftProfile(undefined, true)}
            showPhotoCarousel={false}
            showProfileActivityTabs
          />
          <ProfileDesignEditor
            key={`profile-design-${formEpoch}`}
            value={trial ?? design}
            trial={!!trial}
            change={next => {
              if (!photoBoardEnabled && needsPro(next)) setTrial(next);
              else {
                setTrial(null);
                setDesign(next);
              }
            }}
            cancel={() => { setTrial(null); setDesign(savedDesign); }}
            release={() => setTrial(null)}
            dialogRef={designDialog}
            onTrialSave={showTrialDialog}
          />
        </div>
      )}
      {/* 入力途中のフォームを保持し、プレビューでは同じ描画処理に下書きを渡す。 */}
      {renderProfile()}

      {trial && <TrialDialog dialogRef={trialDialog} release={() => setTrial(null)} />}
      {previewOpen && draftPreview && (
        <DraftProfilePreview
          uid={uid}
          options={{ ...draftPreview, photos }}
          trial={!!trial}
          canSave={isDirty || !!trial}
          saving={isSaving}
          error={saveMessageTone === 'error' ? saveMessage : null}
          onReturn={() => setPreviewOpen(false)}
          onSave={async () => {
            if (trial) return showTrialDialog();
            if (await saveDraftProfile()) setPreviewOpen(false);
          }}
        >
          {trial && <p className={designStyles.notice}>{trialMessage}</p>}
          {renderProfile(draftPreview)}
        </DraftProfilePreview>
      )}

      {isEditable ? (
        <UnsavedChangesLeaveGuard
          isDirty={isDirty}
          isSaving={isSaving || addingPhotos}
          saveDraftProfile={saveDraftProfile}
        />
      ) : null}

      {showSaveBar && !previewOpen ? (
        <div className="profile-save-bar" role="status">
          {trial && <>
            <p className="profile-save-bar__label">PROデザイン試着中</p>
            <button type="button" style={buttonPrimary} onClick={showTrialDialog} disabled={isSaving}>デザインを保存</button>
            <button type="button" className="block-placement-btn" onClick={() => setTrial(null)}>試着を解除</button>
          </>}
          {isDirty || isSaving ? (
            <>
              <p className="profile-save-bar__label">
                未保存の変更があります
              </p>
              <button
                type="button"
                onClick={() => void saveDraftProfile()}
                disabled={isSaving || uploading}
                style={{
                  ...buttonPrimary,
                  ...(isSaving ? { opacity: 0.65, cursor: 'wait' } : {}),
                }}
              >
                {uploading ? '画像を追加中...' : isSaving ? '保存中...' : trial ? '試着以外を保存' : '変更を保存'}
              </button>
              <button
                type="button"
                className="block-placement-btn"
                onClick={discardDraft}
                disabled={isSaving || uploading}
              >
                変更を破棄
              </button>
            </>
          ) : null}
          {saveMessage ? (
            <p
              className="profile-save-bar__status"
              style={{ color: saveMessageTone === 'ok' ? '#15803d' : '#b91c1c' }}
            >
              {saveMessage}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

