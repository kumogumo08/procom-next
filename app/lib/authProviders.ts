// 解除の対象と、解除後に実際に使えることを確認するログイン方法を分ける。
export const providerNames = { 'google.com': 'Google', 'apple.com': 'Apple' } as const;
export type SocialProvider = keyof typeof providerNames;
const removableProviders = new Set(Object.keys(providerNames));
const reauthMethods = new Set(['password', ...removableProviders]);

export function canUnlinkProvider(
  providers: readonly string[],
  target: string,
  reauthenticatedWith: string,
): boolean {
  return removableProviders.has(target)
    && providers.includes(target)
    && target !== reauthenticatedWith
    && reauthMethods.has(reauthenticatedWith)
    && providers.includes(reauthenticatedWith);
}
