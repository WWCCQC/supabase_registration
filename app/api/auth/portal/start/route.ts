import { NextRequest, NextResponse } from "next/server";
import { pkce, portalConfig, ssoCookies, ssoResponse, stateCookie, verifierCookie } from "@/lib/portal-sso";

export async function GET(request: NextRequest) {
  const config = portalConfig();
  if (!config) return NextResponse.json({ error: "ยังไม่ได้ตั้งค่าล็อกอินผ่านหน้าเมนู" }, { status: 503 });
  if (request.nextUrl.origin !== config.origin) {
    return ssoResponse(new URL("/api/auth/portal/start", config.origin));
  }
  const { challenge, state, verifier } = pkce();
  const authorize = new URL("/auth/v1/oauth/authorize", config.supabaseUrl);
  authorize.search = new URLSearchParams({
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: config.callbackUrl,
    scope: "email",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256"
  }).toString();

  const response = ssoResponse(authorize);
  const options = ssoCookies(config.origin.startsWith("https:"));
  response.cookies.set(stateCookie, state, options);
  response.cookies.set(verifierCookie, verifier, options);
  return response;
}
