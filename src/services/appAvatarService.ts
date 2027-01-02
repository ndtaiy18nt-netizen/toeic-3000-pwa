import { useEffect, useState } from 'react';
import { APP_AVATAR_CHANGED_EVENT, loadCustomAppAvatar } from '../db/database';
import type { AppSettings } from '../types/vocab';

export interface AvatarPresetMeta {
  id: string;
  labelVi: string;
  bg: string;
  layer: string;
  accent: string;
}

export const AVATAR_PRESETS: AvatarPresetMeta[] = [
  {
    id: 'emerald',
    labelVi: 'Xanh ngọc',
    bg: '#047857',
    layer: '#10B981',
    accent: '#34D399',
  },
  {
    id: 'amber',
    labelVi: 'Hổ phách',
    bg: '#B45309',
    layer: '#D97706',
    accent: '#F59E0B',
  },
  {
    id: 'slate-gold',
    labelVi: 'Đen vàng',
    bg: '#0F172A',
    layer: '#1E293B',
    accent: '#F59E0B',
  },
  {
    id: 'crimson',
    labelVi: 'Đỏ đô',
    bg: '#9F1239',
    layer: '#BE123C',
    accent: '#FB7185',
  },
];

export function buildAvatarPresetSvg(preset: AvatarPresetMeta): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" fill="none">
  <rect width="128" height="128" rx="28" fill="${preset.bg}"/>
  <rect x="26" y="22" width="76" height="84" rx="14" fill="${preset.layer}" transform="rotate(-6 64 64)"/>
  <rect x="24" y="24" width="80" height="80" rx="14" fill="#FFFFFF"/>
  <rect x="34" y="34" width="28" height="8" rx="4" fill="${preset.accent}"/>
  <text x="64" y="79" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="38" font-weight="800" fill="${preset.bg}" letter-spacing="-1.5">T3</text>
  <rect x="34" y="90" width="60" height="5" rx="2.5" fill="#CBD5E1"/>
</svg>`;
}

export function getAvatarPresetDataUrl(preset: AvatarPresetMeta): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(buildAvatarPresetSvg(preset))}`;
}

export function svgToPngDataUrl(svgString: string, size = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Trình duyệt không hỗ trợ xử lý ảnh.'));
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, size, size);
        resolve(canvas.toDataURL('image/png'));
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Không thể tạo ảnh đại diện mẫu.'));
    };
    img.src = url;
  });
}

export function cropSquareAvatarToPng(file: File, size = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không đọc được file ảnh.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Định dạng ảnh không hợp lệ.'));
      img.onload = () => {
        const side = Math.min(img.width, img.height);
        const sx = Math.floor((img.width - side) / 2);
        const sy = Math.floor((img.height - side) / 2);
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Trình duyệt không hỗ trợ xử lý ảnh.'));
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

let activeManifestBlobUrl: string | null = null;

export function applyAppAvatarToDocument(dataUrl: string | null): void {
  if (typeof document === 'undefined') return;

  // Update favicon
  let iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!iconLink) {
    iconLink = document.createElement('link');
    iconLink.rel = 'icon';
    document.head.appendChild(iconLink);
  }
  if (dataUrl) {
    iconLink.type = dataUrl.startsWith('data:image/svg') ? 'image/svg+xml' : 'image/png';
    iconLink.href = dataUrl;
  } else {
    iconLink.type = 'image/svg+xml';
    iconLink.href = './favicon.svg';
  }

  // Update apple-touch-icon
  let appleLink = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
  if (!appleLink) {
    appleLink = document.createElement('link');
    appleLink.rel = 'apple-touch-icon';
    document.head.appendChild(appleLink);
  }
  appleLink.href = dataUrl || './icons/apple-touch-icon.png';

  // Update web manifest dynamically so Add to Home Screen picks up custom icon when supported
  let manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (!manifestLink) {
    manifestLink = document.createElement('link');
    manifestLink.rel = 'manifest';
    document.head.appendChild(manifestLink);
  }

  if (activeManifestBlobUrl) {
    URL.revokeObjectURL(activeManifestBlobUrl);
    activeManifestBlobUrl = null;
  }

  if (dataUrl) {
    const baseHref = new URL('./', window.location.href).href;
    const dynamicManifest = {
      name: 'TOEIC 3000 Flashcards — Học từ vựng SRS Offline',
      short_name: 'TOEIC 3000',
      description:
        'Ứng dụng học 3000 từ vựng TOEIC bằng Flashcard SRS 100% offline, tích hợp AI bổ sung nghĩa và ví dụ.',
      theme_color: '#0F4C81',
      background_color: '#F6F7F9',
      display: 'standalone',
      orientation: 'portrait-primary',
      start_url: baseHref,
      scope: baseHref,
      lang: 'vi',
      icons: [
        { src: dataUrl, sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: dataUrl, sizes: '512x512', type: 'image/png', purpose: 'any' },
      ],
    };
    const blob = new Blob([JSON.stringify(dynamicManifest)], { type: 'application/manifest+json' });
    activeManifestBlobUrl = URL.createObjectURL(blob);
    manifestLink.href = activeManifestBlobUrl;
  } else {
    manifestLink.href = './manifest.webmanifest';
  }
}

export function useAppAvatar(settings: Pick<AppSettings, 'hasCustomAvatar'>) {
  const [customUrl, setCustomUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    void loadCustomAppAvatar().then((dataUrl) => {
      if (!active) return;
      setCustomUrl(dataUrl);
      applyAppAvatarToDocument(dataUrl || null);
    });

    const onChanged = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      const next = typeof detail === 'string' ? detail : '';
      setCustomUrl(next);
      applyAppAvatarToDocument(next || null);
    };

    window.addEventListener(APP_AVATAR_CHANGED_EVENT, onChanged);
    return () => {
      active = false;
      window.removeEventListener(APP_AVATAR_CHANGED_EVENT, onChanged);
    };
  }, [settings.hasCustomAvatar]);

  return {
    avatarSrc: customUrl || './favicon.svg',
    isCustom: Boolean(customUrl),
  };
}
