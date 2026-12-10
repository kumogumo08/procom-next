/**
 * Customer Portal。価格変更は開けない。リダイレクト先はサーバーが決める。
 * 本番は設定済みの Configuration だけ使う。実行時の作成は Emulator だけ。
 */
import { allowsAppOrigin, type ProBillingPlace } from '@/lib/proCheckout';

/** 本番で設定 ID が無いときは作らず拒否する。 */
export function portalConfigurationPlan(
  place: ProBillingPlace,
  configurationId: string | null,
): 'use' | 'create' | 'refuse' {
  if (place === 'production') return configurationId ? 'use' : 'refuse';
  if (place === 'emulator' || place === 'development') return configurationId ? 'use' : 'create';
  return 'refuse';
}

export function portalBodyAllowed(body: unknown): boolean {
  if (body == null) return true;
  if (typeof body !== 'object' || Array.isArray(body)) return false;
  return Object.keys(body as object).length === 0;
}

export function portalReturnUrl(origin: string | null, dev: boolean): string | null {
  if (!allowsAppOrigin(origin, dev)) return null;
  return `${origin}/account`;
}

/** 支払い方法の変更と、期間末の解約だけ。プラン変更と一時停止は不可。 */
export function portalFeatureParams(): {
  payment_method_update: { enabled: true };
  invoice_history: { enabled: true };
  subscription_cancel: { enabled: true; mode: 'at_period_end'; proration_behavior: 'none' };
  subscription_update: { enabled: false };
  subscription_pause: { enabled: false };
} {
  return {
    payment_method_update: { enabled: true },
    invoice_history: { enabled: true },
    subscription_cancel: { enabled: true, mode: 'at_period_end', proration_behavior: 'none' },
    subscription_update: { enabled: false },
    subscription_pause: { enabled: false },
  };
}

export function portalConfigurationUsable(features: unknown): boolean {
  if (!features || typeof features !== 'object' || Array.isArray(features)) return false;
  const record = features as {
    payment_method_update?: { enabled?: unknown };
    subscription_cancel?: { enabled?: unknown; mode?: unknown };
    subscription_update?: { enabled?: unknown };
  };
  if (record.payment_method_update?.enabled !== true) return false;
  if (record.subscription_cancel?.enabled !== true) return false;
  if (record.subscription_cancel.mode !== 'at_period_end') return false;
  if (record.subscription_update?.enabled !== false) return false;
  return true;
}
