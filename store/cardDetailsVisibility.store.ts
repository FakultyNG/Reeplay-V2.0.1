import {create} from 'zustand';

type CardDetailsVisibilityState = {
  homeEnabled: boolean;
  libraryEnabled: boolean;
  setVisibility: (visibility: {homeEnabled: boolean; libraryEnabled: boolean}) => void;
};

export const useCardDetailsVisibilityStore = create<CardDetailsVisibilityState>(set => ({
  homeEnabled: true,
  libraryEnabled: true,
  setVisibility: visibility => set(visibility),
}));
