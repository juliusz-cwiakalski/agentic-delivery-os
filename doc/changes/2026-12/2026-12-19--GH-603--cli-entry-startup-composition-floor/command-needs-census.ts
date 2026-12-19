#!/usr/bin/env bun
/**
 * GH-603 command-needs census (discovery evidence, change-folder only).
 *
 * Enumerates the 43 prompt-required command families from the single registry
 * (`packages/cli/src/help/prompt-required-commands.ts`, `PROMPT_REQUIRED_COMMANDS`),
 * classifies the composition-root needs of each command, and prints one census
 * row per command. It exits non-zero naming:
 *   - any registry command that has no classification (unclassified command), and
 *   - any classification key no longer present in the registry (stale key).
 *
 * The two `--simulate-*` flags exist only to demonstrate the refusal paths
 * without editing the registry or the classification map.
 *
 * Run: bun run doc/changes/2026-12/2026-12-19--GH-603--cli-entry-startup-composition-floor/command-needs-census.ts
 */

import { PROMPT_REQUIRED_COMMANDS } from "../../../../packages/cli/src/help/prompt-required-commands.ts";

/** The composition-root need categories (the contract's ten plus the compiled taxonomy). */
export const CATEGORIES = [
  "state-store",
  "configuration",
  "credentials",
  "transport-network",
  "repository-git",
  "filesystem-paths",
  "clock-ids",
  "process-supervisor",
  "harness-session",
  "tracker",
  "core-taxonomy",
] as const;

export type Category = (typeof CATEGORIES)[number];

export type CommandNeedClassification = {
  readonly needs: readonly Category[];
  /** Where in the production composition root / command runtime the needs are wired. */
  readonly evidence: string;
};

const S = "state-store" as const;
const C = "configuration" as const;
const K = "credentials" as const;
const T = "transport-network" as const;
const G = "repository-git" as const;
const F = "filesystem-paths" as const;
const I = "clock-ids" as const;
const P = "process-supervisor" as const;
const H = "harness-session" as const;
const R = "tracker" as const;
const X = "core-taxonomy" as const;

/**
 * Classification of every registry command's composition-root needs.
 *
 * Derived by reading `packages/cli/src/production.ts` (createProductionComposer)
 * and the runtime ports each command family's definition receives; the evidence
 * column cites the wiring site. Need semantics:
 *   state-store       — the invoking state store store / host-local ledger store
 *   configuration     — project/environment configuration acquisition or resolution
 *   credentials       — credential port/resolver/secret registry used for reads or redaction
 *   transport-network — GitHub/provider/daemon/service transport, git push/fetch network
 *   repository-git    — git seam, checkout identity/remotes, committed-blob/diff reads
 *   filesystem-paths  — change folder, state directory, local context, host index paths
 *   clock-ids         — clock (nowMs/nowIso), run/fence/message ids
 *   process-supervisor— child-process policy runner, harness spawn, daemon/OS process/unit control
 *   harness-session   — harness session port/spawn/transcript/profile seams
 *   tracker           — tracker/GitHub work-item, delivery-request, CI-run reads
 *   core-taxonomy     — compiled event taxonomy declaration (no runtime seam)
 */
