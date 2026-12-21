/**
 * GH-408 TC-PRODUCTS-001..005 — the live `products list` contract and its
 * byte-compatible `projects` alias.
 *
 * `products list` serves `products.v1` (`data.products[]` with `productKey`,
 * `name`, an optional `workspaceRoot`, and members with `cloneKey`) and offers
 * no `--flat`; `projects list` stays the permanent alias returning
 * `project-groups.v1` under its delivered legacy field names. `--product` is the
 * live scope flag and `--project` the per-command legacy alias.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  PRODUCTS_ENTRY_FIELDS,
  PRODUCTS_LIST_DATA_FIELDS,
  PRODUCTS_LIST_SCHEMA,
  PRODUCTS_LOCAL_CONFIG_ARTIFACT_NAME,
  PRODUCTS_LOCAL_CONFIG_SCHEMA,
  PROJECT_GROUP_FIELDS,
  PROJECT_GROUP_MEMBER_FIELDS,
} from "../../packages/core/src/contracts/projects";
import { createMemberCheckout, type MemberCheckout } from "../fixtures/projects/groups";
import {
  createProductionProjectsHarness,
  type ProductionProjectsHarness,
  type ProductionRun,
} from "../fixtures/projects/production";
import { createHostFixture, type HostFixture } from "../fixtures/projects/state-scope";
import { createRepository, removeDirectory } from "../fixtures/projects/temp-repos";

type Envelope = {
  readonly data?: Record<string, unknown>;
  readonly error?: { readonly code?: string; readonly summary?: string };
};

const envelopeOf = (run: ProductionRun): Envelope => (run.envelope ?? {}) as Envelope;

const dataOf = (run: ProductionRun): Record<string, unknown> => {
  const data = envelopeOf(run).data;
  if (data === undefined) throw new Error(`no data envelope: ${run.stdout}${run.stderr}`);
  return data;
};

const errorCodeOf = (run: ProductionRun): string | undefined => envelopeOf(run).error?.code;

const liveDocument = (input: {
  readonly productKey: string;
  readonly name?: string;
  readonly workspaceRoot?: string;
  readonly members: readonly { readonly root: string }[];
}): string =>
  [
    `schema: ${PRODUCTS_LOCAL_CONFIG_SCHEMA}`,
    "products:",
    `  - productKey: ${input.productKey}`,
    `    name: ${JSON.stringify(input.name ?? "Fixture Product")}`,
    ...(input.workspaceRoot === undefined
      ? []
      : [`    workspaceRoot: ${JSON.stringify(input.workspaceRoot)}`]),
    "    members:",
    ...input.members.flatMap((member) => [
      `      - root: ${JSON.stringify(member.root)}`,
      "        trackerKind: github",
    ]),
    "",
  ].join("\n");

const writeLiveDeclaration = (harness: ProductionProjectsHarness, text: string): string => {
  const path = join(
    harness.checkout,
    harness.brand.configDirectoryName,
    PRODUCTS_LOCAL_CONFIG_ARTIFACT_NAME,
  );
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, text);
  return path;
};

type Fixture = {
  readonly host: HostFixture;
  readonly workspace: string;
  readonly members: readonly MemberCheckout[];
  readonly harness: ProductionProjectsHarness;
  readonly dispose: () => void;
};

const createFixture = (label: string): Fixture => {
  const host = createHostFixture(label);
  const workspace = `${host.hostRoot}-workspace`;
  mkdirSync(workspace, { recursive: true });
  const a = createMemberCheckout(workspace, "member-a", host);
  const b = createMemberCheckout(workspace, "member-b", host);
  const controller = createRepository(`${host.hostRoot}-controller`, "controller");
  const harness = createProductionProjectsHarness({
    label: `${label}-controller`,
    host,
    workingDirectory: controller,
  });
  return {
    host,
    workspace,
    members: [a, b],
    harness,
    dispose: () => {
      harness.dispose();
      removeDirectory(workspace);
      removeDirectory(`${host.hostRoot}-controller`);
      host.dispose();
    },
  };
};

const declare = (fixture: Fixture, productKey = "platform"): void => {
  const a = fixture.members[0];
  const b = fixture.members[1];
  if (a === undefined || b === undefined) throw new Error("fixture misses a member");
  writeLiveDeclaration(
    fixture.harness,
    liveDocument({
      productKey,
      workspaceRoot: fixture.workspace,
      members: [{ root: a.root }, { root: b.root }],
    }),
  );
};

describe("TC-PRODUCTS-001 products list serves products.v1 with the live field names", () => {
  test("the payload, member keys, and header are the live contract", async () => {
    const fixture = createFixture("products-contract");
    try {
      declare(fixture);
      const run = await fixture.harness.run(["products", "list", "--json"]);
      expect(run.exitCode, run.stderr).toBe(0);
      const data = dataOf(run);
      expect(Object.keys(data).sort()).toEqual([...PRODUCTS_LIST_DATA_FIELDS].sort());
      expect(data.groups).toBeUndefined();
      const products = data.products as readonly Record<string, unknown>[];
      expect(products).toHaveLength(1);
      const product = products[0];
      if (product === undefined) throw new Error("no product");
      for (const field of PRODUCTS_ENTRY_FIELDS) {
        if (field === "workspaceRoot" || field === "partial" || field === "degradedMembers")
          continue;
        expect(Object.hasOwn(product, field), field).toBe(true);
      }
      expect(product.productKey).toBe("platform");
      expect(product[PROJECT_GROUP_FIELDS[0]]).toBeUndefined();
      const members = product.members as readonly Record<string, unknown>[];
      expect(members).toHaveLength(2);
      for (const member of members) {
        expect(typeof member.cloneKey).toBe("string");
        expect(member[PROJECT_GROUP_MEMBER_FIELDS[0]]).toBeUndefined();
      }
      expect(PRODUCTS_LIST_SCHEMA).toBe("products.v1");
    } finally {
      fixture.dispose();
    }
  }, 30_000);

  test("the human table keeps the PRODUCT and REPOSITORY columns", async () => {
    const fixture = createFixture("products-text");
    try {
      declare(fixture);
      const run = await fixture.harness.run(["products", "list"]);
      expect(run.exitCode, run.stderr).toBe(0);
      expect(run.stdout.split("\n")[0]).toBe("PRODUCT  REPOSITORY  TRACKER  STATE  HEALTH  DAEMON");
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

describe("TC-PRODUCTS-002 the products family takes --product and no --flat", () => {
  test("--product scopes to one product and --project is the same per-command alias", async () => {
    const fixture = createFixture("products-product-flag");
    try {
      declare(fixture);
      const live = await fixture.harness.run([
        "products",
        "list",
        "--product",
        "platform",
        "--json",
      ]);
      expect(live.exitCode, live.stderr).toBe(0);
      const alias = await fixture.harness.run([
        "projects",
        "list",
        "--project",
        "platform",
        "--json",
      ]);
      expect(alias.exitCode, alias.stderr).toBe(0);
      expect((dataOf(live).products as readonly unknown[]).length).toBe(1);
      expect((dataOf(alias).groups as readonly unknown[]).length).toBe(1);
    } finally {
      fixture.dispose();
    }
  }, 30_000);

  test("--flat is refused on products and stays on projects", async () => {
    const fixture = createFixture("products-no-flat");
    try {
      declare(fixture);
      const refused = await fixture.harness.run(["products", "list", "--flat", "--json"]);
      expect(refused.exitCode).not.toBe(0);
      expect(envelopeOf(refused).data).toBeUndefined();
      expect(errorCodeOf(refused)).toBeDefined();
      const alias = await fixture.harness.run(["projects", "list", "--flat", "--json"]);
      expect(alias.exitCode, alias.stderr).toBe(0);
      expect(Array.isArray(dataOf(alias).projects)).toBe(true);
    } finally {
      fixture.dispose();
    }
  }, 30_000);

  test("supplying both --product and --project is refused through input.value.rejected", async () => {
    const fixture = createFixture("products-both-flags");
    try {
      declare(fixture);
      const run = await fixture.harness.run([
        "projects",
        "list",
        "--product",
        "platform",
        "--project",
        "platform",
        "--json",
      ]);
      expect(run.exitCode).toBe(1);
      expect(errorCodeOf(run)).toBe("input.value.rejected");
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

describe("TC-PRODUCTS-003 the projects alias keeps project-groups.v1 bytes", () => {
  test("the alias emits the delivered legacy names, never the live ones", async () => {
    const fixture = createFixture("products-alias");
    try {
      declare(fixture);
      const run = await fixture.harness.run(["projects", "list", "--json"]);
      expect(run.exitCode, run.stderr).toBe(0);
      const groups = dataOf(run).groups as readonly Record<string, unknown>[];
      expect(groups).toHaveLength(1);
      expect(groups[0]?.[PROJECT_GROUP_FIELDS[0]]).toBe("platform");
      expect(groups[0]?.productKey).toBeUndefined();
      const members = groups[0]?.members as readonly Record<string, unknown>[];
      for (const member of members) {
        expect(typeof member[PROJECT_GROUP_MEMBER_FIELDS[0]]).toBe("string");
        expect(member.cloneKey).toBeUndefined();
      }
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

describe("TC-PRODUCTS-004 an undeclared product is projects.unknown-group", () => {
  test("the live flag and the legacy flag refuse the same key at exit 1", async () => {
    const fixture = createFixture("products-unknown");
    try {
      declare(fixture);
      for (const argv of [
        ["products", "list", "--product", "absent", "--json"],
        ["projects", "list", "--project", "absent", "--json"],
      ]) {
        const run = await fixture.harness.run(argv);
        expect(run.exitCode, argv.join(" ")).toBe(1);
        expect(errorCodeOf(run)).toBe("projects.unknown-group");
        expect(envelopeOf(run).data).toBeUndefined();
      }
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});
