import fs from 'fs';
import https from 'https';
import path from 'path';
import type { GameArtworkAssets } from '../types';
import { resolveSteamArtworkDataUrls } from './gameScanner';

const KNOWN_NON_STEAM_ART: Record<string, GameArtworkAssets> = {
  valorant: {
    heroUrl: 'https://media.valorant-api.com/maps/7eaecc1b-4337-bbf6-6ab9-04b8f06b3319/splash.png',
    coverUrl: 'https://media.valorant-api.com/maps/7eaecc1b-4337-bbf6-6ab9-04b8f06b3319/splash.png',
    logoUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fc/Valorant_logo_-_pink_color_version.svg/960px-Valorant_logo_-_pink_color_version.svg.png'
  },
  'league of legends': {
    heroUrl: 'https://ddragon.leagueoflegends.com/cdn/img/champion/splash/Lux_0.jpg',
    coverUrl: 'https://ddragon.leagueoflegends.com/cdn/img/champion/splash/Lux_0.jpg',
    logoUrl:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d8/League_of_Legends_2019_vector.svg/960px-League_of_Legends_2019_vector.svg.png'
  },
  'teamfight tactics': {
    heroUrl: 'https://ddragon.leagueoflegends.com/cdn/img/champion/splash/Ahri_0.jpg',
    coverUrl: 'https://ddragon.leagueoflegends.com/cdn/img/champion/splash/Ahri_0.jpg',
    logoUrl: null
  }
};

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'of',
  'and',
  'for',
  'to',
  'in',
  'edition',
  'definitive',
  'enhanced',
  'ultimate',
  'complete',
  'remastered',
  'goty',
  'year',
  'celebration',
  'digital',
  'deluxe',
  'standard'
]);

const memoryCache = new Map<string, Record<string, GameArtworkAssets>>();
const inflightLookups = new Map<string, Promise<GameArtworkAssets>>();

const CACHE_VERSION = 2;
const MIN_VALID_IMAGE_BYTES = 8192;

function getCacheFile(dataDir: string): string {
  return path.join(dataDir, 'artwork-cache.json');
}

function getVersionFile(dataDir: string): string {
  return path.join(dataDir, 'artwork-cache-version.json');
}

function loadDiskCache(dataDir: string): Record<string, GameArtworkAssets> {
  const cached = memoryCache.get(dataDir);
  if (cached) return cached;

  const file = getCacheFile(dataDir);
  const verFile = getVersionFile(dataDir);
  let loaded: Record<string, GameArtworkAssets> = {};
  try {
    const versionOk =
      fs.existsSync(verFile) &&
      (JSON.parse(fs.readFileSync(verFile, 'utf8')) as { version?: number }).version ===
        CACHE_VERSION;
    if (versionOk && fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, GameArtworkAssets>;
      if (parsed && typeof parsed === 'object') {
        loaded = parsed;
      }
    }
  } catch {
    loaded = {};
  }
  memoryCache.set(dataDir, loaded);
  return loaded;
}

function saveDiskCache(dataDir: string, cache: Record<string, GameArtworkAssets>): void {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    const file = getCacheFile(dataDir);
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(cache, null, 2), 'utf8');
    fs.renameSync(tmp, file);
    fs.writeFileSync(getVersionFile(dataDir), JSON.stringify({ version: CACHE_VERSION }), 'utf8');
  } catch {
    // Non-fatal cache write failure
  }
}

