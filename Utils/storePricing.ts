export type StorePriceTarget = {videoId: string; seasonId?: string};

export const normalizeStorefront = (
  storefront: string | null | undefined,
  fallback = 'UNKNOWN',
) => storefront?.trim().toUpperCase() || fallback;

export const storePriceCacheKey = (
  platform: string,
  target: StorePriceTarget,
  storefront: string,
) =>
  `${platform}:${normalizeStorefront(storefront)}:${target.videoId}:${
    target.seasonId ?? ''
  }`;
