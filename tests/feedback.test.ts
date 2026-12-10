/**
 * Feedback-channel gate (FEEDBACK SPEC 1.0.0, rules F1–F4).
 *
 * The panel half lives in `ui.test.ts` (jsdom): it clicks the real buttons and
 * asserts the host opener receives the exact URLs. This file covers the URL
 * builders, the diagnostics red line, the locale matrix and the shared
 * validator with its negative controls.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import packageJson from "../package.json";
import {
  FEEDBACK_EMAIL,
  FEEDBACK_HOST,
  FEEDBACK_REPO,
  buildIssueUrl,
  buildMailtoUrl,
  feedbackEntries,
  formatDiagnostics,
} from "../src/feedback";
// @ts-expect-error — the feedback kit is plain ESM JavaScript.
import { FEEDBACK_SPEC_VERSION, feedbackSelfTest, validateFeedback } from "../scripts/feedback/validate.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const INFO = { version: packageJson.version, platform: "Linux x86_64" };
const KEYS = ["btnFeedback", "feedbackIntro"];
const LOCALE_CODES = fs
  .readdirSync(path.join(ROOT, "locales"))
  .filter((name) => fs.existsSync(path.join(ROOT, "locales", name, "messages.json")));

function localeMessages(locale: string): Record<string, { message?: string }> {
  return JSON.parse(fs.readFileSync(path.join(ROOT, "locales", locale, "messages.json"), "utf8"));
}

function payload() {
  const en = localeMessages("en");
  const entries = feedbackEntries((key) => en[key]?.message ?? "", INFO);
  return {
    spec: FEEDBACK_SPEC_VERSION,
    host: "dualtran-logseq",
    displayName: FEEDBACK_HOST,
    repo: FEEDBACK_REPO,
    email: FEEDBACK_EMAIL,
    version: packageJson.version,
    entries: entries.map((entry) => ({
      kind: "panel",
      label: entry.name,
      labelKey: "btnFeedback",
      actions: 2,
    })),
    destinations: { issue: entries[0].buttons[0].url, mailto: entries[0].buttons[1].url },
    i18n: {
      localeCount: LOCALE_CODES.length,
      keys: KEYS,
      missing: LOCALE_CODES.filter((code) => KEYS.some((key) => !localeMessages(code)[key]?.message?.trim())),
    },
    platformLimits: [],
    silent: false,
  };
}

describe("feedback destinations (F2)", () => {
  it("opens this repository's pre-filled issue form", () => {
    const url = new URL(buildIssueUrl(INFO));
    expect(`${url.origin}${url.pathname}`).toBe(`https://github.com/${FEEDBACK_REPO}/issues/new`);
    const body = url.searchParams.get("body") || "";
    expect(url.searchParams.get("title")).toContain(FEEDBACK_HOST);
    expect(body).toContain(FEEDBACK_HOST);
    expect(body).toContain(packageJson.version);
    expect(body).toMatch(/platform/i);
    expect(buildIssueUrl(INFO).length).toBeLessThanOrEqual(1800);
  });

  it("offers the no-account mailto fallback", () => {
    const url = new URL(buildMailtoUrl(INFO));
    expect(url.pathname).toBe(FEEDBACK_EMAIL);
    expect(url.searchParams.get("subject")).toContain(packageJson.version);
    expect(url.searchParams.get("body")).toContain(FEEDBACK_HOST);
  });

  it("never carries a key or an endpoint", () => {
    for (const needle of ["apiKey", "api_key", "Bearer ", "sk-live-abcdef123456"]) {
      expect(buildIssueUrl(INFO)).not.toContain(needle);
      expect(buildMailtoUrl(INFO)).not.toContain(needle);
    }
    expect(formatDiagnostics({ ...INFO, platform: "Linux sk-live-abcdef123456" })).not.toMatch(/https?:\/\//);
  });
});

describe("feedback i18n (F3)", () => {
  it("ships both keys in every locale, translated outside zh/ja", () => {
    expect(LOCALE_CODES).toHaveLength(38);
    for (const code of LOCALE_CODES) {
      const messages = localeMessages(code);
      for (const key of KEYS) expect(messages[key]?.message, `${code}:${key}`).toBeTruthy();
      if (!/^zh|^ja/.test(code)) {
        expect(KEYS.map((key) => messages[key].message).join(" "), code).not.toMatch(/[\u4e00-\u9fff]/);
      }
    }
    expect(localeMessages("zh_CN").btnFeedback.message).toBe("反馈问题");
  });
});

describe("feedback gate", () => {
  it("caught all negative controls before validating", () => {
    expect(feedbackSelfTest()).toBe(6);
  });

  it("accepts the payload projected from the real panel", () => {
    expect(validateFeedback(payload())).toMatchObject({ host: "dualtran-logseq", entries: 1, locales: 38 });
  });
});
