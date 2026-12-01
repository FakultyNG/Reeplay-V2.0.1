import {
  normalizeStorefront,
  storePriceCacheKey,
} from '@/Utils/storePricing';

describe('localized store pricing', () => {
  it('normalizes Apple storefront identifiers', () => {
    expect(normalizeStorefront(' nga ')).toBe('NGA');
    expect(normalizeStorefront('usa')).toBe('USA');
    expect(normalizeStorefront('')).toBe('UNKNOWN');
  });

  it('isolates cached prices by storefront', () => {
    const target = {videoId: 'movie-1'};
    const nigeria = storePriceCacheKey('ios', target, 'NGA');
    const unitedStates = storePriceCacheKey('ios', target, 'USA');

    expect(nigeria).not.toBe(unitedStates);
    expect(nigeria).toBe('ios:NGA:movie-1:');
    expect(unitedStates).toBe('ios:USA:movie-1:');
  });

  it('isolates season prices from movie prices', () => {
    expect(
      storePriceCacheKey(
        'ios',
        {videoId: 'series-1', seasonId: 'season-2'},
        'NGA',
      ),
    ).toBe('ios:NGA:series-1:season-2');
  });
});
