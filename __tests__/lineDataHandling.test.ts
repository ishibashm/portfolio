// @vitest-environment node
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TtlCache } from "@/lib/apiGuard";
import { lineBotConfig, lineRegistrationOpen } from "@/lib/line/config";
import { hashLineUserId } from "@/lib/line/crypto";
import { splitStarAndOrigin } from "@/lib/line/parsers";
import { createPrismaLineStore, type LineDbClient } from "@/lib/line/store";
import {
  processLineWebhookEvents,
  type LineWebhookEvent,
} from "@/lib/line/webhookHandler";

/**
 * 公式LINE「毎日吉方位」で預かる情報の扱い。
 *
 * 守るもの:
 *   1. 「データ削除」とブロックで、登録と配信の記録を同じトランザクションで消す。
 *      消し切れなかったときに「すべて削除しました」と返さない
 *   2. 配信の設定に関係なく、35 日を過ぎた記録を消せる
 *   3. 登録が終わるまで、LINE の識別子を 1 文字も DB に渡さない
 *   4. 消して登録し直しても、同じ日の 2 通目や人数上限の超過が起きない
 *
 * 店（store）は本物を使い、DB の口だけを差し替えて、流れた SQL を見る。
 */
const db = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/prisma", () => ({
  default: new Proxy(
    {},
    { get: (_, key) => (db.client as Record<string | symbol, unknown>)[key] },
  ),
}));

const UID = "U0123456789abcdef0123456789abcdef";
const NOW = new Date("2026-12-28T09:00:00+09:00");
const config = (() => {
  const c = lineBotConfig({
    LINE_BOT_ENABLED: "true",
    LINE_CHANNEL_SECRET: "test-secret",
    LINE_CHANNEL_ACCESS_TOKEN: "test-token",
    LINE_SUBSCRIBER_ENC_KEY: randomBytes(32).toString("base64"),
  });
  if (!c.enabled) throw new Error("expected enabled");
  return c;
})();
const HASH = hashLineUserId(config.keys.idKey, UID);

type Statement = { sql: string; values: unknown[]; tx: boolean };

/** 流れた SQL を控えるだけの DB。fail に当たる文は例外にする。 */
function recordingDb(fail?: (sql: string) => boolean) {
  const statements: Statement[] = [];
  let rolledBack = 0;
  const run =
    (tx: boolean, result: (sql: string, values: unknown[]) => unknown) =>
    async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings.join("?").replace(/\s+/g, " ").trim();
      statements.push({ sql, values, tx });
      if (fail?.(sql)) throw new Error("db down");
      return result(sql, values);
    };
  const rows = (sql: string, values: unknown[]) => {
    if (sql.includes("COUNT(*)")) return [{ count: 0 }];
    if (!sql.startsWith("INSERT INTO line_subscribers")) return [];
    return [
      {
        user_id_hash: values[0],
        user_id_enc: values[1],
        honmei_star: values[2],
        delivery_mode: "daily_push",
        created_at: NOW,
        updated_at: NOW,
      },
    ];
  };
  const ops = (tx: boolean) => ({
    $queryRaw: run(tx, rows),
    $executeRaw: run(tx, () => 1),
  });
  const client = {
    ...ops(false),
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      try {
        return await fn(ops(true));
      } catch (error) {
        rolledBack++;
        throw error;
      }
    },
  } as unknown as LineDbClient;
  return { client, statements, rolledBack: () => rolledBack };
}

const fetcher = vi.fn();

async function send(
  client: LineDbClient,
  events: LineWebhookEvent[],
  dedupeCache = new TtlCache<true>(300_000),
) {
  return processLineWebhookEvents({
    events: events.map((e) => ({
      replyToken: "rt",
      source: { type: "user", userId: UID },
      ...e,
    })),
    config,
    store: createPrismaLineStore(client),
    fetcher,
    dedupeCache,
    now: NOW,
  });
}
const text = (value: string): LineWebhookEvent => ({
  type: "message",
  message: { type: "text", text: value },
});
const postback = (data: string): LineWebhookEvent => ({
  type: "postback",
  postback: { data },
});
const lastReply = () => String(fetcher.mock.calls.at(-1)?.[1]?.body ?? "");
const writes = (statements: Statement[]) =>
  statements.filter((s) => /^(INSERT|UPDATE|DELETE)/.test(s.sql));

