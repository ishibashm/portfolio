import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

/**
 * 共有カード（og:image）を C 案（紺の帯と明朝体）で描く。
 *
 * 見た目の決まり（デザイン｜制作の C 案）:
 *   1200×630、背景 #faf7f5。上に高さ 104px の紺 #1e3a6e の帯。帯の左に
 *   カテゴリ 36px 太字、右に「Cloud Palette」30px、どちらも #faf7f5。
 *   題は Noto Serif JP Bold 72px、行間 1.32、字間 2px、#1e3a6e。
 *   題の下 36px に 120×6px の紅 #af3950 の線。補足は Noto Sans JP 36px #57534e。
 *   一番下に高さ 14px の紺の線。左右の余白 80px。
 *
 * Satori（next/og）は日本語のグリフを持たないので、フォントを同梱して渡す。
 * Satori は TTF/OTF しか読めない（woff2 は不可）。明朝は Noto Serif CJK JP
 * （デザイン元データの NotoSerifJP-Bold.otf と同じ書体）を JIS 第1・第2水準・
 * かな・ASCII・よく使う約物に絞ったもの。ライセンスは隣の OFL.txt。
 * 実行時に Google Fonts などは取りに行かない。
 */

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

const PAD_X = 80;
const CONTENT_WIDTH = OG_WIDTH - PAD_X * 2; // 1040
const TITLE_SIZES = [72, 64, 56, 48, 42];
const MAX_LINES = 3;
const LETTER_SPACING = 2;

/** 帯のカテゴリ（/houi 以下の画像で使う）。 */
export const HOUI_OG_CATEGORY = "本命星別・引越しの方位";

/*
  字幅の見積もり。折り返しと大きさ決めのための近似で、全角は 1em、
  半角は 0.58em とみる。実際のはみ出しは描いた PNG で確かめる。
*/
function charEm(ch: string): number {
  const c = ch.codePointAt(0) ?? 0;
  if (c < 0x2000) return 0.58;
  if (c >= 0xff61 && c <= 0xff9f) return 0.5;
  return 1;
}

function textWidth(text: string, size: number): number {
  const chars = Array.from(text);
  const em = chars.reduce((s, ch) => s + charEm(ch), 0);
  return em * size + Math.max(0, chars.length - 1) * LETTER_SPACING;
}

// 行頭に来てはいけない字（簡易な禁則）
const NO_LINE_START = new Set(
  Array.from(
    "、。，．・：；？！ー）］｝」』】〉》〕”’ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ…‥｜|",
  ),
);
// 行末に来てはいけない字
const NO_LINE_END = new Set(Array.from("（［｛「『【〈《〔“‘"));

const isSpace = (ch: string | undefined) => ch === " " || ch === "\u3000";
const isDigit = (ch: string | undefined) => !!ch && /[0-9０-９]/.test(ch);
const isHira = (ch: string | undefined) => !!ch && /[\u3041-\u309f]/.test(ch);
const isKata = (ch: string | undefined) =>
  !!ch && /[\u30a0-\u30ff\u31f0-\u31ffー]/.test(ch);
const isLatin = (ch: string | undefined) => !!ch && /[A-Za-z0-9]/.test(ch);
const PUNCT_BREAK = new Set(Array.from("、。！？!?"));
const SEPARATORS = new Set(Array.from("｜|"));

/**
 * 題を区切りに分ける（BudouX のような学習モデルは使わず、単純な規則だけ）。
 * 切れ目: 句読点「、。！？」の後、区切り記号「｜」の前、空白。
 * 数字の前後（「5 方位」「2027 年」）の空白では切らない。
 */
export function ogTitleSegments(text: string): string[] {
  const chars = Array.from(text);
  const segs: string[] = [];
  let cur = "";
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const next = chars[i + 1];
    if (isSpace(ch)) {
      const prev = chars[i - 1];
      if (
        (isDigit(prev) || prev === "年") &&
        (isDigit(next) || next === "年" || next === "月")
      ) {
        cur += ch;
        continue;
      }
      if (isDigit(prev) && next !== undefined && !PUNCT_BREAK.has(next)) {
        // 「5 方位」の空白
        cur += ch;
        continue;
      }
      if (cur) segs.push(cur);
      cur = "";
      continue;
    }
    if (SEPARATORS.has(ch) && cur) {
      segs.push(cur);
      cur = "";
    }
    cur += ch;
    if (next === undefined || isSpace(next) || SEPARATORS.has(next)) continue;
    if (PUNCT_BREAK.has(ch)) {
      segs.push(cur);
      cur = "";
    }
  }
  if (cur) segs.push(cur);
  return segs;
}

