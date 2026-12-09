export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";

/** Hosts the stored photo/document links point at; anything else is refused. */
const DRIVE_HOSTS = new Set(["drive.google.com", "drive.usercontent.google.com"]);
/** A Drive file's thumbnail rarely changes for the same file id, so it is kept a week on the server. */
const SERVER_CACHE_SECONDS = 7 * 24 * 60 * 60;
const BROWSER_CACHE = "private, max-age=86400, stale-while-revalidate=604800";

/** The Drive file id in any of the stored link forms (?id=…, /file/d/…/view, /d/…). */
function extractDriveId(input: string): string | null {
  try {
    const u = new URL(input);
    if (u.protocol !== "https:" || !DRIVE_HOSTS.has(u.hostname)) return null;
    const id = u.searchParams.get("id") ?? u.pathname.match(/\/d\/([^/]+)/)?.[1] ?? null;
    return id && /^[\w-]+$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/** Signed-in proxy for Google Drive photos and documents, so thumbnails can be cached. */
export async function GET(req: NextRequest) {
  const token = req.cookies.get("auth-token")?.value;
  const secret = process.env.JWT_SECRET;
  if (!token) return fail("Unauthorized", 401);
  if (!secret) return fail("Server authentication is not configured", 500);
  try {
    await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ["HS256"] });
  } catch {
    return fail("Unauthorized", 401);
  }

  const u = req.nextUrl.searchParams.get("u");
  const isThumb = req.nextUrl.searchParams.get("thumb") === "1";
  const id = u ? extractDriveId(u) : null;
  if (!id) return fail("Only Google Drive file links are supported", 400);

  try {
    // Thumbnails go through Next's shared data cache (non-200 responses are not stored); full files
    // can exceed its 2 MB item limit, so they are fetched fresh and only cached by the browser.
    const res = isThumb
      ? await fetch(`https://drive.google.com/thumbnail?id=${id}`, { next: { revalidate: SERVER_CACHE_SECONDS } })
      : await fetch(`https://drive.google.com/uc?export=view&id=${id}`, { cache: "no-store" });
    if (!res.ok) return fail(`fetch failed ${res.status}`, 502);

    return new Response(await res.arrayBuffer(), {
      headers: {
        "Content-Type": res.headers.get("content-type") || "image/jpeg",
        "Cache-Control": BROWSER_CACHE,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return fail((e as Error)?.message ?? "unknown", 500);
  }
}
