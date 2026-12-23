"use client";

/**
 * サイト全体に出す、歩き回る案内役しるべ。
 *
 * - レイアウト（src/app/layout.tsx）から 1 回だけ置く。
 * - 管理・ログイン・API 系の画面には出さない。
 * - 本体は表示に必須ではないので、頁の読み込みが終わって手が空いてから読む。
 *   hydration の中で読むと、本文のボタンが効くまでの時間に割り込む。
 */

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const ShirubeWanderer = dynamic(
  () => import("@/components/guide/ShirubeWanderer"),
  { ssr: false },
);

/** しるべを出さない画面（前方一致） */
export const SHIRUBE_EXCLUDED_PREFIXES = [
  "/admin",
  "/auth",
  "/login",
  "/mcp",
  "/api",
] as const;

export function isShirubeExcluded(pathname: string | null): boolean {
  if (!pathname) return false;
  return SHIRUBE_EXCLUDED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

/** 手が空くのを待つ上限（ms）。広告などでずっと忙しい頁でも出てくるように。 */
const IDLE_TIMEOUT_MS = 3000;

/** 頁の読み込みが終わり、手が空いたら true。 */
function useIdleAfterLoad(): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let cancelIdle = () => {};
    const onLoad = () => {
      const done = () => setIdle(true);
      if (typeof window.requestIdleCallback === "function") {
        const id = window.requestIdleCallback(done, {
          timeout: IDLE_TIMEOUT_MS,
        });
        cancelIdle = () => window.cancelIdleCallback(id);
      } else {
        const id = window.setTimeout(done, 1);
        cancelIdle = () => window.clearTimeout(id);
      }
    };
    if (document.readyState === "complete") onLoad();
    else window.addEventListener("load", onLoad, { once: true });
    return () => {
      window.removeEventListener("load", onLoad);
      cancelIdle();
    };
  }, []);
  return idle;
}

export function SiteShirube() {
  const pathname = usePathname();
  const idle = useIdleAfterLoad();
  if (!idle || isShirubeExcluded(pathname)) return null;
  return <ShirubeWanderer />;
}

export default SiteShirube;
