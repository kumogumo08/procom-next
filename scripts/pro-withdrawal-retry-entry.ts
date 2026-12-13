/**
 * Auth 削除失敗後の再実行をローカル Emulator で確認する。
 * 実行: npx tsx scripts/pro-withdrawal-retry-entry.ts
 */
import { applyIsolatedEnv } from './onboarding-emulator/isolate';
import './onboarding-emulator/register-server-only.mjs';

applyIsolatedEnv();
await import('./pro-withdrawal-retry-body');
