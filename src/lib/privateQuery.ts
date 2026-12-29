/**
 * 頁の URL に載る「個人に関わる値」を、広告などの外部のプログラムに見せない。
 *
 * AdSense は頁の URL（`#` 以降も含む）と、直前に見ていた同じサイトの頁の URL
 * （document.referrer）を広告の通信に載せる（2026-12-28 に本番で実測）。
 * そこで、広告より前に head で走る小さなプログラムが、下の項目を URL から外し、
 * その履歴 1 件ぶんの history.state へ移す。画面は `readPageQuery()` で読む。
 *
 * - 配ってある URL・ブックマーク・リンク・GET フォームの形は変えない。
 *   サーバーには従来どおりの URL が届き、開いた直後に住所欄から消える
 * - history.state は履歴ごとに残るので、再読み込み・戻る・進むでも値が残る
 * - 履歴を書き換えられず URL から外せないときは、その頁の広告を止める
 * - pushState / replaceState も通すので、サイト内の移動でも URL に出ない
 *
 * **新しく個人に関わる値を URL に載せるときは PRIVATE_QUERY_KEYS に足す。**
 * `__tests__/privateQuery.test.ts` が、分類していない項目を見つけると落ちる。
 */

/** 画面（ブラウザ）が読む項目。 */
const CLIENT_KEYS = [
  "baseLat", // 出発地の座標
  "baseLon",
  "q", // 住所・駅名の検索語
  // 以前の画面が使っていた目的地。いまは読まないが、配った URL には残る
  "toLat",
  "toLon",
  "toName",
] as const;

/** サーバーが頁を描くときに読む項目。再読み込みでは元の URL で取り直す。 */
const SERVER_KEYS = [
  "birthYear", // /houi/today
  "y", // /annai の生まれ年
  "s", // /annai の立春前後
  // /annai/memory：入力の誤りで戻すとき、移動予定の日程・行き先・出発地を書き戻す
  "start",
  "end",
  "dest",
  "dest_name",
  "origin",
  "origin_name",
  "dc", // 行き先・出発地の候補が複数あるときの市区町村コード
  "oc",
] as const;

export const PRIVATE_QUERY_KEYS: readonly string[] = [
  ...CLIENT_KEYS,
  ...SERVER_KEYS,
];

/** history.state の中の置き場所。値は `baseLat=…&baseLon=…` の文字列。 */
export const PRIVATE_QUERY_STATE = "__privateQuery";

/**
 * head に素で置くプログラム。**広告のタグより前に置く。**
 * React より前に走るので、ここだけで完結させる（import を使わない）。
 */
