import {apiCall} from './profile.api';
import {
  IAuthPaymentResponse,
  ICreatePaymentResponse,
  IPaymentCardDetailsResponse,
  IPaymentData,
  ITransactionHistoryResponse,
  IWalletResponse,
  InitPayment,
  VotePayments,
} from '@/types/api/payment.type';
import {IGeneric, IPagination} from '@/types/api/auth.types';

export type StoreProductConfig = {
  target: 'movie' | 'season';
  videoId: string;
  seasonId: string | null;
  accessDays: number;
  referencePrice: {amount: number; currency: 'USD'};
  products: {apple: string; google: string};
  accountTokens: {apple: string; google: string} | null;
};

export type StorePurchaseIntent = {
  intentId: string;
  provider: 'apple' | 'google';
  target: 'movie' | 'season';
  productId: string;
  videoId: string;
  seasonId: string | null;
  expiresAt: string;
  accountToken?: string;
};

export const getStoreProduct = async (videoId: string, seasonId?: string) =>
  await apiCall<IGeneric & {data: StoreProductConfig}>(baseApi =>
    baseApi.get(
      `/customers/shared/store-products/${videoId}${seasonId ? `?seasonId=${seasonId}` : ''}`,
    ),
  );

export const createStorePurchaseIntent = async (data: {
  provider: 'apple' | 'google';
  videoId: string;
  seasonId?: string;
}) =>
  await apiCall<IGeneric & {data: StorePurchaseIntent}>(baseApi =>
    baseApi.post('/customers/shared/store-purchases/intents', {
      ...data,
    }),
  );

export const verifyStorePurchase = async (data: {
  provider: 'apple' | 'google';
  intentId?: string;
  legacyPurchase?: boolean;
  recovery?: boolean;
  productId: string;
  transactionId?: string;
  purchaseToken?: string;
  videoId?: string;
  seasonId?: string;
}) =>
  await apiCall<
    IGeneric & {
      data: {
        entitlement: {accessEndsAt: string};
        duplicate?: boolean;
        recovered?: boolean;
      };
    }
  >(baseApi => baseApi.post('/customers/shared/store-purchases/verify', data));

export const handleCreatePayment = async (data: {
  reference: string;
  save_card: boolean;
}) =>
  await apiCall<ICreatePaymentResponse>(paymentApi =>
    paymentApi.post<ICreatePaymentResponse>(
      '/customers/payment/paystack/create-payment',
      data,
    ),
  );

export const handleAuthorizedPayment = async (
  data: {amount_charge: number},
) =>
await apiCall<IAuthPaymentResponse>(paymentApi =>
  paymentApi.post<IAuthPaymentResponse>(
    '/customers/shared/authorize-payment',
    data,
  ),
);

export const walletBalance = async () =>
  await apiCall<IWalletResponse>(paymentApi =>
    paymentApi.get<IWalletResponse>('/customers/shared/wallet'),
  );

export const shouldStore = async ({paymentId, shouldStore}:{paymentId:string, shouldStore:boolean}) =>
  await apiCall<IWalletResponse>(paymentApi =>
    paymentApi.get<IWalletResponse>(`/customers/shared/should-store/${paymentId}?shouldStore=${shouldStore}`),
  );

export const votePayments = async (data: VotePayments) =>
  await apiCall<IGeneric>(baseApi =>
    baseApi.post('/customers/livestream/vote/create-vote', data),
  );

export const initPayment = async (data: IPaymentData) =>
  await apiCall<InitPayment>(baseApi =>
    baseApi.post<InitPayment>('/customers/shared/initiate-payment', data),
  );

export const fetchStoredPaymentDetails = async () =>
  await apiCall<IPaymentCardDetailsResponse>(baseApi =>
    baseApi.get<IPaymentCardDetailsResponse>('/customers/shared/payment-details'),
  );

export const giftCardRedeem = async (code:string) =>
  await apiCall<IGeneric>(baseApi =>
    baseApi.get<IGeneric>(`/customers/giftcard/redeem?gift_code=${code}`),
  );

export const transactionHistory = async ({page,limit}:IPagination) =>
  await apiCall<ITransactionHistoryResponse>(baseApi =>
    baseApi.get<ITransactionHistoryResponse>(`/customers/shared/payment-history?page=${page}&limit=${limit}`),
  );
