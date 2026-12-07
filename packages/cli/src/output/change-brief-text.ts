/**
 * The change brief's text projection (GH-436 F-3; AC-07).
 *
 * The renderer is a thin seam over the delivered pure renderer: the payload
 * guard decides whether the data is the change brief, and the projection stays
 * in the domain tier so the command module owns no formatting of its own. The
 * screen carries the state, the flags with their unmet add-ons, the open items,
 * the accepted decisions and the last handover summary, and never a time.
 */
import { isChangeBriefPayload, renderChangeBriefHuman } from "@delivery-os/core";
import type { BrandIdentity } from "@delivery-os/core/contracts";

/** Render the change brief for a person, or `undefined` when the data is another brief. */
export const renderChangeBriefText = (data: unknown, brand: BrandIdentity): string | undefined =>
  isChangeBriefPayload(data) ? renderChangeBriefHuman(data, brand.binaryName) : undefined;
