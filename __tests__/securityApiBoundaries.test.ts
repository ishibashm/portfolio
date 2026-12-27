// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  create: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  default: {
    contact_messages: { create: mocks.create },
  },
}));
import { POST as contact } from "@/app/api/contact/route";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.create.mockResolvedValue({});
});
const post = (body: unknown) =>
  new Request("https://example.invalid/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
it("contact rejects coercible objects and accepts bounded text", async () => {
  expect(
    (
      await contact(
        post({ name: {}, email: "test@example.invalid", body: "hello" }),
      )
    ).status,
  ).toBe(400);
  expect(mocks.create).not.toHaveBeenCalled();
  expect(
    (
      await contact(
        post({ name: "Fixture", email: "test@example.invalid", body: "hello" }),
      )
    ).status,
  ).toBe(200);
  expect(mocks.create).toHaveBeenCalledTimes(1);
  expect(mocks.create.mock.calls[0][0].data).not.toHaveProperty("user_agent");
});
