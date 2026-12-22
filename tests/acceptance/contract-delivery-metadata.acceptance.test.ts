/**
 * GH-496 acceptance — the change contract carries the delivery metadata once,
 * and the pull request and the landed squash commit are derived from it.
 *
 * The change is classified `data` because it adds `deliveryMetadata` to the
 * closed `contract.written` payload key set in
 * `packages/core/src/contracts/capsule.ts`, so this suite is written against the
 * delivered behaviour before the coder works the remaining phases, and it pins
 * the three surfaces the flag's add-on names:
 *
 * 1. Creation (AC-11): a `contract set` creation form without `changeType` or
 *    `deliveryRequest` is refused `change.schema.invalid` at the named field and
 *    lands nothing; a creation with both records `deliveryMetadata: declared` on
 *    its `contract.written` event inside the closed payload key set; a contract
 *    created before this change is never required to adopt the keys.
 * 2. Landing text (AC-04, AC-09): a declared `squash` pair is transmitted
 *    byte-identically through the merge fixture provider; a declared title the
 *    landing header evaluator would normalize rather than pass unchanged refuses
 *    `merge.landing-subject-unusable` with `residual-non-conforming` and records
 *    zero landing calls.
 * 3. Divergence (AC-05): a provider-asserted title that differs from
 *    `deliveryRequest.title` after the landing subject's whitespace
 *    normalization refuses `merge.landing-metadata-divergent` with
 *    `title-mismatch` and records zero landing calls.
 * 4. The data rehearsal: two appends through the delivered state store do not
 *    lose the marker or corrupt the ledger.
 *
 * Every case drives the delivered composition. The creation cases run the
 * delivered `contract set` command definition over the delivered write
 * transaction (`tests/fixtures/contract/write/harness.ts`); the landing cases
 * run the delivered merge command over the recording fixture provider
 * (`tests/fixtures/merge/harness.ts`); the rehearsal runs the delivered state
 * store over a temporary store root. No case reads a live credential, reaches
 * the network, or writes the live tree.
 *
 * The rehearsal is deliberately two-armed. The deterministic arm opens two
 * `createSingleStateStore` handles over one temporary store root and proves
 * single-writer exclusion sequentially: the second handle's `acquireFence`
 * answers `state.lock.busy`, and its append still lands after the first handle
 * releases. The concurrent arm spawns two child `bun` processes that meet at a
 * filesystem barrier, contend for the same exclusive fence (bounded retries),
 * each appends one `contract.written`-shaped record carrying
 * `deliveryMetadata: declared`, and let the parent verify both records, unique
 * sequences and one verified ledger. The concurrent arm's outcome is
 * deterministic without depending on scheduler timing: whichever process takes
 * the fence holds it and waits, bounded, for the losing process's busy
 * announcement, so the observed `state.lock.busy` is a handshake rather than a
 * race. The deterministic sequential arm remains the guarantee and the
 * concurrent arm is the cross-process contention evidence.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { payloadFieldViolations } from "@delivery-os/core";
import { buildLandingText } from "../../packages/core/src/messages/delivery-text";
import { createSingleStateStore } from "../../packages/core/src/state/index";
import {
  CONTRACT_V1,
  createHarness,
  invoke,
  storedContract,
  writeForm,
} from "../fixtures/contract/write/harness";
import {
  baseRequest,
  createMergeHarness,
  MERGE_CLOCK_MS,
  MERGE_REF,
  verificationRecord,
} from "../fixtures/merge/harness";
import { createTestEdge, makeIdentity } from "../fixtures/state/harness";

const REF = "GH-901";
const MINUTE = 60_000;
const isoAt = (offsetMs: number): string => new Date(MERGE_CLOCK_MS + offsetMs).toISOString();

const errorOf = (run: { readonly envelope?: Record<string, unknown> }) =>
  run.envelope?.error as { readonly code?: unknown; readonly summary?: unknown } | undefined;

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

// ---------------------------------------------------------------------------
// 1. Creation declares the delivery metadata or refuses at the named field.
// ---------------------------------------------------------------------------

/** One minimal valid creation form carrying the given header lines. */
const creationForm = (header: readonly string[]): string =>
  [
    'title: "the creation probe"',
    'kind: "feature"',
    ...header,
    'goal: {statement: "the creation probe", docs: none, scope: {in: ["the probe"]}, nonGoals: []}',
    "criteria:",
    '  - {type: "example", statement: "the criterion"}',
    "facts: []",
    "decisions: {taken: [], openQuestions: []}",
    "proofs: {obligations: [], tests: []}",
    "work:",
    "  phases:",
    '    - {title: "Deliver the probe", goal: "the probe lands", criteria: ["AC-01"],',
    '       paths: ["packages/core/src/index.ts"], dependsOn: [], verify: [], steps: [],',
    "       handover: {required: false, nextInputs: []}}",
    "",
  ].join("\n");

