import RNFS from 'react-native-fs';
import {getSplashSoundSetting} from '@/api/platformSettings.api';
import {authGetSync, authSetSync} from '@/Utils/authMmkv';
import type {ReactVideoSource} from 'react-native-video';

const CACHE_KEY = 'SPLASH_SOUND_CACHE_V1';
const SOUND_DIRECTORY = `${RNFS.DocumentDirectoryPath}/reeplay-brand`;
const SOUND_PATH = `${SOUND_DIRECTORY}/splash-sound.mp3`;
const TEMP_SOUND_PATH = `${SOUND_DIRECTORY}/splash-sound.tmp`;

type CachedSplashSound = {
  enabled: boolean;
  version: string;
  localPath: string | null;
};

const bundledSound: ReactVideoSource = {
  uri: require('@/assets/audio/reeplay-splash.mp3') as unknown as NodeRequire,
  cropEnd: 3400,
};

export const getCachedSplashSound = (): {
  enabled: boolean;
  source: ReactVideoSource;
} => {
  const raw = authGetSync(CACHE_KEY);
  if (!raw) return {enabled: true, source: bundledSound};

  try {
    const cached = JSON.parse(raw) as CachedSplashSound;
    return {
      enabled: cached.enabled,
      source: cached.localPath
        ? {uri: `file://${cached.localPath}`, cropEnd: 3400}
        : bundledSound,
    };
  } catch {
    return {enabled: true, source: bundledSound};
  }
};

const saveCache = (value: CachedSplashSound) => {
  authSetSync(CACHE_KEY, JSON.stringify(value));
};

/**
 * Refreshes the next-launch sound without holding the current splash screen on
 * a network request. The bundled sonic remains the reliable first-run fallback.
 */
export const refreshSplashSoundCache = async (): Promise<void> => {
  const response = await getSplashSoundSetting();
  const setting = response.data?.data;
  if (!response.ok || !setting) return;

  const currentRaw = authGetSync(CACHE_KEY);
  let current: CachedSplashSound | null = null;
  try {
    current = currentRaw ? (JSON.parse(currentRaw) as CachedSplashSound) : null;
  } catch {
    current = null;
  }

  if (!setting.enabled) {
    saveCache({
      enabled: false,
      version: setting.version,
      localPath: current?.localPath ?? null,
    });
    return;
  }

  if (!setting.soundUrl) {
    saveCache({enabled: true, version: setting.version, localPath: null});
    return;
  }

  if (
    current?.enabled &&
    current.version === setting.version &&
    current.localPath &&
    (await RNFS.exists(current.localPath))
  ) {
    return;
  }

  await RNFS.mkdir(SOUND_DIRECTORY);
  if (await RNFS.exists(TEMP_SOUND_PATH)) await RNFS.unlink(TEMP_SOUND_PATH);
  const download = await RNFS.downloadFile({
    fromUrl: setting.soundUrl,
    toFile: TEMP_SOUND_PATH,
  }).promise;
  if (download.statusCode < 200 || download.statusCode >= 300) {
    if (await RNFS.exists(TEMP_SOUND_PATH)) await RNFS.unlink(TEMP_SOUND_PATH);
    return;
  }
  if (await RNFS.exists(SOUND_PATH)) await RNFS.unlink(SOUND_PATH);
  await RNFS.moveFile(TEMP_SOUND_PATH, SOUND_PATH);
  saveCache({enabled: true, version: setting.version, localPath: SOUND_PATH});
};
