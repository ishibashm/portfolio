"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { urlForServerRefetch } from "@/lib/privateQuery";
import { msUntilNextJapanDay, todayInJapan } from "@/utils/japanDate";

/**
 * 取り直すまでの待ち（ミリ秒）。この個数が上限で、使い切ったら止まる。
 *
 * 古い控えを返した時点でサーバーは裏で作り直しを始めている。手元の実測で
 * 2〜4 秒、指標の取得が遅いと 20 秒ほど掛かる。作り直しに失敗すると Next は
 * 30 秒後まで次を試さないので、最後はその先まで待つ。
 */
export const HOME_REFRESH_DELAYS_MS = [
  2_500, 2_500, 5_000, 10_000, 20_000, 40_000,
] as const;

const STORAGE_KEY = "home-day-refresh";

/** 0 時をまたぐまで。開いている全員が同じ瞬間に来ないよう少し散らす。 */
function untilNextCheck(now: number): number {
  return msUntilNextJapanDay(new Date(now)) + 2_000 + Math.random() * 20_000;
}

/** 試した回数。再読み込みをまたいで数え、読み直しの繰り返しを防ぐ。 */
function readAttempts(key: string): number {
  try {
    const [savedKey, count] = (
      window.sessionStorage.getItem(STORAGE_KEY) ?? ""
    ).split("|");
    return savedKey === key ? Number(count) || 0 : 0;
  } catch {
    return 0;
  }
}

function saveAttempts(key: string, count: number): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, `${key}|${count}`);
  } catch {
    // 保存できない端末では、開いている間だけ数える
  }
}

/** サーバーの時計。届かなければ null（この間は画面を触らない）。 */
async function serverNow(): Promise<number | null> {
  try {
    const response = await fetch("/api/health", { cache: "no-store" });
    const time = Date.parse(response.headers.get("date") ?? "");
    return response.ok && Number.isFinite(time) ? time : null;
  } catch {
    return null;
  }
}

const dayLabel = (iso: string) =>
  `${Number(iso.slice(5, 7))}月${Number(iso.slice(8, 10))}日`;

/**
 * 画面が前の日のものになったとき、頁の中身をまるごと今日（日本時間）の
 * ものへ取り直す。控え（ISR）が前の日のものだったホームと、開いたまま 0 時を
 * 過ぎた頁（ホーム・/houi/today）で使う。選んだ条件は URL のまま保たれる。
 *
 * 日付が合っている間は、通信も描き直しもしない。違うときだけサーバーの
 * 時計を確かめ（端末の時計が狂っている場合の空振りを防ぐ）、`router.refresh()`
 * で頁全体を差し替える。日付だけを端末で書き換えると、方位や暦が前の日の
 * まま残るため、しない。
 *
 * 開いたまま日付をまたいだら、見えている間は 0 時すぎに、裏にあった頁は
 * 次に見えたときに取り直す。
 */
export function HomeDayRefresh({ renderedOn }: { renderedOn: string }) {
  const router = useRouter();
  const clockOffset = useRef(0);
  const [notice, setNotice] = useState<{
    renderedOn: string;
    today: string;
    manual: boolean;
  } | null>(null);

  useEffect(() => {
    let active = true;
    let running = false;
    let attempts = 0;
    let attemptsKey = "";
    let timer: ReturnType<typeof setTimeout> | undefined;
    const now = () => Date.now() + clockOffset.current;
    const wait = (ms: number, next: () => void) => {
      clearTimeout(timer);
      timer = setTimeout(next, ms);
    };

    const check = () => {
      if (!active || running || document.visibilityState === "hidden") return;
      const today = todayInJapan(new Date(now()));
      if (today === renderedOn) {
        setNotice(null);
        wait(untilNextCheck(now()), check);
        return;
      }
      const key = `${window.location.pathname} ${renderedOn}>${today}`;
      if (key !== attemptsKey) {
        attemptsKey = key;
        attempts = readAttempts(key);
      }
      if (attempts >= HOME_REFRESH_DELAYS_MS.length) {
        setNotice({ renderedOn, today, manual: true });
        return;
      }
      running = true;
      void refresh(key, today);
    };

    const refresh = async (key: string, today: string) => {
      const server = await serverNow();
      if (!active) return;
      if (server !== null) {
        clockOffset.current = server - Date.now();
        if (todayInJapan(new Date(server)) !== today) {
          // 端末の時計が違っていた。サーバーの時計で見直す
          running = false;
          check();
          return;
        }
      }
      const delay = HOME_REFRESH_DELAYS_MS[attempts];
      // 長く待つ回では「更新しています」と言い続けず、手で読み直せるようにする
      if (server !== null)
        setNotice({ renderedOn, today, manual: delay >= 20_000 });
      attempts += 1;
      saveAttempts(key, attempts);
      wait(delay, () => {
        running = false;
        // 届いていないときに refresh すると、ブラウザの通信エラーの頁へ
        // 移ってしまう。次の回でもう一度確かめる
        if (server !== null) {
          const url = urlForServerRefetch();
          if (url) router.replace(url, { scroll: false });
          else router.refresh();
        }
        // 新しい中身が届けば renderedOn が変わり、ここまで来ない
        wait(1_500, check);
      });
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    check();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onVisible);
    };
  }, [renderedOn, router]);

  if (!notice || notice.renderedOn !== renderedOn) return null;
  return (
    <div
      role="status"
      data-home-day-notice
      className="fixed left-1/2 top-16 z-40 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-full border border-theme-gold bg-[#0B1222] px-4 py-2 text-xs font-semibold text-white shadow-lg"
    >
      {notice.manual ? (
        <>
          <span>{dayLabel(renderedOn)}時点の内容です</span>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-8 text-[#D8B76E] underline underline-offset-4"
          >
            読み直す
          </button>
        </>
      ) : (
        <span>
          {dayLabel(renderedOn)}の内容です。{dayLabel(notice.today)}
          の内容へ更新しています
        </span>
      )}
    </div>
  );
}