export function privateQueryGuardScript(): string {
  return `(function(){
var K=${JSON.stringify(PRIVATE_QUERY_KEYS)},S=${JSON.stringify(SERVER_KEYS)},N=${JSON.stringify(PRIVATE_QUERY_STATE)};
var h=history,push=h.pushState,rep=h.replaceState;
function st(){try{return h.state;}catch(e){return null;}}
function split(u){
  var keep=[],priv=[];
  u.search.slice(1).split('&').forEach(function(p){
    if(!p)return;
    var k=new URLSearchParams(p).keys().next().value;
    (K.indexOf(k)<0?keep:priv).push(p);
  });
  return {priv:priv.join('&'),url:u.pathname+(keep.length?'?'+keep.join('&'):'')+u.hash};
}
function put(s,v){var o={},k;for(k in s)o[k]=s[k];o[N]=v;return o;}
function pauseAds(){(window.adsbygoogle=window.adsbygoogle||[]).pauseAdRequests=1;}
function wrap(orig,isPush){
  return function(state,title,url){
    if(url==null)return orig.call(h,state,title);
    var u=new URL(url,document.baseURI);
    if(u.origin!==location.origin)return orig.call(h,state,title,url);
    var r=split(u),now=(st()||{})[N];
    if(r.priv)return orig.call(h,put(state,r.priv),title,r.url);
    if(isPush&&now&&u.hash&&u.pathname===location.pathname&&u.search===location.search)state=put(state,now);
    return orig.call(h,state,title,url);
  };
}
/* 取り直しは続けて 2 度しない。印を残せないときは取り直さない */
function mayRefetch(){
  try{
    if(sessionStorage.getItem(N)){sessionStorage.removeItem(N);return false;}
    sessionStorage.setItem(N,'1');
    return sessionStorage.getItem(N)==='1';
  }catch(e){return false;}
}
try{
  var p=wrap(push,true),r=wrap(rep,false);
  /* Safari は続けて呼ぶと例外を投げる。画面ごと落とさず、移動は普通の読み込みで行う */
  h.replaceState=function(s,t,u){try{r(s,t,u);}catch(e){}};
  h.pushState=function(s,t,u){try{p(s,t,u);}catch(e){if(u!=null)location.assign(u);}};
  var first=split(new URL(location.href)),kept=(st()||{})[N];
  if(first.priv){
    try{sessionStorage.removeItem(N);}catch(e){}
    rep.call(h,put(st(),first.priv),'',first.url);
  }else if(kept&&S.some(function(k){return new URLSearchParams(kept).has(k);})&&mayRefetch()){
    pauseAds();
    location.replace(location.pathname+(location.search?location.search+'&':'?')+kept+location.hash);
  }
}catch(e){}
/* 外せなかった頁では、広告を要求せず、次の頁へも URL を渡さない */
try{
  if(split(new URL(location.href)).priv){
    pauseAds();
    var m=document.createElement('meta');
    m.name='referrer';m.content='strict-origin';
    document.head.appendChild(m);
  }
}catch(e){pauseAds();}
/* 頁の中の目次（#…）を押すと state の無い履歴が増えるので、値を引き継ぐ */
var last=st();
addEventListener('hashchange',function(){
  try{if(h.state===null&&last&&last[N])rep.call(h,last,'');}catch(e){}
});
addEventListener('click',function(){last=st();},true);
})();`;
}

/** いまの頁の項目を、URL から外したものも含めて読む。 */
export function readPageQuery(): URLSearchParams {
  const query = new URLSearchParams(window.location.search);
  let state: unknown = null;
  try {
    state = window.history.state;
  } catch {
    /* 読めない環境では URL に残っている値だけで動かす */
  }
  if (typeof state !== "object" || state === null) return query;
  const kept = (state as Record<string, unknown>)[PRIVATE_QUERY_STATE];
  if (typeof kept !== "string") return query;
  const inUrl = new Set(query.keys());
  for (const [key, value] of new URLSearchParams(kept)) {
    if (!inUrl.has(key)) query.append(key, value);
  }
  return query;
}

/**
 * サーバーに描き直してもらうときの URL。サーバーが読む項目を URL から外して
 * あるときだけ、戻したものを返す（無ければ null）。
 *
 * `router.refresh()` は住所欄の URL で取りに行くので、外した項目（生まれ年
 * など）が届かず、その結果だけが画面から消える。代わりに
 * `router.replace(この URL)` を使う。履歴へ書くときに head のプログラムが
 * もう一度外すので、住所欄には出ない。
 */
export function urlForServerRefetch(): string | null {
  const query = readPageQuery();
  if (!SERVER_KEYS.some((key) => query.has(key))) return null;
  return `${window.location.pathname}?${query}${window.location.hash}`;
}

/** いまの頁の項目を 1 つ書き換える（空文字なら消す）。履歴は増やさない。 */
export function replacePageQuery(key: string, value: string): void {
  const query = readPageQuery();
  if (value) query.set(key, value);
  else query.delete(key);
  const search = query.toString();
  try {
    const state = {
      ...(window.history.state as Record<string, unknown> | null),
    };
    delete state[PRIVATE_QUERY_STATE];
    window.history.replaceState(
      state,
      "",
      `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`,
    );
  } catch {
    /* 書き換えられなくても（Safari の回数制限など）、画面の結果は出す */
  }
}
