import {getPreviewContentTypeKey} from '../Utils/contentPreview';

describe('content preview routing', () => {
  it.each(['series', 'tv-series', 'TV Series'])(
    'routes %s to the series preview',
    type => {
      expect(getPreviewContentTypeKey(type)).toBe('tv series');
    },
  );

  it('routes music videos to the music-video preview', () => {
    expect(getPreviewContentTypeKey('music-video')).toBe('music video');
  });

  it.each(['movie', 'skit', '', undefined])(
    'routes %s to the film preview',
    type => {
      expect(getPreviewContentTypeKey(type)).toBe('film');
    },
  );
});
