import {randomAds} from '@/api/content.api';
import store from '@/store/app.store';
import {setAdsContent} from '@/store/slices/adsSlice.slice';
import type {IAdsData} from '@/types/api/content.types';
import {
  contentGetJson,
  contentSetJson,
  CONTENT_MMKV_KEYS,
} from '@/Utils/contentMmkv';
import {getEligibleWelcomeAds} from '@/Utils/welcomeAds';
import {prefetchWelcomeAdMedia} from '@/Utils/welcomeAdMediaCache';

let welcomeAdsRequest: Promise<IAdsData[]> | null = null;
let lastSuccessfulRefreshAt = 0;
const REFRESH_TTL_MS = 60_000;

function publishAndPrefetch(ads: IAdsData[]): IAdsData[] {
  store.dispatch(setAdsContent(ads));
  prefetchWelcomeAdMedia(getEligibleWelcomeAds(ads));
  return ads;
}

export function hydrateCachedWelcomeAds(): IAdsData[] {
  const cached = contentGetJson<IAdsData[]>(CONTENT_MMKV_KEYS.WELCOME_ADS);
  const ads = Array.isArray(cached) ? cached : [];
  return publishAndPrefetch(ads);
}

/**
 * Starts the welcome-ad request once and lets Splash/Auth share the same work.
 * Cached metadata is published synchronously so media preparation never waits
 * for a fresh network response.
 */
export function preloadWelcomeAds(): Promise<IAdsData[]> {
  const cached = hydrateCachedWelcomeAds();
  if (welcomeAdsRequest) return welcomeAdsRequest;
  if (Date.now() - lastSuccessfulRefreshAt < REFRESH_TTL_MS) {
    return Promise.resolve(cached);
  }

  welcomeAdsRequest = randomAds()
    .then(response => {
      if (!response.ok || !response.data) return cached;
      const fresh = Array.isArray(response.data.data) ? response.data.data : [];
      lastSuccessfulRefreshAt = Date.now();
      publishAndPrefetch(fresh);
      contentSetJson(CONTENT_MMKV_KEYS.WELCOME_ADS, fresh);
      return fresh;
    })
    .catch(() => cached)
    .finally(() => {
      welcomeAdsRequest = null;
    });

  return welcomeAdsRequest;
}
