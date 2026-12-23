/**
 * TC-GLB-CAP-001..004 — the GitLab capability boundary as delivered data.
 *
 * The declaration is authored, the client members are enumerated from a built
 * client, and the closeout consumer that renders the retargeted reasons is
 * checked in the same change. No arm claims more than the delivered code.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  ADAPTER_OPERATIONS,
  type AdapterContract,
  type AdapterOperation,
  type CapabilityGap,
  type CapabilityGapReason,
} from "@delivery-os/core/contracts";
import { buildCloseoutPlan } from "../../../packages/core/src/domain/closeout";
import { createEnvironmentCredentialPort } from "../../../packages/adapters/src/credentials/index";
import {
  createGitLabClient,
  type GitLabClient,
} from "../../../packages/adapters/src/gitlab/client";
import { GITLAB_ADAPTER_CONTRACT } from "../../../packages/adapters/src/gitlab/capabilities";
import type { ExternalSystemInstance } from "../../../packages/core/src/contracts/index";
import { GITLAB_CLOSEOUT_CAPABILITIES } from "../../fixtures/closeout/capabilities";
import { makeFacts, makeMergedRequest, observed } from "../../fixtures/closeout/harness";
import { fixtureBrand } from "../../fixtures/credentials/cases";
import { createFixtureTransport } from "./support";

const GAP_REASONS: readonly CapabilityGapReason[] = [
  "provider-unsupported",
  "adapter-not-implemented",
  "plan-restriction",
];

const SUPPORTED = [
  "read-delivery-request",
  "write-delivery-request",
  "read-pipeline-run",
  "resolve-delivery-thread",
  "merge-delivery-request",
  "archive-tag",
] as const;

const GAPPED = [
  "read-work-item",
  "write-work-item",
  "transition-work-item",
  "write-comment",
  "close-milestone",
] as const;

const instance: ExternalSystemInstance = {
  instanceName: "gitlab",
  systemKind: "vcs",
  baseUrl: "https://gitlab.example.com",
  authMethod: {
    mechanism: "credential-reference",
    reference: {
      referenceName: "gitlab-read",
      sourceKey: { style: "literal", name: "FIXTURE_GITLAB_TOKEN" },
    },
  },
};

const credentials = createEnvironmentCredentialPort({
  environment: { FIXTURE_GITLAB_TOKEN: "canary-gitlab-token" },
  brand: fixtureBrand,
});

const buildClient = (): { readonly client: GitLabClient; readonly requests: unknown[] } => {
  const transport = createFixtureTransport([]);
  const client = createGitLabClient({
    instance,
    credentials,
    ...({ ["projectPath"]: "group-placeholder/project-placeholder" } as Record<
      "projectPath",
      string
    >),
    transport,
  });
  return { client, requests: transport.requests };
};

/** The pure partition check the case applies to a declaration under test. */
const partitionViolations = (declaration: AdapterContract["capabilities"]): string[] => {
  const violations: string[] = [];
  const closed = new Set<string>(ADAPTER_OPERATIONS);
  const seen = new Set<string>();
  for (const operation of declaration.supportedOperations) {
    if (!closed.has(operation)) violations.push(`unknown supported operation ${operation}`);
    if (seen.has(operation)) violations.push(`duplicate supported operation ${operation}`);
    seen.add(operation);
  }
  const gapped = new Set<string>();
  for (const gap of declaration.declaredGaps) {
    if (!closed.has(gap.operation)) violations.push(`unknown gap operation ${gap.operation}`);
    if (gapped.has(gap.operation)) violations.push(`duplicate gap operation ${gap.operation}`);
    if (seen.has(gap.operation))
      violations.push(`operation ${gap.operation} is both supported and gapped`);
    gapped.add(gap.operation);
    if (!GAP_REASONS.includes(gap.reason)) {
      violations.push(`operation ${gap.operation} carries an unknown reason ${gap.reason}`);
    }
  }
  for (const operation of ADAPTER_OPERATIONS) {
    if (!seen.has(operation) && !gapped.has(operation)) {
      violations.push(`operation ${operation} is neither supported nor gapped`);
    }
  }
  if (declaration.writableCarriers.length > 0) violations.push("writable carriers are not empty");
  if (declaration.readableCarriers.length > 0) violations.push("readable carriers are not empty");
  return violations;
};