export const CLASSIFICATIONS: Readonly<Record<string, CommandNeedClassification>> = {
  status: {
    needs: [S, C, K, T, G, F, I, R],
    evidence: "production.ts:4379 statusComposition(store,credentials,transport,repo io,localContext,clock,github); edge.ts:6906 resolveProviderConfig",
  },
  brief: {
    needs: [S, C, K, T, G, F, I, R],
    evidence: "edge.ts:6912 brief over statusComposition; production.ts:11587 changeBriefRuntime(contract/state/telemetry files)",
  },
  queue: {
    needs: [S, C, K, T, G, F, I, R],
    evidence: "production.ts:5338 queueComposition(store,settings config,readOverlap git/config,readyRuntime status,client tracker)",
  },
  lanes: {
    needs: [S, C, K, T, G, F, I, R],
    evidence: "production.ts:5338 queueComposition shared by queue and lanes; edge.ts:6935 createLanesCommandRuntime",
  },
  blockers: {
    needs: [S, C, G, F, I],
    evidence: "production.ts:13519 blockers(store,clock,fence,changeArm); edge.ts:5226 blockers runtime + changeArm commit/grammar",
  },
  commit: {
    needs: [S, F, G, I],
    evidence: "production.ts:4561 commitOptions(store,changesDirectory,fs,git seam,clock; readPhaseMessageFacts/acceptance guard)",
  },
  lint: {
    needs: [S, C, K, T, G, F, R],
    evidence: "production.ts:4641 lintRuntime(store registry,contract/plan files,git merge-base/allowlist,client milestone,spawn-free literal walk)",
  },
  plan: {
    needs: [F],
    evidence: "production.ts:4396 plan runtime{changesDirectory,fs:notesFs}; edge.ts:6872 createPlanCommandDefinition",
  },
  verify: {
    needs: [S, C, K, T, G, F, I, P, R],
    evidence: "production.ts:4549 verifyRuntime+gateRun ports(spawn policy runner,git),5500 gates(store,config map,github client,repo io)",
  },
  merge: {
    needs: [S, C, K, T, G, F, I, R],
    evidence: "production.ts:6068 mergeRuntime(store,mergeGit,github client,config resolver,clock,fs workflow)",
  },
  closeout: {
    needs: [S, K, T, G, F, I, R],
    evidence: "production.ts:6150 createCloseoutComposition(store,github provider,gitBranches,changeFolder/events fs,clock)",
  },
  spend: {
    needs: [S, F],
    evidence: "production.ts:13350 spend(store,localContext fs,change contract/events fs,outbox store)",
  },
  retro: {
    needs: [S, F, I],
    evidence: "production.ts:13402 retro(store,stateDirectory,changesDirectory,fs,clock,id factories)",
  },
  dispatch: {
    needs: [S, C, K, T, G, F, I, P, H, R],
    evidence: "production.ts:8419 DispatchCommandRuntime(store,config,github client/git,harness spawn,session,daemon,clock,fs)",
  },
  coordinator: {
    needs: [S, C, F, I, P, H],
    evidence: "production.ts:8559 coordinator(store,settings config,processPort,harnessFor session,state log path,clock)",
  },
  daemon: {
    needs: [S, C, F, I, P, T],
    evidence: "production.ts:4035 daemonRuntime(store,config lock/settings,unix transport,stateServiceRuntime,supervisor/process)",
  },
  projects: {
    needs: [S, C, G, F, I],
    evidence: "production.ts:9985 projects(group config file,host index/state roots,git identity,per-member store,daemon probe)",
  },
  repos: {
    needs: [S, C, G, F, I],
    evidence: "production.ts:9545 repos(project rows,host index,git remote identity,member store handover gate,clock)",
  },
  events: {
    needs: [X],
    evidence: "production.ts:13592 events:{} runtime is the compiled taxonomy declaration; commands/events.ts imports core contracts only",
  },
  board: {
    needs: [S, K, T, G, F, I, R],
    evidence: "production.ts:13520 board(store,repository io,github credentials/transport,host index/state root,owner hold,clock)",
  },
  ceremony: {
    needs: [S, C, G, F, I],
    evidence: "production.ts:13418 ceremony(store,stateDirectory/changesDirectory fs,clock/ids,gitRoot,project groups config,decision fs)",
  },
  steer: {
    needs: [S, G, F, I],
    evidence: "production.ts:13426 steer(store,clock/ids,local context fs,repository facts origin,blocker ledger/phase fold store)",
  },
  metrics: {
    needs: [S, C, F, I],
    evidence: "production.ts:13388 metrics(store,localContext fs,projectRoot/config dir,fs list,clock; edge.ts:7871 config node read)",
  },
  supervise: {
    needs: [S, C, G, I],
    evidence: "production.ts:13555 supervise(store supervision ports,restart bound config,clock; repository key from checkout facts)",
  },
  products: {
    needs: [S, C, G, F, I],
    evidence: "production.ts:9958 products = project groups read over config,host index,git identity,per-member stores",
  },
  clones: {
    needs: [S, C, G, F, I],
    evidence: "production.ts:9904 clones = readRepos over host index,git identity,member stores,clock",
  },
  install: {
    needs: [S, G, F, I, P, T],
    evidence: "production.ts:13610 installRuntime(state roots/fs paths,git readCheckout/runner,daemon port,state service socket,clock)",
  },
  loop: {
    needs: [S, C, F, I, P, H],
    evidence: "production.ts:8795 loop(store ledger,settings config,state log path,processPort,harnessFor session,clock/ids)",
  },
  provider: {
    needs: [S, C, K, T, G, F, I],
    evidence: "production.ts:1068/13010 provider composition(config,credential port,quota transport,stateStore,clock,localContext fs,migrate git root)",
  },
  push: {
    needs: [S, G, F, I, T],
    evidence: "production.ts:10145 pushRuntime(store lane records,pm-notes fs,git branches/checkout,git push seam,repository remote,clock)",
  },
  state: {
    needs: [S, C, K, T, G, F, I, R],
    evidence: "production.ts:13000 state runtime(store,split/restore/service transport,contract/commit git,lock fs,milestone tracker,clock)",
  },
  decisions: {
    needs: [S, C, G, F, I],
    evidence: "production.ts:13408 decisions{change:changeArm}(open-items fs,commit git/store,grammar config,clock)",
  },
  contract: {
    needs: [S, C, K, T, G, F, I, R],
    evidence: "production.ts:11001 contractRuntime(contract store fs,commit git/store,allowlist config,milestone tracker,clock)",
  },
  preflight: {
    needs: [C, K, T, G, F, I, P, R],
    evidence: "production.ts:5105 preflightRuntime(capsule/contract fs,merge-base git,policy runner spawn,milestone tracker,clock)",
  },
  sync: {
    needs: [S, G, F, I, T],
    evidence: "production.ts:10181 syncRuntime(store lane/sync records,fetch/merge git seams,worktree path,clock)",
  },
  context: {
    needs: [S, K, T, G, F, I, R],
    evidence: "production.ts:12346 contextRuntime(contract/state fs,store fold,watchlist git diff,client ticket read,telemetry fs,clock)",
  },
  step: {
    needs: [S, C, G, F, I],
    evidence: "production.ts:12475 stepRuntime(events/contract fs,commit git/store,lock fs,compaction config/telemetry,clock)",
  },
  workflow: {
    needs: [S, C, K, T, G, F, I, R],
    evidence: "production.ts:12543 workflowRuntime(guardFacts client tracker/git/files,stores,commit port,compaction config,clock)",
  },
  review: {
    needs: [S, C, G, F, I],
    evidence: "production.ts:12581 reviewRuntime(contract/events fs,git surface map/allowlist,commit port,stateApply,compaction config,clock)",
  },
  obligation: {
    needs: [S, C, G, F, I, P, H],
    evidence: "production.ts:12663 obligationRuntime(contract/fault fs,allowlist git,policy runner spawn,harness runner,mutation tree/vault store,clock)",
  },
  message: {
    needs: [S, C, G, F],
    evidence: "production.ts:13963 messageRuntime(readContextFile fs,readTemplates config/git,readDeliveryFacts fs,commit telemetry store/git read)",
  },
  evidence: {
    needs: [S, G, F, I],
    evidence: "production.ts:12877 evidenceRuntime(contract/events/body fs,git head/tree/branch,host evidence vault,clock)",
  },
  doctor: {
    needs: [S, C, K, T, G, F, I, R],
    evidence: "production.ts:13450 doctor(store,credentials,transport,repository io/git status,clock,github client reads,state service,config)",
  },
};