// 途中で折りたくない語（サイトの題によく出るもの）
const KEEP_WORDS = [
  "引っ越し",
  "引っ越す",
  "引っ越した",
  "引越し",
  "引越す",
  "引越した",
  "日取り",
  "予算",
  "流派",
  "八卦",
  "吉凶",
  "月盤",
  "年盤",
  "日盤",
  "市区町村",
  "家賃相場",
  "本命星",
  "天中殺",
];

/** 位置 k（chars[k] の前）で切ると、KEEP_WORDS の途中になるか。 */
function splitsWord(chars: string[], k: number): boolean {
  const text = chars.join("");
  const before = chars.slice(0, k).join("").length;
  for (const w of KEEP_WORDS) {
    let at = text.indexOf(w);
    while (at >= 0) {
      if (at < before && before < at + w.length) return true;
      at = text.indexOf(w, at + 1);
    }
  }
  return false;
}

/** 字の切れ目で折るときの、切ってよい位置か。 */
function canBreakBetween(prev: string, next: string): boolean {
  if (NO_LINE_START.has(next) || NO_LINE_END.has(prev)) return false;
  if (isHira(next)) return false; // 送り仮名の途中
  if (isKata(prev) && isKata(next)) return false;
  if (isLatin(prev) && isLatin(next)) return false;
  if (
    (isDigit(prev) || prev === "/" || prev === "／") &&
    (isDigit(next) || "/／年月日時分〜~".includes(next))
  )
    return false;
  if (isDigit(next) && "年月日時".includes(prev) === false && isDigit(prev))
    return false;
  return true;
}

/** 1 行に収まらない文字列を、字の切れ目で折る。 */
function breakLong(text: string, size: number): string[] {
  const chars = Array.from(text);
  const out: string[] = [];
  let start = 0;
  while (start < chars.length) {
    let end = start;
    while (
      end < chars.length &&
      textWidth(chars.slice(start, end + 1).join(""), size) <= CONTENT_WIDTH
    )
      end++;
    if (end >= chars.length) {
      out.push(chars.slice(start).join(""));
      break;
    }
    if (end === start) end = start + 1;
    let k = end;
    while (
      k > start + 1 &&
      (!canBreakBetween(chars[k - 1], chars[k]) || splitsWord(chars, k))
    )
      k--;
    if (
      k <= start + 1 ||
      textWidth(chars.slice(start, k).join(""), size) < CONTENT_WIDTH * 0.5
    )
      k = end;
    // 行頭禁止の字は前の行に入れる
    while (k < chars.length && NO_LINE_START.has(chars[k])) k++;
    out.push(chars.slice(start, k).join(""));
    start = k;
  }
  return out.map((l) => l.trim()).filter((l) => l !== "");
}

/**
 * 題を行に割る。明示の改行（\n）は残す。幅を超えたら句読点・「｜」・空白で折り、
 * 1 つの区切りだけで 1 行に収まらないときだけ字の切れ目で折る。
 */
export function wrapOgTitle(title: string, size: number): string[] {
  const out: string[] = [];
  const width = (t: string) => textWidth(t.trim(), size);
  for (const para of title.replace(/\r/g, "").split("\n")) {
    const segs = ogTitleSegments(para.trim());
    let line = "";
    for (const seg of segs) {
      const sep = line && !SEPARATORS.has(Array.from(seg)[0]) ? "" : "";
      const joined = line + sep + seg;
      if (line && width(joined) > CONTENT_WIDTH) {
        out.push(line.trim());
        line = "";
      }
      if (!line && width(seg) > CONTENT_WIDTH) {
        const parts = breakLong(seg.trim(), size);
        out.push(...parts.slice(0, -1));
        line = parts[parts.length - 1] ?? "";
        continue;
      }
      line = line ? line + seg : seg;
    }
    if (line.trim()) out.push(line.trim());
  }
  return out.filter((l) => l !== "");
}

export type OgTitleLayout = { size: number; lines: string[] };

/** 行の割り方の粗さ。0 なら句読点などの切れ目だけで折れている。 */
function breakPenalty(lines: string[]): number {
  // 途中で折れた行があっても、最終行が短すぎるときだけ小さくする
  const last = Array.from(lines[lines.length - 1] ?? "");
  return lines.length > 1 && last.length <= 3 ? 1 : 0;
}

/**
 * 題の大きさと行。基本は 72px。3 行に収まらないとき、または 72px だと
 * 句読点以外の所で折れて最終行が短いときは、56px まで段階的に小さくして
 * より収まりのよい大きさを採る。最小でも 3 行に収まらなければ
 * 3 行目の末尾を「…」にする。
 */
