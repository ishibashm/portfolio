"use client";

import { useEffect, useSyncExternalStore } from "react";
import { hasAuthCookie } from "@/lib/authCookie";
import {
  MAX_USER_SPOTS as SHARED_MAX,
  normalizeSpotMemo,
  normalizeSpotName,
  normalizeSpotUrl,
  pointKey,
} from "@/lib/userSpotKey";

/**
 * 利用者が自分で登録した地点。
 *
 * ## どこに置くか（2026-09-13 に変えた）
 *
 * 以前は **localStorage だけ**で、「サーバーに送らない」と書いてあった。
 * 端末を変える・履歴を消すと消えるため、利用者の依頼で DB にも置く
 * （`/api/spots`。表は `user_spots`）。**入るのは個人情報**なので、
 * 守りは API 側の註にまとめてある。
 *
 *   ログインしていない … 今までどおり端末の localStorage だけ
 *   ログインしている   … DB が正。端末には控えを置き、地図はそれを読む
 *
 * **初めてログインしたとき、端末に残っている地点は DB へ送る**（`syncUserSpots`）。
 * 端末だけにあった地点がサーバーへ移る、ということなので、利用者の依頼
 * 「お気に入りの場所も DB に保存してほしい」の範囲であることを明記しておく。
 *
 * **一度サーバーに載った地点は、自動では送り直さない**（`isUnsentSpot`）。
 * 別の端末で消した地点や一括削除した地点が、この端末の控えから戻るため。
 *
 * ## 形
 *
 * `useSyncExternalStore` で読む（map_theme と同じ作法。効果の中で
 * setState しない）。同じ端末の別タブには `storage`、同じタブの別部品
 * には独自イベントで伝える。**スナップショットは文字列が同じなら同じ
 * 参照を返す**（そうしないと毎描画で新しい配列になり無限に再描画する）。
 */

export const USER_SPOTS_STORAGE_KEY = "user_spots_v1";
export const USER_SPOTS_EVENT = "userSpotsChanged";
/**
 * 上限。地図に出す数と、保存の大きさの両方の歯止め。
 *
 * **API（サーバー）と同じ数字を使う。**2 か所に書くと、片方だけ増やした
 * ときに「端末には入るが DB に入らない」地点ができる。
 */
export const MAX_USER_SPOTS = SHARED_MAX;
/**
 * 端末の控えの上限。サーバーの上限分と、まだ載せていない分を足した数。
 *
 * 新しく登録できるのは一覧が `MAX_USER_SPOTS` 件未満のときだけなので、まだ
 * 載せていない地点もその数を超えない。**2 つを足した数まで持てば、どちらも
 * 捨てずに済み、それ以上は増えない。**
 */
const MAX_LOCAL_SPOTS = MAX_USER_SPOTS * 2;

export interface UserSpot {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /**
   * その物件のページへの印（https のみ）。**取りに行かない。**
   *
   * 取りに行けばスクレイピングで、nifty の特約が名指しで禁じている
   * （backlog 29 節）。画面で開くだけ。綴りの検証は `normalizeSpotUrl`。
   */
  url?: string | null;
  /** 利用者の覚え書き（間取り・家賃など。手で書く）。 */
  memo?: string | null;
  /** 登録した日時（ISO）。並びに使う */
  createdAt: string;
  /**
   * サーバーに載せたあと端末で直し、まだ送れていない。端末の控えだけが持つ。
   * これが無いと、送れなかった変更が次の同期でサーバーの古い内容に戻る。
   */
  pending?: boolean;
}

const EMPTY: readonly UserSpot[] = Object.freeze([]);

