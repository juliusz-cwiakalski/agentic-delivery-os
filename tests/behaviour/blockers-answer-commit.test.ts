/**
 * TC-01 / TC-02 / TC-05 (GH-474, AC-01, AC-02, AC-05) — the answer commit
 * message.
 *
 * The long answer and the punctuated multi-line answer go through the delivered
 * write transaction over a real temporary git repository, so the commit object
 * at HEAD is read back and the rendered message is linted by the repository's
 * own commitlint. The body-bound table is measured line by line over the
 * message the handler renders for each declared vector.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { isAbsolute, join, relative } from "node:path";
import { parse } from "yaml";
import {
  createChangeOpenItemsStore,
  createCommitlintProbe,
} from "../../packages/adapters/src/file";
import { readCommittedFile } from "../../packages/adapters/src/git";
import {
  type BlockersCommandRuntime,
  type ChangeArmRuntime,
  type ChangeArmWrite,
  createBlockersCommandDefinition,
} from "../../packages/cli/src/commands/blockers";
import type { ChangeOpenItemsDocument } from "../../packages/core/src/contracts/index";
import {
  canonicalOpenItemsBytes,
  emptyOpenItemsDocument,
  parseOpenItemsValue,
  validateOpenItemsDocument,
} from "../../packages/core/src/domain/change-open-items";
import { runChangeWrite } from "../../packages/core/src/domain/change-write-transaction";
import { sanitizeCommitMessage } from "../../packages/core/src/domain/commit-message";
import { sha256Hex } from "../../packages/core/src/domain/sha256";
import { composeMessage, renderedCommitBody } from "../../packages/core/src/messages/index";
import { TXN_GRAMMAR } from "../fixtures/change-txn/harness";
import { type CommitHarness, createCommitHarness } from "../fixtures/commit/harness";

const REF = "GH-474";
const FOLDER = "doc/changes/2026-12/2026-12-10--GH-474--answer-fixture";
const ITEMS_FILE = `${FOLDER}/chg-${REF}-open-items.yaml`;
const ITEMS_NAME = `chg-${REF}-open-items.yaml`;
const NOW = "2026-12-10T10:00:00Z";
const TRUNCATION_MARKER = "[answer truncated at the 1200-character body cap]";

const BRAND = {
  productName: "Jaiship",
  binaryName: "jaiship",
  packageScope: "@delivery-os",
  environmentPrefix: "JAISHIP_",
  configDirectoryName: ".jaiship",
  stateDirectoryName: "state",
  mcpToolPrefix: "jaiship_",
} as never;

const blockersRuntime = (arm: ChangeArmRuntime): BlockersCommandRuntime => ({
  brand: BRAND,
  clock: { nowMs: () => 0, nowIso: () => NOW },
  newFenceToken: () => "fence",
  readBlockers: () => ({
    ok: true,
    value: {
      questions: [],
      answers: [],
      present: false,
      verifiedEmpty: true,
      recordCount: 0,
    } as never,
  }),
  appendQuestion: () => ({ ok: false, error: { kind: "state", code: "state.unavailable" } }),
  appendAnswer: () => ({ ok: false, error: { kind: "state", code: "state.unavailable" } }),
  delegationPolicy: {} as never,
  secrets: [],
  change: arm,
});

/** The document every case starts from: one open question at ref 1. */
const seeded = (): ChangeOpenItemsDocument => ({
  ...emptyOpenItemsDocument(REF, "blockers publish@0.1.0"),
  revision: 1,
  questions: [
    {
      ref: 1,
      text: "Does the answer commit carry the answer?",
      owner: "owner",
      askedAt: "2026-12-10T09:00:00Z",
      expires: "2026-12-17",
      default: "Yes.",
    },
  ],
});

/**
 * A deterministic answer of exactly `length` characters: single-space-separated
 * words of at most 20 characters, so every wrap replaces one space with one
 * newline and the body length stays the verifiable 20 plus the answer.
 */
const wordAnswer = (length: number): string => {
  const words: string[] = [];
  let remaining = length;
  while (remaining > 0) {
    const size = Math.min(20, remaining);
    words.push("w".repeat(size));
    remaining -= size;
    if (remaining > 0) remaining -= 1;
  }
  return words.join(" ");
};

const parseItems = (text: string): ChangeOpenItemsDocument | undefined => {
  const parsed = parseOpenItemsValue(parse(text));
  return parsed.ok ? parsed.document : undefined;
};

