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
  jsonRepresentationIOS?: string | null;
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

type AppleJsonOffer = {
  currencyCode?: unknown;
  price?: unknown;
  priceFormatted?: unknown;
  type?: unknown;
};

type AppleJsonProduct = {
  attributes?: {
    icuLocale?: unknown;
    offers?: unknown;
  };
};

const nonEmptyString = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim() : '';

/**
 * StoreKit includes a JSON representation of Product as well as the typed
 * fields. Some react-native-iap/OpenIAP bridge combinations have returned the
 * product ID successfully while dropping one or more typed price fields. Use
 * Apple's own JSON payload as a fallback; never use backend reference prices
 * or currency conversion for the store button.
 */
const appleJsonPrice = (product: StoreProductPrice) => {
  if (!product.jsonRepresentationIOS) return null;

  try {
    const parsed = JSON.parse(product.jsonRepresentationIOS) as AppleJsonProduct;
    const offers = Array.isArray(parsed.attributes?.offers)
      ? (parsed.attributes?.offers as AppleJsonOffer[])
      : [];
    const offer =
      offers.find(item => nonEmptyString(item.type).toLowerCase() === 'buy') ??
      offers[0];
    const locale = nonEmptyString(parsed.attributes?.icuLocale);
    const localeCurrency = locale.match(/(?:^|@)currency=([A-Za-z]{3})(?:$|[;@])/i)?.[1];
    const rawPrice = offer?.price;
    const numeric =
      typeof rawPrice === 'number'
        ? rawPrice
        : typeof rawPrice === 'string'
          ? Number(rawPrice)
          : NaN;

    return {
      currency: (
        nonEmptyString(offer?.currencyCode) || localeCurrency || ''
      ).toUpperCase(),
      displayPrice: nonEmptyString(offer?.priceFormatted),
      price: Number.isFinite(numeric) ? numeric : null,
    };
  } catch {
    return null;
  }
};

const numericPrice = (
  product: StoreProductPrice,
  offer?: AndroidOneTimeOfferPrice | null,
  iosJsonPrice?: ReturnType<typeof appleJsonPrice>,
) => {
  if (typeof product.price === 'number' && Number.isFinite(product.price)) {
    return product.price;
  }

  const micros = offer?.priceAmountMicros ?? product.priceAmountMicros;
  const numericMicros = typeof micros === 'string' ? Number(micros) : micros;
  if (typeof numericMicros === 'number' && Number.isFinite(numericMicros)) {
    return numericMicros / 1_000_000;
  }

  return iosJsonPrice?.price ?? null;
};

/**
 * StoreKit/Google Play is the source of truth for both the amount and currency.
 * A store-provided formatted label must win over the separate storefront and
 * currency metadata: those bridge fields can arrive late or disagree briefly,
 * while the formatted label is the exact value the customer will see in the
 * purchase sheet. Never convert or relabel that value in the app.
 */
export const localizedStorePrice = (
  product: StoreProductPrice,
  storefront: string,
) => {
  const androidOffer = firstAndroidOffer(product);
  const iosJsonPrice = appleJsonPrice(product);
  const currency = (
    product.currency ||
    androidOffer?.priceCurrencyCode ||
    product.priceCurrencyCode ||
    iosJsonPrice?.currency ||
    ''
  )
    .trim()
    .toUpperCase();
  const amount = numericPrice(product, androidOffer, iosJsonPrice);
  const storeFormattedPrice = (
    product.displayPrice ||
    product.localizedPrice ||
    androidOffer?.formattedPrice ||
    product.formattedPrice ||
    product.originalPriceAndroid ||
    iosJsonPrice?.displayPrice ||
    ''
  ).trim();

  if (storeFormattedPrice) return storeFormattedPrice;
  if (amount !== null && currency) return formatStoreAmount(amount, currency) || null;

  // Last-resort bridge recovery: StoreKit's numeric price is already in the
  // active storefront's currency. This only supplies formatting when both the
  // formatted label and currency code were omitted; it performs no conversion.
  const expectedCurrency = expectedCurrencyForStorefront(storefront);
  return amount !== null && expectedCurrency
    ? formatStoreAmount(amount, expectedCurrency) || null
    : null;
};