/** 文字列から読む。壊れていれば空。**形の合わないものは 1 件ずつ捨てる。** */
export function parseUserSpots(raw: string | null): UserSpot[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const out: UserSpot[] = [];
  for (const item of data) {
    if (typeof item !== "object" || item === null) continue;
    const o = item as Record<string, unknown>;
    const lat = o.lat;
    const lon = o.lon;
    if (
      typeof o.id !== "string" ||
      typeof o.name !== "string" ||
      typeof lat !== "number" ||
      typeof lon !== "number" ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    )
      continue;
    out.push({
      id: o.id,
      name: o.name,
      lat,
      lon,
      /* 印は**あってもなくてもよい欄**。文字列でなければ落とすだけで、
         地点そのものは捨てない（名前と座標が読めていれば使える） */
      url: typeof o.url === "string" ? o.url : null,
      memo: typeof o.memo === "string" ? o.memo : null,
      createdAt: typeof o.createdAt === "string" ? o.createdAt : "",
      ...(o.pending === true ? { pending: true } : {}),
    });
  }
  return out.slice(0, MAX_LOCAL_SPOTS);
}

/** 同じ地点かどうか。座標を 5 桁（約 1m）で丸めて比べる */
export function sameSpot(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
): boolean {
  return (
    a.lat.toFixed(5) === b.lat.toFixed(5) &&
    a.lon.toFixed(5) === b.lon.toFixed(5)
  );
}

/**
 * 1 件足した結果。純粋関数（テストのため）。
 * 同じ座標が既にあれば名前だけ更新して重ねない。上限を超えたら足さない。
 */
export function withUserSpot(
  list: readonly UserSpot[],
  spot: {
    name: string;
    lat: number;
    lon: number;
    url?: string | null;
    memo?: string | null;
  },
  now: Date = new Date(),
): { list: UserSpot[]; added: boolean; reason?: "full" | "renamed" } {
  /* 整え方は API と同じ関数を通す（片方だけ緩い、という穴を作らない） */
  const name =
    normalizeSpotName(spot.name) ||
    `${spot.lat.toFixed(4)}, ${spot.lon.toFixed(4)}`;
  const idx = list.findIndex((s) => sameSpot(s, spot));
  if (idx >= 0) {
    const next = list.slice();
    /* 同じ地点は重ねず、名前と印を差し替える。**渡されていない欄は
       今の値を残す**（名前だけ直したいときに URL が消えると、入れ直しに
       なる）。空文字を渡せば消せる、は API 側と同じ意味 */
    next[idx] = {
      ...next[idx],
      name,
      ...(spot.url !== undefined ? { url: spot.url || null } : {}),
      ...(spot.memo !== undefined ? { memo: spot.memo || null } : {}),
      ...(isUnsentSpot(next[idx]) ? {} : { pending: true }),
    };
    return { list: next, added: false, reason: "renamed" };
  }
  if (list.length >= MAX_USER_SPOTS) {
    return { list: list.slice(), added: false, reason: "full" };
  }
  const id = `${now.getTime().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
  return {
    list: [
      ...list,
      {
        id,
        name,
        lat: spot.lat,
        lon: spot.lon,
        url: spot.url || null,
        memo: spot.memo || null,
        createdAt: now.toISOString(),
      },
    ],
    added: true,
  };
}

let cachedRaw: string | null | undefined;
let cachedList: readonly UserSpot[] = EMPTY;

function readSnapshot(): readonly UserSpot[] {
  let raw: string | null;
  try {
    raw = localStorage.getItem(USER_SPOTS_STORAGE_KEY);
  } catch {
    raw = null;
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedList = raw ? parseUserSpots(raw) : EMPTY;
  }
  return cachedList;
}

function readServerSnapshot(): readonly UserSpot[] {
  return EMPTY;
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(USER_SPOTS_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(USER_SPOTS_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function write(list: readonly UserSpot[]): void {
  try {
    localStorage.setItem(USER_SPOTS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // 容量超過やプライベートモード。画面は現状のまま
  }
  window.dispatchEvent(new Event(USER_SPOTS_EVENT));
}

export function readUserSpots(): readonly UserSpot[] {
  if (typeof window === "undefined") return EMPTY;
  return readSnapshot();
}

export function addUserSpot(spot: {
  name: string;
  lat: number;
  lon: number;
  url?: string | null;
  memo?: string | null;
}) {
  const before = readUserSpots();
  /* 待っている地点が無くなっていれば、上限の印は古い（一括削除の後など） */
  if (!before.some(isUnsentSpot)) full = false;
  const r = withUserSpot(before, spot);
  write(r.list);
  /* 端末に書けたものだけ送る（上限で入らなかったものは送らない） */
  if (r.added || r.reason === "renamed") {
    void pushSpot(spot);
  }
  return r;
}

export function removeUserSpot(id: string): void {
  write(readUserSpots().filter((s) => s.id !== id));
  if (remote === "off") return;
  void fetch(`/api/spots?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
  })
    .then(async (res) => {
      if (!res.ok || !full || isUnsentSpot({ id })) return;
      /* 1 件空いたので、待っている地点を古い順に 1 件だけ送る */
      const next = readUserSpots().find(isUnsentSpot);
      if (next) await pushSpot(next);
    })
    .catch(() => {
      /* 通信の失敗。端末からは消えている */
    });
}

