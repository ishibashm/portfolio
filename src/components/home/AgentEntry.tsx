"use client";
import { HOME_H2 } from "@/components/home/headings";
import FaqPanel from "@/components/FaqPanel";
import Link from "next/link";
import { coreRouteLabel } from "@/lib/siteStructure";
import { useEffect, useState } from "react";
import GuideCharacter from "@/components/guide/GuideCharacter";
import { SHIRUBE_INVITATIONS } from "@/lib/shirubeInvitations";
import { readSettingsSync, settingString } from "@/lib/userSettings";

export function AgentEntry() {
  const [faq, setFaq] = useState(false);
  const [baseLabel, setBaseLabel] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setBaseLabel(
        settingString(readSettingsSync(), "base_label")?.trim() ?? "",
      );
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  /*
    自由な質問の行き先。/ask は /annai へ統合（301）したため、常に /annai へ案内する。
  */
  const questionHref = "/annai";
  return (
    <section className="w-full max-w-[1700px] rounded-3xl border border-theme-border bg-theme-surface dark:bg-theme-surface p-4 sm:p-6">
      {/* 2026-11-15: 有料AIを止めているので「エージェント」をやめ、案内役の名前にする。
          しるべの指さしは常に出す（JSなしの初回描画でも出る）。 */}
      <h2 className={HOME_H2}>しるべに案内してもらう</h2>
      <GuideCharacter
        pose="pointing"
        size="md"
        float
        priority="low"
        className="mt-4 max-w-2xl"
      >
        引越しの予定はありますか？気になることを選んでください。
        <span className="mt-1 block text-xs text-slate-500 dark:text-ink-muted">
          サイトの計算と公開記事にもとづく参考情報です。
        </span>
      </GuideCharacter>
      <div className="mt-4 flex flex-wrap gap-2" aria-label="しるべの案内">
        {SHIRUBE_INVITATIONS.map((item) => (
          <Link
            key={item.id}
            href={item.calculationHref}
            prefetch={false}
            className="rounded-xl border border-theme-border px-4 py-3 text-sm hover:bg-theme-accent-soft"
          >
            {item.id === "towns" && baseLabel
              ? `${baseLabel}から方位ごとの街を探す`
              : item.label}
            <span className="ml-1 text-xs text-slate-500 dark:text-ink-muted">
              （計算のみ）
            </span>
          </Link>
        ))}
        <button
          type="button"
          aria-expanded={faq}
          onClick={() => setFaq(!faq)}
          className="rounded-xl border px-4 py-3 text-sm"
        >
          よくある質問（AI不要）
        </button>
        <Link
          href="/relocation/arbitrage"
          prefetch={false}
          className="rounded-xl border px-4 py-3 text-sm"
        >
          {coreRouteLabel("/relocation/arbitrage")}（計算のみ）
        </Link>
      </div>
      {faq && (
        <div className="mt-4 rounded-xl bg-theme-subtle dark:bg-theme-subtle p-4 text-sm">
          <p className="font-bold">AIを使わずに調べられますか？</p>
          <p className="mt-2">
            はい。本命星の早見表や、日付・方位の計算ページはAIを使わずに確認できます。
          </p>
          <Link href="/houi" className="mt-2 inline-block underline">
            本命星と吉方位の早見表を見る
          </Link>
        </div>
      )}
      {faq && (
        <FaqPanel
          onQuestion={() =>
            window.location.assign(
              new URL(questionHref, window.location.origin).toString(),
            )
          }
        />
      )}
      <Link
        href={questionHref}
        prefetch={false}
        className="mt-4 inline-block text-sm underline"
      >
        案内役に聞く
      </Link>
      <p className="mt-3 text-sm text-slate-600 dark:text-ink-muted">
        結果は、ご自分のAIに渡して続きを相談できます。
        <Link
          href="/mcp"
          prefetch={false}
          className="ml-1 font-semibold text-accent underline"
        >
          自分のAIからつなぐ
        </Link>
      </p>
    </section>
  );
}
