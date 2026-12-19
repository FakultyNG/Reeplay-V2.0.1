export interface IGeneric {
  status: number;
  message: string;
}

export interface IPagination {
  page: number;
  limit: number;
}

export interface ISignUpData {
  name: string;
  email: string;
  password: string;
}

export interface ISignUpDataResponse extends IGeneric {
  data: {
    _id: string;
    email: string;
    first_name: string;
    last_name: string;
    role: string;
  };
}

export interface IVerifyAcc {
  email: string;
  token: string;
}

export interface ILoginData {
  email: string;
  password: string;
}

export interface IAppleLoginData {
  identityToken: string;
  firstName?: string;
  lastName?: string;
}

export interface ILoginDataResponse extends IGeneric {
  data: LoginData;
}

export interface LoginData extends User {
  /** Prefer accessToken; some older responses only send `token`. */
  accessToken?: string;
  refreshToken?: string;
  token?: string;
}

export interface User {
  _id: string;
  email: string;
  role: string;
}

export interface IResetPasswordData {
  email: string;
  pin: string;
  password: string;
  cpassword: string;
}

export interface ICreatePIN {
  email: string;
  pin: string;
  cpin: string;
}

export interface IValideTokenResponse extends IGeneric {
  data: {
    valid: boolean;
    accessToken: string;
  };
}
