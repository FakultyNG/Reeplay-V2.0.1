import {
  expectedCurrencyForStorefront,
  localizedStorePrice,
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

  it('requires NGN metadata for the Nigerian storefront', () => {
    expect(expectedCurrencyForStorefront('nga')).toBe('NGN');
    expect(
      localizedStorePrice(
        {currency: 'USD', displayPrice: '$1.00', price: 1},
        'NGA',
      ),
    ).toBeNull();
  });

  it('keeps Apples localized naira label unchanged', () => {
    expect(
      localizedStorePrice(
        {currency: 'NGN', displayPrice: '₦1,600', price: 1600},
        'NGA',
      ),
    ).toBe('₦1,600');
  });

  it('repairs a stale dollar marker using Apples NGN amount', () => {
    const result = localizedStorePrice(
      {currency: 'NGN', displayPrice: '$1.00', price: 1600},
      'NGA',
    );

    expect(result).toContain('₦');
    expect(result).toContain('1,600');
    expect(result).not.toContain('$');
  });

  it('preserves StoreKit pricing for other storefronts', () => {
    expect(
      localizedStorePrice(
        {currency: 'USD', displayPrice: '$1.00', price: 1},
        'USA',
      ),
    ).toBe('$1.00');
  });
});
