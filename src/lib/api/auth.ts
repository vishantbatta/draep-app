/**
 * Auth API — anonymous session, OTP send/verify, session check, logout.
 * Mirrors be/app/api/auth.py
 */

import { apiGet, apiPatch, apiPost } from "./client";
import { withReferralToken } from "@/lib/referral";
import type {
  AnonymousSessionOut,
  OtpSendOut,
  OtpVerifyOut,
  SessionOut,
  UserOut,
} from "@/types/api";

export function createAnonymousSession(): Promise<AnonymousSessionOut> {
  return apiPost<AnonymousSessionOut>("/auth/anonymous", undefined, {
    skipAuth: true,
  });
}

export function exchangeLoginLink(token: string): Promise<OtpVerifyOut> {
  return apiPost<OtpVerifyOut>("/auth/login-link/exchange", { token }, {
    skipAuth: true,
  });
}

export function sendOtp(
  phone: string,
  countryCode = "+91",
): Promise<OtpSendOut> {
  return apiPost<OtpSendOut>("/auth/otp/send", { phone, country_code: countryCode });
}

export function verifyOtp(
  phone: string,
  otp: string,
  countryCode = "+91",
  orderId?: string | null,
  referralToken?: string | null,
): Promise<OtpVerifyOut> {
  // referral_token is added only when there is an invite (see lib/referral)
  return apiPost<OtpVerifyOut>(
    "/auth/otp/verify",
    withReferralToken(
      { phone, country_code: countryCode, otp, order_id: orderId ?? null },
      referralToken,
    ),
  );
}

/**
 * Complete login after the MSG91 widget verified the OTP in-browser.
 * `otpToken` is the one-time JWT from the widget's verify success callback
 * (see lib/msg91.ts); the backend re-verifies it with MSG91.
 */
export function verifyOtpWidget(
  phone: string,
  otpToken: string,
  countryCode = "+91",
  orderId?: string | null,
  referralToken?: string | null,
): Promise<OtpVerifyOut> {
  return apiPost<OtpVerifyOut>(
    "/auth/otp/widget/verify",
    withReferralToken(
      { phone, country_code: countryCode, otp_token: otpToken, order_id: orderId ?? null },
      referralToken,
    ),
  );
}

export function getSession(): Promise<SessionOut> {
  return apiGet<SessionOut>("/auth/session");
}

/**
 * Save the signed-in user's profile — first-login name + gender completion
 * (the OTP login auto-creates the row without them), or a name-only edit
 * from the account page (gender omitted → backend keeps the stored one).
 */
export function updateProfile(
  name: string,
  gender?: string | null,
): Promise<UserOut> {
  return apiPatch<UserOut>("/auth/me", gender ? { name, gender } : { name });
}

export function logout(): Promise<void> {
  return apiPost<void>("/auth/logout");
}
