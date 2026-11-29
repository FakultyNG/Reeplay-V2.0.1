import RNFS from 'react-native-fs';
import type {IAdsData} from '@/types/api/content.types';

const mediaRequests = new Map<string, Promise<string | null>>();

export function getWelcomeAdCacheIdentity(ad: IAdsData): string {
  const sourcePath = `${ad._id}:${ad.updatedAt || ad.createdAt}`;
  let hash = 0;
  for (let index = 0; index < sourcePath.length; index += 1) {
    hash = (hash * 31 + sourcePath.charCodeAt(index)) % 2147483647;
  }
  return `${ad._id.replace(/[^a-zA-Z0-9_-]/g, '')}-${Math.abs(hash)}`;
}

export function cacheWelcomeAdMedia(ad: IAdsData): Promise<string | null> {
  const identity = getWelcomeAdCacheIdentity(ad);
  const existing = mediaRequests.get(identity);
  if (existing) return existing;

  const request = (async () => {
    const destination = `${RNFS.CachesDirectoryPath}/reeplay-welcome-${identity}.mp4`;
    const temporary = `${destination}.part`;
    try {
      const exists = await RNFS.exists(destination);
      const usable = exists
        ? Number((await RNFS.stat(destination)).size) > 1024
        : false;
      if (!usable) {
        if (exists) await RNFS.unlink(destination);
        if (await RNFS.exists(temporary)) await RNFS.unlink(temporary);
        const result = await RNFS.downloadFile({
          fromUrl: ad.videoUrl,
          toFile: temporary,
          background: true,
          discretionary: false,
        }).promise;
        if (result.statusCode < 200 || result.statusCode >= 300) return null;
        await RNFS.moveFile(temporary, destination);
      }
      return `file://${destination}`;
    } catch {
      try {
        if (await RNFS.exists(temporary)) await RNFS.unlink(temporary);
      } catch {
        // A failed cleanup must not turn an ad fallback into a startup error.
      }
      return null;
    } finally {
      mediaRequests.delete(identity);
    }
  })();

  mediaRequests.set(identity, request);
  return request;
}

export function prefetchWelcomeAdMedia(ads: IAdsData[]): void {
  ads.slice(0, 2).forEach(ad => {
    cacheWelcomeAdMedia(ad).catch(() => undefined);
  });
}
