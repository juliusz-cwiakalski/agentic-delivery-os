/**
 * The install family's operator-facing text (GH-346 F-4, F-9..F-13).
 *
 * Every line is derived from the handler data, so the human and machine forms
 * never disagree. Absolute paths are printed one per line, and the residual set
 * is always labelled as what `purge` would additionally delete.
 */
import type {
  BrandIdentity,
  InstallDefinitionsOutcome,
  InstallDefinitionsStatusGroup,
  InstallOutcome,
  InstallStatusPayload,
} from "@delivery-os/core/contracts";

const pathLines = (label: string, paths: readonly string[]): readonly string[] =>
  paths.length === 0 ? [`${label}: none`] : paths.map((path) => `${label}: ${path}`);

/** The short form of a revision: seven characters with a `-dirty` suffix. */
const shortRevision = (commit: string, dirty: boolean): string =>
  `${commit.slice(0, 7)}${dirty ? "-dirty" : ""}`;

/** The declared note for a destination an explicit override placed outside home. */
const outsideHomeNote = (outsideHome: boolean | undefined): string =>
  outsideHome === true ? " (destination outside home)" : "";

/** The one definitions line an outcome prints, beside the artifact's lines (F-8). */
const definitionsOutcomeLine = (definitions: InstallDefinitionsOutcome): readonly string[] => [
  `definitions: ${definitions.disposition} — ${definitions.destination} ` +
    `(${String(definitions.agents)} agents, ${String(definitions.commands)} commands` +
    `${definitions.sourceRevision === undefined ? "" : `, revision ${shortRevision(definitions.sourceRevision.commit, definitions.sourceRevision.dirty)}`})` +
    outsideHomeNote(definitions.outsideHome),
  ...(definitions.offending === undefined || definitions.offending.length === 0
    ? []
    : [`definitions-offending: ${definitions.offending.join(", ")}`]),
  ...(definitions.blocked === undefined || definitions.blocked.length === 0
    ? []
    : [`definitions-blocked: ${definitions.blocked.join(", ")}`]),
];

/** The definitions group of a status report: one condition line, one remedy line. */
const definitionsStatusLines = (definitions: InstallDefinitionsStatusGroup): readonly string[] => [
  `definitions: ${definitions.condition} — ${definitions.destination} ` +
    `(${String(definitions.agents)} agents, ${String(definitions.commands)} commands)` +
    outsideHomeNote(definitions.outsideHome),
  `definitions-revision: recorded ${
    definitions.recordedRevision === null
      ? "none"
      : shortRevision(definitions.recordedRevision.commit, definitions.recordedRevision.dirty)
  } running ${shortRevision(definitions.runningRevision.commit, definitions.runningRevision.dirty)}`,
  ...(definitions.differing === undefined || definitions.differing.length === 0
    ? []
    : [`definitions-differing: ${definitions.differing.join(", ")}`]),
  ...(definitions.blocked === undefined || definitions.blocked.length === 0
    ? []
    : [`definitions-blocked: ${definitions.blocked.join(", ")}`]),
  ...(definitions.remedy === undefined ? [] : [`definitions-remedy: ${definitions.remedy}`]),
];

/** Render the `install status` report in its declared deterministic order. */
export const renderInstallStatus = (payload: Record<string, unknown>): string => {
  const report = payload as unknown as InstallStatusPayload;
  const running = report.running;
  const lines = [
    `running: ${running.version} (build ${running.commit}) from ${running.artifactPath}`,
    `builtAt: ${running.builtAt}`,
    `dirty: ${String(running.dirty)}`,
    `channel: ${running.channel}`,
    `installed: ${
      report.installed !== null
        ? `${report.installed.version} (build ${report.installed.commit})`
        : report.recordState === "unreadable"
          ? "unreadable"
          : "absent"
    }`,
    `record: ${report.recordState} (${report.recordPath})`,
    `rollback: ${report.rollback.state} (${report.rollback.path})`,
    `target-stability: ${report.targetStability}`,
    `path-block: ${
      report.pathBlock === null ? "none" : `${report.pathBlock.file} (${report.pathBlock.marker})`
    }`,
    ...(report.definitions === undefined ? [] : definitionsStatusLines(report.definitions)),
    ...(report.service === undefined
      ? []
      : [
          `service: ${report.service.state}${
            report.service.next === undefined ? "" : ` — next ${report.service.next}`
          }${report.service.pid === undefined ? "" : ` (pid ${String(report.service.pid)})`}`,
        ]),
    ...(report.shard === undefined
      ? []
      : [
          `shard: ${report.shard.state}${
            report.shard.next === undefined ? "" : ` — next ${report.shard.next}`
          }`,
        ]),
  ];
  if (report.stateFormat !== undefined) {
    lines.push(`state-format: accepted ${report.stateFormat.accepted}`);
    for (const root of report.stateFormat.roots) {
      lines.push(
        `state-root: ${root.root} observed=${root.observed ?? "none"} outcome=${root.outcome} (${root.reason})`,
      );
    }
    lines.push(
      `state-format-judged: ${String(report.stateFormat.judged)}${report.stateFormat.truncated ? " (truncated)" : ""}`,
    );
  }
  return `${lines.join("\n")}\n`;
};

