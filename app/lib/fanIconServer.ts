import 'server-only';

import sharp from 'sharp';
import { IMAGE_MAX_PIXELS, ImageUploadError, rejectAnimatedPng, withImageDecode } from '@/lib/imageUpload';

import { FAN_ICON_SIZE } from '@/lib/fanIcon';

/** 正方形に切り出して WebP にする。入力の形式は呼び出し側で確認する。 */
export async function encodeFanIcon(bytes: Buffer, contentType: string): Promise<Buffer> {
  rejectAnimatedPng(bytes, contentType);
  const output = await withImageDecode(async () => {
    const input = sharp(bytes, { failOn: 'warning', limitInputPixels: IMAGE_MAX_PIXELS, sequentialRead: true });
    try {
      const meta = await input.metadata();
      if (`image/${meta.format}` !== contentType || (meta.pages ?? 1) !== 1) {
        throw new ImageUploadError(415, '宣言と異なる形式やアニメーション画像は保存できません');
      }
      return await input.rotate().resize(FAN_ICON_SIZE, FAN_ICON_SIZE, { fit: 'cover' }).webp({ quality: 80 }).toBuffer();
    } catch (error) {
      if (error instanceof ImageUploadError) throw error;
      if (error instanceof Error && /pixel limit/i.test(error.message)) {
        throw new ImageUploadError(413, '画像の画素数が上限を超えています');
      }
      throw new ImageUploadError(400, '画像の形式を確認できませんでした');
    }
  });
  if (output.length <= 0 || output.length > 512 * 1024) {
    throw new Error('encoded fan icon out of range');
  }
  return output;
}
