// @vitest-environment node
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const workflow = readFileSync(resolve(".github/workflows/deploy.yml"), "utf8");
const SHA = "a".repeat(40);
const TIP = "b".repeat(40);

const temp = mkdtempSync(join(tmpdir(), "deploy-stale-"));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

// 偽の gh。FAKE_TIP / FAKE_STATUS / FAKE_FILES（改行区切り）/ FAKE_NFILES で応答する。
const bin = join(temp, "bin");
const ghPath = join(bin, "gh");
(() => {
  mkdirSync(bin);
  writeFileSync(
    ghPath,
    `#!/usr/bin/env bash
case "$*" in
  *commits/master*) [ "$FAKE_TIP" = "FAIL" ] && exit 1; echo "$FAKE_TIP" ;;
  *"@tsv"*) printf '%s\\t%s\\n' "$FAKE_STATUS" "$FAKE_NFILES" ;;
  *filename*) printf '%s' "$FAKE_FILES" ;;
  *) exit 1 ;;
esac
`,
  );
  chmodSync(ghPath, 0o755);
})();

function check(env: Record<string, string>) {
  const r = spawnSync("bash", ["scripts/deploy_stale_check.sh"], {
    encoding: "utf8",
    env: {
      NODE_ENV: "test",
      PATH: `${bin}:${process.env.PATH}`,
      GITHUB_REPOSITORY: "o/r",
      GITHUB_SHA: SHA,
      GITHUB_EVENT_NAME: "push",
      FAKE_NFILES: "1",
      FAKE_STATUS: "ahead",
      ...env,
    },
  });
  expect(r.status).toBe(0);
  return r.stdout.match(/^stale=(true|false)$/m)?.[1];
}

function relevant(files: string[]) {
  return (
    spawnSync("bash", ["scripts/deploy_relevant_paths.sh"], {
      input: files.join("\n"),
    }).status === 0
  );
}

describe("deploy_stale_check.sh", () => {
  it("manual dispatch is never stale", () => {
    expect(
      check({ GITHUB_EVENT_NAME: "workflow_dispatch", FAKE_TIP: TIP }),
    ).toBe("false");
  });
  it("is not stale when the commit is the tip", () => {
    expect(check({ FAKE_TIP: SHA })).toBe("false");
  });
  it("is stale when a newer commit changes deployable files", () => {
    expect(check({ FAKE_TIP: TIP, FAKE_FILES: "src/app/page.tsx\n" })).toBe(
      "true",
    );
  });
  it("is not stale when newer commits only touch paths-ignore files", () => {
    expect(
      check({
        FAKE_TIP: TIP,
        FAKE_FILES: "docs/a.md\n.github/workflows/x.yml\n",
      }),
    ).toBe("false");
  });
  it("is stale when 300+ files changed (list truncated)", () => {
    expect(check({ FAKE_TIP: TIP, FAKE_NFILES: "300" })).toBe("true");
  });
  it("fails open when the API fails or history diverged", () => {
    expect(check({ FAKE_TIP: "FAIL" })).toBe("false");
    expect(check({ FAKE_TIP: TIP, FAKE_STATUS: "diverged" })).toBe("false");
    expect(check({ FAKE_TIP: TIP, FAKE_FILES: "" })).toBe("false");
  });
});

describe("deploy_relevant_paths.sh", () => {
  it("matches the workflow's paths-ignore list", () => {
    const block =
      workflow.match(/paths-ignore:\n((?:\s+- ".*"\n)+)/)?.[1] ?? "";
    const ignored = [...block.matchAll(/- "(.*)"/g)].map((m) => m[1]);
    expect(ignored.sort()).toEqual(
      [
        "docs/**",
        "__tests__/**",
        "CLAUDE.md",
        "README.md",
        ".github/**",
      ].sort(),
    );
    for (const g of ignored) {
      const file = g.endsWith("/**") ? `${g.slice(0, -2)}nested/x.md` : g;
      expect(relevant([file])).toBe(false);
    }
    expect(relevant(["docs/a.md", "src/x.ts"])).toBe(true);
    expect(relevant(["content/blog/a.md"])).toBe(true);
    expect(relevant(["public/a.png"])).toBe(true);
    expect(relevant(["src/data/x.json"])).toBe(true);
  });
});

describe("deploy.yml serialization", () => {
  it("serializes without cancelling a running deploy", () => {
    expect(workflow).toMatch(
      /\nconcurrency:\n  group: deploy-production\n  cancel-in-progress: false\n/,
    );
  });
  it("skips the deploy job when stale and re-checks before touching production", () => {
    expect(workflow).toContain("needs: guard");
    expect(workflow).toContain("if: needs.guard.outputs.stale != 'true'");
    const recheck = workflow.indexOf("id: recheck");
    const deploy = workflow.indexOf("- name: Deploy to Cloud Run");
    const smoke = workflow.indexOf("- name: Smoke test the deployed revision");
    expect(recheck).toBeGreaterThan(
      workflow.indexOf("Build and Push Container"),
    );
    expect(recheck).toBeLessThan(deploy);
    expect(workflow.slice(deploy, deploy + 200)).toContain(
      "if: steps.recheck.outputs.stale != 'true'",
    );
    expect(workflow.slice(smoke, smoke + 200)).toContain(
      "if: steps.recheck.outputs.stale != 'true'",
    );
  });
});
