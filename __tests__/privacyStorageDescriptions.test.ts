import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACCOUNT_LOCAL_KEYS } from "@/lib/accountData";
import { ANNAI_MOVE_COOKIE } from "@/lib/guide/guideForm";
import { USER_SPOTS_STORAGE_KEY } from "@/lib/userSpots";

/**
 * /privacy に書いた保存先・期間・消え方が、実装と合っているか。
 *
 * 実装の側を先に確かめる。**実装を変えたらここで落ちる**ので、
 * そのとき /privacy の文も直す。
 */
const read = (path: string) => readFileSync(path, "utf8");
const page = read("src/app/privacy/page.tsx").replace(/\s+/g, " ");

describe("/privacy の保存の説明", () => {
  it("案内役の Cookie の名前・範囲・期間", () => {
    const route = read("src/app/annai/go/route.ts");
    expect(route).toContain('"Path=/annai"');
    expect(route).toContain("buildMoveCookieHeader(encoded, 1800)");
    expect(page).toContain(`Cookie（${ANNAI_MOVE_COOKIE}）`);
    expect(page).toContain("最後に入力を送信してから30分で消えます");
    expect(read("src/app/annai/page.tsx")).toContain("入力を消す");
  });

  it("登録した地点は、一括削除で操作した端末からも消える", () => {
    expect(read("src/app/api/user-config/route.ts")).toContain(
      "tx.userSpot.deleteMany",
    );
    expect(ACCOUNT_LOCAL_KEYS as readonly string[]).toContain(
      USER_SPOTS_STORAGE_KEY,
    );
    expect(page).toContain(
      "登録内容の一括削除では、データベースと、操作した端末の両方から削除します",
    );
  });

  it("問い合わせは、一括削除の対象ではない", () => {
    expect(read("src/app/api/contact/route.ts")).toContain(
      "prisma.contact_messages.create",
    );
    expect(read("src/app/api/user-config/route.ts")).not.toContain(
      "contact_messages",
    );
    expect(page).toContain(
      "当サイトのデータベースに保存します。登録内容の一括削除では削除されません",
    );
  });

  it("場所の検索で、サーバーから送る先を書いてある", () => {
    const geocode = read("src/app/api/geocode/route.ts");
    expect(geocode).toContain("lookupGsi(");
    expect(geocode).toContain("nominatim.openstreetmap.org");
    expect(geocode).toContain("await normalize(q)");
    expect(page).toContain("都道府県と市区町村の名前だけを");
    expect(page).toContain("国土地理院の住所検索へ送信します");
    expect(page).toContain("OpenStreetMapの検索サービス（Nominatim）");
  });
});