/** The daemon disposition line, with the exact supervised and unsupervised phrases. */
const daemonOutcomeLine = (outcome: InstallOutcome): string => {
  if (outcome.daemon === "drained-and-started-again") {
    const instance = outcome.daemonInstance;
    return instance === undefined
      ? "daemon: drained and started again"
      : `daemon: drained and started again with instance ${instance.instanceId} (pid ${String(instance.pid)})`;
  }
  if (outcome.daemon === "stopped-not-supervised") {
    return `daemon: stopped, not managed by a supervisor; start it with ${outcome.daemonStartCommand ?? "jaiship daemon start"}`;
  }
  return `daemon: ${outcome.daemon}`;
};

/** Render one completed lifecycle outcome. */
export const renderInstallOutcome = (outcome: InstallOutcome): string => {
  const lines = [
    `result=${outcome.outcome}`,
    `running: ${outcome.running.version} (build ${outcome.running.commit}) from ${outcome.running.artifactPath}`,
    `destination: ${outcome.destination}`,
    ...(outcome.disposition === undefined ? [] : [`disposition: ${outcome.disposition}`]),
    ...(outcome.launcherTarget === undefined
      ? []
      : [`launcher-target: ${outcome.launcherTarget} (discarded, never promoted)`]),
    ...(outcome.previous === undefined
      ? []
      : [`previous: ${outcome.previous.version} (build ${outcome.previous.commit})`]),
    `slot: ${outcome.slot.state} (${outcome.slot.path})`,
    `record: ${outcome.recordState} (${outcome.recordPath})`,
    ...(outcome.reconciliation === undefined
      ? []
      : [
          `reconciled: ${outcome.reconciliation.from} -> current (previous ${
            outcome.reconciliation.previous === "unknown"
              ? "unknown"
              : `${outcome.reconciliation.previous.commit}`
          })`,
        ]),
    daemonOutcomeLine(outcome),
    ...(outcome.definitions === undefined ? [] : definitionsOutcomeLine(outcome.definitions)),
    ...outcome.advisories,
    ...(outcome.pathBlock === undefined
      ? []
      : [`path-block: ${outcome.pathBlock.file} (${outcome.pathBlock.marker})`]),
    ...pathLines("removed", outcome.removed ?? []),
    ...(outcome.residual === undefined
      ? []
      : pathLines("purge would additionally delete", outcome.residual)),
  ];
  return `${lines.join("\n")}\n`;
};

/** Render one dry-run plan; nothing here has happened. */
export const renderInstallPlan = (outcome: InstallOutcome): string => {
  const lines = [
    "result=plan (nothing was written)",
    `destination: ${outcome.destination}`,
    `slot: ${outcome.slot.state} (${outcome.slot.path})`,
    `record: ${outcome.recordState} (${outcome.recordPath})`,
    ...(outcome.plan ?? []),
    ...(outcome.removed === undefined
      ? []
      : ["", "would remove:", ...pathLines("path", outcome.removed)]),
    ...(outcome.residual === undefined
      ? []
      : [
          "",
          "residual set (what purge would additionally delete):",
          ...pathLines("path", outcome.residual),
        ]),
  ];
  return `${lines.join("\n")}\n`;
};

/** Render a refusal's operator sentence; the standard diagnostic still prints. */
export const renderInstallFailure = (error: unknown, brand: BrandIdentity): string | undefined => {
  if (typeof error !== "object" || error === null) return undefined;
  const record = error as { readonly code?: unknown; readonly summary?: unknown };
  if (typeof record.code !== "string" || !record.code.startsWith("install.")) return undefined;
  const summary = typeof record.summary === "string" ? record.summary : record.code;
  return `${brand.binaryName}: ${record.code}\n${summary}\n`;
};
