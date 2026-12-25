import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  findBlockers,
  fingerprint,
  loadPreview,
  validateConfig,
  validateDraft,
} from "../scripts/official-line-preview.mjs";

type Draft = { published: boolean; text: string };
const messages: {
  delivery: object;
  drafts: Record<string, Draft>;
  sent: { sentAt: string; text: string }[];
} = JSON.parse(readFileSync("docs/official-line/messages.json", "utf8"));

const draft = {
  published: true,
  verifiedAt: "2026-12-25",
  audience: null,
  schedule: null,
  text: "お知らせ https://cloud-palette.com/",
};
const counts = { sentLog: [], friends: 1, sentThisMonth: 0, limit: 200 };

describe("公式LINEの配信文の確認", () => {
  /*
   * 実際の記録は配信のたびに増える。「この文案はまだ配信していない」とは
   * 決め打ちせず、記録にあるかどうかで期待する答えを決める。
   */
  it("実際の文案は、記録に無ければ通り、記録にあれば二重配信として止まる", async () => {
    const sentAt = new Map(
      messages.sent.map((entry) => [fingerprint(entry.text), entry.sentAt]),
    );
    for (const [id, { published, text }] of Object.entries(messages.drafts)) {
      const preview = await loadPreview(id, { friends: 1, sentThisMonth: 0 });
      const date = sentAt.get(fingerprint(text));
      expect(preview.blockers).toEqual([
        ...(published ? [] : ["紹介する機能がまだ公開されていません"]),
        ...(date ? [`同じ文面を ${date} に配信済みです`] : []),
      ]);
    }
  });

  it("配信の記録に日付と文面があり、どの1件も二重配信として止まる", () => {
    expect(messages.sent.length).toBeGreaterThan(0);
    for (const { sentAt, text } of messages.sent) {
      expect(sentAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(
        findBlockers({ ...draft, text }, { ...counts, sentLog: messages.sent }),
      ).toEqual([`同じ文面を ${sentAt} に配信済みです`]);
    }
  });

  it("まだ公開していない機能の紹介を止める", () => {
    expect(findBlockers({ ...draft, published: false }, counts)).toEqual([
      "紹介する機能がまだ公開されていません",
    ]);
  });

  it("空白だけ違う文面も二重配信として止める", () => {
    const sentLog = [{ sentAt: "2026-12-01", text: `${draft.text}\n` }];
    expect(findBlockers(draft, { ...counts, sentLog })).toEqual([
      "同じ文面を 2026-12-01 に配信済みです",
    ]);
  });

  it("無料枠ちょうどは通し、1通でも超えるか人数が不明なら止める", () => {
    expect(findBlockers(draft, { ...counts, sentThisMonth: 199 })).toEqual([]);
    expect(findBlockers(draft, { ...counts, sentThisMonth: 200 })).toHaveLength(
      1,
    );
    expect(findBlockers(draft, { ...counts, friends: undefined })).toHaveLength(
      1,
    );
  });

  it("確認日の無い公開済み、想定外のリンク、使わない言い回しを拒む", () => {
    expect(() => validateDraft("x", { ...draft, verifiedAt: null })).toThrow();
    for (const text of ["https://example.com/", "http://cloud-palette.com/"])
      expect(() => validateDraft("x", { ...draft, text })).toThrow("リンク先");
    const text = ["Cloud Palette", "では"].join("");
    expect(() => validateDraft("x", { ...draft, text })).toThrow("言い回し");
  });

  it("配信の有効化と、頻度の先決めを拒む", () => {
    const withDelivery = (delivery: object) => ({
      ...messages,
      delivery: { ...messages.delivery, ...delivery },
    });
    expect(() => validateConfig(messages)).not.toThrow();
    expect(() => validateConfig(withDelivery({ enabled: true }))).toThrow();
    expect(() =>
      validateConfig(withDelivery({ frequency: "weekly" })),
    ).toThrow();
  });
});