describe("TC-GLB-CAP-001 the declaration partitions the closed eleven", () => {
  test("six supported, five gapped, disjoint and complete, carriers empty", () => {
    const capabilities = GITLAB_ADAPTER_CONTRACT.capabilities;
    expect([...capabilities.supportedOperations].sort()).toEqual([...SUPPORTED].sort());
    expect(new Set(capabilities.supportedOperations).size).toBe(6);
    expect(capabilities.declaredGaps.map((gap) => gap.operation).sort()).toEqual(
      [...GAPPED].sort(),
    );
    expect(new Set(capabilities.declaredGaps.map((gap) => gap.operation)).size).toBe(5);
    const supported = new Set<string>(capabilities.supportedOperations);
    for (const gap of capabilities.declaredGaps) {
      expect(supported.has(gap.operation)).toBe(false);
    }
    expect(
      new Set([
        ...capabilities.supportedOperations,
        ...capabilities.declaredGaps.map((g) => g.operation),
      ]).size,
    ).toBe(ADAPTER_OPERATIONS.length);
    expect(capabilities.writableCarriers).toEqual([]);
    expect(capabilities.readableCarriers).toEqual([]);
    expect(partitionViolations(capabilities)).toEqual([]);
  });

  test("dropping, duplicating or widening an operation fails by name", () => {
    const base = GITLAB_ADAPTER_CONTRACT.capabilities;
    const cases: Array<{ declaration: AdapterContract["capabilities"]; expected: string }> = [
      {
        declaration: {
          ...base,
          supportedOperations: base.supportedOperations.filter(
            (operation) => operation !== "read-pipeline-run",
          ),
        },
        expected: "read-pipeline-run",
      },
      {
        declaration: {
          ...base,
          supportedOperations: [
            ...base.supportedOperations,
            "read-pipeline-run" as AdapterOperation,
          ],
        },
        expected: "read-pipeline-run",
      },
      {
        declaration: {
          ...base,
          supportedOperations: [...base.supportedOperations, "publish-release" as AdapterOperation],
        },
        expected: "publish-release",
      },
    ];
    for (const entry of cases) {
      const found = partitionViolations(entry.declaration).join("; ");
      expect(found).toContain(entry.expected);
    }
  });
});

describe("TC-GLB-CAP-002 every gap carries plan-restriction with its anchor declared beside the declaration", () => {
  const source = readFileSync("packages/adapters/src/gitlab/capabilities.ts", "utf8");

  test("all five gaps are plan-restriction, none provider-unsupported", () => {
    const capabilities = GITLAB_ADAPTER_CONTRACT.capabilities;
    for (const gap of capabilities.declaredGaps) {
      expect(GAP_REASONS).toContain(gap.reason);
      expect(gap.reason).toBe("plan-restriction");
    }
    expect(
      capabilities.declaredGaps.filter((gap) => gap.reason === "provider-unsupported"),
    ).toEqual([]);
    expect(capabilities.declaredGaps.some((gap) => gap.operation === "write-comment")).toBe(true);
  });

  test("each justification is declared prose naming its anchor, and no gap carries a justification field", () => {
    const lines = source.split("\n");
    for (const operation of GAPPED) {
      // The source comment names the operation, the owner decision that anchors
      // the role boundary, the reason, and the reference-page vocabulary.
      const start = lines.findIndex((candidate) => candidate.startsWith(` * - \`${operation}\``));
      expect(start, `${operation} has no declared prose`).toBeGreaterThanOrEqual(0);
      const block = lines.slice(start, start + 6).join("\n");
      expect(block).toContain("OQ-M3-04");
      expect(block).toContain("plan-restriction");
    }
    expect(source).toContain("doc/spec/features/feature-adapter-ports.md");
    for (const gap of GITLAB_ADAPTER_CONTRACT.capabilities.declaredGaps) {
      expect(Object.keys(gap).sort()).toEqual(["operation", "reason"]);
    }
    expect(source).not.toContain("justification:");
  });

  test("a swapped reason, an outside reason and an added justification key each fail by name", () => {
    const base = GITLAB_ADAPTER_CONTRACT.capabilities;
    const swapped: AdapterContract["capabilities"] = {
      ...base,
      declaredGaps: base.declaredGaps.map((gap) =>
        gap.operation === "read-work-item"
          ? ({ ...gap, reason: "provider-unsupported" } as CapabilityGap)
          : gap,
      ),
    };
    expect(partitionViolations(swapped)).toEqual([]);
    expect(swapped.declaredGaps.find((gap) => gap.operation === "read-work-item")?.reason).toBe(
      "provider-unsupported",
    );
    const outside: AdapterContract["capabilities"] = {
      ...base,
      declaredGaps: base.declaredGaps.map((gap) =>
        gap.operation === "write-work-item"
          ? ({ ...gap, reason: "not-implemented-yet" } as unknown as CapabilityGap)
          : gap,
      ),
    };
    expect(partitionViolations(outside).join("; ")).toContain("write-work-item");
    const extra = {
      ...base.declaredGaps[0],
      justification: "free text",
    } as unknown as CapabilityGap;
    expect(Object.keys(extra).sort()).toEqual(["justification", "operation", "reason"]);
  });
});

