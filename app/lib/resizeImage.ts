export function resizeImage(file: File, maxWidth = 800, fitSquare = false): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const reader = new FileReader();

    reader.onerror = img.onerror = () => reject(new Error('画像を読み込めませんでした。'));
    reader.onload = (e) => {
      img.src = e.target?.result as string;
    };

    img.onload = () => {
      const scale = fitSquare ? Math.min(1, maxWidth / Math.max(img.width, img.height)) : maxWidth / img.width;
      const canvas = document.createElement('canvas');
      canvas.width = fitSquare ? Math.max(1, Math.floor(img.width * scale)) : maxWidth;
      canvas.height = fitSquare ? Math.max(1, Math.floor(img.height * scale)) : img.height * scale;

      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('画像を変換できませんでした。'));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('画像を変換できませんでした。'));
      }, 'image/jpeg', 0.8);
    };

    reader.readAsDataURL(file);
  });
}
