// 解除の対象と、解除後に実際に使えることを確認するログイン方法を分ける。
const removableProviders = new Set(['google.com']);
const reauthMethods = new Set(['password']);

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
