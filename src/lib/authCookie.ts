/**
 * ログイン済みの手がかり。
 *
 * ブラウザの Supabase はセッションを `sb-<ref>-auth-token` の cookie に
 * 持つ（分割されると `.0` `.1` が付く）。それが無ければ API は 401 を
 * 返すだけなので、ページを開いたときの読み込みはここに当たる前に
 * 引き返す。
 *
 * 開発時は疑似ログイン（utils/supabase/client.ts）があるので常に真。
 * 本番の未ログインだけを止める。cookie があるときの通信と、API が
 * 返す 401 はそのまま。
 */
export function hasAuthCookie(): boolean {
  return (
    process.env.NODE_ENV === "development" ||
    /(?:^|;\s*)sb-[^=;]*-auth-token(?:\.\d+)?=/.test(document.cookie)
  );
}
