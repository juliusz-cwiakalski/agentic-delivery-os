/**
 * The live `products list` command (GH-408 F-4, ODR-0007 DC-4).
 *
 * The live product surface under its own name: `products list [--json]` returns
 * the `products.v1` payload (`data.products[]` with `productKey`, `name`, an
 * optional `workspaceRoot`, members with `cloneKey` and their classification,
 * plus optional `partial`/`degradedMembers[]`). `products list --product
 * <productKey>` scopes to one product; the family offers no `--flat`, because
 * the flat record set lives at `clones list`. `projects list` stays a permanent
 * byte-compatible alias (the `project-groups.v1` product enumeration and the
 * `--flat` flat payload). The live and the alias surfaces render from one
 * model under two naming modes.
 */
import { PRODUCTS_LIST_VERB, type ProductsListData } from "@delivery-os/core/contracts";
import type { CommandDefinition } from "../index.js";

/** One bounded product read: the payload or a classified failure identity. */
export type ProductsRuntimeRead =
  | {
      readonly ok: true;
      readonly data: ProductsListData;
      readonly warnings?: readonly string[];
    }
  | { readonly ok: false; readonly code: string; readonly summary?: string };

/** Everything the handler reads, injected at the edge. */
export type ProductsCommandRuntime = {
  readonly readProducts: () => ProductsRuntimeRead | Promise<ProductsRuntimeRead>;
  readonly readProduct: (
    productKey: string,
  ) => ProductsRuntimeRead | Promise<ProductsRuntimeRead>;
};

const refusal = (verb: string | undefined): { readonly error: Record<string, string> } => ({
  error: {
    kind: "fallback",
    code: "fallback.invocation",
    summary:
      verb === undefined
        ? "result=refused; reason=missing-verb; expected `products list`"
        : `result=refused; reason=unknown-verb; "${verb}" is not a products verb`,
  },
});

/** Build the `products` command definition over the injected product reads. */
export const createProductsCommandDefinition = (
  runtime: ProductsCommandRuntime,
): CommandDefinition => ({
  positionals: { max: 2 },
  requiresValue: ["--product"],
  handler: async (invocation) => {
    const [verb, ...extra] = invocation.positionals;
    if (verb !== PRODUCTS_LIST_VERB || extra.length > 0) return refusal(verb);
    const productKey = invocation.flags["--product"];
    const read =
      typeof productKey === "string"
        ? await runtime.readProduct(productKey)
        : await runtime.readProducts();
    if (!read.ok) {
      return {
        error: {
          kind: "projects",
          code: read.code,
          ...(read.summary === undefined ? {} : { summary: read.summary }),
        },
      };
    }
    return {
      data: read.data,
      ...(read.warnings === undefined || read.warnings.length === 0
        ? {}
        : { warnings: read.warnings }),
    };
  },
});
