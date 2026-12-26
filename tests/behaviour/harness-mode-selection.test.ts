/**
 * TC-HARNESS-007 — supported mode selection, managed default, per-mode
 * production args, seat rendering, and unsupported running-server-client
 * refusal (GH-555 AC-03, AC-04, AC-07).
 */
import { describe, expect, test } from "bun:test";
import { createOpencodeSession } from "../../packages/adapters/src/harness/index";
import {
  PRODUCTION_OPENCODE_ARGS,
  PRODUCTION_OPENCODE_ARGS_BY_MODE,
} from "../../packages/cli/src/production";
import {
  DEFAULT_HARNESS_MODE,
  HARNESS_MODE_SURFACES,
  HARNESS_MODES,
} from "../../packages/core/src/contracts/index";
import { buildHarnessSpawnEnvironment } from "../../packages/core/src/domain/harness-spawn-env";
import {
  assembleLiveness,
  classifier,
  createFakeCredentialPort,
  createRecordingRunner,
  HARNESS_COMMAND,
  PARENT_ENVIRONMENT,
  runnerResult,
  SPAWN_ENV_DESCRIPTOR,
  streamStarterFromRunner,
} from "../fixtures/harness/harness-io";
import {
  createPropagationHarness,
  PROPAGATION_BINDING_SEAMS,
  valueAfter,
} from "../fixtures/harness/propagation-harness";

const spawnOnce = (port: ReturnType<typeof createPropagationHarness>["port"]) =>
  port.spawn({
    workItemRef: "GH-335",
    prompt: "synthetic",
    descriptor: { kind: "host", workDirectory: "/synthetic", environment: [] },
  });

