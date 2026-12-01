import {useCallback, useEffect, useRef, useState} from 'react';
import {AppState, Platform} from 'react-native';
import {
  fetchProducts as fetchStoreProducts,
  finishTransaction as finishStoreTransaction,
  getStorefront,
  Purchase,
  useIAP,
} from 'react-native-iap';
import {
  getStoreProduct,
  StoreProductConfig,
  verifyStorePurchase,
} from '@/api/payment.api';
import ToastNotification from '@/components/ToastNotifications';
import {
  localizedStorePrice,
  normalizeStorefront,
  storePriceCacheKey,
  StoreProductPrice,
  StorePriceTarget,
} from '@/Utils/storePricing';
import {requireRegisteredUser} from '@/Utils/guestAccess';

type Target = StorePriceTarget;

const productConfigCache = new Map<string, StoreProductConfig>();
const productConfigRequests = new Map<string, Promise<StoreProductConfig>>();
const displayPriceCache = new Map<string, string>();
const IOS_PRICE_FETCH_ATTEMPTS = 3;

const wait = (milliseconds: number) =>
  new Promise<void>(resolve => setTimeout(resolve, milliseconds));

const productConfigKey = (target: Target) =>
  `${target.videoId}:${target.seasonId ?? ''}`;

const currentStorefront = async () => {
  if (Platform.OS !== 'ios') return Platform.OS;
  try {
    return normalizeStorefront(await getStorefront());
  } catch {
    return 'UNKNOWN';
  }
};

const fetchLocalizedProduct = async (
  productId: string,
  initialStorefront: string,
) => {
  let storefront = initialStorefront;
  const attempts = Platform.OS === 'ios' ? IOS_PRICE_FETCH_ATTEMPTS : 1;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const storeProducts = await fetchStoreProducts({
      skus: [productId],
      type: 'in-app',
    });
    const product = storeProducts?.find(item => item.id === productId);
    if (!product) throw new Error('Store pricing is unavailable');

    // Storefront can become available or change while StoreKit initializes.
    // Read it again after the product query so the price and cache key describe
    // the same active App Store account.
    const latestStorefront = await currentStorefront();
    if (latestStorefront !== 'UNKNOWN') storefront = latestStorefront;

    const displayPrice =
      Platform.OS === 'ios' && storefront === 'UNKNOWN'
        ? null
        : localizedStorePrice(product as StoreProductPrice, storefront);
    if (displayPrice) return {displayPrice, storefront};

    if (attempt + 1 < attempts) await wait(250 * (attempt + 1));
  }

  throw new Error('The App Store is refreshing your local price. Please try again.');
};

async function loadProductConfig(target: Target, forceRefresh = false) {
  const key = productConfigKey(target);
  const cached = productConfigCache.get(key);
  if (!forceRefresh && cached) return cached;

  const inFlight = productConfigRequests.get(key);
  if (!forceRefresh && inFlight) return inFlight;

  const request = getStoreProduct(target.videoId, target.seasonId).then(response => {
    if (!response.ok || !response.data) {
      throw new Error(response.data?.message || 'Store pricing is unavailable');
    }
    const config = response.data.data;
    productConfigCache.set(key, config);
    return config;
  });
  productConfigRequests.set(key, request);
  try {
    return await request;
  } finally {
    productConfigRequests.delete(key);
  }
}

