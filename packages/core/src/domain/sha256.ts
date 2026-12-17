/**
 * Pure SHA-256 re-export (GH-183 DM-9, PIN-12; GH-438 PH-11).
 *
 * The shared pure digest lives in `#contracts` so the contracts tier can derive
 * deterministic capsule event keys without reaching into the domain tier.
 */
export { sha256Hex } from "#contracts";
