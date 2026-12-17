import { CompressedPhoto } from '@/types/autored';

export async function compressWorkshopImage(
  file: File,
  caption: string,
  maxDimension = 1280,
  quality = 0.76
): Promise<CompressedPhoto> {
  const originalKb = Math.max(1, Math.round(file.size / 1024));

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('No se pudo decodificar la imagen.'));
    el.src = dataUrl;
  });

  let { width, height } = img;
  if (width > maxDimension || height > maxDimension) {
    if (width >= height) {
      height = Math.round((height * maxDimension) / width);
      width = maxDimension;
    } else {
      width = Math.round((width * maxDimension) / height);
      height = maxDimension;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      id: `ph-${Date.now()}`,
      url: dataUrl,
      caption: caption || file.name,
      originalKb,
      compressedKb: originalKb,
      createdAt: new Date().toISOString(),
    };
  }

  ctx.drawImage(img, 0, 0, width, height);
  const compressedUrl = canvas.toDataURL('image/jpeg', quality);
  const compressedKb = Math.max(1, Math.round((compressedUrl.length * 0.75) / 1024));

  return {
    id: `ph-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    url: compressedUrl,
    caption: caption || 'Evidencia fotográfica',
    originalKb,
    compressedKb,
    createdAt: new Date().toISOString(),
  };
}