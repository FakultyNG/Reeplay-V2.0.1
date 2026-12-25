import {getVerticalPreviewSource, shouldShowVerticalPoster} from '@/Screens/Verticals/verticalFeed.helpers';

describe('vertical feed media fallback', () => {
  it('keeps the poster visible until the trailer has displayed its first frame', () => {
    expect(shouldShowVerticalPoster({hasTrailer: true, trailerFailed: false, trailerReady: false})).toBe(true);
    expect(shouldShowVerticalPoster({hasTrailer: true, trailerFailed: false, trailerReady: true})).toBe(false);
  });
});

describe('vertical feed preview source', () => {
  it('prefers a trailer and only falls back to the main video for free content', () => {
    expect(getVerticalPreviewSource({trailer: ' trailer.m3u8 ', video: 'main.mp4', isFree: false})).toBe('trailer.m3u8');
    expect(getVerticalPreviewSource({trailer: '', video: 'main.mp4', isFree: true})).toBe('main.mp4');
    expect(getVerticalPreviewSource({trailer: '', video: 'main.mp4', isFree: false})).toBe('');
  });
});
