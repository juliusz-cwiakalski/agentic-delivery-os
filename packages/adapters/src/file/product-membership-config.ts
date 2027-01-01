/**
 * The host-layer product membership pin reader (GH-340).
 *
 * Pinned membership snapshots live only in
 * `<hostStateRoot>/product-memberships.yaml` under
 * `delivery.products.memberships.v1`. The reader takes injected filesystem
 * facts, parses through the delivered yaml-parser seam, and validates the
 * document through the pure core membership model. Absent, malformed,
 * unparsable, unauthorized and digest-drifted documents all refuse typed as
 * `tracker.membership-unauthorized` with zero provider calls; the refusal code
 * is sourced from the core vocabulary so this adapter carries no tracker.*
 * string literal.
 */
import { existsSync, readFileSync } from "node:fs";
import {
  type MembershipRevisionSnapshot,
  PRODUCT_MEMBERSHIPS_CONFIG_ARTIFACT_NAME,
  TRACKER_ROUTING_ERROR_CODES,
  validateMembershipRevisionSnapshot,
  validateProductMembershipsDocument,
} from "@delivery-os/core/contracts";
import { parseYamlValue } from "./yaml-parser.js";

const MEMBERSHIP_UNAUTHORIZED_CODE = TRACKER_ROUTING_ERROR_CODES[2];

/** Injected filesystem facts for the host membership pin document. */
export type ProductMembershipsFileSystem = {
  readonly exists: (path: string) => boolean;
  readonly readText: (path: string) => string;
};

/** Production filesystem facts over `node:fs`. */
export const nodeProductMembershipsFileSystem = (): ProductMembershipsFileSystem => ({
  exists: (path) => {
    try {
      return existsSync(path);
    } catch {
      return false;
    }
  },
  readText: (path) => readFileSync(path, "utf8"),
});

/** One host membership pin refusal, sourced from the closed core code set. */
export type ProductMembershipsConfigFailure = {
  readonly code: typeof MEMBERSHIP_UNAUTHORIZED_CODE;
  readonly field: string;
  readonly message: string;
};

/** The host membership pin read outcome. */
export type ProductMembershipsConfigRead =
  | {
      readonly ok: true;
      readonly path: string;
      readonly snapshots: readonly MembershipRevisionSnapshot[];
    }
  | { readonly ok: false; readonly error: ProductMembershipsConfigFailure };

const trimTrailingSeparators = (path: string): string => path.replace(/[\\/]+$/u, "");

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const refusal = (field: string, message: string): ProductMembershipsConfigRead => ({
  ok: false,
  error: { code: MEMBERSHIP_UNAUTHORIZED_CODE, field, message },
});

/**
 * Read and validate the host membership pin document. When a `declaration` is
 * supplied, the matching pinned snapshot is additionally checked against that
 * declaration's product key and revision digest before any snapshot is used.
 */
export const readProductMembershipsConfig = (input: {
  readonly hostStateRoot: string;
  readonly fs?: ProductMembershipsFileSystem;
  readonly declaration?: unknown;
}): ProductMembershipsConfigRead => {
  const fs = input.fs ?? nodeProductMembershipsFileSystem();
  const path = `${trimTrailingSeparators(input.hostStateRoot)}/${PRODUCT_MEMBERSHIPS_CONFIG_ARTIFACT_NAME}`;
  let present = false;
  try {
    present = fs.exists(path);
  } catch {
    return refusal("file", "the product membership pin file could not be probed");
  }
  if (!present) {
    return refusal("file", `the product membership pin file ${path} is absent`);
  }
  let text: string;
  try {
    text = fs.readText(path);
  } catch {
    return refusal("file", "the product membership pin file could not be read");
  }
  const parsed = parseYamlValue(text);
  if (!parsed.ok) {
    return refusal("document", "the product membership pin file is not parsable YAML");
  }
  const validated = validateProductMembershipsDocument(parsed.value);
  if (!validated.ok) {
    return refusal(validated.field, validated.message);
  }
  const snapshots = validated.value;
  if (input.declaration !== undefined) {
    const declaredProductKey =
      isRecord(input.declaration) && typeof input.declaration.productKey === "string"
        ? input.declaration.productKey
        : undefined;
    const target =
      declaredProductKey === undefined
        ? snapshots[0]
        : snapshots.find((snapshot) => snapshot.productKey === declaredProductKey);
    if (target === undefined) {
      return refusal(
        "memberships",
        "no pinned membership snapshot matches the product declaration",
      );
    }
    const checked = validateMembershipRevisionSnapshot(target, input.declaration);
    if (!checked.ok) {
      return refusal(checked.field, checked.message);
    }
  }
  return { ok: true, path, snapshots };
};
