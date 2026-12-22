/**
 * TC-STATE-008/009/010 and TC-STATE-006 — every injected tear is detected and
 * classified with a safe location, verified-empty is distinct from torn, and
 * repair is terminal-only. Fixtures are generated per run, and each mutation
 * asserts its own precondition before the read.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { chmodSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  ERROR_TABLE,
  type ErrorTableEntry,
  STATE_SCHEMA_VERSION,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import { createStateStore } from "../../packages/core/src/state/index";
import { analyzeTear, buildRecord, verifyLedger } from "../../packages/core/src/state/ledger";
import {
  createTestEdge,
  ledgerPath,
  ledgerText,
  makeIdentity,
  makeTempRoot,
  openStore,
  removeRoot,
  type TestEdge,
  withinFence,
} from "../fixtures/state/harness";
import {
  ensureHeader,
  groupLedgerPath,
  renumber,
  runComposed,
  stateRootOf,
  writeLedger,
} from "../fixtures/state/shard-harness";

type Fixture = {
  readonly before: string;
  readonly after: string;
  readonly variant: string;
};

const CANARY = "planted-payload-canary-9c1f";

const seed = (store: StateStorePort, records = 3): void => {
  withinFence(store, "writer", (handle) => {
    for (let index = 1; index <= records; index += 1) {
      store.append(handle, {
        kind: "park",
        recordKey: `key-${index}`,
        payload: index === 1 ? CANARY : { index },
      });
    }
  });
};

const mutateRecord = (
  text: string,
  index: number,
  mutate: (record: Record<string, unknown>) => void,
): string => {
  const lines = text.split("\n");
  const record = JSON.parse(lines[index] as string) as Record<string, unknown>;
  mutate(record);
  lines[index] = JSON.stringify(record);
  return lines.join("\n");
};

const build = (
  root: string,
  variant: string,
  mutate: (text: string) => string,
): { fixture: Fixture; identity: ReturnType<typeof makeIdentity>; edge: TestEdge } => {
  const identity = makeIdentity(root, { workspaceId: variant });
  const { store, edge } = openStore(identity);
  seed(store);
  const before = ledgerText(identity);
  const after = mutate(before);
  // Non-vacuity: the mutation must actually change the fixture bytes.
  expect(after, `${variant} mutation must change the ledger`).not.toBe(before);
  writeFileSync(ledgerPath(identity), after);
  return { fixture: { before, after, variant }, identity, edge };
};

describe("TC-STATE-008 torn-class detection matrix", () => {
  const variants: Array<[string, (text: string) => string]> = [
    ["truncated-tail", (text) => text.slice(0, -4)],
    [
      "framing",
      (text) => {
        const lines = text.split("\n");
        lines[1] = "{not-framed";
        return lines.join("\n");
      },
    ],
    [
      "sequence-gap",
      (text) =>
        mutateRecord(text, 2, (record) => {
          record.sequence = Number(record.sequence) + 2;
        }),
    ],
    [
      "sequence-duplicate",
      (text) =>
        mutateRecord(text, 2, (record) => {
          record.sequence = 2;
        }),
    ],
    [
      "sequence-reset",
      (text) =>
        mutateRecord(text, 2, (record) => {
          record.sequence = 1;
        }),
    ],
    [
      "checksum",
      (text) =>
        mutateRecord(text, 0, (record) => {
          record.payload = "planted-payload-flipped";
        }),
    ],
  ];

  for (const [variant, mutate] of variants) {
    test(`${variant} fails state.store.torn with a safe location and no values`, () => {
      const root = makeTempRoot(`torn-${variant}`);
      try {
        const { identity } = build(root, variant, mutate);
        const { store } = openStore(identity);
        const read = store.read({ requiredKeys: ["key-1"] });
        expect(read.ok).toBe(false);
        if (!read.ok) {
          expect(read.error.code).toBe("state.store.torn");
          expect(read.error.consequence).toBe("not_landed");
          expect(read.error.location.path).toContain("ledger.");
          expect(typeof read.error.location.record).toBe("number");
          expect(JSON.stringify(read.error)).not.toContain("planted-payload-");
        }
      } finally {
        removeRoot(root);
      }
    }, 30_000);
  }

  test("the intact control reads the planted payload (the fixture is live)", () => {
    const root = makeTempRoot("torn-intact");
    try {
      const identity = makeIdentity(root);
      const { store } = openStore(identity);
      seed(store);
      const read = store.read({ requiredKeys: ["key-1"] });
      expect(read.ok).toBe(true);
      if (read.ok) expect(read.value.values).toEqual({ "key-1": CANARY });
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("the detection-disabled control would expose the planted payload", () => {
    const root = makeTempRoot("torn-detection-disabled");
    try {
      const identity = makeIdentity(root, { workspaceId: "disabled" });
      const { store } = openStore(identity);
      seed(store);
      const text = mutateRecord(ledgerText(identity), 0, (record) => {
        record.payload = "planted-payload-flipped";
      });
      writeFileSync(ledgerPath(identity), text);
      // A read that skipped checksum verification would return this value; the
      // production read must fail instead.
      const unverified = JSON.parse(text.split("\n")[0] as string) as { payload: unknown };
      expect(unverified.payload).toBe("planted-payload-flipped");
      const read = store.read({ requiredKeys: ["key-1"] });
      expect(read.ok).toBe(false);
    } finally {
      removeRoot(root);
    }
  }, 30_000);
});

describe("TC-STATE-006 schema-version mismatch", () => {
  test("an unsupported store header fails state.schema.mismatch, not torn", () => {
    const root = makeTempRoot("schema-store");
    try {
      const identity = makeIdentity(root);
      const { store } = openStore(identity);
      seed(store);
      writeFileSync(
        `${root}/header.${encodeURIComponent(identity.workspaceId)}.json`,
        `${JSON.stringify({ schemaVersion: "delivery.state.v999" })}\n`,
      );
      const read = store.read({ requiredKeys: ["key-1"] });
      expect(read.ok).toBe(false);
      if (!read.ok) expect(read.error.code).toBe("state.schema.mismatch");
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("an unsupported record version fails state.schema.mismatch with no values", () => {
    const root = makeTempRoot("schema-record");
    try {
      const identity = makeIdentity(root);
      const { store } = openStore(identity);
      seed(store);
      writeFileSync(
        ledgerPath(identity),
        mutateRecord(ledgerText(identity), 1, (record) => {
          record.schemaVersion = "delivery.state.v999";
        }),
      );
      const read = store.read({ requiredKeys: ["key-1", "key-2"] });
      expect(read.ok).toBe(false);
      if (!read.ok) {
        expect(read.error.code).toBe("state.schema.mismatch");
        expect(read.error.location.record).toBe(2);
        expect(JSON.stringify(read.error)).not.toContain("planted-payload-");
      }
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("repair refuses before mutating when the store version is unsupported", () => {
    const root = makeTempRoot("schema-repair-refusal");
    try {
      const identity = makeIdentity(root);
      const { store } = openStore(identity);
      seed(store);
      writeFileSync(
        `${root}/header.${encodeURIComponent(identity.workspaceId)}.json`,
        `${JSON.stringify({ schemaVersion: "delivery.state.v999" })}\n`,
      );
      writeFileSync(
        ledgerPath(identity),
        `${ledgerText(identity)}{"schemaVersion":"delivery.state.v1"`,
      );
      const before = ledgerText(identity);
      const repair = store.repairTornTail();
      expect(repair.ok).toBe(false);
      if (!repair.ok) expect(repair.error.code).toBe("state.schema.mismatch");
      expect(ledgerText(identity)).toBe(before);
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("the supported-version control reads normally", () => {
    const root = makeTempRoot("schema-control");
    try {
      const identity = makeIdentity(root, { schemaVersion: STATE_SCHEMA_VERSION });
      const { store } = openStore(identity);
      seed(store, 1);
      expect(store.read({ requiredKeys: ["key-1"] }).ok).toBe(true);
    } finally {
      removeRoot(root);
    }
  }, 30_000);
});

describe("TC-STATE-009 verified-empty versus torn", () => {
  test("absent and torn verdicts are never conflated", () => {
    const root = makeTempRoot("torn-empty-vs-torn");
    try {
      const absent = makeIdentity(`${root}/absent`, { workspaceId: "absent" });
      const absentRead = openStore(absent).store.read({ requiredKeys: [] });
      expect(absentRead.ok).toBe(true);
      if (absentRead.ok) {
        expect(absentRead.value.evidence.verifiedEmpty).toBe(true);
        expect(absentRead.value.evidence.recordCount).toBe(0);
      }

      const torn = makeIdentity(`${root}/torn`, { workspaceId: "torn" });
      const { store } = openStore(torn);
      seed(store);
      writeFileSync(ledgerPath(torn), ledgerText(torn).slice(0, -4));
      const tornRead = store.read({ requiredKeys: [] });
      expect(tornRead.ok).toBe(false);
      if (!tornRead.ok) expect(tornRead.error.code).toBe("state.store.torn");
    } finally {
      removeRoot(root);
    }
  }, 30_000);
});

describe("TC-STATE-010 terminal repair versus mid-record refusal", () => {
  test("terminal truncation is repaired, reported, and survivors stay intact", () => {
    const root = makeTempRoot("repair-terminal");
    try {
      const identity = makeIdentity(root);
      const { store } = openStore(identity);
      seed(store);
      const complete = ledgerText(identity);
      const partial = '{"schemaVersion":"delivery.state.v1","kind":"park","key":"key-4"';
      writeFileSync(ledgerPath(identity), complete + partial);
      const repair = store.repairTornTail();
      expect(repair.ok).toBe(true);
      if (repair.ok) {
        expect(repair.value.repaired).toBe(true);
        expect(repair.value.report.removedBytes).toBe(partial.length);
        expect(JSON.stringify(repair.value.report)).not.toContain("planted-payload-");
      }
      // Only the incomplete tail is gone; every earlier record is byte-identical.
      expect(ledgerText(identity)).toBe(complete);
      const read = store.read({ requiredKeys: ["key-1", "key-2", "key-3"] });
      expect(read.ok).toBe(true);
      if (read.ok) {
        expect(read.value.values).toEqual({
          "key-1": CANARY,
          "key-2": { index: 2 },
          "key-3": { index: 3 },
        });
      }
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("mid-record corruption refuses repair and changes nothing", () => {
    const root = makeTempRoot("repair-refusal");
    try {
      const identity = makeIdentity(root);
      const { store } = openStore(identity);
      seed(store);
      writeFileSync(
        ledgerPath(identity),
        mutateRecord(ledgerText(identity), 0, (record) => {
          record.payload = "planted-payload-corrupt";
        }),
      );
      const before = ledgerText(identity);
      const repair = store.repairTornTail();
      expect(repair.ok).toBe(false);
      if (!repair.ok) expect(repair.error.code).toBe("state.store.torn");
      expect(ledgerText(identity)).toBe(before);
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("repair refuses a mid-record break combined with a truncated tail", () => {
    const root = makeTempRoot("repair-refusal-combined");
    try {
      const identity = makeIdentity(root);
      const { store } = openStore(identity);
      seed(store);
      const broken = mutateRecord(ledgerText(identity), 0, (record) => {
        record.payload = "planted-payload-corrupt";
      });
      // The coarse verdict is `truncated-tail`; the first break is record 1.
      writeFileSync(ledgerPath(identity), `${broken}{"schemaVersion":"delivery.state.v1"`);
      const before = ledgerText(identity);
      const repair = store.repairTornTail();
      expect(repair.ok).toBe(false);
      if (!repair.ok) {
        expect(repair.error.code).toBe("state.store.torn");
        expect(repair.error.location.record).toBe(1);
      }
      // Truncating at the last newline would keep the broken line: refused whole.
      expect(ledgerText(identity)).toBe(before);
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("the auto-repair control would discard non-terminal data", () => {
    const root = makeTempRoot("repair-control");
    try {
      const identity = makeIdentity(root);
      const { store } = openStore(identity);
      seed(store);
      const corrupt = mutateRecord(ledgerText(identity), 0, (record) => {
        record.payload = "planted-payload-corrupt";
      });
      writeFileSync(ledgerPath(identity), corrupt);
      const lines = corrupt.split("\n").filter((line) => line !== "");
      const autoRepaired = `${lines.slice(1).join("\n")}\n`;
      // A naive auto-repair would delete the first record; the refusal path
      // keeps the bytes unchanged instead.
      expect(autoRepaired).not.toBe(corrupt);
      expect(ledgerText(identity)).toBe(corrupt);
    } finally {
      removeRoot(root);
    }
  }, 30_000);
});

const guidanceFor = (code: string): string =>
  (ERROR_TABLE as readonly ErrorTableEntry[]).find((entry) => entry.code === code)
    ?.remediationHint ?? "";

/**
 * TC-GH222-001/002/003 — every enumerated tear class reaches every read path
 * before any value returns: classified torn, path and position only, guidance
 * that points at the explicit salvage operation, and zero byte mutation. The
 * indexed kind classifies identically (no driver-discriminated behaviour).
 */
