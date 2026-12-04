import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export const stateCookie = "registration-portal-oauth-state";
export const verifierCookie = "registration-portal-oauth-verifier";
export const pkce = () => {
  const verifier = randomBytes(32).toString("base64url");
  return {
    state: randomBytes(32).toString("base64url"),
    verifier,
    challenge: createHash("sha256").update(verifier).digest("base64url")
  };
};

export function portalConfig() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const clientId = process.env.REGISTRATION_OAUTH_CLIENT_ID;
  const clientSecret = process.env.REGISTRATION_OAUTH_CLIENT_SECRET;
  const callbackUrl = process.env.REGISTRATION_OAUTH_CALLBACK_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const jwtSecret = process.env.JWT_SECRET;
  if (!supabaseUrl || !clientId || !clientSecret || !callbackUrl || !serviceKey ||
      !jwtSecret || jwtSecret === "your-super-secret-jwt-key-change-in-production") return null;

  const callback = new URL(callbackUrl);
  if (callback.pathname !== "/api/auth/portal/callback" || callback.search || callback.hash ||
      (callback.protocol !== "https:" && !(callback.protocol === "http:" &&
        process.env.NODE_ENV !== "production" && callback.hostname === "localhost"))) return null;

  return { supabaseUrl, clientId, clientSecret, callbackUrl, serviceKey, jwtSecret, origin: callback.origin };
}

export function ssoResponse(location: string | URL) {
  const response = NextResponse.redirect(location, 303);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export function ssoCookies(secure: boolean) {
  return { httpOnly: true, secure, sameSite: "lax" as const, path: "/api/auth/portal", maxAge: 600 };
}

export function createPortalAdmin(config: NonNullable<ReturnType<typeof portalConfig>>) {
  return createClient(config.supabaseUrl, config.serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
}
