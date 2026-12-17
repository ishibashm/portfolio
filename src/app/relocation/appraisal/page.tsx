import type { Metadata } from "next";
import Link from "next/link";
import { AppraisalForm } from "./AppraisalForm";
import { pageOpenGraph } from "@/lib/siteUrl";

/**
 * 持ち込み査定（/relocation/appraisal）。
 *
 * 検討中の物件を 1 件入力して、近所の成約の分布に当てる。
 *
 * **売出価格を集めているのではない。**ポータル（SUUMO・HOMES・
 * アットホーム）は規約で収集を禁じており、一般開発者向けの公式 API も
 * 無い。利用者が 1 件を手で入力して評価するのは収集ではないので、
 * 規約に触れない。
 *
 * 冒頭で「分母は成約価格」と言うのは /relocation/yield と同じ理由。
 * ポータルの相場は売主の希望額を並べたもので、成立した額ではない。
 */

const TITLE = "この物件は高いか安いか";
const DESCRIPTION =
  "検討中のマンションを入力すると、近所で実際に成立した成約価格の分布のどこにあるかを出します。売出価格ではなく成約価格で比べます。";

export const metadata: Metadata = {
  // canonical を書かないとルートの layout の "/" を継承し、ホームの重複に見える。
  // openGraph も同じで、書かないとホームの題・URL で共有される
  alternates: { canonical: "/relocation/appraisal" },
  title: TITLE,
  description: DESCRIPTION,
  openGraph: pageOpenGraph("/relocation/appraisal", TITLE, DESCRIPTION),
};

export default function AppraisalPage() {
  return (
    <main className="min-h-screen bg-background p-4 text-ink md:p-8">
      <div className="mx-auto max-w-[1700px] space-y-6">
        <header>
          <h1 className="font-serif text-2xl font-bold text-ink">
            この物件は高いか安いか
          </h1>
          <p className="mt-2 max-w-[70ch] text-sm leading-relaxed text-ink-muted">
            検討中のマンションを入力すると、
            <strong>近所で実際に成立した成約価格</strong>
            の分布のどこにあるかを出します。ポータルに出ている相場は売主の希望額を並べたもので、成立した額ではありません。
          </p>
          <p className="mt-2 max-w-[70ch] text-xs leading-relaxed text-ink-muted">
            入力した内容は保存していません。この画面を閉じると残りません。方位や日取りの道具の順番は
            <Link
              href="/guide"
              className="underline hover:text-rose-600 dark:hover:text-theme-bad"
            >
              使い方ガイド
            </Link>
            にあります。
          </p>
        </header>

        <AppraisalForm />
      </div>
    </main>
  );
}
