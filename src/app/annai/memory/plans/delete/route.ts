import { cookies } from "next/headers";
import { isSameOrigin } from "@/lib/apiGuard";
import { readCookieFromHeader } from "@/lib/guide/guideForm";
import {
  GUIDE_MEMORY_COOKIE,
  deletePlan,
  guideMemoryConfig,
} from "@/lib/guide/guideMemory";

export const runtime = "nodejs";

const MAX_FORM_BODY_BYTES = 1024;
const REDIRECT_DELETED = "/annai/memory?deleted=plan";
const REDIRECT_MEMORY = "/annai/memory";

function checkSameOrigin(request: Request): boolean {
  let host = "";
  try {
    host = new URL(request.url).host;
  } catch {
    host = "";
  }
  return isSameOrigin({
    headers: request.headers,
    nextUrl: { host },
  });
}

function redirect303(location: string): Response {
  return new Response(null, {
    status: 303,
    headers: { Location: location, "Cache-Control": "no-store" },
  });
}

function jsonError(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function POST(request: Request): Promise<Response> {
  if (!checkSameOrigin(request)) {
    return jsonError(403, "forbidden");
  }
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/x-www-form-urlencoded")) {
    return jsonError(415, "unsupported_media_type");
  }
  const rawLength = request.headers.get("content-length");
  if (rawLength !== null) {
    const contentLength = Number(rawLength);
    if (!Number.isFinite(contentLength) || contentLength < 0) {
      return jsonError(400, "bad_request");
    }
    if (contentLength > MAX_FORM_BODY_BYTES) {
      return jsonError(413, "payload_too_large");
    }
  }
  const text = await request.text();
  if (text.length > MAX_FORM_BODY_BYTES) {
    return jsonError(413, "payload_too_large");
  }
  const form = new URLSearchParams(text);
  const planId = form.get("plan_id")?.trim() ?? "";
  if (!/^[a-f0-9]{12}$/.test(planId)) {
    return redirect303(REDIRECT_MEMORY);
  }
  if (!guideMemoryConfig(process.env).enabled) {
    return redirect303(REDIRECT_MEMORY);
  }

  const fromHeader = readCookieFromHeader(
    request.headers.get("cookie"),
    GUIDE_MEMORY_COOKIE,
  );
  let cookieValue = fromHeader;
  if (cookieValue === undefined) {
    try {
      const store = await cookies();
      cookieValue = store.get(GUIDE_MEMORY_COOKIE)?.value;
    } catch {
      cookieValue = undefined;
    }
  }

  const result = await deletePlan({ cookieValue, planId });
  if ("status" in result) {
    return redirect303(REDIRECT_MEMORY);
  }
  return redirect303(REDIRECT_DELETED);
}