beforeEach(() => {
  fetcher.mockReset();
  fetcher.mockImplementation(async () => new Response("{}", { status: 200 }));
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("削除", () => {
  const expectBothDeleted = (statements: Statement[]) => {
    const deleted = writes(statements);
    expect(deleted.map((s) => s.sql)).toEqual([
      "DELETE FROM line_subscribers WHERE user_id_hash = ?",
      "DELETE FROM line_push_daily_log WHERE user_id_hash = ?",
    ]);
    for (const s of deleted) {
      expect(s.tx).toBe(true);
      expect(s.values).toEqual([HASH]);
    }
  };

  it("「データ削除」で、登録と配信の記録を同じトランザクションで消す", async () => {
    const { client, statements } = recordingDb();
    await send(client, [text("データ削除")]);
    expectBothDeleted(statements);
    expect(lastReply()).toContain("すべて削除しました");
  });

  it("ブロック（友だち解除）でも両方消す", async () => {
    const { client, statements } = recordingDb();
    const stats = await send(client, [{ type: "unfollow" }]);
    expect(stats.deleted).toBe(1);
    expectBothDeleted(statements);
  });

  it.each(["line_subscribers", "line_push_daily_log"])(
    "%s の削除に失敗したら取り消し、「すべて削除しました」と返さない",
    async (table) => {
      const { client, rolledBack } = recordingDb((sql) =>
        sql.startsWith(`DELETE FROM ${table}`),
      );
      await send(client, [text("データ削除")]);
      expect(rolledBack()).toBe(1);
      expect(lastReply()).not.toContain("削除しました");
      expect(lastReply()).toContain("削除を終えられませんでした");
    },
  );

  it("ブロック時の削除に失敗したイベントは、再送されたら処理し直す", async () => {
    let down = true;
    const { client, statements } = recordingDb(() => down);
    const cache = new TtlCache<true>(300_000);
    const event = { type: "unfollow", webhookEventId: "ev-1" };
    expect((await send(client, [event], cache)).failed).toBe(1);
    down = false;
    statements.length = 0;
    expect((await send(client, [event], cache)).deleted).toBe(1);
    expectBothDeleted(statements);
    expect((await send(client, [event], cache)).deduped).toBe(1);
  });
});

describe("登録が終わるまで保存しない", () => {
  it("友だち追加と登録の途中では、DB に何も書かない", async () => {
    const { client, statements } = recordingDb();
    for (const event of [
      { type: "follow" },
      text("設定"),
      postback("star:3"),
      text("1985-04-12"),
      text("1985"),
      postback("typing:3"),
      text("渋谷区"),
      text("府中市"),
      postback("origin:area:13206"),
      text("三碧木星／府中市"),
      text("三碧木星／無い町の名前"),
      text("こんにちは"),
    ]) {
      const stats = await send(client, [event]);
      expect(stats.replied).toBe(1);
    }
    expect(writes(statements)).toEqual([]);
  });

  it("選んだ本命星は次のボタンに載り、押すと登録が終わる", async () => {
    const { client, statements } = recordingDb();
    await send(client, [postback("star:3")]);
    expect(lastReply()).toContain('"data":"reg:3:city:nagoya"');
    expect(lastReply()).toContain('"fillInText":"三碧木星／"');
    await send(client, [postback("reg:3:city:nagoya")]);
    const [insert, ...rest] = writes(statements);
    expect(rest).toEqual([]);
    expect(insert.sql).toMatch(/^INSERT INTO line_subscribers/);
    expect(insert.values).toEqual(
      expect.arrayContaining([HASH, 3, "city", "nagoya", "名古屋", 23]),
    );
  });

  it("出発地を先に送っても、本命星を選べば登録が終わる", async () => {
    const { client, statements } = recordingDb();
    await send(client, [text("渋谷区")]);
    expect(lastReply()).toContain('"data":"reg:3:area:13113"');
    await send(client, [postback("reg:3:area:13113")]);
    expect(writes(statements)).toHaveLength(1);
  });

  it("候補が複数の地名でも、選んだ本命星を引き継ぐ", async () => {
    const { client } = recordingDb();
    await send(client, [text("三碧木星／府中市")]);
    expect(lastReply()).toContain('"data":"reg:3:area:13206"');
  });

  it("生年月日・郵便番号・番地は、登録の SQL に渡らない", async () => {
    const { client, statements } = recordingDb();
    await send(client, [text("1985-04-12 渋谷区")]);
    const values = JSON.stringify(writes(statements).map((s) => s.values));
    expect(writes(statements)).toHaveLength(1);
    expect(values).not.toMatch(/1985|0412|04-12/);
    expect(values).not.toContain(UID);
  });

  it("本命星と出発地を 1 通から分ける", () => {
    expect(splitStarAndOrigin("三碧木星／渋谷区")).toEqual({
      star: 3,
      originText: "渋谷区",
    });
    expect(splitStarAndOrigin("1985/4/12 愛知県 名古屋市")).toEqual({
      star: 6,
      originText: "愛知県 名古屋市",
    });
    for (const input of ["1985/4/12", "三碧木星／", "愛知県 名古屋市"]) {
      expect(splitStarAndOrigin(input)).toBeNull();
    }
  });
});

describe("消して登録し直したときの上限と二重配信", () => {
  it("登録した日を配信済みの日として入れ、その日は送らない", async () => {
    const { client, statements } = recordingDb();
    await send(client, [postback("reg:3:city:nagoya")]);
    const [insert] = writes(statements);
    expect(insert.sql).toContain("last_pushed_date");
    expect(insert.values).toContain("2026-12-28");
  });

  it("送る権利は、登録が残っていて配信中の人にだけ渡す", async () => {
    const { client, statements } = recordingDb();
    const claimed = await createPrismaLineStore(client).claimDailyPush(
      "2026-12-28",
      HASH,
      "00000000-0000-4000-8000-000000000000",
      NOW,
    );
    expect(claimed).toBe(false);
    expect(statements[0].sql).toContain("FROM line_subscribers");
    expect(statements[0].sql).toContain("delivery_mode = 'daily_push'");
    expect(statements[0].sql).toContain("ON CONFLICT (day_jst, user_id_hash)");
  });
});

describe("POST /api/cron/line-retention", () => {
  const call = async (auth: string) => {
    const route = await import("@/app/api/cron/line-retention/route");
    return route.POST(
      new Request("https://cloud-palette.com/api/cron/line-retention", {
        method: "POST",
        headers: { authorization: auth },
      }),
    );
  };
  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", "test-cron");
    vi.stubEnv("LINE_BOT_ENABLED", "false");
    vi.stubEnv("LINE_DAILY_PUSH_ENABLED", "false");
    vi.stubEnv("LINE_CHANNEL_ACCESS_TOKEN", "");
    vi.stubEnv("LINE_SUBSCRIBER_ENC_KEY", "");
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  });
  afterEach(() => vi.useRealTimers());

  it("配信が OFF で鍵が無くても、35 日より前の記録だけを消す", async () => {
    const { client, statements } = recordingDb();
    db.client = client;
    const res = await call("Bearer test-cron");
    expect(res.status).toBe(200);
    expect(statements).toEqual([
      {
        sql: "DELETE FROM line_push_daily_log WHERE day_jst < ?",
        values: ["2026-11-23"],
        tx: false,
      },
    ]);
  });

  it("認証が無ければ DB に触れず、失敗は 500 で知らせる", async () => {
    const denied = recordingDb();
    db.client = denied.client;
    expect((await call("Bearer nope")).status).toBe(401);
    expect(denied.statements).toEqual([]);
    db.client = recordingDb(() => true).client;
    expect((await call("Bearer test-cron")).status).toBe(500);
  });

  it("配信とは別の定時実行から、毎日呼ぶ", () => {
    const yml = readFileSync(".github/workflows/line-retention.yml", "utf8");
    expect(yml).toMatch(/- cron: "\d+ \d+ \* \* \*"/);
    expect(yml).toContain("/api/cron/line-retention");
  });
});

