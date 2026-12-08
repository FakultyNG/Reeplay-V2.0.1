import {publicApi} from './httpClient';

type GuestAccessResponse = {
  status: number;
  message: string;
  data: {enabled: boolean};
};

export const getGuestAccessSetting = () =>
  publicApi.get<GuestAccessResponse>('/customers/general/guest-access');

export type LiveAccessSetting = {
  enabled: boolean;
  updatedAt?: string;
};

type LiveAccessResponse = {
  status: number;
  message: string;
  data: LiveAccessSetting;
};

export const getLiveAccessSetting = () =>
  publicApi.get<LiveAccessResponse>('/customers/general/live-access');

type CardDetailsResponse = {
  status: number;
  message: string;
  data: {homeEnabled: boolean; libraryEnabled: boolean};
};

export const getCardDetailsSetting = () =>
  publicApi.get<CardDetailsResponse>('/customers/general/card-details');

export type SplashSoundSetting = {
  enabled: boolean;
  soundName: string | null;
  soundUrl: string | null;
  version: string;
  updatedAt?: string;
};

type SplashSoundResponse = {
  status: number;
  message: string;
  data: SplashSoundSetting;
};

export const getSplashSoundSetting = () =>
  publicApi.get<SplashSoundResponse>('/customers/general/splash-sound');
