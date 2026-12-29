import 'server-only';
import { NextResponse } from 'next/server';
import sharp from 'sharp';

export const PROFILE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const PROFILE_IMAGE_MAX_COUNT = 5;
// Next middleware clones at most 10 MiB. Stay below that limit for streamed requests.
export const PROFILE_IMAGE_BODY_BYTES = 8 * 1024 * 1024;
export const IMAGE_MAX_PIXELS = 16_777_216;
export const IMAGE_COUNT_ERROR = 'プロフィール画像は5件までです';
export const MULTIPART_OVERHEAD = 64 * 1024;
const IMAGE_REQUEST_BODY_BUDGET = 32 * 1024 * 1024;
let reservedBodyBytes = 0;
export const base64BodyLimit = (bytes: number) => 4 * Math.ceil(bytes / 3) + 1024 * 1024;

export class ImageUploadError extends Error {
  constructor(readonly status: number, message: string, readonly retryAfter?: number) {
    super(message);
  }
}

export function imageUploadResponse(error: unknown, field?: string) {
  if (!(error instanceof ImageUploadError)) return null;
  return NextResponse.json({ error: error.message, ...(field ? { field } : {}) }, {
    status: error.status,
    headers: { 'Cache-Control': 'private, no-store', ...(error.retryAfter ? { 'Retry-After': String(error.retryAfter) } : {}) },
  });
}

function boundedBody(req: Request, maxBytes: number): Response {
  const tooLarge = () => new ImageUploadError(413, 'リクエストの容量が上限を超えています');
  if (Number(req.headers.get('content-length')) > maxBytes) throw tooLarge();
  let size = 0;
  const stream = req.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > maxBytes) throw tooLarge();
      controller.enqueue(chunk);
    },
  }));
  return new Response(stream, { headers: { 'Content-Type': req.headers.get('content-type') ?? '' } });
}

export function limitImageRequest<Args extends unknown[]>(
  maxBytes: number,
  handle: (...args: Args) => Promise<Response>,
) {
  return async (...args: Args): Promise<Response> => {
    if (reservedBodyBytes + maxBytes > IMAGE_REQUEST_BODY_BUDGET) {
      return imageUploadResponse(new ImageUploadError(503, '画像処理が混み合っています', 1))!;
    }
    reservedBodyBytes += maxBytes;
    try {
      return await handle(...args);
    } finally {
      reservedBodyBytes -= maxBytes;
    }
  };
}

export async function readImageJson(req: Request, maxBytes: number) {
  try {
    return await boundedBody(req, maxBytes).json();
  } catch (error) {
    if (error instanceof ImageUploadError) throw error;
    throw new ImageUploadError(400, '入力内容が不正です');
  }
}

export async function readImageFile(req: Request, maxBytes: number): Promise<File> {
  let form;
  try {
    form = await boundedBody(req, maxBytes + MULTIPART_OVERHEAD).formData();
  } catch (error) {
    if (error instanceof ImageUploadError) throw error;
    throw new ImageUploadError(400, 'ファイルを読み込めませんでした');
  }
  const files = Array.from(form.values()).filter((value) => typeof value !== 'string');
  const file = form.get('file');
  if (!file || typeof file === 'string' || files.length !== 1 || form.getAll('file').length !== 1 || file.size === 0) {
    throw new ImageUploadError(400, '画像ファイルを1件指定してください');
  }
  if (file.size > maxBytes) throw new ImageUploadError(413, '画像の容量が上限を超えています');
  return file;
}

export function readBase64Image(value: unknown, maxBytes: number) {
  if (typeof value !== 'string') throw new ImageUploadError(400, '画像データが不正です');
  if (value.length > base64BodyLimit(maxBytes)) throw new ImageUploadError(413, '画像の容量が上限を超えています');
  if (!value.startsWith('data:image/')) throw new ImageUploadError(400, '画像データが不正です');
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/\r\n]+={0,2})$/.exec(value);
  if (!match) throw new ImageUploadError(415, '画像はJPEG、PNG、WebPにしてください');
  const encoded = match[2].replace(/[\r\n]/g, '');
  const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0;
  if (encoded.length % 4 === 1 || (padding && encoded.length % 4 !== 0)) {
    throw new ImageUploadError(400, '画像データが不正です');
  }
  if (Math.floor(encoded.length * 3 / 4) - padding > maxBytes) {
    throw new ImageUploadError(413, '画像の容量が上限を超えています');
  }
  return { bytes: Buffer.from(encoded, 'base64'), contentType: match[1] === 'image/jpg' ? 'image/jpeg' : match[1] };
}

let activeDecodes = 0;
export async function withImageDecode<T>(work: () => Promise<T>): Promise<T> {
  if (activeDecodes >= 2) throw new ImageUploadError(503, '画像処理が混み合っています', 1);
  activeDecodes++;
  try { return await work(); } finally { activeDecodes--; }
}

export function rejectAnimatedPng(bytes: Buffer, contentType: string) {
  if (contentType !== 'image/png') return;
  // APNG's animation control chunk precedes the first IDAT. libpng can report only the default image.
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const type = bytes.toString('latin1', offset + 4, offset + 8);
    if (type === 'IDAT' || type === 'IEND') return;
    if (type === 'acTL') throw new ImageUploadError(415, 'アニメーション画像は保存できません');
    offset += 12 + bytes.readUInt32BE(offset);
  }
}

export async function validateImage(bytes: Buffer, contentType: string, maxSide = Infinity) {
  const formats = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' } as const;
  const ext = formats[contentType as keyof typeof formats];
  if (!ext || !Object.hasOwn(formats, contentType)) throw new ImageUploadError(415, '画像はJPEG、PNG、WebPにしてください');
  const matchesSignature = {
    jpeg: bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
    png: bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    webp: bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP',
  }[ext];
  if (!matchesSignature) throw new ImageUploadError(400, '画像の形式を確認できませんでした');
  rejectAnimatedPng(bytes, contentType);
  return withImageDecode(async () => {
    const input = sharp(bytes, { limitInputPixels: IMAGE_MAX_PIXELS, failOn: 'warning', sequentialRead: true });
    try {
      const meta = await input.metadata();
      if (meta.format !== ext || (meta.pages ?? 1) !== 1) {
        throw new ImageUploadError(415, '申告と異なる形式やアニメーション画像は保存できません');
      }
      if (!meta.width || !meta.height || Math.max(meta.width, meta.height) > maxSide || meta.width * meta.height > IMAGE_MAX_PIXELS) {
        throw new ImageUploadError(413, '画像の画素数が上限を超えています');
      }
      await input.stats();
    } catch (error) {
      if (error instanceof ImageUploadError) throw error;
      if (error instanceof Error && /pixel limit/i.test(error.message)) {
        throw new ImageUploadError(413, '画像の画素数が上限を超えています');
      }
      throw new ImageUploadError(400, '画像をデコードできませんでした');
    }
    return { ext, contentType };
  });
}

export async function discardUpload(file: { delete(options: { ignoreNotFound: boolean }): Promise<unknown> }) {
  await file.delete({ ignoreNotFound: true }).catch(() => console.error('image upload cleanup failed'));
}