type ValidationFailure = { readonly kind: "unclassified" | "stale" | "invalid-category"; readonly name: string; readonly detail?: string };

const validate = (
  registry: readonly string[],
  classifications: Readonly<Record<string, CommandNeedClassification>>,
): readonly ValidationFailure[] => {
  const failures: ValidationFailure[] = [];
  const registrySet = new Set(registry);
  for (const command of registry) {
    const entry = classifications[command];
    if (entry === undefined) {
      failures.push({ kind: "unclassified", name: command });
      continue;
    }
    for (const need of entry.needs) {
      if (!(CATEGORIES as readonly string[]).includes(need)) {
        failures.push({
          kind: "invalid-category",
          name: command,
          detail: `unknown category "${String(need)}"`,
        });
      }
    }
  }
  for (const key of Object.keys(classifications)) {
    if (!registrySet.has(key)) failures.push({ kind: "stale", name: key });
  }
  return failures;
};

const parseArgs = (
  argv: readonly string[],
): {
  readonly simulateUnclassified?: string;
  readonly simulateStaleKey?: string;
} => {
  let simulateUnclassified: string | undefined;
  let simulateStaleKey: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "--simulate-unclassified") {
      simulateUnclassified = argv[index + 1];
      index += 1;
    } else if (token === "--simulate-stale") {
      simulateStaleKey = argv[index + 1];
      index += 1;
    }
  }
  return {
    ...(simulateUnclassified === undefined ? {} : { simulateUnclassified }),
    ...(simulateStaleKey === undefined ? {} : { simulateStaleKey }),
  };
};

