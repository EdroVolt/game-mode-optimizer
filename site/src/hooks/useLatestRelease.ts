import { useEffect, useState } from 'react';

export interface ReleaseInfo {
  version: string;
  downloadUrl: string;
  checksumUrl: string;
  releaseUrl: string;
  publishedAt: string | null;
  stars: number | null;
}

const ALLOWED_REPO_PREFIX = 'https://github.com/EdroVolt/game-mode-optimizer/';

const FALLBACK_RELEASE: ReleaseInfo = {
  version: 'v8.1.0',
  downloadUrl: 'https://github.com/EdroVolt/game-mode-optimizer/releases/latest',
  checksumUrl: 'https://github.com/EdroVolt/game-mode-optimizer/releases/latest',
  releaseUrl: 'https://github.com/EdroVolt/game-mode-optimizer/releases/latest',
  publishedAt: null,
  stars: null
};

function safeRepoUrl(url: string | undefined, fallback: string): string {
  return typeof url === 'string' && url.startsWith(ALLOWED_REPO_PREFIX) ? url : fallback;
}

export function useLatestRelease(): ReleaseInfo {
  const [info, setInfo] = useState<ReleaseInfo>(FALLBACK_RELEASE);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const [relRes, repoRes] = await Promise.allSettled([
          fetch('https://api.github.com/repos/EdroVolt/game-mode-optimizer/releases/latest', {
            signal: controller.signal
          }),
          fetch('https://api.github.com/repos/EdroVolt/game-mode-optimizer', {
            signal: controller.signal
          })
        ]);

        let next = { ...FALLBACK_RELEASE };

        if (relRes.status === 'fulfilled' && relRes.value.ok) {
          const data = (await relRes.value.json()) as {
            tag_name?: string;
            html_url?: string;
            published_at?: string;
            assets?: Array<{ name?: string; browser_download_url?: string }>;
          };
          const exeAsset = data.assets?.find((a) => a.name?.toLowerCase().endsWith('.exe'));
          const shaAsset = data.assets?.find((a) => a.name?.toUpperCase().includes('SHA256'));
          const safeReleaseUrl = safeRepoUrl(data.html_url, FALLBACK_RELEASE.releaseUrl);
          next = {
            ...next,
            version: data.tag_name || FALLBACK_RELEASE.version,
            downloadUrl: safeRepoUrl(exeAsset?.browser_download_url, safeReleaseUrl),
            checksumUrl: safeRepoUrl(shaAsset?.browser_download_url, safeReleaseUrl),
            releaseUrl: safeReleaseUrl,
            publishedAt: data.published_at ? new Date(data.published_at).toLocaleDateString() : null
          };
        }

        if (repoRes.status === 'fulfilled' && repoRes.value.ok) {
          const repo = (await repoRes.value.json()) as { stargazers_count?: number };
          if (typeof repo.stargazers_count === 'number') {
            next.stars = repo.stargazers_count;
          }
        }

        if (!controller.signal.aborted) {
          setInfo(next);
        }
      } catch {
        // Keep fallback silently
      }
    }

    void load();
    return () => controller.abort();
  }, []);

  return info;
}
