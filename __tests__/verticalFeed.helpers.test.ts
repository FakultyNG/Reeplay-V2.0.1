import {shouldShowVerticalPoster} from '@/Screens/Verticals/verticalFeed.helpers';

describe('vertical feed media fallback', () => {
  it('keeps the poster visible until the trailer has displayed its first frame', () => {
    expect(shouldShowVerticalPoster({hasTrailer: true, trailerFailed: false, trailerReady: false})).toBe(true);
    expect(shouldShowVerticalPoster({hasTrailer: true, trailerFailed: false, trailerReady: true})).toBe(false);
  });
});