const main = (): number => {
  const args = parseArgs(process.argv.slice(2));
  const registry: readonly string[] = [
    ...PROMPT_REQUIRED_COMMANDS,
    ...(args.simulateUnclassified === undefined ? [] : [args.simulateUnclassified]),
  ];
  const classifications: Record<string, CommandNeedClassification> = {
    ...CLASSIFICATIONS,
    ...(args.simulateStaleKey === undefined
      ? {}
      : {
          [args.simulateStaleKey]: {
            needs: [],
            evidence: "simulated stale classification key",
          },
        }),
  };
  const failures = validate(registry, classifications);
  if (failures.length > 0) {
    for (const failure of failures) {
      if (failure.kind === "unclassified") {
        process.stderr.write(`GH-603 census ERROR: unclassified registry command "${failure.name}"\n`);
      } else if (failure.kind === "stale") {
        process.stderr.write(
          `GH-603 census ERROR: stale classification key "${failure.name}" is not in PROMPT_REQUIRED_COMMANDS\n`,
        );
      } else {
        process.stderr.write(
          `GH-603 census ERROR: command "${failure.name}" has an invalid need category: ${failure.detail ?? ""}\n`,
        );
      }
    }
    process.stderr.write(
      `GH-603 census REFUSED: ${failures.length} validation failure(s); registry=${registry.length} classified=${Object.keys(classifications).length}\n`,
    );
    return 1;
  }
  process.stdout.write(
    `GH-603 command-needs census — ${registry.length} prompt-required commands, ${CATEGORIES.length} categories\n`,
  );
  for (const command of registry) {
    const entry = classifications[command];
    if (entry === undefined) continue; // unreachable after validation
    process.stdout.write(
      `ROW\t${command}\tneeds=${entry.needs.length === 0 ? "none" : entry.needs.join(",")}\tevidence=${entry.evidence}\n`,
    );
  }
  process.stdout.write(
    `GH-603 census OK: classified ${registry.length}/${registry.length} registry commands; 0 unclassified; 0 stale classification keys\n`,
  );
  return 0;
};

if (import.meta.main) {
  process.exitCode = main();
}
