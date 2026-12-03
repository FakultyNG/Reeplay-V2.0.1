import {useCallback, useEffect, useRef, useState} from 'react';
import {AppState, Platform} from 'react-native';
import {
  ErrorCode,
  fetchProducts as fetchStoreProducts,
  finishTransaction as finishStoreTransaction,
  getAvailablePurchases,
  getPendingTransactionsIOS,
  getStorefront,
  Purchase,
  useIAP,
} from 'react-native-iap';
import {
  createStorePurchaseIntent,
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
type PendingPurchase = Target & {
  productId: string;
  intentId?: string;
  accountToken?: string;
};
type ProcessPurchaseOptions = {recovery?: boolean; silent?: boolean};

const productConfigCache = new Map<string, StoreProductConfig>();
const productConfigRequests = new Map<string, Promise<StoreProductConfig>>();
const displayPriceCache = new Map<string, string>();
const PRICE_FETCH_ATTEMPTS = 6;
const processingPurchases = new Map<string, Promise<boolean>>();

const isAlreadyOwnedError = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  error.code === ErrorCode.AlreadyOwned;

const isDuplicatePurchaseError = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  error.code === 'duplicate-purchase';

const googleProfileId = (purchase: Purchase) =>
  'obfuscatedProfileIdAndroid' in purchase
    ? purchase.obfuscatedProfileIdAndroid?.trim() || undefined
    : undefined;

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
  let productWasFound = false;

  for (let attempt = 0; attempt < PRICE_FETCH_ATTEMPTS; attempt += 1) {
    const storeProducts = await fetchStoreProducts({
      skus: [productId],
      type: 'in-app',
    }).catch(() => []);
    const product = storeProducts?.find(item => item.id === productId);
    productWasFound ||= Boolean(product);

    if (product) {
      // Storefront can become available or change while StoreKit initializes.
      // Read it again after the product query so the price and cache key describe
      // the same active App Store account.
      const latestStorefront = await currentStorefront();
      if (latestStorefront !== 'UNKNOWN') storefront = latestStorefront;

      // StoreKit's Product already contains the authoritative localized amount
      // and currency. A storefront lookup can briefly be unavailable during
      // startup, so UNKNOWN must not suppress an otherwise valid StoreKit price.
      const displayPrice = localizedStorePrice(
        product as StoreProductPrice,
        storefront,
      );
      if (displayPrice) return {displayPrice, storefront};
    }

    if (attempt + 1 < PRICE_FETCH_ATTEMPTS) {
      // StoreKit/Play Billing can still be warming up immediately after app
      // launch. Retry automatically with a short bounded backoff while the
      // button remains empty; the user should not have to trigger a refresh.
      await wait(Math.min(300 * 2 ** attempt, 3_000));
    }
  }

  if (!productWasFound) {
    throw new Error(
      Platform.OS === 'ios'
        ? 'This title is not available from the App Store right now.'
        : 'This title is not available from Google Play right now.',
    );
  }

  throw new Error(
    Platform.OS === 'ios'
      ? 'The App Store is refreshing your local price. Please try again.'
      : 'Google Play is refreshing your local price. Please try again.',
  );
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

export const useStorePurchase = (
  onGranted?: (target: Target) => void | Promise<void>,
) => {
  const [displayPrice, setDisplayPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const pendingRef = useRef<PendingPurchase | null>(null);
  const [storefrontRefresh, setStorefrontRefresh] = useState(0);
  const loadSequenceRef = useRef(0);
  const googleRecoveryRef = useRef<Promise<void> | null>(null);

  const processPurchase = useCallback((
    purchase: Purchase,
    fallbackPending: PendingPurchase | null = pendingRef.current,
    options: ProcessPurchaseOptions = {},
  ) => {
    const purchaseKey = purchase.purchaseToken ?? purchase.transactionId ?? purchase.id;
    const inFlight = processingPurchases.get(purchaseKey);
    if (inFlight) {
      if (!fallbackPending) return inFlight;
      return inFlight.then(async granted => {
        if (granted) await onGranted?.(fallbackPending);
        return granted;
      });
    }

    const provider = Platform.OS === 'ios' ? 'apple' : 'google';
    const storeIntentId = provider === 'google' ? googleProfileId(purchase) : undefined;
    const intentId = storeIntentId ?? fallbackPending?.intentId;
    if (fallbackPending && purchase.productId !== fallbackPending.productId) {
      return Promise.resolve(false);
    }
    if (provider === 'apple' && !fallbackPending) return Promise.resolve(false);

    const operation = (async () => {
      let completed = false;
      try {
        const verified = await verifyStorePurchase({
          provider,
          intentId,
          legacyPurchase: provider === 'google' && !storeIntentId,
          recovery: provider === 'google' && options.recovery,
          productId: purchase.productId,
          transactionId: provider === 'apple' ? purchase.transactionId ?? purchase.id : undefined,
          purchaseToken: purchase.purchaseToken ?? undefined,
          // Include the selected target for legacy unfinished purchases whose
          // older store transaction has no content-order profile ID. New
          // purchases remain bound to their signed/store order token.
          videoId: fallbackPending?.videoId,
          seasonId: fallbackPending?.seasonId,
        });
        if (!verified.ok) throw new Error(verified.data?.message || 'Purchase verification failed');
        // The backend has already durably granted access at this point. Update
        // the initiating surface immediately rather than waiting for store
        // acknowledgement/consumption or a manual content refresh.
        if (fallbackPending) {
          try {
            await onGranted?.(fallbackPending);
          } catch {
            // A UI refresh failure must not prevent acknowledgement of a valid
            // store transaction. Focus/refresh checks will reconcile it later.
          }
        }
        // Google one-time products are reusable consumables. This must run only
        // after Railway has verified the token and durably granted entitlement.
        await finishStoreTransaction({purchase, isConsumable: true});
        completed = true;
        if (!options.silent) ToastNotification('success', 'Access unlocked for 30 days');
        return true;
      } catch (error) {
        if (!options.silent) {
          ToastNotification(
            'error',
            error instanceof Error ? error.message : 'Purchase verification failed',
          );
        }
        return false;
      } finally {
        if (
          completed &&
          pendingRef.current?.productId === purchase.productId &&
          (!intentId || pendingRef.current.intentId === intentId)
        ) {
          pendingRef.current = null;
        }
        processingPurchases.delete(purchaseKey);
        setBusy(false);
      }
    })();
    processingPurchases.set(purchaseKey, operation);
    return operation;
  }, [onGranted]);

  const recoverOwnedPurchase = useCallback(async (
    pending: PendingPurchase | null = pendingRef.current,
    silent = false,
  ) => {
    if (!pending) throw new Error('No purchase order is available to restore');
    const purchases = await getAvailablePurchases();
    const owned = purchases.find(purchase => purchase.productId === pending.productId);
    if (!owned) throw new Error('Google Play could not find the unfinished purchase');
    // Keep the current intent as a fallback for a genuinely legacy purchase
    // that has neither a durable backend record nor a Play profile ID. The
    // backend checks the token's durable record first, so an already-granted
    // purchase can never be reassigned to this newly selected title.
    const recovered = await processPurchase(owned, pending, {
      recovery: true,
      silent: true,
    });
    if (!recovered) {
      throw new Error('The previous Google Play purchase could not be completed');
    }
    if (!silent) {
      ToastNotification(
        'success',
        'Previous purchase completed. You can now buy this title.',
      );
    }
  }, [processPurchase]);

  const recoverGoogleAlreadyOwned = useCallback((pending: PendingPurchase | null) => {
    if (googleRecoveryRef.current) return googleRecoveryRef.current;

    const operation = recoverOwnedPurchase(pending)
      .catch(recoveryError => {
        ToastNotification(
          'error',
          recoveryError instanceof Error
            ? recoveryError.message
            : 'The unfinished purchase could not be restored',
        );
        throw recoveryError;
      })
      .finally(() => {
        googleRecoveryRef.current = null;
        setBusy(false);
      });
    googleRecoveryRef.current = operation;
    return operation;
  }, [recoverOwnedPurchase]);

  const recoverPendingApplePurchase = useCallback(async (
    pending: PendingPurchase | null = pendingRef.current,
    silent = false,
  ) => {
    if (!pending) return false;
    const purchases = await getPendingTransactionsIOS();
    const owned = purchases.find(purchase => purchase.productId === pending.productId);
    if (!owned) return false;
    const recovered = await processPurchase(owned, pending, {recovery: true, silent});
    return recovered;
  }, [processPurchase]);

  const {connected, requestPurchase} = useIAP({
    onPurchaseSuccess: purchase => {
      const pending = pendingRef.current;
      // Each featured card owns a hook instance and receives the native event.
      // Only the instance that created this order should verify it and update
      // its content button; orphaned transactions are handled by recovery.
      if (!pending || pending.productId !== purchase.productId) return;
      void processPurchase(purchase, pending);
    },
    onPurchaseError: error => {
      if (Platform.OS === 'ios' && isDuplicatePurchaseError(error)) {
        void recoverPendingApplePurchase(pendingRef.current, true).finally(() => {
          setBusy(false);
        });
        return;
      }
      if (Platform.OS === 'android' && isAlreadyOwnedError(error)) {
        void recoverGoogleAlreadyOwned(pendingRef.current).catch(() => undefined);
        return;
      }
      if (error.code !== 'user-cancelled') ToastNotification('error', error.message);
      pendingRef.current = null;
      setBusy(false);
    },
  });

  useEffect(() => {
    if (!connected || Platform.OS !== 'android') return;
    let active = true;
    void getAvailablePurchases()
      .then(async purchases => {
        for (const purchase of purchases) {
          if (!active || !purchase.purchaseToken) continue;
          await processPurchase(purchase, null, {recovery: true, silent: true});
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [connected, processPurchase]);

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

      if (Platform.OS === 'ios') {
        // Recover transactions left unfinished by older builds before creating
        // a new order. The selected title supplies the missing legacy target;
        // all new transactions use a durable title-specific intent below.
        const legacyPending = {...target, productId};
        if (await recoverPendingApplePurchase(legacyPending)) return;
      }

      const provider = Platform.OS === 'ios' ? 'apple' : 'google';
      const intentResponse = await createStorePurchaseIntent({provider, ...target});
      if (!intentResponse.ok || !intentResponse.data) {
        throw new Error(intentResponse.data?.message || 'Could not prepare this purchase');
      }
      const intent = intentResponse.data.data;
      if (intent.productId !== productId || intent.provider !== provider) {
        throw new Error('Store product does not match this content');
      }
      if (provider === 'apple' && !intent.accountToken) {
        throw new Error('Apple purchase order is missing its account token');
      }

      const pending = {
        ...target,
        productId,
        intentId: intent.intentId,
        accountToken: intent.accountToken,
      };
      pendingRef.current = pending;
      await requestPurchase({
        type: 'in-app',
        request: {
          apple: {sku: productId, appAccountToken: pending.accountToken},
          google: {
            skus: [productId],
            obfuscatedAccountId: nextConfig.accountTokens.google,
            obfuscatedProfileId: pending.intentId,
          },
        },
      });
    } catch (error) {
      if (Platform.OS === 'android' && isAlreadyOwnedError(error)) {
        await recoverGoogleAlreadyOwned(pendingRef.current).catch(() => undefined);
        return;
      }
      pendingRef.current = null;
      setBusy(false);
      if (launch) {
        ToastNotification(
          'error',
          error instanceof Error ? error.message : 'Store pricing is unavailable',
        );
      }
    }
  }, [
    connected,
    recoverGoogleAlreadyOwned,
    recoverOwnedPurchase,
    recoverPendingApplePurchase,
    requestPurchase,
    storefrontRefresh,
  ]);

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