const readText = (path: string): string | undefined => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
};

type RenderedMessage = { readonly subject: string; readonly body: string };

/** Render the write's typed context, or read the delivered legacy shape. */
const renderedOf = (message: ChangeArmWrite["message"]): RenderedMessage => {
  if (
    typeof message === "object" &&
    message !== null &&
    (message as { readonly schema?: unknown }).schema === "delivery.message.context.v1"
  ) {
    const rendered = composeMessage({ context: message as never });
    if (!rendered.ok) throw new Error(`${rendered.code}: ${rendered.summary}`);
    return { subject: rendered.subject, body: renderedCommitBody(rendered) };
  }
  const legacy = message as { readonly subject: string; readonly body?: string };
  return { subject: legacy.subject, body: legacy.body ?? "" };
};

/** The delivered commit primitive port over a rendered message's own header. */
const renderedCommitPort = (harness: CommitHarness) => ({
  commit: async (request: {
    readonly files: readonly string[];
    readonly subject: string;
    readonly body?: string;
  }): Promise<
    | { readonly ok: true; readonly sha: string }
    | { readonly ok: false; readonly code: string; readonly detail: string }
  > => {
    const header = /^([a-z]+)\(([^)]+)\): (.+)$/u.exec(request.subject);
    if (header === null) {
      return { ok: false, code: "commit.commitlint-failed", detail: "the subject is not a header" };
    }
    const refs = /^Refs: ([A-Z][A-Z0-9]*-[0-9]+)$/mu.exec(request.body ?? "")?.[1] ?? REF;
    const baselineHead = (await harness.commitRuntime.currentHead()) ?? "";
    const outcome = await harness.commitRuntime.runAct({
      mode: "standalone",
      skeleton: {
        ref: refs,
        refSource: "argument",
        type: header[1] as "feat",
        scope: header[2] as string,
        breaking: false,
      },
      scope: {
        paths: request.files.map((file) =>
          isAbsolute(file) ? relative(harness.repo.root, file) : file,
        ),
        source: "plan-union",
      },
      requiresBody: false,
      dryRun: false,
      baselineHead,
      draft: {
        subject: request.subject,
        ...(request.body === undefined ? {} : { body: request.body }),
        breaking: false,
      },
    });
    if (outcome.kind === "failure") {
      return { ok: false, code: outcome.code, detail: outcome.detail ?? "refused" };
    }
    if (outcome.kind === "no-pending-work") {
      return { ok: false, code: "commit.staging-blocked-untracked", detail: "nothing to commit" };
    }
    return { ok: true, sha: outcome.commitSha ?? "" };
  },
});

/**
 * The change arm over the delivered transaction, the delivered file store and
 * the harness's real temporary git repository (PROOF-01's observable).
 */
const committedArm = (harness: CommitHarness, writes: ChangeArmWrite[]): ChangeArmRuntime => {
  const root = harness.repo.root;
  const changesDirectory = join(root, "doc", "changes");
  const store = createChangeOpenItemsStore({
    changesDirectory,
    committedBlob: (file) => readCommittedFile({ path: relative(root, file), cwd: root }),
  });
  const generationFacts = (
    folder: string,
  ): {
    eventCount: number;
    tailEventKey?: string;
    artifacts: { name: string; contentHash: string }[];
  } => {
    const text = readText(join(folder, ITEMS_NAME));
    return {
      eventCount: 0,
      artifacts: text === undefined ? [] : [{ name: ITEMS_NAME, contentHash: sha256Hex(text) }],
    };
  };
  return {
    clockIso: () => NOW,
    read: (changeRef) => {
      const located = store.resolve(changeRef);
      if (!located.ok) return { ok: false, code: located.code, detail: located.detail };
      const text = store.read(located.file);
      if (text === undefined) {
        return { ok: true, document: emptyOpenItemsDocument(changeRef, "blockers answer@0.1.0") };
      }
      const document = parseItems(text);
      return document === undefined
        ? { ok: false, code: "change.schema.invalid", detail: "the stored document is invalid" }
        : { ok: true, document };
    },
    apply: (request) => {
      writes.push(request);
      const rendered = renderedOf(request.message);
      return runChangeWrite(
        {
          clock: { nowIso: () => NOW },
          store,
          repository: renderedCommitPort(harness),
          decode: (text) => parse(text),
          lockPath: join(harness.stateRoot, "change-locks", `${request.changeRef}.lock`),
          lock: {
            port: { tryAcquire: () => true, ageMs: () => 0, release: () => undefined },
            sleep: () => undefined,
          },
          generationFacts,
          validate: (document) => validateOpenItemsDocument(document, { grammar: TXN_GRAMMAR }),
        },
        {
          changeRef: request.changeRef,
          role: request.role,
          idempotencyKey: request.idempotencyKey,
          generatedBy: request.generatedBy,
          mutate: request.mutate,
          message: rendered,
          ...(request.stateEvent === undefined
            ? {}
            : {
                stateEvent: {
                  kind: request.stateEvent.kind,
                  eventKey: request.stateEvent.eventKey,
                  payload: request.stateEvent.payload,
                },
              }),
        },
      );
    },
  };
};

