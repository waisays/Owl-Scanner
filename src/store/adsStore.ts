// adsStore.ts - Where the ad SDK stands in this app run (not persisted):
//   idle      nothing started yet (Pro users, Expo Go and the web stay here)
//   starting  asking for ad consent (Google UMP form, EEA/UK) and starting the SDK
//   ready     banners may load
//   blocked   no consent to request ads, or the SDK failed: no banners this run
// `privacyOptions` is true when the user must be able to change their ad choices later
// (Settings shows "Ad privacy choices" then).
import { create } from 'zustand';

export type AdsStatus = 'idle' | 'starting' | 'ready' | 'blocked';

type AdsState = {
  status: AdsStatus;
  privacyOptions: boolean;
  set: (next: Partial<Pick<AdsState, 'status' | 'privacyOptions'>>) => void;
};

export const useAdsStore = create<AdsState>()((set) => ({
  status: 'idle',
  privacyOptions: false,
  set: (next) => set(next),
}));
