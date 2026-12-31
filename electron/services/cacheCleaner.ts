import fs from 'fs';
import path from 'path';
import type { CacheCategoryInfo, CacheCleanReport } from '../types';

export interface CacheCategorySpec {
  id: string;
  label: string;
  description: string;
  dirs: string[];
}

function getEpicWebcacheDirs(localAppData: string): string[] {
  const savedDir = path.join(localAppData, 'EpicGamesLauncher', 'Saved');
  if (!fs.existsSync(savedDir)) return [];
  try {
    return fs
      .readdirSync(savedDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && /^webcache/i.test(entry.name))
      .map((entry) => path.join(savedDir, entry.name));
  } catch {
    return [];
  }
}

export function getDefaultCacheCategories(
  localAppData = process.env.LOCALAPPDATA || ''
): CacheCategorySpec[] {
  if (!localAppData) return [];
  return [
    {
      id: 'd3d',
      label: 'DirectX Shader Cache',
      description: 'Windows D3DSCache compiled shaders',
      dirs: [path.join(localAppData, 'D3DSCache')]
    },
    {
      id: 'nvidia',
      label: 'NVIDIA Shader Cache',
      description: 'DXCache & GLCache compiled pipeline files',
      dirs: [
        path.join(localAppData, 'NVIDIA', 'DXCache'),
        path.join(localAppData, 'NVIDIA', 'GLCache')
      ]
    },
    {
      id: 'amd',
      label: 'AMD Shader Cache',
      description: 'AMD DxCache shader artifacts',
      dirs: [path.join(localAppData, 'AMD', 'DxCache')]
    },
    {
      id: 'steam',
      label: 'Steam HTML & Web Cache',
      description: 'Chromium browser cache used by Steam UI',
      dirs: [path.join(localAppData, 'Steam', 'htmlcache')]
    },
    {
      id: 'epic',
      label: 'Epic Games Web Cache',
      description: 'EpicGamesLauncher Saved webcache folders',
      dirs: getEpicWebcacheDirs(localAppData)
    },
    {
      id: 'crashdumps',
      label: 'Crash Dumps',
      description: 'Old application crash dump files (.dmp)',
      dirs: [path.join(localAppData, 'CrashDumps')]
    }
  ];
}

export function scanCacheDirectoryStats(dirPath: string): { fileCount: number; sizeBytes: number } {
  let fileCount = 0;
  let sizeBytes = 0;
  if (!dirPath || !fs.existsSync(dirPath)) return { fileCount, sizeBytes };

  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return { fileCount, sizeBytes };
  }

  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      const sub = scanCacheDirectoryStats(full);
      fileCount += sub.fileCount;
      sizeBytes += sub.sizeBytes;
    } else if (entry.isFile()) {
      try {
        sizeBytes += fs.statSync(full).size;
        fileCount++;
      } catch {
        // Skip unreadable/locked files
      }
    }
  }
  return { fileCount, sizeBytes };
}

function deleteUnlockedFilesInDir(dirPath: string): { deleted: number; bytes: number } {
  let deleted = 0;
  let bytes = 0;
  if (!dirPath || !fs.existsSync(dirPath)) return { deleted, bytes };

  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return { deleted, bytes };
  }

  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      const sub = deleteUnlockedFilesInDir(full);
      deleted += sub.deleted;
      bytes += sub.bytes;
    } else if (entry.isFile()) {
      try {
        const size = fs.statSync(full).size;
        fs.unlinkSync(full);
        deleted++;
        bytes += size;
      } catch {
        // Locked file currently in use — skip safely
      }
    }
  }
  return { deleted, bytes };
}

export function scanCacheCategories(
  specs: CacheCategorySpec[] = getDefaultCacheCategories()
): CacheCategoryInfo[] {
  return specs.map((spec) => {
    let fileCount = 0;
    let sizeBytes = 0;
    for (const dir of spec.dirs) {
      const stats = scanCacheDirectoryStats(dir);
      fileCount += stats.fileCount;
      sizeBytes += stats.sizeBytes;
    }
    return {
      id: spec.id,
      label: spec.label,
      description: spec.description,
      fileCount,
      sizeMB: Math.round((sizeBytes / (1024 * 1024)) * 10) / 10
    };
  });
}