/**
 * The message the handler renders for one answer, without committing: the
 * in-memory arm records the write and reports success, so the delivered
 * builder is exercised for every declared vector.
 */
const renderedMessage = async (
  answer: string,
): Promise<{ readonly subject: string; readonly body: string }> => {
  const writes: ChangeArmWrite[] = [];
  let current = seeded();
  const arm: ChangeArmRuntime = {
    clockIso: () => NOW,
    read: () => ({ ok: true, document: current }),
    apply: async (request) => {
      writes.push(request);
      current = request.mutate(current);
      return {
        ok: true,
        lock: { ok: true, path: "/lock", attempts: 1 },
        document: current,
        report: {
          changeRef: REF,
          file: ITEMS_FILE,
          commitSha: "sha-0001",
          revisionBefore: 1,
          revisionAfter: current.revision,
          generationBefore: "gen-0000000000000000",
          generationAfter: "gen-1111111111111111",
          idempotencyKey: request.idempotencyKey,
          lintVerdict: "clean",
          replayed: false,
        },
      };
    },
  };
  const definition = createBlockersCommandDefinition(blockersRuntime(arm));
  await definition.handler?.({
    positionals: ["answer", REF, "1"],
    flags: { "--text": answer },
  } as never);
  const message = writes[0]?.message;
  if (message === undefined) throw new Error("the answer handler wrote no message");
  return renderedOf(message);
};

const lintOf = async (message: {
  readonly subject: string;
  readonly body: string;
}): Promise<string> => {
  const skeleton = {
    ref: REF,
    refSource: "argument" as const,
    type: "feat" as const,
    scope: REF,
    breaking: false,
  };
  const sanitized = sanitizeCommitMessage({ ...message, breaking: false }, skeleton);
  const outcome = await createCommitlintProbe({ cwd: process.cwd() }).check(sanitized);
  return outcome.status;
};

const linesOf = (body: string): readonly string[] => body.split("\n");

const expectLineBounds = (body: string): void => {
  for (const line of linesOf(body)) expect(line.length).toBeLessThanOrEqual(100);
  expect(body.length).toBeLessThanOrEqual(1200);
};

describe("TC-01 the long answer lands as a real commit whose message lints", () => {
  test("a 1000-character answer removes the question, commits at HEAD and lints valid", async () => {
    const harness = createCommitHarness();
    try {
      const answer = wordAnswer(1000);
      harness.repo.write(ITEMS_FILE, canonicalOpenItemsBytes(seeded()));
      harness.repo.run(["add", "-A", "--", "doc"]);
      harness.repo.run([
        "commit",
        "--no-verify",
        "--no-gpg-sign",
        "-m",
        "docs: seed the answer fixture",
      ]);
      const baselineHead = harness.repo.head();
      const writes: ChangeArmWrite[] = [];
      const definition = createBlockersCommandDefinition(
        blockersRuntime(committedArm(harness, writes)),
      );

      const result = (await definition.handler?.({
        positionals: ["answer", REF, "1"],
        flags: { "--text": answer },
      } as never)) as { data?: Record<string, unknown>; error?: unknown };

      expect(result.error).toBeUndefined();
      expect(result.data?.arm).toBe("change");

      // The question no longer lists as open in the written document.
      const written = harness.repo.read(ITEMS_FILE);
      const document = parseItems(written);
      expect(document?.questions).toEqual([]);
      expect(document?.revision).toBe(2);

      // The commit object exists at HEAD with the derived subject and the body.
      const head = harness.repo.head();
      expect(head).not.toBe(baselineHead);
      const message = harness.repo.run(["log", "-1", "--format=%B"]).stdout;
      const [subject = "", , ...bodyLines] = message.split("\n");
      const body = bodyLines.join("\n").trimEnd();
      expect(subject).toBe("feat(change): blockers answer");
      expect(body.startsWith("Question: 1\nAnswer: ")).toBe(true);
      expect(body.replace(/\s+/gu, " ")).toContain(answer);
      expect(body).toContain(`Refs: ${REF}\nAreas: change\nGenerated-by:`);
      expectLineBounds(body);

      // Nothing the write touched is left uncommitted in the temporary repository.
      expect(harness.repo.statusPorcelain().trim()).toBe("");

      // The rendered message is what the repository's commitlint accepts.
      const rendered = renderedOf(writes[0]?.message ?? { subject: "" });
      expect(rendered.subject).toBe("feat(change): blockers answer");
      expect(await lintOf({ subject: subject, body: body })).toBe("valid");

      // The committed body is the sanitized render the handler asked for.
      const sanitized = sanitizeCommitMessage(
        { subject: rendered.subject, body: rendered.body, breaking: false },
        { ref: REF, refSource: "argument", type: "feat", scope: "change", breaking: false },
      );
      expect(sanitized.body).toBe(body);
    } finally {
      harness.cleanup();
    }
  }, 30_000);
});