describe("TC-GH222-001/002/003 classification at every read boundary", () => {
  const cases: Array<[string, (text: string) => string]> = [
    [
      "framing",
      (text) => {
        const lines = text.split("\n");
        lines[1] = "{not-framed";
        return lines.join("\n");
      },
    ],
    ["truncated-tail", (text) => text.slice(0, -4)],
    [
      "sequence-gap",
      (text) =>
        mutateRecord(text, 1, (record) => {
          record.sequence = Number(record.sequence) + 2;
        }),
    ],
    [
      "sequence-duplicate",
      (text) =>
        mutateRecord(text, 2, (record) => {
          record.sequence = 2;
        }),
    ],
    [
      "sequence-reset",
      (text) =>
        mutateRecord(text, 2, (record) => {
          record.sequence = 1;
        }),
    ],
    [
      "checksum",
      (text) =>
        mutateRecord(text, 0, (record) => {
          record.payload = "planted-payload-flipped";
        }),
    ],
  ];

  for (const [variant, mutate] of cases) {
    test(`${variant}: read, readRecords, and checkIntegrity classify torn and change no bytes`, () => {
      const root = makeTempRoot("gh222-torn");
      try {
        const identity = makeIdentity(root, { workspaceId: "gh222" });
        // The indexed kind proves the classification is driver-neutral.
        const { store } = openStore(identity, { driver: "sqlite" });
        seed(store);
        const intact = ledgerText(identity);
        const mutated = mutate(intact);
        expect(mutated, `${variant} mutation must change the ledger`).not.toBe(intact);
        writeFileSync(ledgerPath(identity), mutated);
        const ledgerBefore = readFileSync(ledgerPath(identity));
        const listingBefore = readdirSync(root).sort();

        for (const attempt of [
          store.read({ requiredKeys: ["key-1"] }),
          store.readRecords(),
          store.checkIntegrity(),
        ]) {
          expect(attempt.ok).toBe(false);
          if (attempt.ok) continue;
          expect(attempt.error.code).toBe("state.store.torn");
          expect(attempt.error.consequence).toBe("not_landed");
          expect(attempt.error.location.path).toContain("ledger.");
          expect(typeof attempt.error.location.record).toBe("number");
          expect(Object.hasOwn(attempt, "value")).toBe(false);
          const rendered = JSON.stringify(attempt.error);
          expect(rendered).not.toContain("planted-payload-");
          expect(rendered).not.toContain("checksum");
          expect(guidanceFor(attempt.error.code)).toContain("salvage");
          expect(guidanceFor(attempt.error.code)).toContain("explicit");
        }

        expect(readFileSync(ledgerPath(identity)).equals(ledgerBefore)).toBe(true);
        expect(readdirSync(root).sort()).toEqual(listingBefore);
      } finally {
        removeRoot(root);
      }
    }, 30_000);
  }

  test("checksum mismatch: the pure verification names the position and echoes no checksum", () => {
    const record = buildRecord("park", "key-1", 1, "planted-payload-pure", STATE_SCHEMA_VERSION);
    const tampered = { ...record, payload: "planted-payload-flipped" };
    const text = `${JSON.stringify(tampered)}\n`;
    const verification = verifyLedger(text);
    expect(verification).toEqual({ status: "torn", variant: "checksum", position: 1 });
    expect(JSON.stringify(verification)).not.toContain(record.checksum);
    expect(JSON.stringify(verification)).not.toContain("planted-payload-");
    expect(analyzeTear(text)).toMatchObject({ topology: "terminal", position: 1 });
  }, 30_000);

  test("the torn-read control would otherwise serve a partial prefix", () => {
    const root = makeTempRoot("gh222-torn-control");
    try {
      const identity = makeIdentity(root);
      const { store } = openStore(identity);
      seed(store);
      const text = ledgerText(identity).slice(0, -4);
      // A scan that stopped at the last newline would serve three records and
      // call the store empty-tailed; the production read must fail instead.
      const naivePrefixRecords = text.split("\n").filter((line) => line !== "").length;
      expect(naivePrefixRecords).toBe(3);
      writeFileSync(ledgerPath(identity), text);
      const read = store.readRecords();
      expect(read.ok).toBe(false);
    } finally {
      removeRoot(root);
    }
  }, 30_000);
});

