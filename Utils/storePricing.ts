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

const displayedCurrency = (displayPrice: string) => {
  if (/(?:₦|\bNGN\b)/i.test(displayPrice)) return 'NGN';
  if (/(?:^|\s)(?:US)?\$|\bUSD\b/i.test(displayPrice)) return 'USD';
  return '';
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
  const displayPrice = (
    product.displayPrice ||
    product.localizedPrice ||
    androidOffer?.formattedPrice ||
    product.formattedPrice ||
    product.originalPriceAndroid ||
    iosJsonPrice?.displayPrice ||
    (amount !== null && currency ? formatStoreAmount(amount, currency) : '')
  ).trim();
  const expectedCurrency = expectedCurrencyForStorefront(storefront);
  const currencyShownByLabel = displayedCurrency(displayPrice);

  if (expectedCurrency) {
    // An explicit non-local currency must never be relabelled as local money.
    if (currency && currency !== expectedCurrency) return null;
    if (currencyShownByLabel && currencyShownByLabel !== expectedCurrency) {
      return currency === expectedCurrency && amount !== null
        ? formatStoreAmount(amount, expectedCurrency)
        : null;
    }

    if (displayPrice && (currency === expectedCurrency || currencyShownByLabel === expectedCurrency)) {
      return displayPrice;
    }

    // If the bridge omitted currency/label fields but StoreKit supplied its
    // numeric price, the active storefront determines that price's currency.
    // This is formatting only; no exchange-rate conversion is performed.
    if (amount !== null) return formatStoreAmount(amount, expectedCurrency);

    return null;
  }

  return displayPrice || (amount !== null && currency ? formatStoreAmount(amount, currency) : null);
};