describe("TC-02 a punctuated multi-line answer renders deterministically", () => {
  const PUNCTUATED =
    'Yes, with care: keep the (quoted) "scope" intact!\n\nSecond paragraph, after a blank line?\nAnd a third one; no double  space either.';

  /** Seed the fixture's one open question and commit it as the harness baseline. */
  const seedHarness = (harness: CommitHarness): string => {
    harness.repo.write(ITEMS_FILE, canonicalOpenItemsBytes(seeded()));
    harness.repo.run(["add", "-A", "--", "doc"]);
    harness.repo.run([
      "commit",
      "--no-verify",
      "--no-gpg-sign",
      "-m",
      "docs: seed the answer fixture",
    ]);
    return harness.repo.head();
  };

  test("two renders are byte-identical, start with the question and lint valid", async () => {
    const first = await renderedMessage(PUNCTUATED);
    const second = await renderedMessage(PUNCTUATED);
    expect(second).toEqual(first);
    expect(first.subject).toBe("feat(change): blockers answer");
    expect(first.body.startsWith("Question: 1\nAnswer: ")).toBe(true);
    expect(first.body).toContain("Yes, with care:");
    expect(first.body).toContain("(quoted)");
    const firstFlat = first.body.replace(/\s+/gu, " ");
    expect(firstFlat).toContain("Second paragraph, after a blank line?");
    const firstFrame = first.body.split("\n\n")[0] ?? "";
    expect(firstFrame).not.toMatch(/\s{2,}/u);
    expect(firstFrame).not.toContain("\n\n");
    expect(first.body).toContain(`Refs: ${REF}\nAreas: change\nGenerated-by:`);
    expectLineBounds(first.body);
    expect(await lintOf(first)).toBe("valid");
    expect(await lintOf(second)).toBe("valid");

    // The embedded newlines collapse exactly as the primitive's sanitizer does.
    const collapsed = await renderedMessage(PUNCTUATED.replace(/\s+/gu, " ").trim());
    expect(collapsed.body).toBe(first.body);
  }, 30_000);

  test("the punctuated, multi-line answer commits through the delivered write transaction", async () => {
    const harness = createCommitHarness();
    try {
      seedHarness(harness);
      const writes: ChangeArmWrite[] = [];
      const definition = createBlockersCommandDefinition(
        blockersRuntime(committedArm(harness, writes)),
      );

      const result = (await definition.handler?.({
        positionals: ["answer", REF, "1"],
        flags: { "--text": PUNCTUATED },
      } as never)) as { data?: Record<string, unknown>; error?: unknown };

      expect(result.error).toBeUndefined();
      expect(result.data?.arm).toBe("change");

      // The question no longer lists as open in the persisted document.
      const document = parseItems(harness.repo.read(ITEMS_FILE));
      expect(document?.questions).toEqual([]);
      expect(document?.revision).toBe(2);

      // The commit object at HEAD carries the punctuated answer, collapsed.
      const message = harness.repo.run(["log", "-1", "--format=%B"]).stdout;
      const [subject = "", , ...bodyLines] = message.split("\n");
      const body = bodyLines.join("\n").trimEnd();
      expect(subject).toBe("feat(change): blockers answer");
      expect(body.startsWith("Question: 1\nAnswer: ")).toBe(true);
      const flat = body.replace(/\s+/gu, " ");
      expect(flat).toContain('Yes, with care: keep the (quoted) "scope" intact!');
      expect(flat).toContain("Second paragraph, after a blank line?");
      expect(flat).toContain("And a third one; no double space either.");
      expect(flat).toContain(PUNCTUATED.replace(/\s+/gu, " ").trim());
      const frame = body.split("\n\n")[0] ?? "";
      expect(frame).not.toContain("\n\n");
      expect(frame).not.toMatch(/\s{2,}/u);
      expect(body).toContain(`Refs: ${REF}\nAreas: change\nGenerated-by:`);
      expectLineBounds(body);

      // Nothing the write touched is left uncommitted in the temporary repository.
      expect(harness.repo.statusPorcelain().trim()).toBe("");

      // The committed message is what the repository's commitlint accepts.
      expect(await lintOf({ subject: subject, body: body })).toBe("valid");
    } finally {
      harness.cleanup();
    }
  }, 30_000);
});

