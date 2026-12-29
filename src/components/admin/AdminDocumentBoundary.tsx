"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * 管理画面とほかの頁を、画面内の移動でつながないための境目。
 *
 * 広告のタグは共通の layout の <head> にある。管理画面では next.config.ts の
 * CSP がそれを止めるが、**CSP は頁を読み込んだときのものが、画面内の移動の
 * あともそのまま残る。**だから境目をまたぐ移動では、
 *
 * - ほかの頁 → 管理画面：読み込み済みの広告のプログラムが残ったまま、
 *   メールアドレスなどの並ぶ画面に入る
 * - 管理画面 → ほかの頁：管理画面の CSP が残り、地図の画像などが出ない
 *
 * またいだら頁ごと読み直す。入口のリンクを 1 つずつ普通の <a> にするだけでは、
 * 共通メニュー・ブラウザの戻る・router.push が漏れるので、ここで見る。
 */
const isAdminPath = (pathname: string) => /^\/admin(?:\/|$)/.test(pathname);

/*
  この文書が管理画面として読み込まれたか。共通の layout から読まれるので、
  最初の画面内の移動より前に、必ず 1 度だけ決まる。
  サーバでは管理画面の layout しか使わないので true でよい。
*/
const loadedAsAdmin =
  typeof window === "undefined" || isAdminPath(window.location.pathname);

/** 共通の layout に置く。境目をまたいでいたら頁ごと読み直す。 */
export function AdminDocumentWatcher() {
  const pathname = usePathname();
  useEffect(() => {
    if (isAdminPath(window.location.pathname) !== loadedAsAdmin)
      window.location.reload();
  }, [pathname]);
  return null;
}

/** 管理画面の layout に置く。読み直しが済むまで、中身を作らない。 */
export function AdminDocumentGate({ children }: { children: React.ReactNode }) {
  if (!loadedAsAdmin)
    return (
      <p className="p-6 text-sm text-ink-muted">管理画面を読み込んでいます…</p>
    );
  return children;
}