describe("TC-HARNESS-007 the supported mode selection", () => {
  test("the resolved mode is managed-background-service and the supported surfaces are mapped", () => {
    expect(DEFAULT_HARNESS_MODE).toBe("managed-background-service");
    expect(HARNESS_MODES).toHaveLength(3);
    expect(HARNESS_MODE_SURFACES["managed-background-service"]).toBe(
      "service start|restart|status|stop",
    );
    expect(HARNESS_MODE_SURFACES["per-invocation-private-server"]).toBe("--standalone");
    expect(HARNESS_MODE_SURFACES["running-server-client"]).toBe("--server / api");
  }, 30_000);

  test("the production args table carries per-mode arrays over supported modes only", () => {
    expect(PRODUCTION_OPENCODE_ARGS).toEqual(
      PRODUCTION_OPENCODE_ARGS_BY_MODE["managed-background-service"],
    );
    expect(Object.keys(PRODUCTION_OPENCODE_ARGS_BY_MODE).sort()).toEqual([
      "managed-background-service",
      "per-invocation-private-server",
    ]);
    for (const mode of [
      "managed-background-service",
      "per-invocation-private-server",
    ] as const) {
      const entry = PRODUCTION_OPENCODE_ARGS_BY_MODE[mode];
      for (const args of [entry.spawn, entry.resume, entry.list]) {
        expect(args.filter((value) => value === "--standalone"), mode).toHaveLength(
          mode === "managed-background-service" ? 0 : 1,
        );
        for (const other of ["service", "api", "serve", "--server"]) {
          expect(args, `${mode}:${other}`).not.toContain(other);
        }
      }
    }
    const perInvocation = PRODUCTION_OPENCODE_ARGS_BY_MODE["per-invocation-private-server"];
    expect(perInvocation.spawn[0]).toBe("--standalone");
    expect(perInvocation.resume[0]).toBe("--standalone");
    expect(perInvocation.list[0]).toBe("--standalone");
  }, 30_000);

  test("a managed spawn sends zero --standalone and touches no other transport", async () => {
    const harness = createPropagationHarness({ versionVerdict: "inside" });
    const result = await spawnOnce(harness.port);
    expect(result.ok).toBe(true);
    expect(harness.invocations).toHaveLength(1);
    const args = harness.invocations[0]?.args ?? [];
    expect(args.filter((value) => value === "--standalone")).toHaveLength(0);
    for (const other of ["service", "api", "serve", "--server"]) {
      expect(args, other).not.toContain(other);
    }
  }, 30_000);

  test("an explicit per-invocation spawn sends --standalone exactly once", async () => {
    const perInvocation = PRODUCTION_OPENCODE_ARGS_BY_MODE["per-invocation-private-server"];
    const harness = createPropagationHarness({
      versionVerdict: "inside",
      mode: "per-invocation-private-server",
      spawnArgs: perInvocation.spawn,
      resumeArgs: perInvocation.resume,
      listArgs: perInvocation.list,
    });
    const result = await spawnOnce(harness.port);
    expect(result.ok).toBe(true);
    expect(harness.invocations).toHaveLength(1);
    const args = harness.invocations[0]?.args ?? [];
    expect(args.filter((value) => value === "--standalone")).toHaveLength(1);
    for (const other of ["service", "api", "serve", "--server"]) {
      expect(args, other).not.toContain(other);
    }
  }, 30_000);

  test("fresh spawn renders one agent, model and title; resume has no title; list uses mode args", async () => {
    const harness = createPropagationHarness({ versionVerdict: "inside" });
    const spawned = await harness.port.spawn({
      workItemRef: "GH-335",
      prompt: "synthetic",
      descriptor: SPAWN_ENV_DESCRIPTOR,
      title: "ticket-GH-335",
      binding: {
        agent: "pm",
        seat: "seat-judgment",
        resolvedModel: "zai/glm-5#judgment",
      },
    });
    expect(spawned.ok).toBe(true);
    if (!spawned.ok) return;
    const spawnArgs = harness.invocations[0]?.args ?? [];
    expect(spawnArgs.filter((value) => value === "--agent")).toHaveLength(1);
    expect(valueAfter(spawnArgs, "--agent")).toBe("pm");
    expect(spawnArgs.filter((value) => value === "--model")).toHaveLength(1);
    expect(spawnArgs.filter((value) => value === "--title")).toHaveLength(1);
    expect(valueAfter(spawnArgs, "--title")).toBe("ticket-GH-335");

    const resumed = await harness.port.resume({
      handle: spawned.value,
      prompt: "synthetic resume",
      descriptor: SPAWN_ENV_DESCRIPTOR,
    });
    expect(resumed.ok).toBe(true);
    const resumeArgs = harness.invocations[1]?.args ?? [];
    expect(resumeArgs).not.toContain("--title");

    const listed = await harness.port.listSessions({
      workItemRef: "GH-335",
      descriptor: SPAWN_ENV_DESCRIPTOR,
    });
    expect(listed.ok).toBe(true);
    const listArgs = harness.invocations[2]?.args ?? [];
    expect(listArgs).toEqual([
      ...PRODUCTION_OPENCODE_ARGS_BY_MODE["managed-background-service"].list,
    ]);
  }, 30_000);

  test("a transport failure is the default mode's classified outcome with no second attempt", async () => {
    const credentials = createFakeCredentialPort();
    const recording = createRecordingRunner(() =>
      runnerResult("", 1, { stderr: "synthetic transport failure" }),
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
      classify: classifier,
      assembleLiveness,
      now: () => "2026-11-18T00:00:00.000Z",
      spawnArgs: PRODUCTION_OPENCODE_ARGS.spawn,
      resumeArgs: PRODUCTION_OPENCODE_ARGS.resume,
      listArgs: PRODUCTION_OPENCODE_ARGS.list,
      bindingSeams: PROPAGATION_BINDING_SEAMS,
      versionVerdict: "inside",
    });
    const result = await port.spawn({
      workItemRef: "GH-335",
      prompt: "synthetic",
      descriptor: SPAWN_ENV_DESCRIPTOR,
    });
    expect(result.ok).toBe(false);
    // One invocation on the default surface; no alternate transport was tried.
    expect(recording.invocations).toHaveLength(1);
    const args = recording.invocations[0]?.args ?? [];
    expect(args.filter((value) => value === "--standalone")).toHaveLength(0);
    for (const other of ["service", "api", "serve", "--server"]) {
      expect(args, other).not.toContain(other);
    }
  }, 30_000);

  test("an adapter with running-server-client and omitted args refuses spawn and listSessions naming all modes", async () => {
    const recording = createRecordingRunner(() => runnerResult("[]"));
    const port = createOpencodeSession({
      command: HARNESS_COMMAND,
      runner: recording.runner,
      starter: streamStarterFromRunner(recording.runner),
      buildEnvironment: (descriptor) =>
        buildHarnessSpawnEnvironment({
          descriptor,
          parentEnvironment: PARENT_ENVIRONMENT,
          credentials: createFakeCredentialPort().port,
        }),
      classify: classifier,
      assembleLiveness,
      now: () => "2026-11-18T00:00:00.000Z",
      bindingSeams: PROPAGATION_BINDING_SEAMS,
      mode: "running-server-client",
      versionVerdict: "inside",
    });
    for (const result of [
      await port.spawn({
        workItemRef: "GH-335",
        prompt: "synthetic",
        descriptor: SPAWN_ENV_DESCRIPTOR,
      }),
      await port.listSessions({
        workItemRef: "GH-335",
        descriptor: SPAWN_ENV_DESCRIPTOR,
      }),
    ]) {
      expect(result.ok).toBe(false);
      if (result.ok) continue;
      expect(result.error.code).toBe("harness.mode.unavailable");
      expect(result.error.summary ?? "").toContain("running-server-client");
      expect(result.error.summary ?? "").toContain("managed-background-service");
      expect(result.error.summary ?? "").toContain("per-invocation-private-server");
    }
    expect(recording.invocations).toHaveLength(0);
  }, 30_000);
});
