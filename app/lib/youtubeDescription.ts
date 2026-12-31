export const MAX_YOUTUBE_DESCRIPTION = 150;
export const MAX_YOUTUBE_DESCRIPTION_LINES = 3;
export const YOUTUBE_DESCRIPTION_HINT =
  `最大${MAX_YOUTUBE_DESCRIPTION}文字・${MAX_YOUTUBE_DESCRIPTION_LINES}行まで`;

export function parseYouTubeDescription(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\r\n?|\u2028|\u2029/g, '\n');
  if (Array.from(text).length > MAX_YOUTUBE_DESCRIPTION ||
      text.split('\n').length > MAX_YOUTUBE_DESCRIPTION_LINES) return null;
  return text;
}
