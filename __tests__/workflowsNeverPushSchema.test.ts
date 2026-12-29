import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * ワークフローから、本番の表を schema.prisma に合わせて消せないようにする。
 *
 * run-seed.yml は `prisma db push --accept-data-loss` を回していた。スキーマに
 * 無い表と列を中身ごと消すので、手動で 1 回動かすだけで取り返しがつかない。
 * 本番には、SQL で足した表やスキーマから参照を外した表が残っている。
 *
 * コメント行（# と、埋め込んだ SQL の --）は見ない（危険を説明する文には同じ語が出てくる）。
 */
const FORBIDDEN =
  /\bdb\s+push\b|--accept-data-loss|--force-reset|\bmigrate\s+(?:reset|dev|deploy)\b|dev-db-push|dev:db:push/;

const withoutComments = (source: string) =>
  source
    .split("\n")
    .filter((line) => !/^\s*(?:#|-- )/.test(line))
    // 行末の「\」で折り返したコマンドも 1 行として見る。
    .join("\n")
    .replace(/\\\n\s*/g, " ");

const dir = path.join(process.cwd(), ".github/workflows");
const files = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));

describe("ワークフローはスキーマを押し付けない", () => {
  it("検査が、消していた元のコマンドを見つけられる", () => {
    expect(
      withoutComments(
        '  DATABASE_URL="$DIRECT_URL" npx prisma db push --accept-data-loss',
      ),
    ).toMatch(FORBIDDEN);
    expect(withoutComments("npx prisma db \\\n  push")).toMatch(FORBIDDEN);
    expect(withoutComments("  # prisma db push は使わない")).not.toMatch(
      FORBIDDEN,
    );
    expect(files).toContain("run-seed.yml");
  });

  it.each(files)("%s", (file) => {
    const source = readFileSync(path.join(dir, file), "utf8");
    expect(withoutComments(source)).not.toMatch(FORBIDDEN);
  });
});