const creationWith = async (header: readonly string[], name: string) => {
  const harness = createHarness();
  try {
    const form = writeForm(harness, name, creationForm(header));
    const outcome = await invoke(harness, ["set", REF, "--from-file", form], {
      "--from-file": form,
      "--role": "contract-author",
    });
    return { harness, outcome };
  } catch (error) {
    harness.dispose();
    throw error;
  }
};

describe("AC-11 a creation set declares the delivery metadata or refuses at the named field", () => {
  test("a creation without changeType is refused change.schema.invalid naming changeType and lands nothing", async () => {
    const { harness, outcome } = await creationWith(
      [
        "deliveryRequest:",
        '  title: "feat(GH-901): the creation probe"',
        '  description: "The creation probe lands."',
      ],
      "creation-without-change-type.yaml",
    );
    try {
      const error = asRecord(outcome.error);
      expect(error.code).toBe("change.schema.invalid");
      expect(String(error.summary)).toContain("changeType");
      // A refused write lands no file, appends no event and commits nothing.
      expect(harness.readContractFile()).toBeUndefined();
      expect(harness.events()).toHaveLength(0);
      expect(harness.commits).toHaveLength(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a creation without deliveryRequest is refused change.schema.invalid naming deliveryRequest and lands nothing", async () => {
    const { harness, outcome } = await creationWith(
      ['changeType: "feat"'],
      "creation-without-delivery-request.yaml",
    );
    try {
      const error = asRecord(outcome.error);
      expect(error.code).toBe("change.schema.invalid");
      expect(String(error.summary)).toContain("deliveryRequest");
      expect(harness.readContractFile()).toBeUndefined();
      expect(harness.events()).toHaveLength(0);
      expect(harness.commits).toHaveLength(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a creation with both records deliveryMetadata: declared inside the closed contract.written payload", async () => {
    const { harness, outcome } = await creationWith(
      [
        'changeType: "feat"',
        "deliveryRequest:",
        '  title: "feat(GH-901): the creation probe"',
        '  description: "The creation probe lands."',
      ],
      "creation-with-delivery-metadata.yaml",
    );
    try {
      expect(outcome.arm).toBe("contract");
      expect(outcome.revision).toBe(1);
      const document = storedContract(harness);
      expect(document.changeType).toBe("feat");
      expect(document.deliveryRequest?.title).toBe("feat(GH-901): the creation probe");

      const creation = harness.events().find((event) => event.kind === "contract.written");
      expect(creation).toBeDefined();
      expect(creation?.payload.deliveryMetadata).toBe("declared");
      // The marker is a declared member of the closed payload key set, never an
      // undeclared field the capsule had to tolerate.
      expect(payloadFieldViolations("contract.written", creation?.payload ?? {})).toEqual([]);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("a contract created before this change is never required to adopt the keys", async () => {
    // The delivered pre-change shape: none of the three header keys and no
    // creation marker. A later write must stay valid and add no marker.
    const preChange = CONTRACT_V1.replace(
      'changeType: "feat"\ndeliveryRequest:\n  title: "feat(GH-901): the probe change"\n  description: "The probe change lands with one declared delivery request."\n',
      "",
    );
    expect(preChange).not.toContain("changeType:");
    const harness = createHarness({ contract: preChange });
    try {
      // A later set names one new criterion; it declares none of the keys.
      const form = writeForm(
        harness,
        "pre-change-later-criterion.yaml",
        [
          "criteria:",
          '  - {id: "AC-01", type: "example", statement: "the first criterion"}',
          '  - {id: "AC-02", type: "example", statement: "the second criterion"}',
          '  - {type: "example", statement: "a later criterion"}',
          "",
        ].join("\n"),
      );
      const written = await invoke(
        harness,
        ["set", REF, "--section", "criteria", "--from-file", form],
        { "--section": "criteria", "--from-file": form, "--role": "contract-author" },
      );
      expect(written.arm).toBe("contract");
      expect(written.revision).toBe(2);
      expect(written.sections).toEqual(["criteria"]);

      // The stored document still carries none of the keys: adoption is a
      // deliberate act, never a side effect of the next revision.
      const document = storedContract(harness);
      expect(document.changeType).toBeUndefined();
      expect(document.deliveryRequest).toBeUndefined();
      expect(document.squash).toBeUndefined();

      // Every appended event is tool-written; the later revision carries no
      // creation marker and stays inside the closed key set.
      const writtenEvents = harness.events().filter((event) => event.kind === "contract.written");
      // The write transaction opens the capsule and appends the one revision
      // event; no hand-written event is added beside it.
      expect(writtenEvents).toHaveLength(1);
      const later = writtenEvents[0];
      expect(later?.payload.deliveryMetadata).toBeUndefined();
      expect(payloadFieldViolations("contract.written", later?.payload ?? {})).toEqual([]);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

// ---------------------------------------------------------------------------
// 2. The landing pair is the declared text, or refuses before any landing.
// ---------------------------------------------------------------------------

const deliveryRequest = {
  title: "feat(GH-496): the declared delivery request",
  description: "The declared delivery request description.",
} as const;

describe("AC-04/AC-09 the landing pair is the declared squash text or refuses before any landing", () => {
  test("a declared squash pair lands the rendered landing body through the fixture provider", async () => {
    const squash = {
      commitTitle: "feat(GH-496): the declared squash subject",
      commitMessage: "The declared squash message.\nThe second declared line stays.",
    };
    const closedRequest = { ...deliveryRequest, closes: true };
    const landingFacts = {
      changeRef: MERGE_REF,
      deliveryRequest: closedRequest,
      closes: true,
      generatedBy: "jaiship/0.0.0+templates/1",
      areas: ["core", "tests"],
      coAuthors: ["agent <a@example.com>"],
      evidence: ["cmd-acceptance: pass"],
      pullRequest: { number: 77, url: "https://example/77" },
      squash,
    };
    const rendered = buildLandingText(landingFacts);
    if (!rendered.ok) throw new Error(rendered.code);
    const harness = createMergeHarness({
      request: baseRequest({ title: deliveryRequest.title }),
      contractAtHead: {
        kind: "declared",
        contract: {
          changeType: "feat",
          deliveryRequest: closedRequest,
          squash,
          generatedBy: landingFacts.generatedBy,
          areas: landingFacts.areas,
          coAuthors: landingFacts.coAuthors,
          evidence: landingFacts.evidence,
          pullRequest: landingFacts.pullRequest,
        },
      },
    });
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      const run = await harness.run();
      expect(run.exitCode).toBe(0);
      expect(harness.counts.landing).toBe(1);
      // The declared squash title wins over the delivery-request title and the
      // transmitted pair equals the rendered landing bytes.
      expect(harness.landings[0]?.commitTitle).toBe(rendered.title);
      expect(harness.landings[0]?.commitMessage).toBe(rendered.body);
      expect(harness.landings[0]?.commitTitle).toBe(squash.commitTitle);
      expect(harness.landings[0]?.commitTitle).not.toBe(deliveryRequest.title);
      expect(harness.landings[0]?.commitMessage).not.toBe(deliveryRequest.description);
      expect(harness.landings[0]?.commitMessage.startsWith(squash.commitMessage)).toBe(true);
      expect(harness.landings[0]?.commitMessage).toContain("Evidence:\n\n- cmd-acceptance: pass");
      expect(harness.landings[0]?.commitMessage).toContain("Refs: GH-301");
      expect(harness.landings[0]?.commitMessage).toContain("Areas: core, tests");
      expect(harness.landings[0]?.commitMessage).toContain(
        "Generated-by: jaiship/0.0.0+templates/1",
      );
      expect(harness.landings[0]?.commitMessage).toContain("Co-authored-by: agent <a@example.com>");
      expect(harness.landings[0]?.commitMessage).toContain("Closes: #77");
    } finally {
      harness.cleanup();
    }
  }, 30_000);

  test("a declared title the evaluator would normalize refuses residual-non-conforming with zero landings", async () => {
    // The trailing full stop sends the title down the evaluator's normalization
    // path, where it still fails `subject-full-stop`; the merge must refuse
    // rather than land the rewritable (or rewritten) title.
    const harness = createMergeHarness({
      request: baseRequest({ title: deliveryRequest.title }),
      contractAtHead: {
        kind: "declared",
        contract: {
          changeType: "feat",
          deliveryRequest,
          squash: {
            commitTitle: "feat(GH-496): a declared subject the evaluator would normalize.",
            commitMessage: "The declared squash message.",
          },
        },
      },
    });
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      const run = await harness.run();
      expect(run.exitCode).toBe(1);
      const error = errorOf(run);
      expect(error?.code).toBe("merge.landing-subject-unusable");
      expect(String(error?.summary)).toContain("subject-reason=residual-non-conforming");
      expect(harness.landings).toHaveLength(0);
      expect(harness.counts.landing).toBe(0);
      expect(harness.transactions()).toHaveLength(0);
    } finally {
      harness.cleanup();
    }
  }, 30_000);
});

// ---------------------------------------------------------------------------
// 3. A divergent provider title refuses before any landing.
// ---------------------------------------------------------------------------

describe("AC-05 a divergent provider-asserted title refuses before any landing", () => {
  test("a title that differs after whitespace normalization refuses title-mismatch with zero landings", async () => {
    const harness = createMergeHarness({
      // Whitespace differences pass; this title differs in substance.
      request: baseRequest({ title: "feat(GH-496): a different provider title" }),
      contractAtHead: {
        kind: "declared",
        contract: { changeType: "feat", deliveryRequest },
      },
    });
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      const run = await harness.run();
      expect(run.exitCode).toBe(1);
      const error = errorOf(run);
      expect(error?.code).toBe("merge.landing-metadata-divergent");
      expect(String(error?.summary)).toContain("metadata-reason=title-mismatch");
      expect(harness.landings).toHaveLength(0);
      expect(harness.counts.landing).toBe(0);
      expect(harness.transactions()).toHaveLength(0);
      // No provider record was rewritten and no landing was attempted.
      expect(harness.events.some((event) => event.startsWith("provider-land"))).toBe(false);
    } finally {
      harness.cleanup();
    }
  }, 30_000);
});

// ---------------------------------------------------------------------------
// 4. The data rehearsal: two appends preserve the marker and the ledger.
// ---------------------------------------------------------------------------

const WORKSPACE = "workspace-acceptance";
const SCHEMA_VERSION = "delivery.state.v1";

const markerPayload = () => ({
  revision: 1,
  sections: ["criteria"],
  reason: "the concurrency rehearsal",
  throughCommand: "set",
  deliveryMetadata: "declared",
});

const payloadOf = (record: { readonly payload: unknown }): Record<string, unknown> =>
  asRecord(record.payload);

describe("the data rehearsal: two appends preserve the marker and the ledger", () => {
  test("two store handles exclude each other, observe state.lock.busy, and both markers land", () => {
    const root = mkdtempSync(join(tmpdir(), "gh496-sequential-"));
    try {
      const identity = makeIdentity(root, { workspaceId: WORKSPACE, fenceNamespace: "fence-a" });
      const storeA = createSingleStateStore(identity, { driver: "jsonl", edge: createTestEdge() });
      const storeB = createSingleStateStore(identity, { driver: "jsonl", edge: createTestEdge() });

      const acquiredA = storeA.acquireFence("token-a");
      expect(acquiredA.ok).toBe(true);
      if (!acquiredA.ok) return;
      const handleA = acquiredA.value.handle;

      // Single-writer exclusion: the second writer cannot take the fence while
      // the first holds it.
      const busy = storeB.acquireFence("token-b");
      expect(busy.ok).toBe(false);
      if (busy.ok) return;
      expect(busy.error.code).toBe("state.lock.busy");

      const first = storeA.append(handleA, {
        kind: "contract.written",
        recordKey: "contract:GH-496:token-a",
        payload: markerPayload(),
      });
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      expect(first.value.sequence).toBe(1);
      const releasedA = storeA.releaseFence(handleA);
      expect(releasedA.ok).toBe(true);

      // The previously busy writer lands after the release, without losing the
      // first writer's marker.
      const acquiredB = storeB.acquireFence("token-b");
      expect(acquiredB.ok).toBe(true);
      if (!acquiredB.ok) return;
      const handleB = acquiredB.value.handle;
      const second = storeB.append(handleB, {
        kind: "contract.written",
        recordKey: "contract:GH-496:token-b",
        payload: markerPayload(),
      });
      expect(second.ok).toBe(true);
      if (!second.ok) return;
      expect(second.value.sequence).toBe(2);
      expect(storeB.releaseFence(handleB).ok).toBe(true);

      const read = storeA.readRecords();
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      expect(read.value.records.map((record) => record.sequence)).toEqual([1, 2]);
      expect(read.value.records.map((record) => record.key)).toEqual([
        "contract:GH-496:token-a",
        "contract:GH-496:token-b",
      ]);
      for (const record of read.value.records) {
        expect(payloadOf(record).deliveryMetadata).toBe("declared");
        expect(payloadFieldViolations("contract.written", record.payload)).toEqual([]);
      }
      const integrity = storeA.checkIntegrity();
      expect(integrity.ok).toBe(true);
      if (!integrity.ok) return;
      expect(integrity.value.evidence.recordCount).toBe(2);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("two concurrent processes contend on one fence and both append without loss or corruption", async () => {
    const STATE_MODULE = join(
      import.meta.dir,
      "..",
      "..",
      "packages",
      "core",
      "src",
      "state",
      "index.ts",
    );
    const root = mkdtempSync(join(tmpdir(), "gh496-concurrent-"));
    const barrier = join(root, "barrier");
    mkdirSync(barrier, { recursive: true });
    const storeDirectory = join(root, "store");
    const scriptPath = join(root, "append-rehearsal.ts");
    writeFileSync(
      scriptPath,
      `
import { existsSync, writeFileSync } from "node:fs";
import { createNodeStateEdge, createSingleStateStore } from ${JSON.stringify(STATE_MODULE)};

const [stateDirectory, workspaceId, token, barrierDirectory, peerList, recordKey] =
  process.argv.slice(2);
const store = createSingleStateStore(
  {
    level: "local",
    workspaceId,
    fenceNamespace: "fence-acceptance",
    schemaVersion: ${JSON.stringify(SCHEMA_VERSION)},
    stateDirectory,
  },
  { driver: "jsonl", edge: createNodeStateEdge() },
);
const peers = peerList.split(",");
writeFileSync(barrierDirectory + "/ready-" + token, "ready");
const deadline = Date.now() + 20000;
let ready = false;
while (Date.now() < deadline) {
  ready = peers.every((peer) => existsSync(barrierDirectory + "/ready-" + peer));
  if (ready) break;
  await Bun.sleep(2);
}
if (!ready) {
  console.log(JSON.stringify({ token, ok: false, reason: "barrier-timeout" }));
  process.exit(3);
}
let handle;
let busyObservations = 0;
let armedBusyMarker = false;
while (Date.now() < deadline) {
  const acquired = store.acquireFence(token);
  if (acquired.ok) {
    handle = acquired.value.handle;
    break;
  }
  if (acquired.error.code !== "state.lock.busy") {
    console.log(JSON.stringify({ token, ok: false, reason: acquired.error.code }));
    process.exit(2);
  }
  busyObservations += 1;
  // Announce the observed busy fence once, so the holder can prove contention
  // without depending on scheduler timing.
  if (!armedBusyMarker) {
    writeFileSync(barrierDirectory + "/busy-" + token, "busy");
    armedBusyMarker = true;
  }
  await Bun.sleep(2);
}
if (handle === undefined) {
  console.log(JSON.stringify({ token, ok: false, reason: "fence-timeout" }));
  process.exit(4);
}
try {
  // The holder waits, bounded, for the peer's busy announcement: the one-writer
  // handshake makes the observed contention deterministic.
  const contenders = peers.filter((peer) => peer !== token);
  let contended = busyObservations > 0;
  while (!contended && Date.now() < deadline) {
    contended = contenders.some((peer) => existsSync(barrierDirectory + "/busy-" + peer));
    if (!contended) await Bun.sleep(2);
  }
  if (!contended) {
    console.log(JSON.stringify({ token, ok: false, reason: "no-contention" }));
    process.exit(6);
  }
  const appended = store.append(handle, {
    kind: "contract.written",
    recordKey,
    payload: {
      revision: 1,
      sections: ["criteria"],
      reason: "the concurrency rehearsal",
      throughCommand: "set",
      deliveryMetadata: "declared",
    },
  });
  if (!appended.ok) {
    console.log(JSON.stringify({ token, ok: false, reason: appended.error.code }));
    process.exit(5);
  }
  console.log(JSON.stringify({ token, ok: true, busyObservations, sequence: appended.value.sequence }));
} finally {
  store.releaseFence(handle);
}
`,
    );

    const repoRoot = join(import.meta.dir, "..", "..");
    const spawnChild = (token: string) => {
      const proc = Bun.spawn(
        [
          process.execPath,
          scriptPath,
          storeDirectory,
          WORKSPACE,
          token,
          barrier,
          "alpha,beta",
          `contract:GH-496:${token}`,
        ],
        {
          cwd: repoRoot,
          stdout: "pipe",
          stderr: "pipe",
          env: process.env,
        },
      );
      return { token, proc };
    };

    const children = [spawnChild("alpha"), spawnChild("beta")];
    try {
      const outcomes = await Promise.all(
        children.map(async ({ token, proc }) => {
          const [stdout, stderr, exitCode] = await Promise.all([
            new Response(proc.stdout).text(),
            new Response(proc.stderr).text(),
            proc.exited,
          ]);
          const line = stdout
            .trim()
            .split("\n")
            .filter((entry) => entry.trim().length > 0)
            .at(-1);
          return {
            token,
            exitCode,
            stderr,
            observed: line === undefined ? undefined : JSON.parse(line),
          };
        }),
      );

      for (const outcome of outcomes) {
        expect(outcome.exitCode, `${outcome.token}: ${outcome.stderr}`).toBe(0);
        expect(outcome.observed?.ok, `${outcome.token}: ${outcome.stderr}`).toBe(true);
      }

      // Both processes contended on the one fence: at least one observed the
      // delivered busy identity while the other held it.
      const busyObservations = outcomes.reduce(
        (total, outcome) => total + Number(outcome.observed?.busyObservations ?? 0),
        0,
      );
      expect(busyObservations).toBeGreaterThan(0);
      expect(outcomes.map((outcome) => outcome.observed?.sequence).sort()).toEqual([1, 2]);

      // The parent reads the one ledger through a fresh handle: both markers
      // are present, the sequences are unique, and the ledger verifies.
      const reader = createSingleStateStore(
        makeIdentity(storeDirectory, { workspaceId: WORKSPACE, fenceNamespace: "fence-a" }),
        { driver: "jsonl", edge: createTestEdge() },
      );
      const read = reader.readRecords();
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      expect(read.value.records).toHaveLength(2);
      expect(read.value.records.map((record) => record.sequence).sort()).toEqual([1, 2]);
      expect(read.value.records.map((record) => record.key).sort()).toEqual([
        "contract:GH-496:alpha",
        "contract:GH-496:beta",
      ]);
      for (const record of read.value.records) {
        expect(payloadOf(record).deliveryMetadata).toBe("declared");
        expect(payloadFieldViolations("contract.written", record.payload)).toEqual([]);
      }
      const integrity = reader.checkIntegrity();
      expect(integrity.ok).toBe(true);
      if (!integrity.ok) return;
      expect(integrity.value.evidence.recordCount).toBe(2);
      expect(
        readFileSync(join(storeDirectory, `ledger.${encodeURIComponent(WORKSPACE)}.jsonl`), "utf8")
          .split("\n")
          .filter((entry) => entry.length > 0),
      ).toHaveLength(2);
    } finally {
      for (const { proc } of children) proc.kill();
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});
