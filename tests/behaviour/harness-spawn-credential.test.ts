/**
 * TC-HARN-013 — use-time credential resolution and fail-closed declarations
 * (builder level; the session-port observation completes in Phase 3).
 */
import { describe, expect, test } from "bun:test";
import { createEnvironmentCredentialPort } from "../../packages/adapters/src/credentials/index";
import {
  ERROR_TABLE,
  type ProviderCredentialDeclaration,
} from "../../packages/core/src/contracts/index";
import {
  buildHarnessSpawnEnvironment,
  providerCredentialEnvironmentEntries,
} from "../../packages/core/src/domain/harness-spawn-env";
import { canonicalHarnessJson } from "../../packages/core/src/domain/index";
import { fixtureBrand } from "../fixtures/credentials/cases";
import {
  CANARY_CREDENTIAL_SOURCE,
  CANARY_DECOY_CREDENTIAL,
  CREDENTIAL_DESCRIPTOR,
  CREDENTIAL_REFERENCE,
  createFakeCredentialPort,
  DECLARED_CREDENTIAL_SOURCE_KEY,
  DECLARED_CREDENTIAL_VARIABLE,
  DECLARED_HOME_VARIABLE,
  DECLARED_MODEL_VARIABLE,
  DECLARED_PATH_VARIABLE,
  PARENT_ENVIRONMENT,
  SPAWN_ENV_DESCRIPTOR,
} from "../fixtures/harness/spawn-env";

const codes = new Set(ERROR_TABLE.map((entry) => entry.code));

