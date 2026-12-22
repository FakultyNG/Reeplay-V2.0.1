import {
  ICreatePIN,
  IAppleLoginData,
  IGeneric,
  ILoginData,
  ILoginDataResponse,
  IResetPasswordData,
  ISignUpData,
  ISignUpDataResponse,
  IValideTokenResponse,
  IVerifyAcc,
} from '@/types/api/auth.types';
import {BASE_URL} from '@env';
import {create} from 'apisauce';
import { apiCall } from './httpClient';


export const baseApi = create({
  baseURL: BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  // Transactional email providers can occasionally take longer than ordinary
  // API calls. Do not abandon a successful account creation while its
  // verification message is being accepted for delivery.
  timeout: 30000,
  timeoutErrorMessage: 'Request Timed Out',
});

export const handleSignUpAPI = async (data: ISignUpData) =>
  await baseApi.post<ISignUpDataResponse>(`/customers/signup`, data);

export const handleLoginAPI = async (data: ILoginData) =>
  await baseApi.post<ILoginDataResponse>(`/customers/general-signin`, data);

export const handleAppleLoginAPI = async (data: IAppleLoginData) =>
  await baseApi.post<ILoginDataResponse>(`/customers/apple-signin`, data);

export const handleGoogleLoginAPI = async (data: {idToken: string}) =>
  await baseApi.post<ILoginDataResponse>(`/customers/google-signin`, data);

export const verifyAccount = async (data: IVerifyAcc) =>
  await baseApi.post<ILoginDataResponse>(
    `/customers/signup/verifyaccount`,
    data,
  );

export const resendToken = async (data: {email: string}) =>
  await baseApi.post<IGeneric>(`/customers/pass-reset/get-token`, data);

export const resendVerificationToken = async (data: {
  email: string;
  token: string;
}) =>
  await baseApi.get<IGeneric>(
    `/customers/verification/get-token?email=${data.email}`,
    data,
  );

export const resetPassword = async (data: IResetPasswordData) =>
  await baseApi.post<IGeneric>(`/customers/pass-reset/change-pass`, data);

export const resetPIN = async (data:{email:string}) =>
  await baseApi.get<IGeneric>(`/customers/pin-reset/${data.email}`);

export const handleCreatePIN = async (data: ICreatePIN) =>
  await apiCall<IGeneric>(authApi =>
    authApi.post<IGeneric>(`/customers/signup/createpin`, data),
  );

export const validateToken = async (token: string) =>
  await baseApi.get<IValideTokenResponse>(
    `/customers/general/validate-token?token=${token}`,
  );

export const validateReefreshToken = async (token: string) =>
  await baseApi.get<IValideTokenResponse>(
    `/customers/general/validate-reftoken?token=${token}`,
  );

export const refreshToken = async (token: string) =>
  await baseApi.get<IValideTokenResponse>(
    `/customers/general/renew-accesstoken?ref_token=${token}`,
  );

