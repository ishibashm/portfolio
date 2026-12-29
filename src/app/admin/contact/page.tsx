"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

/**
 * お問い合わせ（管理者専用）。
 *
 * 頁の認可は middleware、中身は denyUnlessAdmin の二重（/admin/blog と同じ）。
 * この頁の HTML には中身を入れず、API から読む。
 *
 * 届いた文は誰でも書けるので、**文字としてだけ出す。**URL やメール
 * アドレスもリンクにしない。個人情報が並ぶため、広告は next.config.ts の
 * CSP で、閲覧の記録は PageViewBeacon で、この頁だけ外してある。
 */

type Message = {
  id: string;
  name: string;
  email: string;
  body: string;
  createdAt: string;
  handled: boolean;
  resolvedAt: string | null;
};

type Inbox = {
  open: number;
  total: number;
  page: number;
  pageCount: number;
  messages: Message[];
};

type Status = "open" | "all";

const dateTime = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  dateStyle: "medium",
  timeStyle: "short",
});

const buttonClass =
  "min-h-11 px-4 py-2 rounded-xl border border-theme-border bg-theme-surface text-sm font-semibold text-ink hover:bg-theme-subtle disabled:opacity-50";

async function readData(res: Response) {
  if (res.status === 401 || res.status === 403)
    throw new Error("管理者としてログインし直してください。");
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.success)
    throw new Error(body?.error || `読み込めませんでした（${res.status}）。`);
  return body.data;
}

const fetchInbox = async (status: Status, page: number): Promise<Inbox> =>
  readData(
    await fetch(`/api/admin/contact?status=${status}&page=${page}`, {
      cache: "no-store",
    }),
  );

const messageOf = (e: unknown) =>
  e instanceof Error ? e.message : "通信に失敗しました。";

export default function AdminContactPage() {
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [status, setStatus] = useState<Status>("open");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // 続けて切り替えたとき、遅れて届いた前の応答で上書きしない。
  const latest = useRef(0);

  const load = useCallback((nextStatus: Status, page: number) => {
    const ticket = ++latest.current;
    return fetchInbox(nextStatus, page).then(
      (data) => {
        if (ticket !== latest.current) return;
        setInbox(data);
        setError(null);
        setLoading(false);
      },
      (e: unknown) => {
        if (ticket !== latest.current) return;
        // 選んだ側と違う一覧を残すと、読めたように見える。
        setInbox(null);
        setError(messageOf(e));
        setLoading(false);
      },
    );
  }, []);

  useEffect(() => {
    void load("open", 1);
  }, [load]);

  const show = (nextStatus: Status, page: number) => {
    setStatus(nextStatus);
    setLoading(true);
    void load(nextStatus, page);
  };

  const toggle = async (message: Message) => {
    setBusyId(message.id);
    setError(null);
    try {
      const data: {
        open: number;
        handled: boolean;
        resolvedAt: string | null;
      } = await readData(
        await fetch("/api/admin/contact", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: message.id, handled: !message.handled }),
        }),
      );
      // 一覧からは外さない。押し間違えても、その場で戻せるようにする。
      setInbox(
        (prev) =>
          prev && {
            ...prev,
            open: data.open,
            messages: prev.messages.map((m) =>
              m.id === message.id
                ? { ...m, handled: data.handled, resolvedAt: data.resolvedAt }
                : m,
            ),
          },
      );
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="min-h-screen bg-background text-ink p-4 md:p-8 font-sans">
      <div className="max-w-[1700px] mx-auto space-y-5">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold font-serif text-ink">
              お問い合わせ
            </h1>
            <p className="text-sm text-ink-muted mt-1" aria-live="polite">
              {inbox ? `未対応 ${inbox.open}件` : "未対応の件数は未取得です"}
            </p>
          </div>
          <a
            href="/admin/metrics"
            className="text-sm font-semibold text-theme-link underline"
          >
            アクセス状況へ
          </a>
        </header>

        <div className="flex gap-2" role="group" aria-label="表示する範囲">
          {(
            [
              ["open", "未対応"],
              ["all", "すべて"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={status === value}
              onClick={() => show(value, 1)}
              className={`${buttonClass} ${
                status === value ? "ring-2 ring-accent" : ""
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 rounded-2xl border border-theme-border bg-theme-gold-soft p-4 text-sm text-theme-gold"
          >
            {error}
            {!inbox && (
              <button
                type="button"
                onClick={() => show(status, 1)}
                className={buttonClass}
              >
                もう一度読み込む
              </button>
            )}
          </div>
        )}

        {loading && (
          <p className="flex items-center gap-2 text-sm text-ink-muted">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            読み込んでいます…
          </p>
        )}

        {!loading && inbox && inbox.messages.length === 0 && (
          <p className="rounded-2xl border border-theme-border bg-theme-surface p-6 text-sm text-ink-muted">
            {status === "open"
              ? "未対応のお問い合わせはありません。"
              : "お問い合わせはまだありません。"}
          </p>
        )}

        {!loading && inbox && inbox.messages.length > 0 && (
          <>
            <ul className="space-y-3">
              {inbox.messages.map((m) => (
                <li
                  key={m.id}
                  className="rounded-2xl border border-theme-border bg-theme-surface p-4 md:p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm text-ink-muted">
                        <span
                          className={`mr-2 inline-block rounded px-2 py-0.5 text-xs font-bold ${
                            m.handled
                              ? "bg-theme-good-soft text-theme-good"
                              : "bg-theme-gold-soft text-theme-gold"
                          }`}
                        >
                          {m.handled ? "対応済み" : "未対応"}
                        </span>
                        受付{" "}
                        <time dateTime={m.createdAt}>
                          {dateTime.format(new Date(m.createdAt))}
                        </time>
                        {m.resolvedAt && (
                          <>
                            {" ・ 対応 "}
                            <time dateTime={m.resolvedAt}>
                              {dateTime.format(new Date(m.resolvedAt))}
                            </time>
                          </>
                        )}
                      </p>
                      <h2 className="text-base font-bold text-ink break-words [overflow-wrap:anywhere]">
                        {m.name}
                      </h2>
                      <p className="text-sm text-ink break-all">{m.email}</p>
                    </div>
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => void toggle(m)}
                      className={buttonClass}
                    >
                      {m.handled ? "未対応に戻す" : "対応済みにする"}
                    </button>
                  </div>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink [overflow-wrap:anywhere]">
                    {m.body}
                  </p>
                </li>
              ))}
            </ul>

            {inbox.pageCount > 1 && (
              <nav
                aria-label="ページの切り替え"
                className="flex items-center justify-center gap-3"
              >
                <button
                  type="button"
                  disabled={inbox.page <= 1}
                  onClick={() => show(status, inbox.page - 1)}
                  className={buttonClass}
                >
                  前へ
                </button>
                <span className="text-sm text-ink-muted">
                  {inbox.page} / {inbox.pageCount}（全{inbox.total}件）
                </span>
                <button
                  type="button"
                  disabled={inbox.page >= inbox.pageCount}
                  onClick={() => show(status, inbox.page + 1)}
                  className={buttonClass}
                >
                  次へ
                </button>
              </nav>
            )}
          </>
        )}
      </div>
    </div>
  );
}