describe("サイトの説明", () => {
  const read = (path: string) =>
    readFileSync(path, "utf8").replace(/\s+/g, " ");
  const privacy = read("src/app/privacy/page.tsx");

  it("保存する列を増やしたら、プライバシーポリシーを見直す", () => {
    const schema = readFileSync("prisma/schema.prisma", "utf8");
    const columns = (model: string) =>
      [
        ...(
          schema.match(
            new RegExp(`model ${model} \\{([\\s\\S]*?)\\n\\}`),
          )?.[1] ?? ""
        ).matchAll(/^ {2}(\w+) /gm),
      ].map((m) => m[1]);
    // dialogState は使っていない（常に NULL）
    expect(columns("LineSubscriber")).toEqual(
      "userIdHash userIdEnc honmeiStar originType originCode originLabel originPref originLon deliveryMode dialogState lastPushedDate createdAt updatedAt".split(
        " ",
      ),
    );
    expect(columns("LinePushDailyLog")).toEqual(
      "dayJst userIdHash retryKey status createdAt".split(" "),
    );
    expect(privacy).toContain("この記録は35日を過ぎたら");
    expect(privacy).toContain("登録した内容と配信の記録を両方とも削除します");
  });

  it("受け付けていない間は、そう書く", () => {
    expect(lineRegistrationOpen({})).toBe(false);
    expect(lineRegistrationOpen({ LINE_BOT_ENABLED: "true" })).toBe(true);
    const closed = "現在、「毎日吉方位」の登録は受け付けていません。";
    expect(privacy).toContain(closed);
    expect(read("src/components/account/AccountPanel.tsx")).toContain(closed);
  });
});
