/**
 * @vitest-environment jsdom
 *
 * 管理画面とほかの頁の境目では、画面内の移動で済ませず頁ごと読み直すか。
 * 済ませると、広告のプログラムが残ったまま管理画面に入る。
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const pathname = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: pathname }));

const reload = vi.fn();
/** `start` を読み込んだ文書で、画面内の移動により `now` へ来た状態を作る。 */
async function arrive(start: string, now: string) {
  reload.mockReset();
  const location = { pathname: start, reload };
  vi.stubGlobal("location", location);
  vi.resetModules();
  const { AdminDocumentGate, AdminDocumentWatcher } =
    await import("@/components/admin/AdminDocumentBoundary");
  location.pathname = now;
  pathname.mockReturnValue(now);
  const Secret = vi.fn(() => <p>owner@example.com</p>);
  const { container } = render(
    <>
      <AdminDocumentWatcher />
      {now.startsWith("/admin/") && (
        <AdminDocumentGate>
          <Secret />
        </AdminDocumentGate>
      )}
    </>,
  );
  return { text: container.textContent ?? "", Secret };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("管理画面の境目", () => {
  it("ほかの頁から入ったら、中身を作らずに読み直す", async () => {
    const { text, Secret } = await arrive("/blog", "/admin/metrics");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(Secret).not.toHaveBeenCalled();
    expect(text).not.toContain("owner@example.com");
  });

  it("管理画面から出たら読み直す", async () => {
    await arrive("/admin/metrics", "/blog");
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("管理画面どうし・ほかの頁どうしでは読み直さない", async () => {
    const { text } = await arrive("/admin/blog", "/admin/metrics");
    expect(text).toContain("owner@example.com");
    expect(reload).not.toHaveBeenCalled();
    cleanup();
    await arrive("/", "/administration");
    expect(reload).not.toHaveBeenCalled();
  });

  it("layout の両方に置かれている", () => {
    const read = (file: string) =>
      readFileSync(path.join(process.cwd(), "src/app", file), "utf8");
    expect(read("layout.tsx")).toContain("<AdminDocumentWatcher />");
    expect(read("admin/layout.tsx")).toContain(
      "<AdminDocumentGate>{children}</AdminDocumentGate>",
    );
  });
});