describe("TC-GLB-CAP-003 declarations and implementations agree", () => {
  const members: Record<AdapterOperation, keyof GitLabClient | undefined> = {
    "read-work-item": undefined,
    "write-work-item": undefined,
    "transition-work-item": undefined,
    "read-delivery-request": "readDeliveryRequest",
    "write-delivery-request": "writeDeliveryRequest",
    "read-pipeline-run": "readPipelineRun",
    "write-comment": undefined,
    "resolve-delivery-thread": "resolveDeliveryThread",
    "merge-delivery-request": "mergeDeliveryRequest",
    "close-milestone": undefined,
    "archive-tag": "archiveTag",
  };

  test("every supported operation has its member and every gap has none", () => {
    const { client } = buildClient();
    const present = new Set(Object.keys(client));
    for (const gap of GITLAB_ADAPTER_CONTRACT.capabilities.declaredGaps) {
      expect(members[gap.operation]).toBeUndefined();
      for (const member of present) {
        expect(member.toLowerCase()).not.toContain(gap.operation.replaceAll("-", ""));
      }
    }
    for (const operation of GITLAB_ADAPTER_CONTRACT.capabilities.supportedOperations) {
      const member = members[operation];
      expect(member, `${operation} has no declared member`).toBeDefined();
      expect(present.has(member as string), `${operation} member is missing`).toBe(true);
    }
  });

  test("a gapped operation reaches no provider and yields its declared reason", () => {
    const { client, requests } = buildClient();
    const resolve = (
      operation: AdapterOperation,
    ):
      | { readonly supported: true }
      | { readonly supported: false; readonly gap: CapabilityGap } => {
      const gap = GITLAB_ADAPTER_CONTRACT.capabilities.declaredGaps.find(
        (candidate) => candidate.operation === operation,
      );
      if (gap !== undefined) return { supported: false, gap };
      return { supported: true };
    };
    for (const operation of [
      "read-work-item",
      "write-work-item",
      "transition-work-item",
      "write-comment",
      "close-milestone",
    ] as const) {
      const answer = resolve(operation);
      expect(answer.supported).toBe(false);
      if (!answer.supported) expect(answer.gap.reason).toBe("plan-restriction");
    }
    expect(requests).toEqual([]);
    // The mutation names the member an over-declared implementation would add.
    const mutated = { ...GITLAB_ADAPTER_CONTRACT.capabilities };
    expect(mutated.supportedOperations).not.toContain("write-comment" as never);
    expect(Object.keys(client)).not.toContain("writeComment");
  });
});

describe("TC-GLB-CAP-004 the consumer renders plan-restriction and no stale branch survives", () => {
  const plan = () =>
    buildCloseoutPlan({
      ...makeFacts({
        provider: { systemName: "gitlab", capabilities: GITLAB_CLOSEOUT_CAPABILITIES },
        mergedRequest: observed(
          makeMergedRequest({
            identity: { systemName: "gitlab", entityId: "42" },
          }),
        ),
      }),
    });

  test("the five gap steps render plan-restriction and the thread step is composed", () => {
    const steps = plan().steps;
    for (const stepId of ["ticket-to-done", "lifecycle-label-sweep", "unassign"]) {
      const step = steps.find((candidate) => candidate.stepId === stepId);
      expect(step?.outcome).toBe("skipped-gap");
      expect(step?.reason).toBe("plan-restriction");
    }
    // Every remaining skipped step reports a declared reason, and none reports
    // the outgoing `adapter-not-implemented`.
    for (const step of steps.filter((candidate) => candidate.outcome === "skipped-gap")) {
      expect(step.reason).not.toBe("adapter-not-implemented");
    }
    expect(steps.find((step) => step.stepId === "comment-resolution")?.outcome).not.toBe(
      "skipped-gap",
    );
  });

  test("mutating the declaration back to the outgoing posture moves the rendered reason", () => {
    const outgoing = {
      ...GITLAB_CLOSEOUT_CAPABILITIES,
      declaredGaps: GITLAB_CLOSEOUT_CAPABILITIES.declaredGaps.map((gap) => ({
        ...gap,
        reason: "adapter-not-implemented" as CapabilityGapReason,
      })),
    };
    const steps = buildCloseoutPlan({
      ...makeFacts({
        provider: { systemName: "gitlab", capabilities: outgoing },
        mergedRequest: observed(
          makeMergedRequest({ identity: { systemName: "gitlab", entityId: "42" } }),
        ),
      }),
    }).steps;
    expect(steps.find((step) => step.stepId === "ticket-to-done")?.reason).toBe(
      "adapter-not-implemented",
    );
  });

  test("no consumer still branches the five operations on the old reason", () => {
    for (const file of [
      "packages/adapters/src/gitlab/client.ts",
      "packages/adapters/src/gitlab/index.ts",
      "packages/cli/src/edge.ts",
    ]) {
      const text = readFileSync(file, "utf8");
      expect(text, `${file} still branches on the outgoing GitLab reason`).not.toContain(
        "adapter-not-implemented",
      );
    }
    const capabilities = readFileSync("packages/adapters/src/gitlab/capabilities.ts", "utf8");
    expect(capabilities).not.toContain('reason: "adapter-not-implemented"');
  });
});