export const useStorePurchase = (onGranted?: () => void | Promise<void>) => {
  const [displayPrice, setDisplayPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const pendingRef = useRef<(Target & {productId: string}) | null>(null);
  const [storefrontRefresh, setStorefrontRefresh] = useState(0);
  const loadSequenceRef = useRef(0);

  const onPurchaseSuccess = useCallback(async (purchase: Purchase) => {
    const pending = pendingRef.current;
    if (!pending || purchase.productId !== pending.productId) return;
    try {
      const provider = Platform.OS === 'ios' ? 'apple' : 'google';
      const verified = await verifyStorePurchase({
        provider,
        productId: pending.productId,
        transactionId: provider === 'apple' ? purchase.transactionId ?? purchase.id : undefined,
        purchaseToken: provider === 'google' ? purchase.purchaseToken ?? undefined : undefined,
        videoId: pending.videoId,
        seasonId: pending.seasonId,
      });
      if (!verified.ok) throw new Error(verified.data?.message || 'Purchase verification failed');
      await finishStoreTransaction({purchase, isConsumable: true});
      ToastNotification('success', 'Access unlocked for 30 days');
      await onGranted?.();
    } catch (error) {
      ToastNotification('error', error instanceof Error ? error.message : 'Purchase verification failed');
    } finally {
      pendingRef.current = null;
      setBusy(false);
    }
  }, [onGranted]);

  const {connected, requestPurchase} = useIAP({
    onPurchaseSuccess,
    onPurchaseError: error => {
      if (error.code !== 'user-cancelled') ToastNotification('error', error.message);
      pendingRef.current = null;
      setBusy(false);
    },
  });

  useEffect(() => {
    const subscription = AppState.addEventListener('change', nextState => {
      if (nextState !== 'active') return;
      loadSequenceRef.current += 1;
      setDisplayPrice('');
      setStorefrontRefresh(value => value + 1);
    });
    return () => subscription.remove();
  }, []);

  const load = useCallback(async (target: Target, launch = false) => {
    const loadSequence = ++loadSequenceRef.current;
    // Re-reading the storefront is important on iOS: Apple localizes products
    // by App Store account storefront, not by IP address or device locale.
    const storefront = await currentStorefront();
    const initialCacheKey = `${storePriceCacheKey(
      Platform.OS,
      target,
      storefront,
    )}:refresh-${storefrontRefresh}`;
    const cachedPrice = displayPriceCache.get(initialCacheKey);
    setDisplayPrice(cachedPrice ?? '');

    if (!connected) {
      if (launch) {
        ToastNotification('info', 'Connecting to the app store. Please try again.');
      }
      return;
    }
    setBusy(launch);
    let nextConfig: StoreProductConfig;
    try {
      // Price preparation is allowed for guests. A purchase always refreshes
      // the config after sign-in so cached guest metadata can never be used as
      // authenticated account-token data.
      nextConfig = await loadProductConfig(target, launch);
    } catch (error) {
      setBusy(false);
      if (launch) {
        ToastNotification(
          'error',
          error instanceof Error ? error.message : 'Store pricing is unavailable',
        );
      }
      return;
    }
    const productId = Platform.OS === 'ios' ? nextConfig.products.apple : nextConfig.products.google;
    try {
      // Query the native store directly. useIAP merges products by ID, which can
      // retain the old localized Product after the user changes storefronts.
      const localizedProduct = await fetchLocalizedProduct(productId, storefront);
      if (loadSequence !== loadSequenceRef.current) return;

      const localizedCacheKey = `${storePriceCacheKey(
        Platform.OS,
        target,
        localizedProduct.storefront,
      )}:refresh-${storefrontRefresh}`;
      displayPriceCache.set(localizedCacheKey, localizedProduct.displayPrice);
      setDisplayPrice(localizedProduct.displayPrice);
      if (!launch) {
        setBusy(false);
        return;
      }

      if (!nextConfig.accountTokens) {
        throw new Error('Sign in to purchase this content');
      }

      pendingRef.current = {...target, productId};
      await requestPurchase({
        type: 'in-app',
        request: {
          apple: {sku: productId, appAccountToken: nextConfig.accountTokens.apple},
          google: {skus: [productId], obfuscatedAccountId: nextConfig.accountTokens.google},
        },
      });
    } catch (error) {
      pendingRef.current = null;
      setBusy(false);
      if (launch) {
        ToastNotification(
          'error',
          error instanceof Error ? error.message : 'Store pricing is unavailable',
        );
      }
    }
  }, [connected, requestPurchase, storefrontRefresh]);

  const prepare = useCallback(
    (target: Target) => load(target, false),
    [load],
  );
  const purchase = useCallback(
    (target: Target) => {
      if (!requireRegisteredUser()) return Promise.resolve();
      return load(target, true);
    },
    [load],
  );

  return {
    connected,
    busy,
    displayPrice,
    prepare,
    purchase,
  };
};
