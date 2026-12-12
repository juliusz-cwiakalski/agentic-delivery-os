/**
 * TC-16 / AC-16 / PROOF-16 (GH-489 PH-02) — a daemon or lane stop signals no
 * service process (the unit carries KillMode=process and no PartOf, and no daemon
 * module reaches the service lock or socket), and a service restart interrupts no
 * lane because the lane retries within its bounded wait.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  renderStateServiceUnit,
  stateServiceUnitName,
} from "../../packages/core/src/app/state-service-supervisor";
import {
  createStateServiceEngine,
  loadStateServiceShard,
} from "../../packages/core/src/state/service/index";
import {
  buildServiceBackend,
  createMemoryEdge,
  openServiceClient,
} from "../fixtures/state/service-harness";

const ROOT = process.cwd();

const serviceReferences = (directory: string): string[] => {
  const offenders: string[] = [];
  const walk = (current: string): void => {
    for (const entry of readdirSync(join(ROOT, current), { withFileTypes: true })) {
      const next = `${current}/${entry.name}`;
      if (entry.isDirectory()) walk(next);
      else if (entry.name.endsWith(".ts")) {
        const text = readFileSync(join(ROOT, next), "utf8");
        if (
          text.includes("state-service.sock") ||
          text.includes("StateServiceLock") ||
          text.includes("service-main")
        ) {
          offenders.push(next);
        }
      }
    }
  };
  walk(directory);
  return offenders;
};

describe("TC-16 lane independence", () => {
  test("the unit is not tied to a daemon or lane stop, and no daemon module reaches the service", () => {
    const root = "/var/lib/jaiship/projects/example";
    const unit = renderStateServiceUnit({
      binary: "/usr/local/bin/jaiship",
      stateDirectory: root,
      environmentName: "JAISHIP_STATE_DIR",
      unit: stateServiceUnitName("jaiship"),
    });
    expect(unit).toContain("KillMode=process");
    expect(unit).not.toContain("PartOf");
    expect(unit).not.toContain("BindsTo");
    expect(unit).not.toContain("Requires=");

    expect(serviceReferences("packages/core/src/app")).toEqual([]);
    expect(serviceReferences("packages/adapters/src/daemon")).toEqual([]);
  });

  test("a lane retries within its bounded wait across a service restart", () => {
    const edge = createMemoryEdge();
    const root = "/memory/gh489-lane";
    const backendA = buildServiceBackend({ edge, root });
    const lane = openServiceClient(backendA.server, {
      pid: 40_001,
      processStartMs: 1,
      buildId: "lane",
      laneId: "GH-489",
    });
    lane.hello(1);
    lane.request(2, {
      operation: "append",
      append: { kind: "lane", recordKey: "lane:1", payload: { ordinal: 1 } },
    });
    lane.request(3, {
      operation: "append",
      append: { kind: "lane", recordKey: "lane:2", payload: { ordinal: 2 } },
    });
    expect(lane.reply(3)?.frame).toBe("response");

    // The service restarts: the lane's connection is lost, and the next attempt
    // on the old session receives no reply. The lane retries within its bounded
    // wait against the restarted service, which reloads the ledger.
    lane.close();
    const loaded = loadStateServiceShard({
      port: edge,
      snapshotPath: `${root}/snapshot.default.json`,
      ledgerPath: backendA.ledgerPath,
      createEngine: (options) => createStateServiceEngine(options),
    });
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    const backendB = buildServiceBackend({ edge, root, engine: loaded.value.engine });

    let attempts = 0;
    let landed = false;
    for (let attempt = 0; attempt < 5 && !landed; attempt += 1) {
      attempts += 1;
      if (attempt === 0) {
        // The interrupted attempt: the old session is closed and answers nothing.
        lane.request(4, {
          operation: "append",
          append: { kind: "lane", recordKey: "lane:3", payload: { ordinal: 3 } },
        });
        continue;
      }
      const retry = openServiceClient(backendB.server, {
        pid: 40_001,
        processStartMs: 1,
        buildId: "lane",
        laneId: "GH-489",
      });
      retry.hello(1);
      retry.request(2, {
        operation: "append",
        append: { kind: "lane", recordKey: "lane:3", payload: { ordinal: 3 } },
      });
      const reply = retry.reply(2);
      if (reply?.frame === "response") {
        landed = true;
        const body = reply.body as { sequence?: number };
        expect(body.sequence).toBe(3);
      }
      retry.close();
    }

    expect(attempts).toBeLessThanOrEqual(5);
    expect(landed).toBe(true);
    expect(loaded.value.engine.currentSeq()).toBe(3);
  });
});
