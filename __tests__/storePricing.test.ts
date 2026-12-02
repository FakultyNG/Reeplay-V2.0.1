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

  it('uses StoreKits localized price while its storefront lookup is still starting', () => {
    expect(
      localizedStorePrice(
        {currency: 'NGN', displayPrice: '₦1,600', price: 1600},
        'UNKNOWN',
      ),
    ).toBe('₦1,600');
  });

  it('formats StoreKits own amount and currency when its display label is absent', () => {
    const result = localizedStorePrice(
      {currency: 'NGN', displayPrice: '', price: 1600},
      'UNKNOWN',
    );

    expect(result).toContain('₦');
    expect(result).toContain('1,600');
  });

  it('uses StoreKits JSON representation when the native bridge drops typed price fields', () => {
    const result = localizedStorePrice(
      {
        currency: '',
        displayPrice: '',
        jsonRepresentationIOS: JSON.stringify({
          attributes: {
            icuLocale: 'en_NG@currency=NGN',
            offers: [
              {
                currencyCode: 'NGN',
                price: 1600,
                priceFormatted: '₦1,600.00',
                type: 'buy',
              },
            ],
          },
        }),
      },
      'NGA',
    );

    expect(result).toBe('₦1,600.00');
  });

  it('accepts an explicit naira label when the bridge omits only currency', () => {
    expect(
      localizedStorePrice(
        {currency: '', displayPrice: '₦1,600.00', price: 1600},
        'NGA',
      ),
    ).toBe('₦1,600.00');
  });

  it('formats StoreKits numeric amount as naira when bridge labels are absent', () => {
    const result = localizedStorePrice(
      {currency: '', displayPrice: '', price: 1600},
      'NGA',
    );

    expect(result).toContain('₦');
    expect(result).toContain('1,600');
  });

  it('does not relabel an explicit dollar price as naira', () => {
    expect(
      localizedStorePrice(
        {currency: '', displayPrice: '$0.59', price: 0.59},
        'NGA',
      ),
    ).toBeNull();
  });

  it('rejects a conflicting currency from StoreKits JSON representation', () => {
    expect(
      localizedStorePrice(
        {
          jsonRepresentationIOS: JSON.stringify({
            attributes: {
              icuLocale: 'en_US@currency=USD',
              offers: [
                {
                  currencyCode: 'USD',
                  price: 0.59,
                  priceFormatted: '$0.59',
                  type: 'buy',
                },
              ],
            },
          }),
        },
        'NGA',
      ),
    ).toBeNull();
  });

  it('uses the localized Google Play one-time offer price when the top-level price is empty', () => {
    expect(
      localizedStorePrice(
        {
          currency: '',
          displayPrice: '',
          oneTimePurchaseOfferDetailsAndroid: [
            {
              formattedPrice: '₦1,600.00',
              priceAmountMicros: '1600000000',
              priceCurrencyCode: 'NGN',
            },
          ],
        },
        'ANDROID',
      ),
    ).toBe('₦1,600.00');
  });

  it('supports the legacy Android localized price field', () => {
    expect(
      localizedStorePrice(
        {localizedPrice: '₦2,500.00', currency: 'NGN'},
        'ANDROID',
      ),
    ).toBe('₦2,500.00');
  });
});
