import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/*
  「いまの要点」の「次に決める時期」は、スマホ（390px）で 1 行に
  収まらず、末尾の「あと6日」が「…」で切れていた（2026-12-09 実測）。
  スマホは 2 行まで折り返し、sm 以上は 1 行のまま（札を縦に伸ばさない）。
*/
describe("次に決める時期の行", () => {
  const src = readFileSync(
    join(process.cwd(), "src", "components", "bunseki", "SummaryCard.tsx"),
    "utf8",
  );
  const span = /<span\s+title=\{shortText\}\s+className="([^"]+)"/.exec(src);

  it("スマホでは 2 行まで折り返し、末尾を切らない", () => {
    expect(span).not.toBeNull();
    const cls = span![1].split(/\s+/);
    expect(cls).toContain("line-clamp-2");
    // 素の（スマホの）指定に 1 行切りが残っていない
    expect(cls).not.toContain("truncate");
    expect(cls).not.toContain("whitespace-nowrap");
  });

  it("sm 以上は 1 行のまま", () => {
    const cls = span![1].split(/\s+/);
    expect(cls).toContain("sm:truncate");
    expect(cls).toContain("sm:whitespace-nowrap");
    expect(cls).toContain("sm:line-clamp-none");
  });
});
