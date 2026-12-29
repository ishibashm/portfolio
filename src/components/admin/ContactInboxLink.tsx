"use client";

import { useEffect, useState } from "react";

/**
 * お問い合わせの画面への入口。未対応の件数を添える。
 *
 * **`next/link` にしない。**ほかの頁には広告のタグが載っていて、画面内の
 * 移動では読み込んだ広告のプログラムが残ったまま、個人情報の並ぶ画面に
 * 移ってしまう。普通のリンクなら頁ごと読み直すので残らない
 * （お問い合わせの頁自体は next.config.ts の CSP で広告を読み込ませない）。
 */
export function ContactInboxLink() {
  const [open, setOpen] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/admin/contact?view=count", { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok || typeof body?.data?.open !== "number") throw new Error();
        setOpen(body.data.open);
      })
      // 0 件と取り違えないよう、数えられなかったことをそのまま出す。
      .catch(() => setFailed(true));
  }, []);

  const waiting = open !== null && open > 0;
  return (
    <a
      href="/admin/contact"
      className={`px-3.5 py-1.5 rounded-xl border text-xs font-semibold ${
        waiting
          ? "border-theme-gold bg-theme-gold-soft text-theme-gold"
          : "border-theme-border bg-theme-surface text-ink-muted hover:bg-theme-subtle"
      }`}
    >
      お問い合わせ
      {open !== null && `（未対応 ${open}件）`}
      {failed && "（件数を取得できません）"}
    </a>
  );
}
