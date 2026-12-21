/** TC-CLOSE-053..056 — honest capability declarations and gap honesty. */
import { describe, expect, test } from "bun:test";
import { GITHUB_ADAPTER_CONTRACT } from "../../packages/adapters/src/github/capabilities";
import { GITLAB_ADAPTER_CONTRACT } from "../../packages/adapters/src/gitlab/capabilities";
import { JIRA_ADAPTER_CONTRACT } from "../../packages/adapters/src/jira/capabilities";
import { buildCloseoutPlan } from "../../packages/core/src/domain/closeout";
import { makeFacts, makeWorkItem, observed } from "../fixtures/closeout/harness";

describe("TC-CLOSE-054 Jira posture", () => {
  test("Jira supports writes and the done transition and gaps the rest", () => {
    expect([...JIRA_ADAPTER_CONTRACT.capabilities.supportedOperations]).toEqual([
      "read-work-item",
      "write-work-item",
      "transition-work-item",
    ]);
    expect(JIRA_ADAPTER_CONTRACT.capabilities.declaredGaps).toEqual([
      { operation: "write-comment", reason: "adapter-not-implemented" },
      { operation: "read-delivery-request", reason: "provider-unsupported" },
      { operation: "write-delivery-request", reason: "provider-unsupported" },
      { operation: "read-pipeline-run", reason: "provider-unsupported" },
      { operation: "resolve-delivery-thread", reason: "provider-unsupported" },
      { operation: "merge-delivery-request", reason: "provider-unsupported" },
      { operation: "close-milestone", reason: "provider-unsupported" },
      { operation: "archive-tag", reason: "provider-unsupported" },
    ]);
  });
});

describe("TC-CLOSE-054 Jira planner expansion", () => {
  test("the Jira plan schedules the done transition, label sweep, and clear", () => {
    const facts = makeFacts();
    const plan = buildCloseoutPlan({
      ...facts,
      provider: { systemName: "jira", capabilities: JIRA_ADAPTER_CONTRACT.capabilities },
      mergedRequest: { observation: "unavailable" },
      checkout: { state: "delivery-branch", branch: "feat/GH-183/x", head: "x" },
    });
    expect(plan.steps.find((step) => step.stepId === "ticket-to-done")?.outcome).toBe(
      "would-apply",
    );
    expect(plan.steps.find((step) => step.stepId === "lifecycle-label-sweep")?.outcome).toBe(
      "would-apply",
    );
    expect(plan.steps.find((step) => step.stepId === "unassign")?.outcome).toBe("would-apply");
    expect(plan.steps.find((step) => step.stepId === "comment-resolution")?.outcome).toBe(
      "skipped-gap",
    );
  });
});

describe("TC-CLOSE-053/055 GitHub and GitLab postures", () => {
  test("GitHub supports the whole closed operation set and declares no gaps", () => {
    expect([...GITHUB_ADAPTER_CONTRACT.capabilities.supportedOperations]).toEqual([
      "read-work-item",
      "read-delivery-request",
      "read-pipeline-run",
      "write-work-item",
      "transition-work-item",
      "resolve-delivery-thread",
      "merge-delivery-request",
      "write-comment",
      "write-delivery-request",
      "close-milestone",
      "archive-tag",
    ]);
    expect(GITHUB_ADAPTER_CONTRACT.capabilities.declaredGaps).toEqual([]);
  });

  test("GitLab declares the code-host writes supported and the five tracker-role gaps at plan-restriction", () => {
    expect([...GITLAB_ADAPTER_CONTRACT.capabilities.supportedOperations]).toEqual([
      "read-delivery-request",
      "write-delivery-request",
      "read-pipeline-run",
      "resolve-delivery-thread",
      "merge-delivery-request",
      "archive-tag",
    ]);
    const gaps = new Map(
      GITLAB_ADAPTER_CONTRACT.capabilities.declaredGaps.map((gap) => [gap.operation, gap.reason]),
    );
    expect(gaps.size).toBe(5);
    for (const operation of [
      "read-work-item",
      "write-work-item",
      "transition-work-item",
      "write-comment",
      "close-milestone",
    ]) {
      expect(gaps.get(operation as never)).toBe("plan-restriction");
    }
    expect(
      GITLAB_ADAPTER_CONTRACT.capabilities.declaredGaps.some(
        (gap) => gap.reason === "provider-unsupported",
      ),
    ).toBe(false);
  });
});

describe("TC-CLOSE-056 unsupported operations never report success", () => {
  test("a GitLab-style declaration yields skipped-gap, never applied", () => {
    const facts = makeFacts();
    const plan = buildCloseoutPlan({
      ...facts,
      provider: {
        systemName: "gitlab",
        capabilities: GITLAB_ADAPTER_CONTRACT.capabilities,
      },
      observedWorkItem: observed(makeWorkItem()),
    });
    for (const step of plan.steps) {
      expect(["skipped-gap", "satisfied", "skipped-noop", "would-apply", "would-refuse"]).toContain(
        step.outcome,
      );
      expect(step.outcome).not.toBe("applied");
    }
    expect(plan.steps.find((step) => step.stepId === "ticket-to-done")?.outcome).toBe(
      "skipped-gap",
    );
  });
});
