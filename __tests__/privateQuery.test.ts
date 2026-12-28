import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PRIVATE_QUERY_KEYS,
  PRIVATE_QUERY_STATE,
  privateQueryGuardScript,
  readPageQuery,
  replacePageQuery,
} from "@/lib/privateQuery";

/**
 * 座標・生まれ年・検索語が、頁の URL から広告（AdSense）へ渡らないこと。
 *
 * 広告は頁の URL（# 以降も）と document.referrer を送る。広告より前に
 * URL から外れていれば、どちらにも出ない。
 */
const proto = {
  push: window.history.pushState,
  replace: window.history.replaceState,
};

/** その URL を開いた直後に head のプログラムが走った状態にする。 */
function openPage(url: string, state: unknown = null) {
  proto.replace.call(window.history, state, "", url);
  new Function(privateQueryGuardScript())();
}

const here = () =>
  window.location.pathname + window.location.search + window.location.hash;

describe("privateQueryGuardScript", () => {
  beforeEach(() => {
    delete window.adsbygoogle;
    window.sessionStorage.clear();
  });
  afterEach(() => {
    window.history.pushState = proto.push;
    window.history.replaceState = proto.replace;
    proto.replace.call(window.history, null, "", "/");
    vi.restoreAllMocks();
  });

  it("開いた直後に外し、ほかの項目・書き方・#は残し、値は読める", () => {
    openPage(
      "/relocation/arbitrage?targetDate=2027-01-10&baseLat=35.1234&baseLon=136.5678&direction=%E5%8C%97#candidate-import",
    );
    expect(here()).toBe(
      "/relocation/arbitrage?targetDate=2027-01-10&direction=%E5%8C%97#candidate-import",
    );
    const q = readPageQuery();
    expect(q.get("baseLat")).toBe("35.1234");
    expect(q.get("baseLon")).toBe("136.5678");
    expect(q.get("targetDate")).toBe("2027-01-10");
  });

  it.each(PRIVATE_QUERY_KEYS)("%s は URL に残らない", (key) => {
    openPage(`/x?${key}=${encodeURIComponent("架空の値")}&pref=13`);
    expect(here()).toBe("/x?pref=13");
    expect(readPageQuery().get(key)).toBe("架空の値");
  });

  it("符号化された項目名・同じ項目の繰り返しも外す", () => {
    openPage("/x?%62aseLat=35.1&q=a&q=b&pref=13");
    expect(here()).toBe("/x?pref=13");
    expect(readPageQuery().getAll("q")).toEqual(["a", "b"]);
  });

  it("該当の項目が無い頁は URL も履歴の state も変えない", () => {
    openPage("/houi/planner?star=3&purpose=daytrip&from=tokyo", { a: 1 });
    expect(here()).toBe("/houi/planner?star=3&purpose=daytrip&from=tokyo");
    expect(window.history.state).toEqual({ a: 1 });
  });

  it("サイト内の移動（pushState / replaceState）でも URL に出ない", () => {
    openPage("/calendar");
    window.history.pushState(
      { __NA: true },
      "",
      "/relocation/arbitrage?baseLat=35.1234&baseLon=136.5678",
    );
    expect(here()).toBe("/relocation/arbitrage");
    expect(window.history.state.__NA).toBe(true);
    expect(readPageQuery().get("baseLat")).toBe("35.1234");

    // 値の無い頁へ移ったら、前の頁の値を引きずらない
    window.history.pushState({ __NA: true }, "", "/blog");
    expect(readPageQuery().toString()).toBe("");
  });

  it("頁の中の # への移動では値を引き継ぐ", () => {
    openPage("/relocation/arbitrage?baseLat=35.1234&baseLon=136.5678");
    window.history.pushState({}, "", "/relocation/arbitrage#map");
    expect(readPageQuery().get("baseLat")).toBe("35.1234");
  });

  it("検索語の書き換えと消去が、ほかの値を残したまま効く", () => {
    openPage("/relocation/arbitrage?targetDate=2027-01-10&baseLat=35.1234");
    replacePageQuery("q", "架空町駅");
    expect(here()).toBe("/relocation/arbitrage?targetDate=2027-01-10");
    expect(readPageQuery().get("q")).toBe("架空町駅");
    expect(readPageQuery().get("baseLat")).toBe("35.1234");
    replacePageQuery("q", "");
    expect(readPageQuery().has("q")).toBe(false);
    expect(readPageQuery().get("baseLat")).toBe("35.1234");
  });

  it("画面だけで使う値は、再読み込みで取り直さずに読める", () => {
    openPage("/relocation/arbitrage", {
      [PRIVATE_QUERY_STATE]: "baseLat=35.1234&baseLon=136.5678",
    });
    expect(window.adsbygoogle).toBeUndefined();
    expect(readPageQuery().get("baseLat")).toBe("35.1234");
  });

  /** 差し替えた location / history / sessionStorage で head のプログラムを走らせる。 */
  function runWith(opts: {
    href: string;
    history: unknown;
    storage?: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  }) {
    const replace = vi.fn();
    const assign = vi.fn();
    const u = new URL(opts.href);
    const appended: HTMLMetaElement[] = [];
    const run = () =>
      new Function(
        "location",
        "history",
        "document",
        "sessionStorage",
        "addEventListener",
        privateQueryGuardScript(),
      )(
        {
          href: u.href,
          origin: u.origin,
          pathname: u.pathname,
          search: u.search,
          hash: u.hash,
          replace,
          assign,
        },
        opts.history,
        {
          baseURI: u.href,
          createElement: (t: string) => document.createElement(t),
          head: { appendChild: (m: HTMLMetaElement) => appended.push(m) },
        },
        opts.storage ?? window.sessionStorage,
        () => {},
      );
    return { run, replace, assign, appended };
  }
  const paused = () =>
    (window.adsbygoogle as unknown as { pauseAdRequests?: number } | undefined)
      ?.pauseAdRequests === 1;
  const throws = () => {
    throw new DOMException("denied", "SecurityError");
  };
  const reloaded = () => ({
    state: { [PRIVATE_QUERY_STATE]: "birthYear=1981" },
    pushState() {},
    replaceState() {},
  });

  it("サーバーが描く値は、再読み込みのとき広告を止めて元の URL で取り直す", () => {
    const { run, replace } = runWith({
      href: "https://example.com/houi/today?pref=13#top",
      history: reloaded(),
    });
    run();
    expect(replace).toHaveBeenCalledExactlyOnceWith(
      "/houi/today?pref=13&birthYear=1981#top",
    );
    expect(paused()).toBe(true);
  });

  it("取り直しても値の無い URL に戻るときは、続けて取り直さない", () => {
    const { run, replace } = runWith({
      href: "https://example.com/houi/today",
      history: reloaded(),
    });
    run();
    run();
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("取り直せたら歯止めの印を消し、次の再読み込みも効く", () => {
    const first = runWith({
      href: "https://example.com/houi/today",
      history: reloaded(),
    });
    first.run();
    openPage("/houi/today?birthYear=1981");
    expect(window.sessionStorage.length).toBe(0);
    first.run();
    expect(first.replace).toHaveBeenCalledTimes(2);
  });

  it("sessionStorage が使えないときは、取り直さない（繰り返しを止められないため）", () => {
    const { run, replace } = runWith({
      href: "https://example.com/houi/today",
      history: reloaded(),
      storage: { getItem: throws, setItem: throws, removeItem: throws },
    });
    expect(run).not.toThrow();
    expect(replace).not.toHaveBeenCalled();
  });

  it.each([
    [
      "replaceState が例外",
      { state: null, pushState() {}, replaceState: throws },
    ],
    [
      "replaceState が効かない",
      { state: null, pushState() {}, replaceState() {} },
    ],
    ["履歴の操作が無い", { state: null }],
    [
      "state も replaceState も例外",
      {
        get state() {
          return throws();
        },
        pushState: throws,
        replaceState: throws,
      },
    ],
  ])(
    "%s：壊れず、読み直さず、広告を止めて次の頁へも URL を渡さない",
    (_name, history) => {
      const { run, replace, appended } = runWith({
        href: "https://example.com/relocation/arbitrage?baseLat=35.1234",
        history,
      });
      expect(run).not.toThrow();
      expect(replace).not.toHaveBeenCalled();
      expect(paused()).toBe(true);
      expect(appended.map((m) => [m.name, m.content])).toEqual([
        ["referrer", "strict-origin"],
      ]);
    },
  );

  it("履歴の操作が使えなくても、値の無い頁の広告は止めない", () => {
    const { run } = runWith({
      href: "https://example.com/blog",
      history: { state: null, pushState: throws, replaceState: throws },
    });
    expect(run).not.toThrow();
    expect(paused()).toBe(false);
  });

  it("後から履歴の操作が例外になっても、画面を落とさず、移動は普通の読み込みにする", () => {
    const history = { state: null, pushState: throws, replaceState: throws };
    const { run, assign } = runWith({
      href: "https://example.com/calendar",
      history,
    });
    run();
    const h = history as unknown as History;
    expect(() => h.replaceState({}, "", "/calendar")).not.toThrow();
    expect(assign).not.toHaveBeenCalled();
    expect(() => h.pushState({}, "", "/blog")).not.toThrow();
    expect(assign).toHaveBeenCalledExactlyOnceWith("/blog");
  });

  it("画面側も、state が読めない・書けないときに例外を出さず URL の値を読む", () => {
    proto.replace.call(window.history, null, "", "/x?q=a");
    vi.spyOn(window.history, "state", "get").mockImplementation(throws);
    window.history.replaceState = throws;
    expect(readPageQuery().get("q")).toBe("a");
    expect(() => replacePageQuery("q", "b")).not.toThrow();
  });

  it("layout で、広告のタグより前に置かれている", () => {
    const src = readFileSync("src/app/layout.tsx", "utf8");
    const guard = src.indexOf("privateQueryGuardScript()");
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(src.indexOf("pagead/js/adsbygoogle.js"));
    expect(guard).toBeLessThan(src.indexOf("consentDefaultScript()"));
  });
});

/*
  頁の URL の項目の棚卸し。新しい項目が増えたら、個人に関わる値かどうかを
  決めて、PRIVATE_QUERY_KEYS か下の表のどちらかへ入れる。
*/
const REVIEWED_NOT_PRIVATE: Record<string, string> = {
  // 選択肢から選ぶ、広い区分。1 人を指さない
  from: "都市・都道府県・市区町村コード（公開頁の /houi/area と同じ粒度）",
  pref: "都道府県",
  prefecture: "都道府県",
  star: "本命星（9 通り）",
  koku: "刻",
  dir: "方位",
  direction: "方位",
  purpose: "用事の種類",
  weeks: "期間",
  months: "期間",
  // 日付や表示の条件。場所や生まれ年と組にならない
  targetDate: "調べる日",
  tenchusatsuMode: "天中殺の扱い",
  involuntaryMove: "都合による転居か",
  radiusKm: "半径",
  view: "表示の種類",
  kind: "質問の種類",
  t: "記事の話題",
  sort: "並び順",
  // 番号や印。値そのものは入らない
  candidate: "保存した候補の番号。中身は本人しか読めない",
  preset: "保存したプロフィールの番号。中身は端末か本人の登録にある",
  new: "新規作成の印",
  welcome: "登録直後の印",
  next: "ログイン後に戻る頁。パスだけを入れる",
  error: "エラーの種類",
  e: "エラーの種類",
  saved: "保存した印",
  deleted: "消した印",
};

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory())
      return p === join("src", "app", "api") ? [] : sources(p);
    return /\.tsx?$/.test(e.name) ? [p] : [];
  });
}