/* ------------------------------------------------------------------ *
 * DB との同期
 *
 * 画面の呼び出し口（`addUserSpot` / `removeUserSpot`）は変えない。
 * **端末の値を先に書いてから**サーバーへ送る（送信の失敗で画面が
 * 固まらない）。サーバーが正になるのは読み出しのときだけ。
 * ------------------------------------------------------------------ */

/** サーバーに置けるか。最初の読み出しで分かるまでは unknown。 */
let remote: "unknown" | "on" | "off" = "unknown";
let pulled: Promise<void> | null = null;
/** サーバーが上限に達していて、端末にだけ残っている地点があるか。 */
let full = false;

function setFull(next: boolean): void {
  if (full === next) return;
  full = next;
  window.dispatchEvent(new Event(USER_SPOTS_EVENT));
}

/**
 * まだサーバーに載せたことのない地点か。
 *
 * 端末で作る id は「時刻-乱数」で必ず `-` を含み（`withUserSpot`）、サーバーの
 * id（cuid）は含まない。載せたときに id を差し替えているので、id の形だけで
 * 見分けられ、印の無い古い控えにも効く。
 */
export function isUnsentSpot(spot: Pick<UserSpot, "id">): boolean {
  return spot.id.includes("-");
}

/** 応答が返らないまま順番を握り続けないための打ち切り。 */
const REQUEST_TIMEOUT_MS = 15_000;

let tabQueue: Promise<unknown> = Promise.resolve();

/**
 * 地点の送受信と一括削除を、同じブラウザの全タブで 1 つずつ行う。
 *
 * 一括削除の最中に別のタブ（や直前に開いた地図）が送信を続けていると、
 * サーバーが消した直後に届いて復活する。Web Locks が無い環境では、同じタブの
 * 中だけで順番を守る。
 */
export async function withUserSpotsLock<T>(run: () => Promise<T>): Promise<T> {
  if (typeof navigator === "undefined" || !navigator.locks) {
    const turn = tabQueue.then(run);
    tabQueue = turn.catch(() => undefined);
    return turn;
  }
  return navigator.locks.request("user-spots", run);
}

/**
 * サーバーの値を採るか。**サーバーが整えて欠けただけなら、端末の元の値を残す。**
 * https でない URL は null に、長いメモは途中までになって返ってくる。
 */
function keepOriginal(
  local: string | null | undefined,
  server: string | null | undefined,
  normalize: (raw: unknown) => string | null,
): string | null {
  return (normalize(local) === (server ?? null) ? local : server) ?? null;
}

/** 同じ地点が両方にあるとき。send は、端末の内容をサーバーへ送る必要があるか。 */
function mergeSameSpot(
  local: UserSpot,
  server: UserSpot,
): { spot: UserSpot; send: boolean } {
  /* 直したまま送れていない。端末の内容が新しい */
  if (local.pending)
    return {
      spot: { ...local, id: server.id, createdAt: server.createdAt },
      send: true,
    };
  /* まだ載せたことのない控え。サーバーで空いている欄だけ端末の値で埋める */
  const unsent = isUnsentSpot(local);
  const fillUrl = unsent && !server.url && !!normalizeSpotUrl(local.url);
  const fillMemo = unsent && !server.memo && !!normalizeSpotMemo(local.memo);
  const send = fillUrl || fillMemo;
  return {
    spot: {
      ...server,
      url: fillUrl
        ? local.url
        : keepOriginal(local.url, server.url, normalizeSpotUrl),
      memo: fillMemo
        ? local.memo
        : keepOriginal(local.memo, server.memo, normalizeSpotMemo),
      ...(send ? { pending: true } : {}),
    },
    send,
  };
}

