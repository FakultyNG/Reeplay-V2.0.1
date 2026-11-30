import {
  getCardPortraitPhoto,
  shouldShowCardDetails,
} from '@/Utils/contentArtwork';
import {useCardDetailsVisibilityStore} from '@/store/cardDetailsVisibility.store';

describe('content card artwork', () => {
  it('prefers the dedicated row poster and falls back safely', () => {
    expect(
      getCardPortraitPhoto({
        cardPortraitPhoto: ' https://cdn.test/card.webp ',
        portraitPhoto: 'https://cdn.test/featured.webp',
      }),
    ).toBe('https://cdn.test/card.webp');

    expect(
      getCardPortraitPhoto({portraitPhoto: 'https://cdn.test/featured.webp'}),
    ).toBe('https://cdn.test/featured.webp');

    expect(
      getCardPortraitPhoto({landscapePhoto: 'https://cdn.test/landscape.webp'}),
    ).toBe('https://cdn.test/landscape.webp');
  });

  it('uses independent global visibility settings for home and catalogue cards', () => {
    useCardDetailsVisibilityStore.getState().setVisibility({
      homeEnabled: false,
      libraryEnabled: true,
    });

    expect(shouldShowCardDetails({}, 'home')).toBe(false);
    expect(shouldShowCardDetails({showCardDetails: false})).toBe(true);
  });
});
