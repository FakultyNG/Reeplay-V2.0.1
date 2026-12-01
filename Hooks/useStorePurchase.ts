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
  normalizeStorefront,
  storePriceCacheKey,
  StorePriceTarget,
} from '@/Utils/storePricing';

type Target = StorePriceTarget;

const productConfigCache = new Map<string, StoreProductConfig>();
const productConfigRequests = new Map<string, Promise<StoreProductConfig>>();
const displayPriceCache = new Map<string, string>();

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

async function loadProductConfig(target: Target) {
  const key = productConfigKey(target);
  const cached = productConfigCache.get(key);
  if (cached) return cached;

  const inFlight = productConfigRequests.get(key);
  if (inFlight) return inFlight;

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
      setDisplayPrice('');
      setStorefrontRefresh(value => value + 1);
    });
    return () => subscription.remove();
  }, []);

  const load = useCallback(async (target: Target, launch = false) => {
    // Re-reading the storefront is important on iOS: Apple localizes products
    // by App Store account storefront, not by IP address or device locale.
    const storefront = await currentStorefront();
    const cacheKey = `${storePriceCacheKey(
      Platform.OS,
      target,
      storefront,
    )}:refresh-${storefrontRefresh}`;
    const cachedPrice = displayPriceCache.get(cacheKey);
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
      nextConfig = await loadProductConfig(target);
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
      const storeProducts = await fetchStoreProducts({
        skus: [productId],
        type: 'in-app',
      });
      const product = storeProducts?.find(item => item.id === productId);
      if (!product?.displayPrice) {
        throw new Error('Store pricing is unavailable');
      }

      displayPriceCache.set(cacheKey, product.displayPrice);
      setDisplayPrice(product.displayPrice);
      if (!launch) {
        setBusy(false);
        return;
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
    (target: Target) => load(target, true),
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