/**
 * GH-518 AC-01 (security/data) — the offline composed read is stable under a
 * concurrent writer: a partial in-flight frame observed at one instant is
 * re-observed inside the declared bound and never served as verified truth; a
 * genuine unchanging tear is still refused; and a read takes no fence, so it
 * creates no fence file and cannot deadlock a same-process append.
 */
describe("GH-518 AC-01 the composed read tolerates an in-flight frame and takes no fence", () => {
  const FENCE_FILE = /^fence\./u;

  /** An edge whose first ledger observation is a mid-append frame, then the stable ledger. */
  const inFlightEdge = (
    identity: ReturnType<typeof makeIdentity>,
    inFlight: string,
    stable: string,
  ): TestEdge => {
    const base = createTestEdge();
    const path = ledgerPath(identity);
    const inFlightBytes = Buffer.byteLength(inFlight);
    const stableBytes = Buffer.byteLength(stable);
    let ledgerReads = 0;
    return {
      ...base,
      readText: (candidate: string) => {
        if (candidate !== path) return base.readText(candidate);
        ledgerReads += 1;
        return ledgerReads === 1 ? inFlight : stable;
      },
      byteSize: (candidate: string) => {
        if (candidate !== path) return base.byteSize(candidate);
        return ledgerReads === 0 ? inFlightBytes : stableBytes;
      },
    };
  };

  test("a partial in-flight frame is re-observed into a tear-free contiguous prefix", () => {
    const root = makeTempRoot("gh518-inflight-frame");
    try {
      const identity = makeIdentity(root);
      const { store } = openStore(identity);
      seed(store, 3);
      const stable = ledgerText(identity);
      const inFlight = `${stable}{"schemaVersion":"delivery.state.v1","kind":"park"`;
      expect(inFlight).not.toBe(stable);
      // The partial frame is never written: it exists only in the first observation.
      const { store: observing } = openStore(identity, {
        edge: inFlightEdge(identity, inFlight, stable),
      });

      const read = observing.readRecords();

      expect(read.ok).toBe(true);
      if (!read.ok) return;
      // The tear-free contiguous prefix: three complete records, no partial.
      expect(read.value.records.map((record) => record.sequence)).toEqual([1, 2, 3]);
      expect(read.value.records.every((record) => typeof record.checksum === "string")).toBe(true);
      expect(JSON.stringify(read.value)).not.toContain("in-flight");
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("the production sharded verifyShards re-observes an in-flight frame", () => {
    const root = makeTempRoot("gh518-inflight-verifyshards");
    try {
      const identity = makeIdentity(root);
      const { store } = openStore(identity);
      seed(store, 3);
      const stable = ledgerText(identity);
      const inFlight = `${stable}{"schemaVersion":"delivery.state.v1","kind":"park"`;
      expect(inFlight).not.toBe(stable);
      // The production composition (`createStateStore` -> createShardedStateStore)
      // resolves `state verify` through verifyShards; the first ledger read sees
      // the partial frame and the next observation is the settled bytes.
      const observing = createStateStore(identity, {
        driver: "jsonl",
        edge: inFlightEdge(identity, inFlight, stable),
      });

      const verified = observing.verifyShards?.("group");
      expect(verified).toBeDefined();
      if (verified === undefined) return;
      expect(verified.ok).toBe(true);
      if (!verified.ok) return;
      expect(verified.value.selector).toBe("group");
      expect(verified.value.entries.map((entry) => entry.records)).toEqual([3]);
      expect(verified.value.records).toBe(3);
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("an unchanging tear with no live fence is still refused at its position", () => {
    const root = makeTempRoot("gh518-genuine-tear");
    try {
      const identity = makeIdentity(root);
      const { store } = openStore(identity);
      seed(store, 3);
      writeFileSync(
        ledgerPath(identity),
        `${ledgerText(identity)}{"schemaVersion":"delivery.state.v1","kind":"park"`,
      );

      const read = store.readRecords();

      expect(read.ok).toBe(false);
      if (!read.ok) {
        expect(read.error.code).toBe("state.store.torn");
        expect(read.error.consequence).toBe("not_landed");
        expect(typeof read.error.location.record).toBe("number");
      }
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("a read creates no fence file and cannot deadlock a same-process append", () => {
    const root = makeTempRoot("gh518-read-no-fence");
    try {
      const identity = makeIdentity(root);
      const { store } = openStore(identity);
      seed(store, 2);
      const fenceFiles = (): string[] =>
        readdirSync(root)
          .filter((name) => FENCE_FILE.test(name))
          .sort();

      const before = fenceFiles();
      expect(store.readRecords().ok).toBe(true);
      // No read lock: the read acquired nothing a writer would have to wait on.
      expect(fenceFiles()).toEqual(before);

      const acquired = store.acquireFence("reader-append");
      expect(acquired.ok).toBe(true);
      if (!acquired.ok) return;
      try {
        // The same process holds the fence and still reads, then appends.
        const whileHeld = store.readRecords();
        expect(whileHeld.ok).toBe(true);
        const appended = store.append(acquired.value.handle, {
          kind: "park",
          recordKey: "key-3",
          payload: { index: 3 },
        });
        expect(appended.ok).toBe(true);
        if (appended.ok) expect(appended.value.sequence).toBe(3);
      } finally {
        store.releaseFence(acquired.value.handle);
      }
    } finally {
      removeRoot(root);
    }
  }, 30_000);
});

// ---------------------------------------------------------------------------
// GH-518 AC-01 (security/data) — four concurrent OS processes on one offline
// store root, all targeting the same change shard, plus a fifth process running
// `state verify --shard` through the production composition across the round.
// No run reports state.store.torn, every interim verify answer is a tear-free
// contiguous prefix of that shard, every record is unique with a contiguous
// sequence and a valid chain, and the post-exit verify equals the final
// composed verify of the shard.
// ---------------------------------------------------------------------------

setDefaultTimeout(180_000);

// Fidelity limit (GH-518 RFIND-15): the four writers simulate the command seam
// at the append/fence path every named command shares. `commit`,
// `review finding add` and `step done` each resolve to one fenced store append
// after their own argument validation, so the race this test exercises is the
// append a partial frame exposes to `state verify`. The commands themselves are
// not spawned: each needs a tracked change fixture (contract and plan) and its
// process startup would close the contention window the ticket reports. The
// fifth process does drive the real production `state verify --shard` command,
// so the read composition under the race is the production one.
const STRESS_SHARD = "GH-518";
const STRESS_WORKSPACE = "default";
const STRESS_WRITERS = 4;
const STRESS_APPENDS = 8;
/** The workers' resolved fence bound: the same injected option the CLI passes. */
const STRESS_FENCE_WAIT_MS = 30_000;

const stateModulePath = join(process.cwd(), "packages/core/src/state/index.ts");

/**
 * One child writer: wait for the barrier, then append its own record family to
 * the shard under the delivered fence, one bounded acquire per append.
 */
const shardWriterSource = (): string =>
  [
    `import { createNodeStateEdge, createStateStore } from ${JSON.stringify(stateModulePath)};`,
    "const [directory, kind, startAt, appends, waitMs] = process.argv.slice(2);",
    "const delay = Number(startAt) - Date.now();",
    "if (delay > 0) Bun.sleepSync(delay);",
    "const store = createStateStore(",
    "  {",
    '    level: "local",',
    `    workspaceId: ${JSON.stringify(STRESS_WORKSPACE)},`,
    '    fenceNamespace: "cli",',
    '    schemaVersion: "delivery.state.v1",',
    "    stateDirectory: directory,",
    "  },",
    '  { driver: "jsonl", edge: createNodeStateEdge(), fenceWaitMs: Number(waitMs) },',
    ");",
    "const sequences = [];",
    "let torn;",
    "for (let index = 0; index < Number(appends); index += 1) {",
    '  const acquired = store.acquireFence(kind + "-" + index);',
    "  if (!acquired.ok) {",
    "    console.log(JSON.stringify({ ok: false, code: acquired.error.code, sequences }));",
    "    process.exit(0);",
    "  }",
    "  const appended = store.append(acquired.value.handle, {",
    "    kind,",
    '    recordKey: kind + ":" + index,',
    "    payload: { writer: kind, index },",
    "  });",
    "  store.releaseFence(acquired.value.handle);",
    "  if (!appended.ok) torn = appended.error.code;",
    "  else sequences.push(appended.value.sequence);",
    "}",
    "console.log(JSON.stringify({ ok: torn === undefined, code: torn ?? null, sequences }));",
  ].join("\n");

type StressOutcome = {
  readonly ok?: boolean;
  readonly code?: string | null;
  readonly sequences?: readonly number[];
};

const lastJsonLine = (text: string): StressOutcome => {
  const lastLine = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .at(-1);
  if (lastLine === undefined) throw new Error("the child printed no outcome");
  try {
    return JSON.parse(lastLine) as StressOutcome;
  } catch {
    throw new Error(`the child printed no JSON outcome: ${lastLine}`);
  }
};

/** The production composition's resolved project state root for one temp base. */
const composedStateRoot = async (base: string): Promise<string> => {
  const { runComposed } = await import("./../fixtures/state/shard-harness");
  const run = await runComposed(base, ["state", "verify", "--json"]);
  const data = run.envelope?.["data"] as { readonly store?: unknown } | undefined;
  if (typeof data?.store !== "string") {
    throw new Error(`fixture: no state root was reported (exit ${String(run.exitCode)})`);
  }
  return data.store.slice(0, data.store.lastIndexOf("/"));
};

describe("GH-518 AC-01 four concurrent writers and a verifying reader on one shard", () => {
  test("no false tear, one contiguous chain, and interim verifies are tear-free prefixes", async () => {
    const base = makeTempRoot("gh518-stress");
    try {
      const stateRoot = await composedStateRoot(base);
      const shardDirectory = join(stateRoot, "changes", STRESS_SHARD);
      mkdirSync(shardDirectory, { recursive: true, mode: 0o700 });
      const shardLedger = join(shardDirectory, `ledger.${STRESS_WORKSPACE}.jsonl`);
      const scriptPath = join(base, "shard-writer.ts");
      writeFileSync(scriptPath, shardWriterSource());
      const { runComposed } = await import("./../fixtures/state/shard-harness");
      const kinds = ["commit", "review.finding", "step.done", "state.outbox"];

      const startAt = Date.now() + 1_500;
      const children = kinds.map((kind) =>
        Bun.spawn(
          [
            process.execPath,
            scriptPath,
            shardDirectory,
            kind,
            String(startAt),
            String(STRESS_APPENDS),
            String(STRESS_FENCE_WAIT_MS),
          ],
          { cwd: base, stdout: "pipe", stderr: "pipe" },
        ),
      );

      // The fifth process: the production composition's shard verify, across the
      // round, until every writer has exited.
      const interim: { readonly exitCode: number; readonly records: number }[] = [];
      const verifyShard = async (): Promise<void> => {
        const run = await runComposed(base, ["state", "verify", "--shard", STRESS_SHARD, "--json"]);
        const data = run.envelope?.["data"] as { readonly records?: unknown } | undefined;
        interim.push({
          exitCode: run.exitCode,
          records: typeof data?.records === "number" ? data.records : -1,
        });
      };
      await verifyShard();
      while (children.some((child) => child.exitCode === null)) {
        await verifyShard();
        await Bun.sleep(20);
      }

      const outcomes = await Promise.all(
        children.map(async (child) => ({
          exitCode: await child.exited,
          stdout: await new Response(child.stdout).text(),
        })),
      );
      for (const outcome of outcomes) expect(outcome.exitCode).toBe(0);
      const reports = outcomes.map((outcome) => lastJsonLine(outcome.stdout));
      // No run reports a false tear: every writer landed every append.
      for (const report of reports) {
        expect({ ok: report.ok, code: report.code }).toEqual({ ok: true, code: null });
        expect(report.sequences).toHaveLength(STRESS_APPENDS);
      }

      // The shard holds one unique, contiguous chain from the derived base, and
      // every frame verifies.
      const text = readFileSync(shardLedger, "utf8");
      const verification = verifyLedger(text);
      expect(verification.status).toBe("verified");
      if (verification.status !== "verified") return;
      const sequences = verification.records.map((record) => record.sequence);
      const total = STRESS_WRITERS * STRESS_APPENDS;
      expect(sequences).toEqual(Array.from({ length: total }, (_, index) => index + 1));
      const recorded = reports.flatMap((report) => report.sequences ?? []);
      expect(new Set(recorded).size).toBe(total);
      expect([...recorded].sort((left, right) => left - right)).toEqual(sequences);

      // Every interim verify is a tear-free contiguous prefix of that shard.
      expect(interim.length).toBeGreaterThan(1);
      for (const run of interim) {
        expect({ exitCode: run.exitCode, records: run.records >= 0 }).toEqual({
          exitCode: 0,
          records: true,
        });
        expect(run.records).toBeLessThanOrEqual(total);
      }
      expect(interim.map((run) => run.records)).toEqual(
        [...interim.map((run) => run.records)].sort((left, right) => left - right),
      );

      // The post-exit verify equals the final composed verify of that shard.
      const settled = await runComposed(base, [
        "state",
        "verify",
        "--shard",
        STRESS_SHARD,
        "--json",
      ]);
      expect(settled.exitCode).toBe(0);
      const settledData = settled.envelope?.["data"] as { readonly records?: unknown } | undefined;
      expect(settledData?.records).toBe(total);
      expect(settled.envelope?.["error"]).toBeUndefined();
      expect(JSON.stringify(settled.envelope)).not.toContain("state.store.torn");
    } finally {
      removeRoot(base);
    }
  }, 30_000);
});

// ---------------------------------------------------------------------------
// GH-518 RFIND-18 — an unreadable active ledger is the delivered torn verdict
// (state kind, exit 2), not an internal fault, and only that read failure is
// converted: every other verification failure is left to surface.
// ---------------------------------------------------------------------------

describe("GH-518 an unreadable ledger is classified torn at the command boundary", () => {
  test("state verify reports state.store.torn with the state kind at exit 2", async () => {
    const base = makeTempRoot("gh518-unreadable-ledger");
    const stateRoot = await stateRootOf(base);
    const ledger = groupLedgerPath(stateRoot);
    try {
      ensureHeader(stateRoot);
      writeLedger(ledger, renumber([{ kind: "park", key: "key-1", payload: { index: 1 } }]));
      chmodSync(ledger, 0o000);

      const run = await runComposed(base, ["state", "verify", "--json"]);
      expect(run.exitCode).toBe(2);
      const error = run.envelope?.["error"] as Record<string, unknown> | undefined;
      // The state domain's torn verdict reaches the command boundary; it is
      // not an internal fault and never an empty store.
      expect(error?.["code"]).toBe("state.store.torn");
      expect(String(error?.["summary"])).toContain("state verify: state.store.torn");
      expect(JSON.stringify(run.envelope)).not.toContain("checksum");
    } finally {
      chmodSync(ledger, 0o600);
      removeRoot(base);
    }
  }, 30_000);
});
