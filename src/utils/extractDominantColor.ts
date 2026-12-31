const CURATED_FALLBACKS: [number, number, number][] = [
  [56, 189, 248],  // Ice blue
  [52, 211, 153],  // Mako emerald
  [251, 113, 133], // Crimson rose
  [251, 191, 36],  // Amber gold
  [129, 140, 248]  // Violet cobalt
];

const MAX_COLOR_CACHE_ENTRIES = 100;
const colorCache = new Map<string, [number, number, number]>();

function setColorCache(url: string, rgb: [number, number, number]): void {
  if (colorCache.has(url)) {
    colorCache.delete(url);
  } else if (colorCache.size >= MAX_COLOR_CACHE_ENTRIES) {
    const oldest = colorCache.keys().next().value;
    if (oldest !== undefined) colorCache.delete(oldest);
  }
  colorCache.set(url, rgb);
}

export function fallbackAccentForTitle(title: string): [number, number, number] {
  let hash = 0;
  for (let i = 0; i < title.length; i++) {
    hash = (hash * 31 + title.charCodeAt(i)) | 0;
  }
  return CURATED_FALLBACKS[Math.abs(hash) % CURATED_FALLBACKS.length];
}

function liftLuminance(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  if (max < 150 && max > 0) {
    const scale = 195 / max;
    return [
      Math.min(255, Math.round(r * scale)),
      Math.min(255, Math.round(g * scale)),
      Math.min(255, Math.round(b * scale))
    ];
  }
  return [Math.round(r), Math.round(g), Math.round(b)];
}

export async function extractAccentFromImageUrl(
  url: string | null,
  title: string
): Promise<[number, number, number]> {
  const fallback = fallbackAccentForTitle(title);
  if (!url) return fallback;

  const cached = colorCache.get(url);
  if (cached) return cached;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';

    img.onload = () => {
      try {
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(fallback);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let weightedR = 0;
        let weightedG = 0;
        let weightedB = 0;
        let totalWeight = 0;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 180) continue;

          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const lum = (max + min) / 2;
          if (lum < 35 || lum > 235) continue;

          const sat = max === min ? 0 : (max - min) / (255 - Math.abs(max + min - 255));
          const weight = (sat * 1.8 + 0.15) * (1 - Math.abs(lum - 135) / 145);
          if (weight <= 0.05) continue;

          weightedR += r * weight;
          weightedG += g * weight;
          weightedB += b * weight;
          totalWeight += weight;
        }

        if (totalWeight <= 0.1) {
          setColorCache(url, fallback);
          resolve(fallback);
          return;
        }

        const rgb = liftLuminance(
          weightedR / totalWeight,
          weightedG / totalWeight,
          weightedB / totalWeight
        );
        setColorCache(url, rgb);
        resolve(rgb);
      } catch {
        setColorCache(url, fallback);
        resolve(fallback);
      }
    };

    img.onerror = () => resolve(fallback);
    img.src = url;
  });
}
