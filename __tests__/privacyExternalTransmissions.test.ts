import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EXTERNAL_TRANSMISSIONS } from "@/lib/externalTransmissions";

/**
 * ブラウザから第三者へ出ていく先が、/privacy の外部送信の表に載っているか。
 *
 * 先に「実装がその先へ送っている」ことを確かめてから、表を見る。
 * 実装を消したのに表だけ残っても、このテストは落とさない（載せすぎは
 * 害が小さい）。逆に、実装があるのに表に無いと落ちる。
 */
const HOSTS: { pattern: string; recipient: string }[] = [
  { pattern: "pagead2.googlesyndication.com", recipient: "AdSense" },
  { pattern: "a8.net/", recipient: "A8.net" },
  { pattern: "hbb.afl.rakuten.co.jp", recipient: "楽天" },
  { pattern: "youtube-nocookie.com/embed", recipient: "YouTube" },
  { pattern: "cyberjapandata.gsi.go.jp/xyz", recipient: "地理院タイル" },
  { pattern: "disaportaldata.gsi.go.jp/raster", recipient: "ハザードマップ" },
  { pattern: "accounts.google.com/gsi/client", recipient: "Googleログイン" },
  { pattern: "NEXT_PUBLIC_SUPABASE_URL", recipient: "Supabase" },
];

function usedInSrc(pattern: string): boolean {
  try {
    const out = execSync(`git grep -l -F ${JSON.stringify(pattern)} -- src`, {
      encoding: "utf8",
    });
    return out.trim().length > 0;
  } catch {
    return false;
  }
}

describe("/privacy の外部送信の表", () => {
  for (const h of HOSTS) {
    it(`${h.pattern} を使っているなら ${h.recipient} が表にある`, () => {
      if (!usedInSrc(h.pattern)) return;
      expect(
        EXTERNAL_TRANSMISSIONS.some((t) => t.recipient.includes(h.recipient)),
      ).toBe(true);
    });
  }

  /*
    名前が載っていても「いつ送られるか」が実装と違えば公表にならない。
    2026-12-28 まで、YouTube は「再生前はサムネイルだけ」、AdSense は
    「広告を表示するページ」と書いてあり、どちらも実際より狭かった。
  */
  const whereOf = (name: string) =>
    EXTERNAL_TRANSMISSIONS.find((t) => t.recipient.includes(name))?.where ?? "";

  it("動画の埋め込みを最初から置くなら、再生前の読み込みを書いてある", () => {
    const facade = readFileSync(
      "src/components/blog/YouTubeFacade.tsx",
      "utf8",
    );
    if (!facade.includes("<iframe")) return;
    expect(whereOf("YouTube")).toContain("再生ボタンを押さなくても");
    expect(whereOf("YouTube")).not.toContain("サムネイル画像だけ");
  });

  it("広告のプログラムを共通レイアウトで読むなら、広告枠の無いページも書いてある", () => {
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    if (!layout.includes("pagead2.googlesyndication.com")) return;
    expect(whereOf("AdSense")).toContain("広告枠がないページでも");
  });

  /*
    座標・生まれ年・検索語は頁の URL に載って AdSense へ渡っていた
    （2026-12-28 に実測）。いまは lib/privateQuery が広告より前に外す。
    外す仕組みを消したのに「送信しない」と書いたままにしない。
  */
  const page = readFileSync("src/app/privacy/page.tsx", "utf8");

  it("座標や生まれ年を頁の URL から外す仕組みと、本文の説明が合っている", () => {
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    const removed = layout.includes("privateQueryGuardScript()");
    expect(page.includes("ページのURLから取り除き")).toBe(removed);
    expect(page).not.toContain(
      "URLの一部としてGoogle（AdSense）へ送信されます。",
    );
    expect(page).toContain(
      "生年月日・生まれ年と相談の内容を送ることはありません",
    );
    // 取り除かない項目（地域・本命星・日付）まで送らないとは書かない
    expect(page).toContain(
      "本命星と、選んだ都道府県・市区町村、日付は取り除かないため",
    );
  });

  it("登録内容をサーバーに保存できるなら、保存先を書いてある", () => {
    if (!usedInSrc("personal_cloud_opt_in: personalCloudOptIn")) return;
    expect(page).toContain("「サーバーにも保存する」を選んだ場合");
    expect(page).toContain("データベースの委託先であるSupabase");
  });

  it("どの事業者にも頁の URL が送られる、と言い切らない", () => {
    expect(page).not.toContain("どの事業者でも共通して");
  });

  it("どの行にも送信先の方針へのリンクがある", () => {
    for (const t of EXTERNAL_TRANSMISSIONS) {
      expect(t.policy).toMatch(/^https:\/\//);
      expect(t.where.length).toBeGreaterThan(0);
      expect(t.purpose.length).toBeGreaterThan(0);
    }
  });

  it("送信先の名前が重複しない（表の key に使う）", () => {
    const names = EXTERNAL_TRANSMISSIONS.map((t) => t.recipient);
    expect(new Set(names).size).toBe(names.length);
  });
});
