"use client";

import { useEffect, useState } from "react";

type Status = {
  expired: number;
  days: number;
  limit: number;
  deleting: boolean;
};

/**
 * 期限を過ぎたお問い合わせの件数。毎日の処理のログは公開されて件数を
 * 出せないので、管理者はここで見る。
 */
export function ContactRetentionStatus() {
  const [status, setStatus] = useState<Status | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/admin/contact-retention", { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok || !body?.success) throw new Error();
        setStatus(body.data);
      })
      .catch(() => setFailed(true));
  }, []);

  return (
    <section className="rounded-2xl border border-theme-border bg-theme-surface p-4">
      <h2 className="text-sm font-bold text-ink">お問い合わせの保存期間</h2>
      {status ? (
        <p className="mt-1 text-sm leading-relaxed text-ink-muted">
          受付から{status.days}日を過ぎたもの：
          <strong className="text-ink">{status.expired}件</strong>。自動削除は
          {status.deleting ? "動いています。" : "止めています（数えるだけ）。"}
          {status.expired > status.limit && (
            <strong className="block text-theme-gold">
              1回の上限（{status.limit}
              件）を超えているため、毎日の処理は1件も消さずに失敗します。
            </strong>
          )}
        </p>
      ) : (
        <p className="mt-1 text-sm text-ink-muted">
          {failed ? "件数を取得できませんでした。" : "数えています…"}
        </p>
      )}
    </section>
  );
}
