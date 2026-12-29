import { ImageHostConfig } from '../types';

const DB_NAME = 'inkpaper_assets_v1';
const STORE_NAME = 'images';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function fileToDataUrl(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export async function saveImageLocally(file: File | Blob, customName?: string): Promise<string> {
  const id = `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const dataUrl = await fileToDataUrl(file);
  const name = customName || (file instanceof File ? file.name : `image_${Date.now()}.png`);

  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({
        id,
        name,
        mimeType: file.type || 'image/png',
        dataUrl,
        createdAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return `inkimg://${id}`;
  } catch {
    // Fallback to direct data URL if IndexedDB is unavailable
    return dataUrl;
  }
}

const memoryCache = new Map<string, string>();

export async function resolveImageSrc(src: string): Promise<string> {
  if (!src) return src;
  if (!src.startsWith('inkimg://')) return src;

  const id = src.replace('inkimg://', '');
  const cached = memoryCache.get(id);
  if (cached) return cached;

  try {
    const db = await openDB();
    const record = await new Promise<{ id: string; dataUrl: string } | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (record?.dataUrl) {
      memoryCache.set(id, record.dataUrl);
      return record.dataUrl;
    }
  } catch {
    // ignore read error
  }
  return '';
}

function getNestedValue(obj: unknown, path: string): string | undefined {
  if (!obj || typeof obj !== 'object') return undefined;
  const parts = path.split('.').map((p) => p.trim()).filter(Boolean);
  let curr: unknown = obj;
  for (const part of parts) {
    if (curr && typeof curr === 'object' && part in curr) {
      curr = (curr as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return typeof curr === 'string' ? curr : undefined;
}

export async function uploadToImageHost(file: File, config: ImageHostConfig): Promise<string> {
  if (!config.endpointUrl.trim()) {
    throw new Error('未配置图床上传地址');
  }

  const formData = new FormData();
  formData.append(config.fieldName || 'file', file);

  const headers: Record<string, string> = {};
  if (config.authHeader.trim()) {
    headers['Authorization'] = config.authHeader.trim();
  }

  const response = await fetch(config.endpointUrl.trim(), {
    method: config.method || 'POST',
    headers,
    body: formData,
  });

  if (!response.ok) {
    throw new Error(`图床上传失败 (${response.status})`);
  }

  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const json = await response.json();
    const url = getNestedValue(json, config.responseUrlPath || 'url');
    if (!url) {
      throw new Error(`响应中未找到图片地址字段: ${config.responseUrlPath}`);
    }
    return url;
  }

  const text = (await response.text()).trim();
  if (text.startsWith('http://') || text.startsWith('https://')) {
    return text;
  }
  throw new Error('图床返回格式无法解析');
}

export async function inlineAllImagesInHtml(html: string): Promise<string> {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const images = Array.from(doc.querySelectorAll('img'));

  await Promise.all(
    images.map(async (img) => {
      const original = img.getAttribute('data-original-src') || img.getAttribute('src') || '';
      if (original.startsWith('inkimg://')) {
        const resolved = await resolveImageSrc(original);
        if (resolved) img.setAttribute('src', resolved);
      } else if (original.startsWith('/')) {
        try {
          const resp = await fetch(original);
          if (resp.ok) {
            const blob = await resp.blob();
            const dataUrl = await fileToDataUrl(blob);
            img.setAttribute('src', dataUrl);
          }
        } catch {
          // keep original path
        }
      }
      img.removeAttribute('data-original-src');
    })
  );

  return doc.body.innerHTML;
}