describe("TC-HARN-013 credential resolution", () => {
  test("the resolved material is the use-time value, never a construction-time capture", () => {
    const credentials = createFakeCredentialPort("synthetic-credential-material-1");
    const first = buildHarnessSpawnEnvironment({
      descriptor: SPAWN_ENV_DESCRIPTOR,
      parentEnvironment: PARENT_ENVIRONMENT,
      credentials: credentials.port,
    });
    credentials.setMaterial("synthetic-credential-material-2");
    const second = buildHarnessSpawnEnvironment({
      descriptor: SPAWN_ENV_DESCRIPTOR,
      parentEnvironment: PARENT_ENVIRONMENT,
      credentials: credentials.port,
    });
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(first.value[DECLARED_CREDENTIAL_VARIABLE]).toBe("synthetic-credential-material-1");
    expect(second.value[DECLARED_CREDENTIAL_VARIABLE]).toBe("synthetic-credential-material-2");
    expect(credentials.calls).toEqual([
      { referenceName: CREDENTIAL_REFERENCE.referenceName },
      { referenceName: CREDENTIAL_REFERENCE.referenceName },
    ]);
  }, 30_000);

  test("the credential source key is absent and the value appears only under the declared name", () => {
    const built = buildHarnessSpawnEnvironment({
      descriptor: SPAWN_ENV_DESCRIPTOR,
      parentEnvironment: PARENT_ENVIRONMENT,
      credentials: createFakeCredentialPort().port,
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(Object.hasOwn(built.value, DECLARED_CREDENTIAL_SOURCE_KEY)).toBe(false);
    expect(built.value[DECLARED_CREDENTIAL_VARIABLE]).toBe("synthetic-credential-material-1");
    expect(built.value[DECLARED_CREDENTIAL_VARIABLE]).not.toBe(CANARY_CREDENTIAL_SOURCE);
    expect(built.value[DECLARED_CREDENTIAL_VARIABLE]).not.toBe(CANARY_DECOY_CREDENTIAL);
  }, 30_000);

  test("an unresolvable reference fails closed and names the reference", () => {
    const credentials = createFakeCredentialPort();
    credentials.setFailure();
    const built = buildHarnessSpawnEnvironment({
      descriptor: SPAWN_ENV_DESCRIPTOR,
      parentEnvironment: PARENT_ENVIRONMENT,
      credentials: credentials.port,
    });
    expect(built.ok).toBe(false);
    if (built.ok) return;
    expect(built.error.code).toBe("config.credential.missing");
    expect(built.error.reference).toBe(CREDENTIAL_REFERENCE.referenceName);
    expect(built.error.summary ?? "").toContain(CREDENTIAL_REFERENCE.referenceName);
    // A projection-less read keeps the delivered summary byte-identical.
    expect(built.error.summary ?? "").not.toContain("reason ");
    expect(codes.has(built.error.code)).toBe(true);
    expect(canonicalHarnessJson(built.error)).not.toContain(CANARY_CREDENTIAL_SOURCE);
    expect(canonicalHarnessJson(built.error)).not.toContain("synthetic-credential-material");
  }, 30_000);

  test("a projection-carrying refusal forwards onto the rendered summary (DEC-14)", () => {
    const built = buildHarnessSpawnEnvironment({
      descriptor: SPAWN_ENV_DESCRIPTOR,
      parentEnvironment: PARENT_ENVIRONMENT,
      credentials: {
        resolve: () => ({
          ok: false as const,
          code: "config.credential.missing" as const,
          domainKind: "config" as const,
          category: "user" as const,
          retryable: false as const,
          consequence: "not_landed" as const,
          projectionClass: "user-validation" as const,
          source: "literal:FIXTURE_CREDENTIAL",
          reason: "variable-absent" as const,
          remedy:
            "declare the credential value in the environment variable named by the literal source key, then re-run",
        }),
      },
    });
    expect(built.ok).toBe(false);
    if (built.ok) return;
    // The forwarded projection rides the rendered summary: the identifier-only
    // source, the closed reason token, and the fixed remedy.
    expect(built.error.summary ?? "").toContain("reason variable-absent");
    expect(built.error.summary ?? "").toContain(
      "declare the credential value in the environment variable named by the literal source key, then re-run",
    );
  }, 30_000);

  test("a missing declared non-credential variable fails closed and names it", () => {
    const parent: Record<string, string> = { ...PARENT_ENVIRONMENT };
    delete parent[DECLARED_MODEL_VARIABLE];
    const built = buildHarnessSpawnEnvironment({
      descriptor: SPAWN_ENV_DESCRIPTOR,
      parentEnvironment: parent,
      credentials: createFakeCredentialPort().port,
    });
    expect(built.ok).toBe(false);
    if (built.ok) return;
    expect(built.error.code).toBe("harness.spawn.variable-missing");
    expect(built.error.field).toBe(DECLARED_MODEL_VARIABLE);
    expect(built.error.summary ?? "").toContain(DECLARED_MODEL_VARIABLE);
    expect(codes.has(built.error.code)).toBe(true);
  }, 30_000);
});

describe("TC-HARN-013 session-port observation (Phase 3 completing half)", () => {
  test("credentials resolve at spawn time through the port and enter only the spawn env", async () => {
    const { createOpencodeSession } = await import("../../packages/adapters/src/harness/index");
    const {
      createRecordingRunner,
      runnerResult,
      SPAWN_ARGS,
      HARNESS_COMMAND,
      streamStarterFromRunner,
      TIMEOUT_MS,
    } = await import("../fixtures/harness/harness-io");
    const credentials = createFakeCredentialPort("synthetic-credential-material-1");
    credentials.setMaterial("synthetic-credential-material-2");
    const recording = createRecordingRunner(() =>
      runnerResult(
        JSON.stringify({ session: { id: "ses_cred_1" }, result: { completion: "complete" } }),
      ),
    );
    const port = createOpencodeSession({
      command: HARNESS_COMMAND,
      runner: recording.runner,
      starter: streamStarterFromRunner(recording.runner),
      buildEnvironment: (descriptor) =>
        buildHarnessSpawnEnvironment({
          descriptor,
          parentEnvironment: PARENT_ENVIRONMENT,
          credentials: credentials.port,
        }),
      classify: (evidence) => {
        const completionToken = evidence.completionMarker ? "finished" : "partial";
        return {
          outcome: evidence.completionMarker ? "completed" : "premature-end",
          token: completionToken,
          derivationClass: "verify",
        };
      },
      assembleLiveness: () => ({ readings: [] }),
      now: () => "2026-11-06T00:00:00Z",
      timeoutMs: TIMEOUT_MS,
      spawnArgs: SPAWN_ARGS,
    });
    const spawned = await port.spawn({
      workItemRef: "GH-233",
      prompt: "prompt",
      descriptor: SPAWN_ENV_DESCRIPTOR,
    });
    expect(spawned.ok).toBe(true);
    expect(credentials.calls).toEqual([{ referenceName: CREDENTIAL_REFERENCE.referenceName }]);
    const observed = recording.invocations[0]?.options.env ?? {};
    expect(observed[DECLARED_CREDENTIAL_VARIABLE]).toBe("synthetic-credential-material-2");
    expect(Object.hasOwn(observed, DECLARED_CREDENTIAL_SOURCE_KEY)).toBe(false);
  }, 30_000);

  test("an unresolvable reference refuses the spawn with zero runner invocations", async () => {
    const { createOpencodeSession } = await import("../../packages/adapters/src/harness/index");
    const {
      createRecordingRunner,
      runnerResult,
      SPAWN_ARGS,
      HARNESS_COMMAND,
      streamStarterFromRunner,
      TIMEOUT_MS,
    } = await import("../fixtures/harness/harness-io");
    const credentials = createFakeCredentialPort();
    credentials.setFailure();
    const recording = createRecordingRunner(() => runnerResult(""));
    const port = createOpencodeSession({
      command: HARNESS_COMMAND,
      runner: recording.runner,
      starter: streamStarterFromRunner(recording.runner),
      buildEnvironment: (descriptor) =>
        buildHarnessSpawnEnvironment({
          descriptor,
          parentEnvironment: PARENT_ENVIRONMENT,
          credentials: credentials.port,
        }),
      classify: () => ({ outcome: "failed", token: "failed", derivationClass: "verify" }),
      assembleLiveness: () => ({ readings: [] }),
      now: () => "2026-11-06T00:00:00Z",
      timeoutMs: TIMEOUT_MS,
      spawnArgs: SPAWN_ARGS,
    });
    const spawned = await port.spawn({
      workItemRef: "GH-233",
      prompt: "prompt",
      descriptor: SPAWN_ENV_DESCRIPTOR,
    });
    expect(spawned.ok).toBe(false);
    if (spawned.ok) return;
    expect(spawned.error.code).toBe("config.credential.missing");
    expect(spawned.error.reference).toBe(CREDENTIAL_REFERENCE.referenceName);
    expect(recording.invocations).toHaveLength(0);
  }, 30_000);
});

describe("TC-HDA-018 credentials stay strictly required", () => {
  test("a successful resolution enters only the declared credential name", () => {
    const built = buildHarnessSpawnEnvironment({
      descriptor: CREDENTIAL_DESCRIPTOR,
      parentEnvironment: {
        [DECLARED_PATH_VARIABLE]: "/synthetic/bin",
        [DECLARED_HOME_VARIABLE]: "/synthetic/home",
      },
      credentials: createFakeCredentialPort("synthetic-credential-material-2").port,
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(Object.keys(built.value).sort()).toEqual(
      [DECLARED_PATH_VARIABLE, DECLARED_HOME_VARIABLE, DECLARED_CREDENTIAL_VARIABLE].sort(),
    );
    expect(built.value[DECLARED_CREDENTIAL_VARIABLE]).toBe("synthetic-credential-material-2");
  }, 30_000);

  test("an unresolved reference fails closed and no runtime marker can bypass it", () => {
    const credentials = createFakeCredentialPort();
    credentials.setFailure();
    // The type forbids a marker on a credential entry; this runtime probe proves
    // the builder ignores any smuggled marker and stays fail-closed.
    const smuggled = {
      ...CREDENTIAL_DESCRIPTOR,
      environment: [
        ...CREDENTIAL_DESCRIPTOR.environment,
        {
          kind: "credential" as const,
          name: "HARNESS_OPTIONAL_AUTH",
          optional: true,
          reference: CREDENTIAL_REFERENCE,
        },
      ],
    } as unknown as typeof CREDENTIAL_DESCRIPTOR;
    const built = buildHarnessSpawnEnvironment({
      descriptor: smuggled,
      parentEnvironment: {
        [DECLARED_PATH_VARIABLE]: "/synthetic/bin",
        [DECLARED_HOME_VARIABLE]: "/synthetic/home",
      },
      credentials: credentials.port,
    });
    expect(built.ok).toBe(false);
    if (built.ok) return;
    expect(built.error.code).toBe("config.credential.missing");
    expect(built.error.field).toBe(DECLARED_CREDENTIAL_VARIABLE);
    expect(canonicalHarnessJson(built.error)).not.toContain("synthetic-credential-material");
  }, 30_000);
});

describe("GH-721 providerCredentialEnvironmentEntries", () => {
  const declarations: Readonly<Record<string, ProviderCredentialDeclaration>> = {
    "provider-literal": { sourceKey: { style: "literal", name: "PROVIDER_LITERAL_KEY" } },
    "provider-prefixed": {
      sourceKey: { style: "environment-prefixed", suffix: "PROVIDER_SUFFIX_KEY" },
    },
  };
  const prefixedName = `${fixtureBrand.environmentPrefix}PROVIDER_SUFFIX_KEY`;

  test("derives ordered literal and environment-prefixed entries with the declared name and source key", () => {
    const entries = providerCredentialEnvironmentEntries(
      declarations,
      fixtureBrand.environmentPrefix,
      [],
      () => true,
    );
    expect(entries).toEqual([
      {
        kind: "credential",
        name: "PROVIDER_LITERAL_KEY",
        reference: {
          referenceName: "provider-literal",
          sourceKey: { style: "literal", name: "PROVIDER_LITERAL_KEY" },
        },
      },
      {
        kind: "credential",
        name: prefixedName,
        reference: {
          referenceName: "provider-prefixed",
          sourceKey: { style: "environment-prefixed", suffix: "PROVIDER_SUFFIX_KEY" },
        },
      },
    ]);
  }, 30_000);

  test("dedupes existing and repeated names, skips unresolvable declarations and non-environment styles", () => {
    const entries = providerCredentialEnvironmentEntries(
      {
        existing: { sourceKey: { style: "literal", name: "EXISTING_KEY" } },
        unresolved: { sourceKey: { style: "literal", name: "UNRESOLVED_KEY" } },
        command: {
          sourceKey: { style: "command", program: "/synthetic/tool", args: ["read"] },
        },
        store: {
          sourceKey: { style: "harness-store", harness: "opencode", integrationId: "store-1" },
        },
        first: { sourceKey: { style: "literal", name: "SHARED_KEY" } },
        second: { sourceKey: { style: "literal", name: "SHARED_KEY" } },
        prefixed: {
          sourceKey: { style: "environment-prefixed", suffix: "PROVIDER_SUFFIX_KEY" },
        },
      },
      fixtureBrand.environmentPrefix,
      ["EXISTING_KEY"],
      (reference) => reference.referenceName !== "unresolved",
    );
    expect(entries).toEqual([
      {
        kind: "credential",
        name: "SHARED_KEY",
        reference: {
          referenceName: "first",
          sourceKey: { style: "literal", name: "SHARED_KEY" },
        },
      },
      {
        kind: "credential",
        name: prefixedName,
        reference: {
          referenceName: "prefixed",
          sourceKey: { style: "environment-prefixed", suffix: "PROVIDER_SUFFIX_KEY" },
        },
      },
    ]);
  }, 30_000);

  test("the builder resolves the derived entries into the child environment through the credential port", () => {
    const literalValue = "synthetic-provider-literal-material";
    const prefixedValue = "synthetic-provider-prefixed-material";
    const entries = providerCredentialEnvironmentEntries(
      declarations,
      fixtureBrand.environmentPrefix,
      [],
      () => true,
    );
    const built = buildHarnessSpawnEnvironment({
      descriptor: {
        kind: "host",
        workDirectory: "/synthetic/work/GH-721",
        environment: entries,
      },
      parentEnvironment: {
        PROVIDER_LITERAL_KEY: literalValue,
        [prefixedName]: prefixedValue,
      },
      credentials: createEnvironmentCredentialPort({
        environment: {
          PROVIDER_LITERAL_KEY: literalValue,
          [prefixedName]: prefixedValue,
        },
        brand: fixtureBrand,
      }),
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.value.PROVIDER_LITERAL_KEY).toBe(literalValue);
    expect(built.value[prefixedName]).toBe(prefixedValue);
  }, 30_000);
});

describe("GH-541 shipped github-read credential entry", () => {
  test("resolves GITHUB_TOKEN through the literal source key, never the raw reference name", () => {
    const tokenValue = "synthetic-gh541-github-token";
    const built = buildHarnessSpawnEnvironment({
      descriptor: {
        kind: "opencode",
        workDirectory: "/lane",
        environment: [
          { kind: "variable", name: "DELIVERY_WORK_PATH" },
          {
            kind: "credential",
            name: "GITHUB_TOKEN",
            reference: {
              referenceName: "github-read",
              sourceKey: { style: "literal", name: "GITHUB_TOKEN" },
            },
          },
        ],
      },
      parentEnvironment: { GITHUB_TOKEN: tokenValue, "github-read": "wrong-source" },
      credentials: createEnvironmentCredentialPort({
        environment: { GITHUB_TOKEN: tokenValue, "github-read": "wrong-source" },
        brand: fixtureBrand,
      }),
      record: { DELIVERY_WORK_PATH: "/lane" },
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.value.GITHUB_TOKEN).toBe(tokenValue);
    expect(Object.hasOwn(built.value, "github-read")).toBe(false);
  }, 30_000);
});
