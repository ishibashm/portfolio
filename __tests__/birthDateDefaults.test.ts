import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fetchMetaphysicalData } from "@/utils/metaphysicalApis";
import {
  FORMER_BIRTH_DATE,
  stringLiteralsContaining,
} from "./helpers/formerDefaults";

/**
 * 運営者の生年月日が既定値として残っていないこと。
 *
 * 物件スキャナーは #202・#208 で直し、__tests__/arbitrageDefaults.test.ts が
 * 見張っている。ここはそれ以外の場所。同じ不具合が 2 つの形で出ていた。
 *
 *   1. 入れていない人に、他人の命式で本命殺・天中殺の判定が出る
 *   2. 公開リポジトリに、実在する個人の生年月日と出生時刻が置かれている
 *
 * 1 は「今日生まれ」に落としても直らない（parseSafeDate の既定が new Date()）。
 * 未入力は未入力として扱い、個人の判定そのものを出さないところまでやる。
 *
 * ソースを読んで見ている。どちらも大きなクライアント component で、
 * 描画して初期 state を確かめるのが現実的でないため。
 */

const read = (...parts: string[]) =>
  readFileSync(join(process.cwd(), ...parts), "utf8")
    .split("\r\n")
    .join("\n");

/** 説明の文中に出てくるぶんは通す。コードに書かれた日付だけを弾く。 */
const asLiteral = (src: string) =>
  stringLiteralsContaining(src, FORMER_BIRTH_DATE);

describe("/api/nba", () => {
  const src = read("src", "app", "api", "nba", "route.ts");

  it("運営者の生年月日がコードに残っていない", () => {
    expect(asLiteral(src)).toEqual([]);
  });

  it("生年月日が無ければ null のまま渡す", () => {
    /* 読み方は parseJapanDateTime に替えたが（時差の指定が無い文字列を
       実行環境のタイムゾーンで読んでいた）、**無ければ null** は変えない。
       ここが落ちるのは「無いときに何かで埋めた」ときだけにする。 */
    expect(src).toContain(
      "birthDateStr\n      ? parseJapanDateTime(birthDateStr)\n      : null;",
    );
  });
});

describe("fetchMetaphysicalData", () => {
  const today = new Date("2026-08-13T00:00:00+09:00");

  it("生年月日が無ければ、生年月日から決まるものを出さない", () => {
    const d = fetchMetaphysicalData(null, today, null);

    expect(d.divineApi.numerology).toBeNull();
    expect(d.astrologyApi.horoscope).toBeNull();
    expect(d.astrologyApi.aspects).toEqual([]);
    expect(d.vedAstro.activeDasha).toBeNull();
    expect(d.chineseMetasoft.daYunPillar).toBeNull();
    expect(d.ziWeiDouShu).toBeUndefined();
    expect(d.nineStarKi).toBeUndefined();
    expect(d.mayaTzolkin).toBeUndefined();
    expect(d.kabbalahTree).toBeUndefined();
    expect(d.humanDesign).toBeUndefined();
  });

  it("当日から決まるものは、生年月日が無くても出す", () => {
    const d = fetchMetaphysicalData(null, today, null);

    expect(d.divineApi.tarot.name).toBeTruthy();
    expect(d.roxyApi.ichingCast.hexagramNumber).toBeGreaterThan(0);
    expect(d.chineseMetasoft.qiMenGate.name).toBeTruthy();
    expect(d.geomancy?.figureName).toBeTruthy();
  });

  it("生年月日があれば、これまでどおり全部出る", () => {
    const d = fetchMetaphysicalData(new Date("1990-01-01T12:00"), today, null);

    expect(d.divineApi.numerology?.lifePathNumber).toBeGreaterThan(0);
    expect(d.astrologyApi.horoscope).toContain("本日の星回り");
    expect(d.astrologyApi.aspects.length).toBeGreaterThan(0);
    expect(d.vedAstro.activeDasha).toBeTruthy();
    expect(d.nineStarKi?.yearStar).toBeTruthy();
    expect(d.humanDesign?.chartType).toBeTruthy();
  });
});

describe("/api/relocation/history", () => {
  const src = read("src", "app", "api", "relocation", "history", "route.ts");

  it("運営者の生年月日がコードに残っていない", () => {
    expect(asLiteral(src)).toEqual([]);
  });

  it("GET も POST も、生年月日を設定から取るだけで落とし先を持たない", () => {
    expect(src).toContain("let birthDate: Date | null = null;");
    expect(src).toContain("if (config.birth_date) birthDate = parseSafeDate(");
  });

  it("設定が無ければ一覧を評価せず、理由を返す", () => {
    // 適当な日付に落として「それらしい判定」を出さない。
    expect(src).toContain("生年月日が未設定です。");
    expect(src).toContain("{ status: 409 },");
  });

  it("保存時のスナップショットは取らないが、記録は保存する", () => {
    expect(src).toContain(
      "birth_date is not configured; skipping judgment snapshot",
    );
    expect(src).toContain("judgment snapshot failed (record is saved anyway):");
  });
});
