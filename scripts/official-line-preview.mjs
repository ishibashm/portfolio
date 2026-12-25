#!/usr/bin/env node
/**
 * 公式LINEの配信文を、送らずに確かめる。
 *
 * 配信は管理画面からの手作業なので、このスクリプトには送信も通信も無い。
 * 未公開の機能の紹介・二重配信・無料枠超えを、配信の前に見つけるための道具。
 * 文案と配信の記録は docs/official-line/messages.json にまとめてある。
 *
 *   node scripts/official-line-preview.mjs post-pr-2029 --friends 人数 --sent 今月の送信数
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MESSAGES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../docs/official-line/messages.json",
);

/** 空白や改行の違いだけの文面は、同じ配信とみなす。 */
export function fingerprint(text) {
  return createHash("sha256")
    .update(text.normalize("NFKC").replace(/\s+/g, ""))
    .digest("hex");
}

export function validateConfig(config) {
  if (config.mode !== "preview-only" || config.delivery?.enabled !== false)
    throw new Error("配信は無効のままにしてください");
  for (const key of ["provider", "audience", "schedule", "frequency"])
    if (config.delivery[key] !== null)
      throw new Error(`${key} は未決定のため null にしてください`);
}

export function validateDraft(id, draft) {
  if (typeof draft?.text !== "string")
    throw new Error(`文案がありません: ${id}`);
  if (draft.audience !== null || draft.schedule !== null)
    throw new Error("宛先と日時は未決定のため null にしてください");
  if (draft.published && !/^\d{4}-\d{2}-\d{2}$/.test(draft.verifiedAt ?? ""))
    throw new Error(
      "公開済みにするには、本番で確認した日 verifiedAt が要ります",
    );
  if (/Cloud Palette\s*では/.test(draft.text))
    throw new Error("使わない言い回しが入っています");
  const links = draft.text.match(/https?:\/\/[^\s]+/g) ?? [];
  for (const link of links) {
    const { protocol, hostname } = new URL(link);
    if (protocol !== "https:" || hostname !== "cloud-palette.com")
      throw new Error(`想定外のリンク先です: ${link}`);
  }
  return links;
}

/**
 * 配信できない理由を並べる。空なら、人が内容を見て配信を決められる。
 * 人数と送信数は管理画面で見た値を渡す。渡さなければ「未確認」として止める。
 */
export function findBlockers(
  draft,
  { sentLog, friends, sentThisMonth, limit },
) {
  const blockers = [];
  if (!draft.published) blockers.push("紹介する機能がまだ公開されていません");
  const sent = sentLog.find(
    (entry) => fingerprint(entry.text) === fingerprint(draft.text),
  );
  if (sent) blockers.push(`同じ文面を ${sent.sentAt} に配信済みです`);
  if (![friends, sentThisMonth].every((n) => Number.isInteger(n) && n >= 0))
    blockers.push("友だちの人数と今月の送信数が未確認です");
  else if (friends + sentThisMonth > limit)
    blockers.push(
      `無料枠を超えます（今月 ${sentThisMonth} 通 + 今回 ${friends} 通 > ${limit} 通）`,
    );
  return blockers;
}

export async function loadPreview(id, counts = {}) {
  const messages = JSON.parse(await readFile(MESSAGES, "utf8"));
  validateConfig(messages);
  const draft = messages.drafts[id];
  const links = validateDraft(id, draft);
  const blockers = findBlockers(draft, {
    ...counts,
    sentLog: messages.sent,
    limit: messages.monthlyFreeMessages,
  });
  return { id, title: draft.title, links, blockers, text: draft.text };
}

function readCount(name) {
  const at = process.argv.indexOf(name);
  const value = at < 0 ? "" : (process.argv[at + 1] ?? "");
  return /^\d+$/.test(value) ? Number(value) : undefined;
}

async function main() {
  if (process.argv.includes("--send"))
    throw new Error("送信機能はありません。確認専用です。");
  const id = process.argv[2] ?? "";
  const preview = await loadPreview(id, {
    friends: readCount("--friends"),
    sentThisMonth: readCount("--sent"),
  });
  console.log(
    `【確認専用・送信しません】${preview.title}\n\n${preview.text}\n`,
  );
  console.log(
    preview.blockers.length
      ? `配信できない理由:\n${preview.blockers.map((b) => `- ${b}`).join("\n")}`
      : "止める理由はありません。配信するかは人が決めてください。",
  );
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main().catch((error) => {
    console.error(`official-line-preview: ${error.message}`);
    process.exitCode = 1;
  });
