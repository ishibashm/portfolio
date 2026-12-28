// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { paidApisDisabled } from "@/lib/paidApis";
import { remindersConfig } from "@/lib/reminders";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it("未設定と true は停止、false だけ再開する", () => {
  expect(paidApisDisabled({ PAID_APIS_DISABLED: undefined })).toBe(true);
  expect(paidApisDisabled({ PAID_APIS_DISABLED: "" })).toBe(true);
  expect(paidApisDisabled({ PAID_APIS_DISABLED: "true" })).toBe(true);
  expect(paidApisDisabled({ PAID_APIS_DISABLED: "1" })).toBe(true);
  expect(paidApisDisabled({ PAID_APIS_DISABLED: "false" })).toBe(false);
});

it("鍵が揃っていても PAID_APIS_DISABLED=true ではメール送信を有効にしない", () => {
  const env = {
    PAID_APIS_DISABLED: "true",
    RESEND_API_KEY: "re_x",
    REMINDER_FROM_EMAIL: "a@b.c",
    REMINDER_SECRET: "s".repeat(40),
  };
  expect(remindersConfig(env).enabled).toBe(false);
});
