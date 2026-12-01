import type { ReactNode } from "react";

export interface ProfileData {
  username: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
}

export interface Account extends ProfileData {
  id: string;
}

export type LoginMethod = "password" | "passkey" | "google";

export interface SecurityData {
  loginMethods: LoginMethod[];
  twoFactor: boolean;
}

export type SignInResult = (Account & { accessToken: string }) | { twoFactorRequired: true };

export interface FormProps {
  children: ReactNode;
  label: string;
  onSubmit: (values: FormData) => Promise<void>;
  onError?: () => void;
  success?: string;
}
