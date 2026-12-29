/**
 * The pure credential-layer model (GH-396 API-1), re-exported from the shared
 * contracts tier so the adapter config source and host reader consume one copy
 * of the placement, profile, selection and origin rules.
 */
export {
  CREDENTIAL_TARGET_DEFAULTS,
  credentialDefaultsOrigin,
  credentialFileOrigin,
  credentialHostConfigPath,
  credentialOriginLabel,
  credentialProfileTargets,
  DEFAULT_CREDENTIAL_PROFILE_ROLE,
  duplicateBindingRefusal,
  HOST_CREDENTIAL_LAYER,
  HOST_CREDENTIALS_CONFIG_RELATIVE_PATH,
  selectCredentialProfile,
  validateCredentialBindings,
  validateCredentialCredentials,
  validateCredentialIntegrations,
  validateCredentialPlacement,
  validateCredentialProfile,
  validateDeclaredProductKeys,
} from "#contracts";
