import { NextRequest, NextResponse } from "next/server";
import jwt from "jsonwebtoken";
import { jwtVerify } from "jose";
import { createPortalAdmin, portalConfig, ssoCookies, ssoResponse, stateCookie, verifierCookie } from "@/lib/portal-sso";

export async function GET(request: NextRequest) {
  const config = portalConfig();
  if (!config) return NextResponse.json({ error: "ยังไม่ได้ตั้งค่าล็อกอินผ่านหน้าเมนู" }, { status: 503 });

  const options = ssoCookies(config.origin.startsWith("https:"));
  function finish(path: string) {
    const response = ssoResponse(new URL(path, config!.origin));
    for (const name of [stateCookie, verifierCookie]) {
      response.cookies.set(name, "", { ...options, maxAge: 0 });
    }
    return response;
  }
  const fail = () => finish("/login?portal_error=1");

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const storedState = request.cookies.get(stateCookie)?.value;
  const verifier = request.cookies.get(verifierCookie)?.value;
  if (request.nextUrl.origin !== config.origin || !code || !state || state !== storedState || !verifier) return fail();

  try {
    const exchange = await fetch(new URL("/auth/v1/oauth/token", config.supabaseUrl), {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: "Basic " + Buffer.from(config.clientId + ":" + config.clientSecret).toString("base64")
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: config.callbackUrl,
        code_verifier: verifier
      })
    });
    if (!exchange.ok) return fail();
    const tokens = await exchange.json();
    if (typeof tokens.access_token !== "string") return fail();

    const admin = createPortalAdmin(config);
    const { data: identity, error: identityError } = await admin.auth.getUser(tokens.access_token);
    if (identityError || !identity.user) return fail();

    const { data: access, error: accessError } = await admin.from("portal_admins")
      .select("employee_id").eq("user_id", identity.user.id)
      .eq("role", "admin").eq("is_active", true).maybeSingle();
    if (accessError || !access) return fail();

    const { data: user, error: userError } = await admin.from("users")
      .select("id,employee_id,full_name,role").eq("employee_id", access.employee_id)
      .eq("is_active", true).eq("role", "admin").maybeSingle();
    if (userError || !user) return fail();

    const oldToken = request.cookies.get("auth-token")?.value;
    if (oldToken) {
      const prior = await jwtVerify(oldToken, new TextEncoder().encode(config.jwtSecret), { algorithms: ["HS256"] }).catch(() => null);
      if (prior?.payload.role === "allconnect_viewer") return fail();
    }

    const token = jwt.sign(
      { userId: user.id, employee_id: user.employee_id, role: user.role, full_name: user.full_name },
      config.jwtSecret,
      { expiresIn: "30m" }
    );
    const response = finish("/");
    response.cookies.set("auth-token", token, {
      httpOnly: true, secure: options.secure, sameSite: "lax", path: "/", maxAge: 1800
    });
    return response;
  } catch {
    return fail();
  }
}