export function ogTitleLayout(title: string): OgTitleLayout {
  const t = title.trim() || "Cloud Palette";
  let best: (OgTitleLayout & { penalty: number }) | undefined;
  for (const size of TITLE_SIZES) {
    const lines = wrapOgTitle(t, size);
    if (lines.length === 0) return { size, lines: [t] };
    if (lines.length > MAX_LINES) continue;
    const penalty = breakPenalty(lines);
    if (penalty === 0) return { size, lines };
    if (!best || penalty < best.penalty) best = { size, lines, penalty };
    if (size <= 56) break;
  }
  if (best) return { size: best.size, lines: best.lines };
  const size = TITLE_SIZES[TITLE_SIZES.length - 1];
  const lines = wrapOgTitle(t, size).slice(0, MAX_LINES);
  let last = Array.from(lines[MAX_LINES - 1] ?? "");
  while (
    last.length > 1 &&
    textWidth(last.join("") + "…", size) > CONTENT_WIDTH
  ) {
    last = last.slice(0, -1);
  }
  lines[MAX_LINES - 1] = last.join("").replace(/[、。，．\s]+$/, "") + "…";
  return { size, lines };
}

/** 以前の名前。題の大きさだけを返す。 */
export function ogTitleFontSize(title: string): number {
  return ogTitleLayout(title).size;
}

const FONT_DIR = path.join(process.cwd(), "src/lib/og");
const SANS_PATH = path.join(FONT_DIR, "NotoSansJP-Bold.ttf");
const SERIF_PATH = path.join(FONT_DIR, "NotoSerifJP-Bold.subset.otf");

let fontsPromise:
  | Promise<{ sans: ArrayBuffer; serif: ArrayBuffer }>
  | undefined;

async function readFont(p: string): Promise<ArrayBuffer> {
  const buf = await readFile(p);
  if (buf.byteLength < 100_000) {
    throw new Error("日本語の OG フォントが小さすぎます");
  }
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

function loadFonts() {
  /*
    fetch(new URL(..., import.meta.url)) は Vite のテストで localhost に
    化けて読めない。実行位置からのパスで読む。standalone への同梱は
    next.config の outputFileTracingIncludes（この経路は cwd を静的に
    追えないため）。
  */
  fontsPromise ??= Promise.all([
    readFont(SANS_PATH),
    readFont(SERIF_PATH),
  ]).then(([sans, serif]) => ({ sans, serif }));
  return fontsPromise;
}

export async function ogImage(input: {
  /** 上の紺の帯の左に出すカテゴリ。 */
  eyebrow: string;
  /** 題。\n で改行位置を指定できる。 */
  title: string;
  /** 紅の線の下の補足。省くと出さない。 */
  subtitle?: string;
}): Promise<ImageResponse> {
  const { sans, serif } = await loadFonts();
  const { size, lines } = ogTitleLayout(input.title);
  const subtitle = input.subtitle?.trim();
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: "#faf7f5",
        color: "#1c1917",
        fontFamily: "Noto Sans JP",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          width: OG_WIDTH,
          height: 104,
          background: "#1e3a6e",
          paddingLeft: PAD_X,
          paddingRight: PAD_X,
        }}
      >
        <div
          style={{
            display: "flex",
            fontSize: 36,
            fontWeight: 700,
            color: "#faf7f5",
            letterSpacing: 2,
          }}
        >
          {input.eyebrow}
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 30,
            fontWeight: 700,
            color: "#faf7f5",
            letterSpacing: 2,
          }}
        >
          Cloud Palette
        </div>
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          flex: 1,
          paddingLeft: PAD_X,
          paddingRight: PAD_X,
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            fontFamily: "Noto Serif JP",
            fontWeight: 700,
            fontSize: size,
            lineHeight: 1.32,
            color: "#1e3a6e",
            letterSpacing: LETTER_SPACING,
          }}
        >
          {lines.map((line, i) => (
            <div key={i} style={{ display: "flex", whiteSpace: "nowrap" }}>
              {line}
            </div>
          ))}
        </div>
        <div
          style={{
            display: "flex",
            width: 120,
            height: 6,
            background: "#af3950",
            marginTop: 36,
          }}
        />
        {subtitle ? (
          <div
            style={{
              display: "flex",
              marginTop: 26,
              fontSize: 36,
              color: "#57534e",
            }}
          >
            {subtitle}
          </div>
        ) : null}
      </div>
      <div
        style={{
          display: "flex",
          width: OG_WIDTH,
          height: 14,
          background: "#1e3a6e",
        }}
      />
    </div>,
    {
      width: OG_WIDTH,
      height: OG_HEIGHT,
      fonts: [
        { name: "Noto Sans JP", data: sans, weight: 700, style: "normal" },
        { name: "Noto Sans JP", data: sans, weight: 400, style: "normal" },
        { name: "Noto Serif JP", data: serif, weight: 700, style: "normal" },
      ],
    },
  );
}
