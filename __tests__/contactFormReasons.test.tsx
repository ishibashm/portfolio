/**
 * @vitest-environment jsdom
 *
 * お問い合わせが保存されなかったときに、そのことと理由が本人に伝わるか。
 */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  default: { contact_messages: { create: mocks.create } },
}));

import ContactPage from "@/app/contact/page";

const valid = {
  name: "テスト",
  email: "test@example.com",
  body: "本文です",
  website: "",
};

/** 回数の制限はモジュールが持つので、毎回読み直して空から始める。 */
async function freshPost() {
  vi.resetModules();
  const { POST } = await import("@/app/api/contact/route");
  return (body: unknown) =>
    POST(
      new Request("https://example.invalid/api/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
}

beforeEach(() => {
  mocks.create.mockReset().mockResolvedValue({});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("受け口", () => {
  it("見えない欄に値があれば保存せず、成功とも返さない", async () => {
    const post = await freshPost();
    const res = await post({ ...valid, website: "https://example.com" });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.ok).toBeUndefined();
    expect(json.code).toBe("hidden_field");
    expect(json.error).toContain("まだ送信できていません");
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it.each(["taro.@docomo.ne.jp", "ta..ro@docomo.ne.jp", ".taro@docomo.ne.jp"])(
    "点の位置で断るときは理由を言う: %s",
    async (email) => {
      const post = await freshPost();
      const res = await post({ ...valid, email });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toContain("点（.）");
      expect(mocks.create).not.toHaveBeenCalled();
    },
  );

  it.each(["taro", "taro@", "", 1, null])(
    "それ以外のメールアドレスの誤りに、点の説明を出さない: %s",
    async (email) => {
      const post = await freshPost();
      const res = await post({ ...valid, email });
      expect(res.status).toBe(400);
      const { error } = await res.json();
      expect(error).toContain("メールアドレスの形");
      expect(error).not.toContain("点（.）");
    },
  );

  it("点が途中に1つずつあるアドレスは、これまでどおり通る", async () => {
    const post = await freshPost();
    const res = await post({ ...valid, email: "ta.ro.x@docomo.ne.jp" });
    expect(res.status).toBe(200);
    expect(mocks.create).toHaveBeenCalledTimes(1);
  });

  it("回数の制限は緩めない（6回目は 429 で、保存しない）", async () => {
    const post = await freshPost();
    for (let i = 0; i < 5; i++) expect((await post(valid)).status).toBe(200);
    expect((await post(valid)).status).toBe(429);
    expect(mocks.create).toHaveBeenCalledTimes(5);
  });
});

describe("画面", () => {
  const field = (id: string) =>
    document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement;
  const fill = (values: Partial<typeof valid> = {}) => {
    render(<ContactPage />);
    for (const [id, value] of Object.entries({ ...valid, ...values }))
      fireEvent.change(field(id), { target: { value } });
  };
  const submit = () =>
    fireEvent.submit(screen.getByRole("button").closest("form")!);

  it("見えない欄が埋まっていたら、空にして送り直せるようにする", async () => {
    const post = await freshPost();
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) =>
      post(JSON.parse(String(init.body))),
    );
    fill({ website: "https://example.com" });
    submit();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("まだ送信できていません");
    expect(screen.queryByText("送信しました")).toBeNull();
    expect(field("website").value).toBe("");
    expect(field("body").value).toBe(valid.body);
    expect(mocks.create).not.toHaveBeenCalled();

    submit();
    await screen.findByText("送信しました");
    expect(mocks.create).toHaveBeenCalledTimes(1);
  });

  it("429 は、本文が英語でも日本語で案内し、入力を残す", async () => {
    vi.stubGlobal("fetch", async () =>
      Response.json({ error: "Too many requests" }, { status: 429 }),
    );
    fill();
    submit();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("1分ほど");
    expect(alert.textContent).not.toContain("Too many");
    expect(field("body").value).toBe(valid.body);
    await waitFor(() =>
      expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );
  });
});
