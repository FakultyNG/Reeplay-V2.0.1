export type StorePriceTarget = {videoId: string; seasonId?: string};

export type StoreProductPrice = {
  currency?: string | null;
  displayPrice?: string | null;
  price?: number | null;
};

const STOREFRONT_CURRENCIES: Record<string, string> = {
  NG: 'NGN',
  NGA: 'NGN',
};

export const normalizeStorefront = (
  storefront: string | null | undefined,
  fallback = 'UNKNOWN',
) => storefront?.trim().toUpperCase() || fallback;

export const storePriceCacheKey = (
  platform: string,
  target: StorePriceTarget,
  storefront: string,
) =>
  `${platform}:${normalizeStorefront(storefront)}:${target.videoId}:${
    target.seasonId ?? ''
  }`;

export const expectedCurrencyForStorefront = (storefront: string) =>
  STOREFRONT_CURRENCIES[normalizeStorefront(storefront)] ?? null;

const formatNaira = (amount: number) =>
  new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);

/**
 * StoreKit is the source of truth for both the amount and currency. The
 * Nigerian storefront must never render stale USD metadata while StoreKit is
 * switching accounts/storefronts. In the uncommon case where StoreKit reports
 * NGN but its formatted string still carries a dollar marker, rebuild only the
 * label from StoreKit's own numeric NGN amount (never from an exchange rate).
 */
export const localizedStorePrice = (
  product: StoreProductPrice,
  storefront: string,
) => {
  const displayPrice = product.displayPrice?.trim() ?? '';
  const currency = product.currency?.trim().toUpperCase() ?? '';
  const expectedCurrency = expectedCurrencyForStorefront(storefront);

  if (!displayPrice || (expectedCurrency && currency !== expectedCurrency)) {
    return null;
  }

  if (
    expectedCurrency === 'NGN' &&
    /(^|\s)(?:US)?\$|\bUSD\b/i.test(displayPrice)
  ) {
    return typeof product.price === 'number' && Number.isFinite(product.price)
      ? formatNaira(product.price)
      : null;
  }

  return displayPrice;
};
