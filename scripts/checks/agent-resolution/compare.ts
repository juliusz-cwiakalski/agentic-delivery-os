/**
 * GH-418 F-7, DEC-11, N8 — the pure harness-resolution comparator.
 *
 * The comparison is anchored to the committed declaration golden, never to the
 * file under test: the harness-resolved block is compared with the golden's
 * `expectedRules`, so a removed rule moves one side of the comparison only.
 *
 * Four inputs: the resolved-agents JSON the harness printed, the committed
 * golden, the scratch home path (so the harness's `~` expansion normalizes back
 * to `~`), and the definition bodies copied into the scratch project (the
 * golden carries no body). This module is pure: it imports no filesystem,
 * child-process, spawn or network module and never calls the harness.
 *
 * The verified harness skeleton frames every custom agent's declared rules with
 * a 4-rule default prefix and a 2-rule fixed tail. A synthetic `control` agent
 * declares nothing, so it resolves exactly those 6 rules and becomes the
 * prefix and tail oracle.
 */
export type Rule = {
  readonly action: string;
  readonly resource: string;
  readonly effect: string;
};

export type ResolvedAgent = {
  readonly id: string;
  readonly mode?: string;
  readonly hidden?: boolean;
  readonly steps?: number;
  readonly permissions?: readonly Rule[];
  readonly system?: string;
};

export type GoldenAgent = {
  readonly name: string;
  readonly mode: string;
  readonly declares: boolean;
  readonly expectedRules: readonly Rule[];
  readonly steps?: number;
};

export type Golden = {
  readonly agents: readonly GoldenAgent[];
};

export type CompareInput = {
  readonly resolved: readonly ResolvedAgent[];
  readonly golden: Golden;
  readonly home: string;
  readonly bodies: Readonly<Record<string, string>>;
};

export type ResolutionFinding = {
  readonly agent: string;
  readonly detail: string;
};

export const CONTROL_ID = "control";

/** The harness's built-in agents; they are in the closed set and are not custom. */
export const BUILTIN_IDS = [
  "build",
  "compaction",
  "explore",
  "general",
  "plan",
  "summary",
  "title",
] as const;

/** The rule as it is named in a finding. */
export const ruleKey = (rule: Rule): string => `${rule.action}|${rule.resource}|${rule.effect}`;

const sameRule = (left: Rule, right: Rule): boolean =>
  left.action === right.action && left.resource === right.resource && left.effect === right.effect;

const withHome = (rules: readonly Rule[], home: string): Rule[] =>
  rules.map((rule) => ({
    ...rule,
    resource: rule.resource.split(home).join("~"),
  }));

const describe = (rule: Rule | undefined): string =>
  rule === undefined ? "(none)" : ruleKey(rule);

const firstDifference = (
  actual: readonly Rule[],
  expected: readonly Rule[],
): {
  readonly index: number;
  readonly actual: Rule | undefined;
  readonly expected: Rule | undefined;
} | null => {
  const length = Math.max(actual.length, expected.length);
  for (let index = 0; index < length; index += 1) {
    const left = actual[index];
    const right = expected[index];
    if (left === undefined || right === undefined || !sameRule(left, right)) {
      return { index, actual: left, expected: right };
    }
  }
  return null;
};

/**
 * Compare one resolved roster against the golden and return every finding.
 * Order: roster presence, the closed id set, the control block, then each
 * custom agent's prefix, declared block, tail, mode, hidden, steps and system.
 */
