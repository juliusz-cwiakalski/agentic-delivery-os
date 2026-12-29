/**
 * The pure credential-layer model (GH-396 API-1), re-exported from the shared
 * contracts tier so the adapter config source and host reader consume one copy
 * of the placement, profile, selection and origin rules.
 */
export {
  CREDENTIAL_TARGET_DEFAULTS,
  DEFAULT_CREDENTIAL_PROFILE_ROLE,
  HOST_CREDENTIALS_CONFIG_RELATIVE_PATH,
  HOST_CREDENTIAL_LAYER,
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
} from "#contracts";
