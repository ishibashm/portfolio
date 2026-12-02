import { cookies } from "next/headers";
import { isSameOrigin } from "@/lib/apiGuard";
import { readCookieFromHeader } from "@/lib/guide/guideForm";
import {
  GUIDE_MEMORY_COOKIE,
  GUIDE_PLAN_PURPOSES,
  GuideMemoryPlanError,
  guideMemoryConfig,
  isIsoDate,
  memoryCookieHeader,
  savePlan,
  type GuidePlanPurpose,
} from "@/lib/guide/guideMemory";
import {
  isKnownCityCode,
  searchCityCodes,
} from "@/lib/guide/guidePlanJudgment";

export const runtime = "nodejs";

const MAX_FORM_BODY_BYTES = 4096;
const REDIRECT_SAVED = "/annai/memory?saved=plan";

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

function redirect303(location: string, setCookie?: string): Response {
  const headers = new Headers({
    Location: location,
    "Cache-Control": "no-store",
  });
  if (setCookie) headers.set("Set-Cookie", setCookie);
  return new Response(null, { status: 303, headers });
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

function shortField(
  value: FormDataEntryValue | string | null | undefined,
): string | undefined {
  const s = String(value ?? "")
    .replace(/[\u0000-\u001f]/g, "")
    .trim()
    .slice(0, 40);
  return s || undefined;
}

function memoryRedirect(
  error: string,
  extra?: Record<string, string | undefined>,
): string {
  const sp = new URLSearchParams();
  sp.set("e", error);
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v) sp.set(k, v);
    }
  }
  return `/annai/memory?${sp.toString()}`;
}

type ReadFormResult =
  | { ok: true; form: URLSearchParams }
  | { ok: false; reason: "unsupported_media_type" | "too_large" | "bad_body" };

async function readFormWithinLimit(
  request: Request,
  maxBytes: number,
): Promise<ReadFormResult> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/x-www-form-urlencoded")) {
    return { ok: false, reason: "unsupported_media_type" };
  }
  const rawLength = request.headers.get("content-length");
  if (rawLength !== null) {
    const contentLength = Number(rawLength);
    if (!Number.isFinite(contentLength) || contentLength < 0) {
      return { ok: false, reason: "bad_body" };
    }
    if (contentLength > maxBytes) {
      return { ok: false, reason: "too_large" };
    }
  }
  if (!request.body) {
    return { ok: true, form: new URLSearchParams() };
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, reason: "too_large" };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, reason: "bad_body" };
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return {
    ok: true,
    form: new URLSearchParams(new TextDecoder().decode(bytes)),
  };
}

async function readExistingMemoryCookie(
  request: Request,
): Promise<string | undefined> {
  const fromHeader = readCookieFromHeader(
    request.headers.get("cookie"),
    GUIDE_MEMORY_COOKIE,
  );
  if (fromHeader !== undefined) return fromHeader;
  try {
    const store = await cookies();
    return store.get(GUIDE_MEMORY_COOKIE)?.value;
  } catch {
    return undefined;
  }
}

function resolveCityField(
  code: string | undefined,
  name: string | undefined,
):
  | { status: "ok"; code: string }
  | { status: "none" }
  | { status: "many"; codes: string[] }
  | { status: "missing" } {
  const trimmedCode = code?.trim() ?? "";
  if (/^\d{5}$/.test(trimmedCode) && isKnownCityCode(trimmedCode)) {
    return { status: "ok", code: trimmedCode };
  }
  const trimmedName = name?.trim() ?? "";
  if (!trimmedName) return { status: "missing" };
  const hits = searchCityCodes(trimmedName);
  if (hits.length === 1 && hits[0]) {
    return { status: "ok", code: hits[0].code };
  }
  if (hits.length > 1) {
    return { status: "many", codes: hits.map((h) => h.code) };
  }
  return { status: "none" };
}

export async function POST(request: Request): Promise<Response> {
  if (!checkSameOrigin(request)) {
    return jsonError(403, "forbidden");
  }

  const parsedBody = await readFormWithinLimit(request, MAX_FORM_BODY_BYTES);
  if (!parsedBody.ok) {
    if (parsedBody.reason === "unsupported_media_type") {
      return jsonError(415, "unsupported_media_type");
    }
    if (parsedBody.reason === "too_large") {
      return jsonError(413, "payload_too_large");
    }
    return jsonError(400, "bad_request");
  }

  const form = parsedBody.form;
  const start = form.get("start")?.trim() ?? "";
  const end = form.get("end")?.trim() || start;
  const rawPurpose = form.get("purpose")?.trim() ?? "move";
  const purpose: GuidePlanPurpose = (
    GUIDE_PLAN_PURPOSES as readonly string[]
  ).includes(rawPurpose)
    ? (rawPurpose as GuidePlanPurpose)
    : "move";
  const destNameEcho = shortField(form.get("dest_name"));
  const originNameEcho = shortField(form.get("origin_name"));
  const destCodeEcho = isKnownCityCode(form.get("dest")?.trim() ?? "")
    ? form.get("dest")!.trim()
    : undefined;
  const originCodeEcho = isKnownCityCode(form.get("origin")?.trim() ?? "")
    ? form.get("origin")!.trim()
    : undefined;
  const echo: Record<string, string | undefined> = {
    start: isIsoDate(start) ? start : undefined,
    end: isIsoDate(end) ? end : undefined,
    purpose,
    dest: destCodeEcho,
    dest_name: destNameEcho,
    origin: originCodeEcho,
    origin_name: originNameEcho,
  };

  if (form.get("consent")?.trim() !== "yes") {
    return redirect303(memoryRedirect("plans_consent", echo));
  }

  if (!guideMemoryConfig(process.env).enabled) {
    return redirect303("/annai/memory");
  }

  const destResolved = resolveCityField(
    form.get("dest") ?? undefined,
    form.get("dest_name") ?? undefined,
  );
  if (destResolved.status === "missing" || destResolved.status === "none") {
    return redirect303(memoryRedirect("dest_none", echo));
  }
  if (destResolved.status === "many") {
    return redirect303(
      memoryRedirect("dest_many", {
        ...echo,
        dc: destResolved.codes.join(","),
      }),
    );
  }

  const rememberOrigin = form.get("remember_origin")?.trim() === "yes";
  let origin: string | undefined;
  if (rememberOrigin) {
    const originResolved = resolveCityField(
      form.get("origin") ?? undefined,
      form.get("origin_name") ?? undefined,
    );
    if (
      originResolved.status === "missing" ||
      originResolved.status === "none"
    ) {
      return redirect303(memoryRedirect("origin_none", echo));
    }
    if (originResolved.status === "many") {
      return redirect303(
        memoryRedirect("origin_many", {
          ...echo,
          oc: originResolved.codes.join(","),
          dest: destResolved.code,
        }),
      );
    }
    origin = originResolved.code;
  }

  try {
    const saved = await savePlan({
      cookieValue: await readExistingMemoryCookie(request),
      consent: true,
      plan: {
        start,
        end,
        dest: destResolved.code,
        purpose,
        ...(origin ? { origin } : {}),
      },
    });
    return redirect303(REDIRECT_SAVED, memoryCookieHeader(saved.cookieValue));
  } catch (err) {
    if (err instanceof GuideMemoryPlanError) {
      if (err.code === "guide_memory_plan_past") {
        return redirect303(memoryRedirect("past", echo));
      }
      if (err.code === "guide_memory_plan_full") {
        return redirect303(memoryRedirect("full", echo));
      }
    }
    return redirect303(memoryRedirect("invalid", echo));
  }
}