/**
 * 端末の一覧とサーバーの一覧を合わせる。**純粋関数**（テストのため）。
 *
 * - 同じ地点（5 桁で丸めた鍵）は 1 件にする。**名前はサーバー側を採る**
 *   （そちらが後から意図して保存された値）。端末で直してまだ送れていない
 *   ものだけは端末側を採る（`mergeSameSpot`）
 * - 端末にしか無い地点のうち、まだ載せたことのないものだけ「送る」側に
 *   入れる。載せたことがあるのに無いものは、よそで消された地点。画面を
 *   開いただけでは端末から消さず、送り直しもしない
 * - サーバーの空きを超える分は送らず、端末に残す（`full`）。空きが無いのに
 *   送っても断られるだけなので、開くたびに試すこともしない
 * - 並びは登録した順
 */
export function mergeUserSpots(
  local: readonly UserSpot[],
  server: readonly UserSpot[],
  max: number = MAX_USER_SPOTS,
): { list: UserSpot[]; toPush: UserSpot[]; full: boolean } {
  const byKey = new Map<string, UserSpot>();
  for (const s of server) byKey.set(pointKey(s.lat, s.lon), s);

  const pending: UserSpot[] = [];
  const unsent: UserSpot[] = [];
  const gone: UserSpot[] = [];
  for (const s of local) {
    const key = pointKey(s.lat, s.lon);
    const existing = byKey.get(key);
    if (existing) {
      const { spot, send } = mergeSameSpot(s, existing);
      byKey.set(key, spot);
      if (send) pending.push(spot);
    } else if (isUnsentSpot(s)) {
      unsent.push(s);
    } else if (s.pending) {
      gone.unshift(s);
    } else {
      gone.push(s);
    }
  }

  /* 端末にしか無いものを先に残す。よそで消された地点は、余った分だけ */
  const list = [...byKey.values(), ...unsent, ...gone]
    .slice(0, MAX_LOCAL_SPOTS)
    .sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || ""));
  const room = Math.max(0, max - byKey.size);
  return {
    list,
    toPush: [...pending, ...unsent.slice(0, room)],
    full: unsent.length > room,
  };
}

interface ServerSpot {
  id: unknown;
  name: unknown;
  lat: unknown;
  lon: unknown;
  url: unknown;
  memo: unknown;
  createdAt: unknown;
}

/** 応答を読む。**形の合わないものは 1 件ずつ捨てる**（保存と同じ作法）。 */
function parseServerSpots(data: unknown): UserSpot[] {
  const rows = (data as { spots?: unknown })?.spots;
  if (!Array.isArray(rows)) return [];
  return parseUserSpots(
    JSON.stringify(
      rows
        /* null や配列が混じっても落ちない。**1 件ずつ捨てる**（欄を
           読む前に形を見る。以前ここで null の `.id` を読んで
           同期ごと落ちた） */
        .filter((r): r is ServerSpot => typeof r === "object" && r !== null)
        .map((o) => ({
          id: o.id,
          name: o.name,
          lat: o.lat,
          lon: o.lon,
          url: o.url,
          memo: o.memo,
          createdAt: o.createdAt,
        })),
    ),
  );
}

/**
 * その座標の地点を、**端末にあるとおりに**サーバーへ送る。
 *
 * 送る内容は順番が来てから端末を読んで決める。待つ間に消した地点（一括削除
 * など）は送らず、直した地点は直した内容で送る。
 *
 * **戻ってきた id で端末側の id を差し替える。**端末で作る id は
 * その端末だけのもので、これをしないと**消しても DB に残る**
 * （DELETE は id で指すため）。
 */
