"use client";

import { MAX_USER_SPOTS, useWaitingSpotCount } from "@/lib/userSpots";

/** アカウントの上限で端末にだけ残っている地点の案内。無ければ何も出さない。 */
export function UserSpotLimitNote() {
  const count = useWaitingSpotCount();
  if (count === 0) return null;
  return (
    <p
      role="status"
      className="mt-2 rounded-xl border border-theme-border bg-theme-gold-soft p-3 text-xs leading-relaxed text-ink"
    >
      {`登録した地点のうち${count}件は、この端末にだけ保存しています。アカウントに保存できるのは${MAX_USER_SPOTS}件までです。アカウントに保存した地点を地図から削除すると、空いた分だけ古い順に保存します。`}
    </p>
  );
}
