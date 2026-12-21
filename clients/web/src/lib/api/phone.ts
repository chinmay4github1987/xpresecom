import type { components } from "./schema";
import { request } from "./client";

export type OtpSent = components["schemas"]["OtpSent"];

export const requestPhoneOtp = (token: string, phone: string, f: typeof fetch = fetch) =>
  request<OtpSent>("POST", "/me/phone/otp", { body: { phone }, accessToken: token, fetchImpl: f });

export const verifyPhoneOtp = (token: string, phone: string, code: string, f: typeof fetch = fetch) =>
  request<components["schemas"]["PhoneVerified"]>("POST", "/me/phone/verify", { body: { phone, code }, accessToken: token, fetchImpl: f });
