import { PRIVATE_QUERY_STATE } from "@/lib/privateQuery";

/**
 * 一括削除を、開いたままの別のタブに伝えて読み直させる。
 *
 * 画面は生年月日や出発地を自分の中（React の state）に持っている。端末の
 * 保存を消しても、別のタブで設定を 1 つ変えると、画面に残っていた値が
 * まるごと書き戻されていた。書き戻す画面は物件検索・ホーム・プロフィール・
 * 暦など多く、1 つずつ直すと足した画面で漏れるので、タブごと開き直す。
 *
 * 印は一括削除を押したときだけ変わる。中身は意味のない文字列で、いつ・
 * だれが消したかは入れない。
 */
export const ACCOUNT_CLEARED_KEY = "cp:account-cleared";

/** このページが最後に見た印。 */
let seen: string | null = null;

function readMark(): string | null {
  try {
    return window.localStorage.getItem(ACCOUNT_CLEARED_KEY);
  } catch {
    return null;
  }
}

/** 一括削除を済ませたタブが呼ぶ。自分は読み直さない（結果の文を残す）。 */
export function markAccountCleared(): void {
  seen = Math.random().toString(36).slice(2);
  try {
    window.localStorage.setItem(ACCOUNT_CLEARED_KEY, seen);
  } catch {
    /* 書けない端末では、別のタブにも保存された値が無い */
  }
}

/** 古い値を持ったページを捨てて開き直す。 */
function discardPage(): void {
  try {
    /* 読み直しが始まるまでの間に、通信待ちだった処理が書き戻すのを止める。
       この上書きは、いまのページと一緒に消える */
    Storage.prototype.setItem = () => {};
    /* 出発地の座標などは履歴の中に残り、読み直しても戻る（lib/privateQuery） */
    const state = { ...(window.history.state as Record<string, unknown>) };
    delete state[PRIVATE_QUERY_STATE];
    window.history.replaceState(state, "");
  } catch {
    /* 外せなくても読み直す */
  }
  window.location.reload();
}

/** 別のタブの一括削除を見張る。返り値で見張りをやめる。 */
export function watchAccountCleared(discard = discardPage): () => void {
  seen = readMark();
  const check = () => {
    const mark = readMark();
    if (mark === null || mark === seen) return;
    /* 問い合わせは登録した値を使わない。書きかけの本文を消さない */
    if (window.location.pathname === "/contact") return;
    seen = mark;
    discard();
  };
  /* storage は開いているタブに届く。「戻る」で復元されたページと、止められて
     いたタブには届かないことがあるので、見えたときにも確かめる */
  window.addEventListener("storage", check);
  window.addEventListener("pageshow", check);
  document.addEventListener("visibilitychange", check);
  return () => {
    window.removeEventListener("storage", check);
    window.removeEventListener("pageshow", check);
    document.removeEventListener("visibilitychange", check);
  };
}
