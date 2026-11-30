import {useCardDetailsVisibilityStore} from '@/store/cardDetailsVisibility.store';

type CardArtworkContent = {
  portraitPhoto?: string | null;
  cardPortraitPhoto?: string | null;
  landscapePhoto?: string | null;
  showCardDetails?: boolean;
};

export function getCardPortraitPhoto(content: CardArtworkContent): string {
  return (
    content.cardPortraitPhoto?.trim() ||
    content.portraitPhoto?.trim() ||
    content.landscapePhoto?.trim() ||
    ''
  );
}

export function shouldShowCardDetails(
  _content: CardArtworkContent,
  placement: 'home' | 'library' = 'library',
): boolean {
  const visibility = useCardDetailsVisibilityStore.getState();
  return placement === 'home'
    ? visibility.homeEnabled
    : visibility.libraryEnabled;
}
