import { NextResponse } from "next/server";
import statsJson from "@/data/appraisalStats.json";
import {
  appraiseFromStats,
  candidatesNearby,
  type AppraisalStats,
} from "@/utils/appraisalStats";
import type { SubjectProperty } from "@/utils/appraisal";

export const dynamic = "force-dynamic";
/*
 * 本番 DB の property_transactions は空で、生データ約 2 GB は無料枠に
 * 入りません。箱で成約を区画・築年・面積帯ごとに集計して JSON にし、
 * コミットしています。訪問時に DB を叩かず、この JSON から査定します。
 */
type Body = {
  lat?: unknown;
  lon?: unknown;
  areaSqm?: unknown;
  builtYear?: unknown;
  askingPrice?: unknown;
};
function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() && Number.isFinite(Number(v)))
    return Number(v);
  return null;
}
function readSubject(body: Body): SubjectProperty | string {
  const lat = num(body.lat);
  const lon = num(body.lon);
  const areaSqm = num(body.areaSqm);
  if (lat === null || lon === null) return "場所を指定してください。";
  if (lat < 20 || lat > 46 || lon < 122 || lon > 154)
    return "日本の範囲外の座標です。";
  if (areaSqm === null || areaSqm <= 0)
    return "専有面積を入れてください（㎡）。";
  if (areaSqm > 1000) return "専有面積が大きすぎます。";
  const builtYear = num(body.builtYear);
  const askingPrice = num(body.askingPrice);
  // 0 年などの入力を西暦 0 年と扱わず、築年不明として条件を外す。
  return {
    lat,
    lon,
    areaSqm,
    builtYear: builtYear !== null && builtYear > 1800 ? builtYear : null,
    askingPrice: askingPrice !== null && askingPrice > 0 ? askingPrice : null,
  };
}

export async function POST(request: Request) {
  let body: Body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: "JSON として読めませんでした。" },
      { status: 400 },
    );
  }
  const subject = readSubject(body);
  if (typeof subject === "string")
    return NextResponse.json(
      { success: false, error: subject },
      { status: 400 },
    );
  const stats = statsJson as AppraisalStats;
  const appraisal = appraiseFromStats(subject, stats);
  const nearbyCount = candidatesNearby(subject, stats);
  return NextResponse.json({
    success: true,
    data: {
      appraisal,
      candidatesNearby: nearbyCount,
      years: { from: stats.period.fromYear, to: stats.period.toYear },
      period: stats.period,
      // 集計 JSON そのものがあるか。周辺に成約が無いことは candidatesNearby で分かる。
      dataAvailable: stats.count > 0,
    },
  });
}
