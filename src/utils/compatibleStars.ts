/**
 * 本命星（と月命星）から見て、吉に数える星。
 *
 * 相生（自分を生む星・自分が生む星）に加え、同じ五行の星（比和）も吉に
 * 数える。以前は相生だけで、同じ五行は「平」に落ちていた。
 *
 * **五黄土星は方位として使わない。**盤の五黄は五黄殺で、比和の相手に
 * 入れない（二黒・八白の相手は互いだけ。五黄の人から見た比和は二黒と
 * 八白で、五黄の方位そのものは従来どおり五黄殺）。同じ星は本命殺で、
 * 比和の相手に入れない。
 *
 * 定義はここだけ。判定（ephemerisEngine）と、理由を書く画面が
 * 別々の表を持つと、片方だけ古くなる。
 */

/** 相生だけ。比和を足す前の表。順序は従来どおり。 */
const SOSEI: Record<number, readonly number[]> = {
  1: [6, 7, 3, 4],
  2: [9, 6, 7],
  3: [1, 9],
  4: [1, 9],
  5: [9, 6, 7],
  6: [2, 5, 8, 1],
  7: [2, 5, 8, 1],
  8: [9, 6, 7],
  9: [3, 4, 2, 5, 8],
};

/**
 * 比和の相手。同じ星と五黄（5）は入れない。
 * 一白（水）と九紫（火）は同じ五行の星が自分以外に無い。
 */
const HIWA: Record<number, readonly number[]> = {
  1: [],
  2: [8],
  3: [4],
  4: [3],
  5: [2, 8],
  6: [7],
  7: [6],
  8: [2],
  9: [],
};

/** 相生の相手に、比和の相手を後ろへ足す。相生を比和より下にはしない。 */
export function getCompatibleStars(star: number): number[] {
  const sosei = SOSEI[star];
  if (!sosei) return [];
  return [...sosei, ...HIWA[star]];
}

/** その星が、本命星（または月命星）の比和の相手か。 */
export function isHiwaPartner(
  personalStar: number,
  otherStar: number,
): boolean {
  return HIWA[personalStar]?.includes(otherStar) ?? false;
}

/** 目的別の絞り込みで相生の表を差し替えたあと、比和だけ足し直す。 */
export function withHiwaPartners(
  personalStar: number,
  stars: readonly number[],
): number[] {
  const out = [...stars];
  for (const partner of HIWA[personalStar] ?? []) {
    if (!out.includes(partner)) out.push(partner);
  }
  return out;
}

/**
 * 吉方位の説明に出す一文。頁とガイドで文言を分けない。
 * 判定の色は既存の吉の色を使い、この文自体は地の文。
 */
export const HIWA_EXPLANATION =
  "比和（ひわ）は、同じ五行どうしの組み合わせです。木と木、土と土、金と金のように、同じ気が重なって力を強め合うと考えます。本命星と同じ五行の星が回る方位は、凶方位にかからなければ吉方位として扱います。一白水星と九紫火星には比和の相手がありません。";

/** 方位ごとの理由。吉と出たマスのうち、比和で吉になったもの。 */
export const HIWA_VERDICT_NOTE =
  "本命星と同じ五行の星（比和）が回座しています。凶方位に当たっていなければ、吉方位として扱います。";