describe("TC-05 the body respects 100 columns, 1200 characters and the marker rule", () => {
  const measure = async (answer: string): Promise<{ body: string; lines: readonly string[] }> => {
    const message = await renderedMessage(answer);
    expect(message.subject).toBe("feat(change): blockers answer");
    expect(await lintOf(message)).toBe("valid");
    expectLineBounds(message.body);
    return { body: message.body, lines: linesOf(message.body) };
  };

  test("a 900-character answer renders a bounded rendered body with no marker", async () => {
    const { body, lines } = await measure(wordAnswer(900));
    expect(body.length).toBeLessThanOrEqual(1200);
    expect(lines).not.toContain(TRUNCATION_MARKER);
    expect(body.replace(/\s+/gu, " ")).toContain(wordAnswer(900));
  }, 30_000);

  test("a 1180-character answer is cut and marked because the trailers share the body cap", async () => {
    const { body, lines } = await measure(wordAnswer(1180));
    expect(body.length).toBeLessThanOrEqual(1200);
    expect(lines).toContain(TRUNCATION_MARKER);
    expect(body).toContain(`Refs: ${REF}`);
  }, 30_000);

  test("1181, 1200 and 5000-character answers are cut at a word boundary and carry the marker last in the frame", async () => {
    for (const length of [1181, 1200, 5000]) {
      const { body, lines } = await measure(wordAnswer(length));
      expect(body.length).toBeLessThanOrEqual(1200);
      const frameLines = (body.split("\n\n")[0] ?? "").split("\n");
      expect(frameLines.at(-1)).toBe(TRUNCATION_MARKER);
      expect(lines).toContain(TRUNCATION_MARKER);
      expect(body.replace(/\s+/gu, " ")).not.toContain(wordAnswer(length));
    }
  }, 30_000);

  test("a single 250-character token is hard-split at the line bound", async () => {
    const { body, lines } = await measure("x".repeat(250));
    expect(body.length).toBeLessThanOrEqual(1200);
    expect(lines.every((line) => line.length <= 72)).toBe(true);
    const frameLines = (body.split("\n\n")[0] ?? "").split("\n");
    expect(frameLines.map((line) => line.length)).toEqual([11, 72, 72, 72, 42]);
    expect(body).not.toContain(TRUNCATION_MARKER);
  }, 30_000);

  test("a single unbroken 2000-character token is cut with the marker last in the frame", async () => {
    const { body, lines } = await measure("x".repeat(2000));
    expect(body.length).toBeLessThanOrEqual(1200);
    const frameLines = (body.split("\n\n")[0] ?? "").split("\n");
    expect(frameLines.at(-1)).toBe(TRUNCATION_MARKER);
    expect(lines).toContain(TRUNCATION_MARKER);
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(72);
    expect((body.split("\n\n")[0] ?? "").split("\n")).not.toContain("");
  }, 30_000);

  test("an answer with an embedded blank line keeps no blank line and no double whitespace in the frame", async () => {
    const { body } = await measure("first paragraph\n\nsecond   paragraph");
    const frame = body.split("\n\n")[0] ?? "";
    expect(frame).toBe("Question: 1\nAnswer: first paragraph second paragraph");
    expect(body).toContain(`Refs: ${REF}`);
  }, 30_000);
});
