export type StorePriceTarget = {videoId: string; seasonId?: string};

type AndroidOneTimeOfferPrice = {
  formattedPrice?: string | null;
  priceAmountMicros?: string | number | null;
  priceCurrencyCode?: string | null;
};

export type StoreProductPrice = {
  currency?: string | null;
  displayPrice?: string | null;
  formattedPrice?: string | null;
  localizedPrice?: string | null;
  oneTimePurchaseOfferDetailsAndroid?:
    | AndroidOneTimeOfferPrice
    | AndroidOneTimeOfferPrice[]
    | null;
  originalPriceAndroid?: string | null;
  price?: number | null;
  priceAmountMicros?: string | number | null;
  priceCurrencyCode?: string | null;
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

const formatStoreAmount = (amount: number, currency: string) => {
  if (currency === 'NGN') return formatNaira(amount);

  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return '';
  }
};

const firstAndroidOffer = (product: StoreProductPrice) => {
  const details = product.oneTimePurchaseOfferDetailsAndroid;
  return Array.isArray(details) ? details[0] : details;
};

const numericPrice = (
  product: StoreProductPrice,
  offer?: AndroidOneTimeOfferPrice | null,
) => {
  if (typeof product.price === 'number' && Number.isFinite(product.price)) {
    return product.price;
  }

  const micros = offer?.priceAmountMicros ?? product.priceAmountMicros;
  const numericMicros = typeof micros === 'string' ? Number(micros) : micros;
  return typeof numericMicros === 'number' && Number.isFinite(numericMicros)
    ? numericMicros / 1_000_000
    : null;
};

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
  const androidOffer = firstAndroidOffer(product);
  const currency = (
    product.currency ||
    androidOffer?.priceCurrencyCode ||
    product.priceCurrencyCode ||
    ''
  )
    .trim()
    .toUpperCase();
  const amount = numericPrice(product, androidOffer);
  const displayPrice = (
    product.displayPrice ||
    product.localizedPrice ||
    androidOffer?.formattedPrice ||
    product.formattedPrice ||
    product.originalPriceAndroid ||
    (amount !== null && currency ? formatStoreAmount(amount, currency) : '')
  ).trim();
  const expectedCurrency = expectedCurrencyForStorefront(storefront);

  if (!displayPrice || (expectedCurrency && currency !== expectedCurrency)) {
    return null;
  }

  if (
    expectedCurrency === 'NGN' &&
    /(^|\s)(?:US)?\$|\bUSD\b/i.test(displayPrice)
  ) {
    return amount === null ? null : formatNaira(amount);
  }

  return displayPrice;
};
