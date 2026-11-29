import {
  getCardPortraitPhoto,
  shouldShowCardDetails,
} from '@/Utils/contentArtwork';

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

  it('keeps legacy card details visible unless an admin disables them', () => {
    expect(shouldShowCardDetails({})).toBe(true);
    expect(shouldShowCardDetails({showCardDetails: true})).toBe(true);
    expect(shouldShowCardDetails({showCardDetails: false})).toBe(false);
  });
});