export function cleanGameTitleForSearch(title: string): string {
  return (title || '')
    .replace(/[™®©]/g, '')
    .replace(
      /\b(definitive edition|enhanced edition|20 year celebration|remastered|ultimate edition|complete edition|game of the year edition|game of the year|goty)\b/gi,
      ''
    )
    .replace(/\s*[-:]+\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeForMatch(value: string): string {
  return value
    .toLowerCase()
    .replace(/[™®©]/g, '')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function significantWords(value: string): string[] {
  return normalizeForMatch(value)
    .split(' ')
    .filter((w) => w.length > 0 && !STOP_WORDS.has(w));
}

export function pickBestSteamSearchMatch(
  queryTitle: string,
  items: { id: number; name: string }[]
): number | null {
  if (!Array.isArray(items) || items.length === 0) return null;

  const cleanQuery = cleanGameTitleForSearch(queryTitle);
  const normQuery = normalizeForMatch(cleanQuery);
  const queryWords = significantWords(cleanQuery);
  if (!normQuery || queryWords.length === 0) return null;

  let bestId: number | null = null;
  let bestScore = -1;

  for (const item of items) {
    if (!item || typeof item.id !== 'number' || typeof item.name !== 'string') continue;
    const normItem = normalizeForMatch(item.name);
    const itemWords = significantWords(item.name);
    if (!normItem || itemWords.length === 0) continue;

    // Reject spinoffs/stories when query is a short core franchise name
    if (
      /\b(story|soundtrack|artbook|dlc|expansion|demo|beta|vr|playtest|dedicated server)\b/i.test(
        item.name
      ) &&
      !/\b(story|soundtrack|artbook|dlc|expansion|demo|beta|vr)\b/i.test(queryTitle)
    ) {
      continue;
    }

    const querySet = new Set(queryWords);
    const itemSet = new Set(itemWords);

    let overlap = 0;
    for (const w of querySet) {
      if (itemSet.has(w)) overlap++;
    }

    const queryCoverage = overlap / querySet.size;
    if (queryCoverage < 0.65) continue;

    let score = queryCoverage * 100;
    if (normItem === normQuery) {
      score += 50;
    } else if (normItem.startsWith(normQuery)) {
      score += 20;
    }

    const extraWords = itemWords.filter((w) => !querySet.has(w));
    const hasEditionBonus =
      extraWords.length > 0 &&
      extraWords.every((w) =>
        /^(enhanced|definitive|remastered|ultimate|complete|goty|director|cut|redux|edition|pc|steam)$/.test(
          w
        )
      );
    if (hasEditionBonus) {
      score += 12;
    } else {
      score -= extraWords.length * 14;
    }

    // Penalize unrelated sequel/subtitle words when query is concise (e.g. "Control" vs "CONTROL Resonant")
    if (queryWords.length === 1 && extraWords.length > 0 && !hasEditionBonus) {
      score -= 40;
    }

    if (score > bestScore && score >= 55) {
      bestScore = score;
      bestId = item.id;
    }
  }

  return bestId;
}

function fetchJson(url: string, timeoutMs = 5000): Promise<unknown | null> {
  return new Promise((resolve) => {
    const req = https.get(
      url,
      { timeout: timeoutMs, headers: { 'User-Agent': 'GameModeOptimizer/6.0' } },
      (res) => {
        if ((res.statusCode || 0) >= 400) {
          res.resume();
          resolve(null);
          return;
        }
        let body = '';
        res.on('data', (chunk: string | Buffer) => {
          body += chunk.toString();
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch {
            resolve(null);
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
    req.on('error', () => resolve(null));
  });
}

function urlExists(url: string, timeoutMs = 3000): Promise<boolean> {
  return new Promise((resolve) => {
    const req = https.request(
      url,
      { method: 'HEAD', timeout: timeoutMs, headers: { 'User-Agent': 'GameModeOptimizer/8.0' } },
      (res) => {
        res.resume();
        const status = res.statusCode || 0;
        const contentLen = Number(res.headers['content-length'] || 0);
        // Reject Steam's tiny solid-gray placeholder JPEGs (~1.4 KB - 4.6 KB)
        if (contentLen > 0 && contentLen < MIN_VALID_IMAGE_BYTES) {
          resolve(false);
          return;
        }
        resolve(status >= 200 && status < 400);
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => resolve(false));
    req.end();
  });
}

async function searchSteamAppId(title: string): Promise<number | null> {
  const clean = cleanGameTitleForSearch(title);
  // Strip hyphens/colons so Steam storesearch does not treat `-` as an exclusion operator
  const depunct = clean
    .replace(/[:–—-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const querySet = new Set<string>();
  if (depunct) querySet.add(depunct);
  if (clean) querySet.add(clean);
  const prefixMatch = /^([^:–—-]+)[:–—-]\s*/.exec(clean);
  if (prefixMatch && prefixMatch[1].trim().length >= 3) {
    querySet.add(prefixMatch[1].trim());
  }

  for (const q of querySet) {
    const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(q)}&l=english&cc=US`;
    const data = (await fetchJson(url, 5000)) as { items?: { id: number; name: string }[] } | null;
    const items = data?.items || [];
    const matched = pickBestSteamSearchMatch(clean, items);
    if (matched !== null) return matched;
  }

  return null;
}

async function fetchSteamHeaderImage(appId: number): Promise<string | null> {
  const url = `https://store.steampowered.com/api/appdetails?appids=${appId}&filters=basic`;
  const data = (await fetchJson(url, 4000)) as Record<
    string,
    { success?: boolean; data?: { header_image?: string } }
  > | null;
  const headerUrl = data?.[String(appId)]?.data?.header_image;
  return typeof headerUrl === 'string' && headerUrl.startsWith('https://') ? headerUrl : null;
}

async function buildVerifiedSteamAssets(appId: number): Promise<GameArtworkAssets> {
  const base = `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}`;
  const heroCandidate = `${base}/library_hero.jpg`;
  const coverCandidate = `${base}/library_600x900_2x.jpg`;
  const logoCandidate = `${base}/logo.png`;
  const headerFallback = `${base}/header.jpg`;

  const [hasHero, hasCover, hasLogo] = await Promise.all([
    urlExists(heroCandidate, 3000),
    urlExists(coverCandidate, 3000),
    urlExists(logoCandidate, 3000)
  ]);

  let fallbackHeader = headerFallback;
  if (!hasHero || !hasCover) {
    const apiHeader = await fetchSteamHeaderImage(appId);
    if (apiHeader) fallbackHeader = apiHeader;
  }

  return {
    heroUrl: hasHero ? heroCandidate : fallbackHeader,
    coverUrl: hasCover ? coverCandidate : fallbackHeader,
    logoUrl: hasLogo ? logoCandidate : null
  };
}

export async function resolveGameArtworkByTitle(
  dataDir: string,
  title: string,
  appId?: string | null,
  forceRefresh = false
): Promise<GameArtworkAssets> {
  if (appId && /^\d{1,12}$/.test(appId)) {
    const local = resolveSteamArtworkDataUrls(appId);
    const base = `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}`;
    return {
      heroUrl: local.heroUrl || `${base}/library_hero.jpg`,
      coverUrl: local.coverUrl || `${base}/library_600x900_2x.jpg`,
      logoUrl: local.logoUrl || `${base}/logo.png`
    };
  }

  const cacheKey = normalizeForMatch(cleanGameTitleForSearch(title));
  if (!cacheKey) {
    return { heroUrl: null, coverUrl: null, logoUrl: null };
  }

  const known = KNOWN_NON_STEAM_ART[cacheKey];
  if (known) return known;

  const cache = loadDiskCache(dataDir);
  if (!forceRefresh && cache[cacheKey] && (cache[cacheKey].heroUrl || cache[cacheKey].coverUrl)) {
    return cache[cacheKey];
  }

  const inflightKey = `${dataDir}::${cacheKey}`;
  const existing = inflightLookups.get(inflightKey);
  if (existing) return existing;

  const task = (async (): Promise<GameArtworkAssets> => {
    const matchedId = await searchSteamAppId(title);
    if (!matchedId) {
      return { heroUrl: null, coverUrl: null, logoUrl: null };
    }

    const assets = await buildVerifiedSteamAssets(matchedId);
    cache[cacheKey] = assets;
    saveDiskCache(dataDir, cache);
    return assets;
  })().finally(() => {
    inflightLookups.delete(inflightKey);
  });

  inflightLookups.set(inflightKey, task);
  return task;
}
