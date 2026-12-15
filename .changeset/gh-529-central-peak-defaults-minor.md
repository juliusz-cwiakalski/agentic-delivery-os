---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Add central provider peak defaults and per-profile peak policy:

- Ship the `provider.peakDefaults` catalog with DeepSeek's Mon-Fri UTC windows
  and grace defaults, overridable through the configuration layers.
- Add the per-profile `peakPolicy` (`enabled`, `override`) with inherited,
  overridden and disabled modes while keeping legacy `peakWindows` valid.
- Resolve one effective policy per profile as the single rule source for
  admission and the in-flight daemon and dispatch watch, folding legacy entry
  peaks into inheritance only when no central default exists.
- Project the bounded `peakPolicies` array and human `peak-policy` lines in
  `status`.