export const compareResolution = (input: CompareInput): ResolutionFinding[] => {
  const findings: ResolutionFinding[] = [];
  const resolvedById = new Map(input.resolved.map((agent) => [agent.id, agent]));
  const goldenIds = new Set(input.golden.agents.map((agent) => agent.name));
  const closed = new Set<string>([...goldenIds, CONTROL_ID, ...BUILTIN_IDS]);

  for (const agent of input.golden.agents) {
    if (!resolvedById.has(agent.name)) {
      findings.push({
        agent: agent.name,
        detail:
          "the golden agent is absent from the resolved roster, so the file was dropped or never loaded",
      });
    }
  }

  for (const agent of input.resolved) {
    if (!closed.has(agent.id)) {
      findings.push({
        agent: agent.id,
        detail:
          "a resolved id outside the closed set (the golden ids, control, and the named built-ins) leaked in from the ambient environment",
      });
    }
  }

  const control = resolvedById.get(CONTROL_ID);
  const controlRules = control === undefined ? [] : [...(control.permissions ?? [])];
  if (control === undefined) {
    findings.push({ agent: CONTROL_ID, detail: "the synthetic control agent did not resolve" });
  } else if (controlRules.length !== 6) {
    findings.push({
      agent: CONTROL_ID,
      detail: `the control block is ${controlRules.length} rules, not the 4-rule prefix plus the 2-rule tail: ${controlRules.map(ruleKey).join(", ")}`,
    });
  }

  const prefix = controlRules.slice(0, 4);
  const tail = controlRules.slice(4);

  for (const goldenAgent of input.golden.agents) {
    const agent = resolvedById.get(goldenAgent.name);
    if (agent === undefined) continue;
    const rules = withHome(agent.permissions ?? [], input.home);
    const expected = withHome(goldenAgent.expectedRules, input.home);

    if (expected.length === 0) {
      if (firstDifference(rules, controlRules) !== null) {
        findings.push({
          agent: agent.id,
          detail: `an agent that declares nothing resolved ${rules.length} rules instead of the control block: ${rules.map(ruleKey).join(", ")}`,
        });
      }
    } else {
      const prefixDelta = firstDifference(rules.slice(0, 4), prefix);
      if (prefixDelta !== null) {
        findings.push({
          agent: agent.id,
          detail: `the prefix is ${describe(prefixDelta.actual)} where the control's ${describe(prefixDelta.expected)} is expected`,
        });
      }
      const declared = rules.slice(4, 4 + expected.length);
      for (let index = 0; index < expected.length; index += 1) {
        const want = expected[index];
        if (want === undefined) break;
        const got = declared[index];
        if (got === undefined) {
          findings.push({
            agent: agent.id,
            detail: `the declared block is missing the rule ${ruleKey(want)} that the golden declares`,
          });
          break;
        }
        if (!sameRule(got, want)) {
          findings.push({
            agent: agent.id,
            detail: `the declared block reads ${ruleKey(got)} where the golden declares ${ruleKey(want)}`,
          });
          break;
        }
      }
      const actualTail = rules.slice(4 + expected.length);
      const at = firstDifference(actualTail, tail);
      if (at !== null) {
        findings.push({
          agent: agent.id,
          detail: `the tail is ${describe(at.actual)} where the control's ${describe(at.expected)} is expected`,
        });
      }
    }

    if (agent.mode !== goldenAgent.mode) {
      findings.push({
        agent: agent.id,
        detail: `the mode is ${String(agent.mode)} where the golden declares ${goldenAgent.mode}`,
      });
    }
    const hidden = agent.hidden ?? false;
    if (hidden !== false) {
      findings.push({
        agent: agent.id,
        detail: `the hidden flag is ${String(hidden)} where the golden declares none`,
      });
    }
    const steps = agent.steps ?? null;
    const goldenSteps = goldenAgent.steps ?? null;
    if (steps !== goldenSteps) {
      findings.push({
        agent: agent.id,
        detail: `the steps value is ${String(steps)} where the golden declares ${String(goldenSteps)}`,
      });
    }
    const body = input.bodies[agent.id];
    if (body === undefined) {
      findings.push({
        agent: agent.id,
        detail:
          "the definition body copied into the scratch project is missing, so the system comparison has no oracle",
      });
    } else if ((agent.system ?? "").trim() !== body.trim()) {
      findings.push({
        agent: agent.id,
        detail:
          "the resolved system prompt differs from the definition body copied into the scratch project",
      });
    }
  }

  return findings;
};

/** The resolved built-in ids present in a roster. */
export const resolvedBuiltins = (resolved: readonly ResolvedAgent[]): string[] =>
  resolved
    .map((agent) => agent.id)
    .filter((id) => (BUILTIN_IDS as readonly string[]).includes(id))
    .sort();