export function cleanCacheCategories(
  categoryIds: string[],
  specs: CacheCategorySpec[] = getDefaultCacheCategories()
): CacheCleanReport {
  const idSet = new Set(categoryIds);
  let filesDeleted = 0;
  let totalBytes = 0;
  const cleanedCategories: string[] = [];

  for (const spec of specs) {
    if (!idSet.has(spec.id)) continue;
    let catDeleted = 0;
    for (const dir of spec.dirs) {
      const res = deleteUnlockedFilesInDir(dir);
      catDeleted += res.deleted;
      filesDeleted += res.deleted;
      totalBytes += res.bytes;
    }
    if (catDeleted > 0) cleanedCategories.push(spec.id);
  }

  return {
    filesDeleted,
    freedMB: Math.round((totalBytes / (1024 * 1024)) * 10) / 10,
    cleanedCategories
  };
}

export function shouldRunScheduledCleanup(
  scheduleDays: number,
  lastRunIso: string | null,
  nowMs = Date.now()
): boolean {
  if (!Number.isFinite(scheduleDays) || scheduleDays <= 0) return false;
  if (!lastRunIso) return true;
  const lastMs = Date.parse(lastRunIso);
  if (!Number.isFinite(lastMs)) return true;
  return nowMs - lastMs >= scheduleDays * 86_400_000;
}

export async function scanCacheDirectoryStatsAsync(
  dirPath: string
): Promise<{ fileCount: number; sizeBytes: number }> {
  let fileCount = 0;
  let sizeBytes = 0;
  if (!dirPath) return { fileCount, sizeBytes };

  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
  } catch {
    return { fileCount, sizeBytes };
  }

  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      const sub = await scanCacheDirectoryStatsAsync(full);
      fileCount += sub.fileCount;
      sizeBytes += sub.sizeBytes;
    } else if (entry.isFile()) {
      try {
        sizeBytes += (await fs.promises.stat(full)).size;
        fileCount++;
      } catch {
        // Skip unreadable/locked files
      }
    }
  }
  return { fileCount, sizeBytes };
}

async function deleteUnlockedFilesInDirAsync(
  dirPath: string
): Promise<{ deleted: number; bytes: number }> {
  let deleted = 0;
  let bytes = 0;
  if (!dirPath) return { deleted, bytes };

  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
  } catch {
    return { deleted, bytes };
  }

  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      const sub = await deleteUnlockedFilesInDirAsync(full);
      deleted += sub.deleted;
      bytes += sub.bytes;
    } else if (entry.isFile()) {
      try {
        const size = (await fs.promises.stat(full)).size;
        await fs.promises.unlink(full);
        deleted++;
        bytes += size;
      } catch {
        // Locked file currently in use — skip safely
      }
    }
  }
  return { deleted, bytes };
}

export async function scanCacheCategoriesAsync(
  specs: CacheCategorySpec[] = getDefaultCacheCategories()
): Promise<CacheCategoryInfo[]> {
  return Promise.all(
    specs.map(async (spec) => {
      let fileCount = 0;
      let sizeBytes = 0;
      for (const dir of spec.dirs) {
        const stats = await scanCacheDirectoryStatsAsync(dir);
        fileCount += stats.fileCount;
        sizeBytes += stats.sizeBytes;
      }
      return {
        id: spec.id,
        label: spec.label,
        description: spec.description,
        fileCount,
        sizeMB: Math.round((sizeBytes / (1024 * 1024)) * 10) / 10
      };
    })
  );
}

export async function cleanCacheCategoriesAsync(
  categoryIds: string[],
  specs: CacheCategorySpec[] = getDefaultCacheCategories()
): Promise<CacheCleanReport> {
  const idSet = new Set(categoryIds);
  let filesDeleted = 0;
  let totalBytes = 0;
  const cleanedCategories: string[] = [];

  for (const spec of specs) {
    if (!idSet.has(spec.id)) continue;
    let catDeleted = 0;
    for (const dir of spec.dirs) {
      const res = await deleteUnlockedFilesInDirAsync(dir);
      catDeleted += res.deleted;
      filesDeleted += res.deleted;
      totalBytes += res.bytes;
    }
    if (catDeleted > 0) cleanedCategories.push(spec.id);
  }

  return {
    filesDeleted,
    freedMB: Math.round((totalBytes / (1024 * 1024)) * 10) / 10,
    cleanedCategories
  };
}
