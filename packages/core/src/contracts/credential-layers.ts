/**
 * Credential-layer model re-export bridge (GH-396 API-1).
 *
 * The pure runtime-neutral placement, profile, selection and origin helpers
 * live in the domain tier; this contract module exposes them through the
 * shared `@delivery-os/core/contracts` subpath for adapters and downstream
 * packages without importing the domain barrel directly.
 */
export {
  credentialDefaultsOrigin,
  credentialFileOrigin,
  credentialHostConfigPath,
  credentialOriginLabel,
  credentialProfileTargets,
  duplicateBindingRefusal,
  selectCredentialProfile,
  validateCredentialBindings,
  validateCredentialCredentials,
  validateCredentialIntegrations,
  validateCredentialPlacement,
  validateCredentialProfile,
  validateDeclaredProductKeys,
} from "../domain/credential-layers.js";