const all = (re: RegExp, text: string) =>
  [...text.matchAll(re)].map((m) => m[1]);

/** 頁の URL に書く・頁の URL から読む項目を、コードの字面から集める。 */
export function pageQueryKeys(text: string): string[] {
  const keys: string[] = [];
  // 1. サイト内へのリンク "/path?key=…&key=…"
  for (const link of all(
    /["'`](?:\$\{SITE_URL\})?\/(?!api\/)[\w/[\]{}$.-]*\?((?:[^"'`\s]|\$\{[^}]*\})*)/g,
    text,
  ))
    keys.push(...all(/(?:^|&)([A-Za-z_]\w*)=/g, link));
  // 2. GET フォームの入力欄
  if (/method="get"/i.test(text))
    keys.push(
      ...all(/<(?:input|select|textarea)\b[^>]*?\sname="(\w+)"/g, text),
    );
  // 3. 頁のサーバー側・画面側の読み取り
  if (
    /await (?:props\.)?searchParams\b|readPageQuery\(|location\.search|RawSearchParams/.test(
      text,
    )
  ) {
    keys.push(...all(/readParam\(\s*\w+,\s*"(\w+)"/g, text));
    keys.push(...all(/\.(?:get|has)\(\s*"(\w+)"\s*,?\s*\)/g, text));
    if (/const query = \(?await (?:props\.)?searchParams/.test(text))
      keys.push(...all(/\bquery\.(\w+)\b/g, text));
    for (const names of all(
      /const \{([^}]*)\} = \(?await (?:props\.)?searchParams/g,
      text,
    ))
      keys.push(...all(/(?:^|,)\s*(\w+)/g, names));
  }
  // 4. 組み立てた URLSearchParams を、サイト内の頁へのリンクに使うもの
  if (/["'`]\/(?!api\/)[\w/-]*\?\$\{/.test(text)) {
    keys.push(...all(/\.set\(\s*"(\w+)"/g, text));
    for (const obj of all(/new URLSearchParams\(\{([^}]*)\}/g, text))
      keys.push(...all(/(?:^|,)\s*(\w+)\s*(?=[:,]|$)/g, obj));
  }
  return [...new Set(keys)];
}

/** 字面では見分けが付かないが、頁の URL には載せないもの（ファイルごと）。 */
const NOT_PAGE_URL: Record<string, string[]> = {
  "src/components/relocation/AuspiciousDayFinder.tsx": [
    "birthDate",
    "lon",
    "from",
    "to",
    "scope",
  ], // 当サイトの API だけに渡す
  "src/lib/kichihouiPlanner.ts": ["action", "text", "dates", "details"], // Google カレンダーの予定追加リンク
};

describe("頁の URL に載せる項目の棚卸し", () => {
  it("どの項目も、個人に関わる値かどうかが決まっている", () => {
    const unknown = sources("src").flatMap((file) =>
      pageQueryKeys(readFileSync(file, "utf8"))
        .filter(
          (k) =>
            !PRIVATE_QUERY_KEYS.includes(k) &&
            !(k in REVIEWED_NOT_PRIVATE) &&
            !NOT_PAGE_URL[file]?.includes(k),
        )
        .map((k) => `${file}: ${k}`),
    );
    expect(
      unknown,
      "頁の URL は広告（AdSense）へ送られる。座標・生年・住所などなら src/lib/privateQuery.ts へ、違うならこのテストの表へ理由つきで足す",
    ).toEqual([]);
  });

  it("新しい項目の足し方をどれでも見つけられる", () => {
    expect(pageQueryKeys("href={`/x?birthDate=${d}&star=1`}")).toEqual([
      "birthDate",
      "star",
    ]);
    expect(
      pageQueryKeys(
        '<form method="get"><input id="a" name="address" /></form>',
      ),
    ).toEqual(["address"]);
    expect(
      pageQueryKeys('const q = await searchParams; readParam(q, "tel")'),
    ).toEqual(["tel"]);
    expect(
      pageQueryKeys('sp.set("homeLat", v); return `/x?${sp.toString()}`'),
    ).toEqual(["homeLat"]);
  });

  it("外す項目を location.search から直に読まない（開いた時点で空になる）", () => {
    const direct = sources("src").filter((file) => {
      if (file === join("src", "lib", "privateQuery.ts")) return false;
      const text = readFileSync(file, "utf8");
      return (
        /URLSearchParams\(\s*(?:window\.)?location\.search/.test(text) &&
        all(/\.(?:get|has)\(\s*"(\w+)"/g, text).some((k) =>
          PRIVATE_QUERY_KEYS.includes(k),
        )
      );
    });
    expect(direct).toEqual([]);
  });
});
