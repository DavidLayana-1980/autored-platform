import { CompressedPhoto } from '@/types/autored';

export interface ImageUploadOptions {
  /** Token UUID del Guest Link para permitir subida desde /sub/[token] sin login */
  guestToken?: string;
  /** Permite desactivar la subida al servidor en pruebas estrictamente offline */
  skipUpload?: boolean;
}

function createPhotoId(): string {
  return `ph-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

async function uploadBlobToStorage(
  blob: Blob,
  fileName: string,
  options?: ImageUploadOptions
): Promise<{ url: string; sizeKb: number } | null> {
  if (options?.skipUpload) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

  try {
    const formData = new FormData();
    formData.append('file', blob, fileName);
    if (options?.guestToken) {
      formData.append('guestToken', options.guestToken);
    }

    const res = await fetch('/api/uploads', {
      method: 'POST',
      body: formData,
    });

    if (!res.ok) return null;

    const data = (await res.json()) as { url?: string; sizeKb?: number };
    if (!data.url) return null;

    return {
      url: data.url,
      sizeKb:
        typeof data.sizeKb === 'number' && data.sizeKb > 0
          ? data.sizeKb
          : Math.max(1, Math.round(blob.size / 1024)),
    };
  } catch {
    return null;
  }
}

export async function compressWorkshopImage(
  file: File,
  caption: string,
  maxDimension = 1280,
  quality = 0.76,
  options?: ImageUploadOptions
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
    const uploadedDirect = await uploadBlobToStorage(file, file.name || 'evidencia.jpg', options);
    return {
      id: createPhotoId(),
      url: uploadedDirect?.url ?? dataUrl,
      caption: caption || file.name,
      originalKb,
      compressedKb: uploadedDirect?.sizeKb ?? originalKb,
      createdAt: new Date().toISOString(),
    };
  }

  ctx.drawImage(img, 0, 0, width, height);

  const jpegBlob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((result) => resolve(result), 'image/jpeg', quality);
  });

  if (jpegBlob) {
    const uploaded = await uploadBlobToStorage(jpegBlob, 'evidencia.jpg', options);
    if (uploaded) {
      return {
        id: createPhotoId(),
        url: uploaded.url,
        caption: caption || 'Evidencia fotográfica',
        originalKb,
        compressedKb: uploaded.sizeKb,
        createdAt: new Date().toISOString(),
      };
    }
  }

  // Respaldo automático solo si no hay señal / conexión al servidor
  const compressedUrl = canvas.toDataURL('image/jpeg', quality);
  const compressedKb = Math.max(1, Math.round((compressedUrl.length * 0.75) / 1024));

  return {
    id: createPhotoId(),
    url: compressedUrl,
    caption: caption || 'Evidencia fotográfica',
    originalKb,
    compressedKb,
    createdAt: new Date().toISOString(),
  };
}