async function pushSpot(point: { lat: number; lon: number }): Promise<void> {
  if (remote === "off") return;
  await withUserSpotsLock(() => sendSpot(point));
}

async function sendSpot(point: { lat: number; lon: number }): Promise<void> {
  const spot = readUserSpots().find((s) => sameSpot(s, point));
  if (!spot) return;
  try {
    const res = await fetch("/api/spots", {
      method: "POST",
      headers: { "content-type": "application/json" },
      /* 印も一緒に送る。**空で送れば消える**（API 側で null になる）ので、
         「消すための別の口」を作らない */
      body: JSON.stringify({
        name: spot.name,
        lat: spot.lat,
        lon: spot.lon,
        url: spot.url ?? "",
        memo: spot.memo ?? "",
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (res.status === 401) {
      remote = "off";
      return;
    }
    if (res.status === 409) setFull(true);
    if (!res.ok) return;
    remote = "on";
    const data = (await res.json()) as { spot?: unknown };
    const [saved] = parseServerSpots({ spots: [data.spot] });
    if (saved) markSent(spot, saved);
  } catch {
    /* 通信の失敗。端末の値は書けているので画面はそのまま */
  }
}

/**
 * 送れた 1 件に、サーバーの id と作成時刻を入れる。**名前・URL・メモは端末の
 * まま。**送っている間に直されていたら、まだ送れていない印を付ける。
 */
function markSent(sent: UserSpot, saved: UserSpot): void {
  const list = readUserSpots();
  if (!list.some((s) => s.id === sent.id)) return;
  write(
    list.map((s) => {
      if (s.id !== sent.id) return s;
      const edited =
        s.name !== sent.name || s.url !== sent.url || s.memo !== sent.memo;
      return {
        ...s,
        id: saved.id,
        createdAt: saved.createdAt || s.createdAt,
        pending: edited || undefined,
      };
    }),
  );
}

/**
 * サーバーから読み、端末にしか無い地点を送る。**1 回だけ走る。**
 *
 * 認証 cookie が無ければサーバーへ行かず、以後も行かない（401 と同じ）。
 * cookie があるのに 401 なら、セッションが切れている。同じく以後は行かない。
 */
export function syncUserSpots(): Promise<void> {
  if (pulled) return pulled;
  pulled = (async () => {
    if (!hasAuthCookie()) {
      remote = "off";
      return;
    }
    try {
      /* 読んでから端末に書くまでを一続きにする。間に一括削除が入ると、
         消した地点を端末に書き戻してしまう */
      const toPush = await withUserSpotsLock(async () => {
        const res = await fetch("/api/spots", {
          headers: { accept: "application/json" },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (res.status === 401) remote = "off";
        if (!res.ok) return [];
        remote = "on";
        const server = parseServerSpots(await res.json());
        const merged = mergeUserSpots(readUserSpots(), server);
        write(merged.list);
        setFull(merged.full);
        return merged.toPush;
      });
      /* 端末にしか無かった地点を上げる。1 件ずつ順に送る（まとめて
         投げると、上限に当たったときにどれが入ったか分からない） */
      for (const s of toPush) {
        await pushSpot(s);
      }
    } catch {
      /* 通信の失敗。端末の値だけで動く */
    }
  })();
  return pulled;
}

/** テスト用。**本番の経路では呼ばない。** */
export function resetUserSpotsSyncForTest(): void {
  pulled = null;
  remote = "unknown";
  full = false;
}

export function useUserSpots(): readonly UserSpot[] {
  /* 読み出しは外の仕組み（サーバー）との同期なので効果で行う。
     ここで setState はしない（書き込みは store 側で、購読者に伝わる）。 */
  useEffect(() => {
    void syncUserSpots();
  }, []);
  return useSyncExternalStore(subscribe, readSnapshot, readServerSnapshot);
}

/** サーバーの上限のため、この端末にだけ残っている地点の数。 */
export function useWaitingSpotCount(): number {
  return useSyncExternalStore(
    subscribe,
    () => (full ? readSnapshot().filter(isUnsentSpot).length : 0),
    () => 0,
  );
}
