#!/usr/bin/env bash
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
# Latest version: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main/scripts/.tests/test-install.sh
# test-install.sh — Tests for install.sh
set -Eeuo pipefail
set -o errtrace
shopt -s inherit_errexit 2>/dev/null || true
IFS=$'\n\t'

# ============================================================================
# TEST FRAMEWORK (embedded)
# ============================================================================
readonly TEST_TAG="(test-install)"
_test_count=0
_test_passed=0
_test_failed=0
_test_tmpdir=""
# Per-test failure flag. Asserts set this on failure. run_test checks it so a
# failing assert in the middle of a test is never masked by a later success.
_current_test_failed=0

# Colors (disabled if not a terminal)
if [[ -t 1 ]]; then
  readonly _RED=$'\033[0;31m'
  readonly _GREEN=$'\033[0;32m'
  readonly _YELLOW=$'\033[0;33m'
  readonly _RESET=$'\033[0m'
else
  readonly _RED="" _GREEN="" _YELLOW="" _RESET=""
fi

_test_setup() {
  _test_tmpdir="$(mktemp -d)"
}

_test_teardown() {
  [[ -n "${_test_tmpdir}" && -d "${_test_tmpdir}" ]] && rm -rf "${_test_tmpdir}"
}

trap '_test_teardown' EXIT

# Run a test function
#
# The test function runs in the CURRENT shell (not a subshell) with errexit
# temporarily disabled. This is deliberate:
#   - Running in the current shell means shared counters (e.g. _added/_updated)
#     modified inside the function under test are visible to the assertions.
#   - Disabling errexit during the run lets every assertion in a test execute
#     and report, while _current_test_failed captures any failure.
# A subshell `( set -e; func )` was tried first but is unreliable here: bash
# does not always abort on a mid-function failure, which silently masked
# failing assertions as PASS.
run_test() {
  local -r name="$1"
  local -r func="$2"
  _test_count=$((_test_count + 1))

  _test_setup
  _current_test_failed=0

  local _rc=0
  set +e
  "${func}"
  _rc=$?
  set -e

  if [[ ${_current_test_failed} -ne 0 || ${_rc} -ne 0 ]]; then
    _test_failed=$((_test_failed + 1))
    printf '%s[FAIL]%s %s\n' "${_RED}" "${_RESET}" "${name}" >&2
  else
    _test_passed=$((_test_passed + 1))
    printf '%s[PASS]%s %s\n' "${_GREEN}" "${_RESET}" "${name}"
  fi

  _test_teardown
  _test_tmpdir=""
}

# Assertions
assert_eq() {
  local -r expected="$1" actual="$2" msg="${3:-}"
  if [[ "${expected}" != "${actual}" ]]; then
    printf '  Expected: %s\n  Actual:   %s\n' "${expected}" "${actual}" >&2
    [[ -n "${msg}" ]] && printf '  Message:  %s\n' "${msg}" >&2
    _current_test_failed=1
    return 1
  fi
}

assert_contains() {
  local -r haystack="$1" needle="$2" msg="${3:-}"
  if [[ "${haystack}" != *"${needle}"* ]]; then
    printf '  Haystack: %s\n  Needle:   %s\n' "${haystack}" "${needle}" >&2
    [[ -n "${msg}" ]] && printf '  Message:  %s\n' "${msg}" >&2
    _current_test_failed=1
    return 1
  fi
}

assert_not_contains() {
  local -r haystack="$1" needle="$2" msg="${3:-}"
  if [[ "${haystack}" == *"${needle}"* ]]; then
    printf '  Haystack should not contain: %s\n  Needle: %s\n' "${haystack}" "${needle}" >&2
    [[ -n "${msg}" ]] && printf '  Message: %s\n' "${msg}" >&2
    _current_test_failed=1
    return 1
  fi
}

assert_file_exists() {
  local -r path="$1" msg="${2:-}"
  if [[ ! -f "${path}" ]]; then
    printf '  File does not exist: %s\n' "${path}" >&2
    [[ -n "${msg}" ]] && printf '  Message: %s\n' "${msg}" >&2
    _current_test_failed=1
    return 1
  fi
}

assert_dir_exists() {
  local -r path="$1" msg="${2:-}"
  if [[ ! -d "${path}" ]]; then
    printf '  Directory does not exist: %s\n' "${path}" >&2
    [[ -n "${msg}" ]] && printf '  Message: %s\n' "${msg}" >&2
    _current_test_failed=1
    return 1
  fi
}

assert_exit_code() {
  local -r expected="$1" actual="$2" msg="${3:-}"
  if [[ "${expected}" -ne "${actual}" ]]; then
    printf '  Expected exit code: %s\n  Actual exit code:   %s\n' "${expected}" "${actual}" >&2
    [[ -n "${msg}" ]] && printf '  Message: %s\n' "${msg}" >&2
    _current_test_failed=1
    return 1
  fi
}

# Print test summary
print_summary() {
  printf '\n%s Summary: %d/%d passed' "${TEST_TAG}" "${_test_passed}" "${_test_count}"
  if [[ "${_test_failed}" -gt 0 ]]; then
    printf ' (%s%d failed%s)\n' "${_RED}" "${_test_failed}" "${_RESET}"
    return 1
  else
    printf ' %s(all passed)%s\n' "${_GREEN}" "${_RESET}"
    return 0
  fi
}

# ============================================================================
# SOURCE THE SCRIPT UNDER TEST
# ============================================================================
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
# shellcheck source=/dev/null
source "${SCRIPT_DIR}/install.sh"

# ============================================================================
# TEST FIXTURES
# ============================================================================

# Create a mock ADOS source directory with minimal structure
create_mock_ados_source() {
  local -r base="$1"
  mkdir -p "${base}/.opencode/agents" "${base}/.opencode/commands"
  mkdir -p "${base}/.ai/agent" "${base}/.ai/rules"
  mkdir -p "${base}/doc/templates" "${base}/doc/guides"
  mkdir -p "${base}/doc/decisions"
  mkdir -p "${base}/scripts/hooks"
  printf '#!/usr/bin/env bash\nexit 0\n' > "${base}/scripts/hooks/pre-opencode-iteration-zai.sh"
  chmod +x "${base}/scripts/hooks/pre-opencode-iteration-zai.sh"
  printf '#!/usr/bin/env bash\nexit 0\n' > "${base}/scripts/hooks/pre-opencode-iteration-owner-hold.sh"
  chmod +x "${base}/scripts/hooks/pre-opencode-iteration-owner-hold.sh"

  # Agent files
  printf '# pm agent\n' > "${base}/.opencode/agents/pm.md"
  printf '# coder agent\n' > "${base}/.opencode/agents/coder.md"
  printf '# reviewer agent\n' > "${base}/.opencode/agents/reviewer.md"

  # Command files
  printf '# run-plan command\n' > "${base}/.opencode/commands/run-plan.md"
  printf '# commit command\n' > "${base}/.opencode/commands/commit.md"

  # Local install artifacts — project-specific
  printf '# PM Instructions\n' > "${base}/.ai/agent/pm-instructions.md"

  # Local install artifacts — updatable files
  printf '# Documentation Handbook\n' > "${base}/doc/documentation-handbook.md"
  printf '# Doc Index\n' > "${base}/doc/00-index.md"

  # Guide files — the install set is now DERIVED from the ados_distribution
  # marker (install.sh installs only guides marked `redistributable`). Each
  # mock guide therefore carries frontmatter with the marker. This mirrors the
  # real repo (Phase 1) so the marker-driven install path is exercised.
  _mock_guide() {
    # $1=filename  $2=marker  $3=heading
    printf -- '---\nados_distribution: %s\n---\n%s\n' "$2" "$3" > "${base}/doc/guides/$1"
  }
  _mock_guide change-lifecycle.md                          redistributable "# Change Lifecycle"
  _mock_guide claude-code-setup.md                         redistributable "# Claude Code Setup"
  _mock_guide copywriting.md                               redistributable "# Copywriting"
  # decision-making.md was previously OMITTED from both mock and assertions
  # despite being in the manifest — the #62 drift. It is now included (AC-F7-1).
  _mock_guide decision-making.md                           redistributable "# Decision Making"
  _mock_guide decision-records-management.md               redistributable "# Decision Records Management"
  _mock_guide external-researcher-setup.md                 redistributable "# External Researcher Setup"
  _mock_guide meeting-preparation-and-summarization.md     redistributable "# Meeting Preparation And Summarization"
  _mock_guide onboarding-existing-project.md               redistributable "# Onboarding Existing Project"
  _mock_guide opencode-agents-and-commands-guide.md        redistributable "# Opencode Agents And Commands Guide"
  _mock_guide opencode-model-configuration.md              redistributable "# Opencode Model Configuration"
  _mock_guide pr-platform-integration.md                   redistributable "# PR Platform Integration"
  _mock_guide unified-change-convention-tracker-agnostic-specification.md redistributable "# Unified Change Convention"
  # An internal guide must NOT be installed (AC-F2-3).
  _mock_guide adding-tool-support.md                       internal "# Adding Tool Support"

  # Decision stubs. README.md is redistributable (installed); 00-index.md is
  # `project-generated` (regenerated per-repo per GH-63) and is NOT installed
  # (PR #74 review C3) — it carries the marker for realism but install.sh no
  # longer lists it in ADOS_UPDATABLE_FILES.
  printf '# Decisions README\n' > "${base}/doc/decisions/README.md"
  printf -- '---\nados_distribution: project-generated\n---\n# Decisions Index\n' > "${base}/doc/decisions/00-index.md"

  # AI rules index
  printf '# AI Rules Index\n' > "${base}/.ai/rules/README.md"
  # Bash coding rules — an ADOS-owned updatable standard (no marker required).
  printf '# Bash Rules\n' > "${base}/.ai/rules/bash.md"

  # Template files (install.sh copies doc/templates/**/*.md + *.yaml recursively).
  printf '# Change Spec Template\n' > "${base}/doc/templates/change-spec-template.md"
  printf '# Feature Spec Template\n' > "${base}/doc/templates/feature-spec-template.md"
  # A nested blueprint and a YAML register — both must install (AC-F2-2).
  mkdir -p "${base}/doc/templates/blueprints"
  printf '# Code Review Blueprint\n' > "${base}/doc/templates/blueprints/code-review-instructions--example.md"
  printf 'register_id: MOCK-REGISTER-001\nstatus: draft\n' > "${base}/doc/templates/register-template.yaml"

  # Delivery scripts — installed unconditionally from ADOS_DELIVERY_SCRIPTS, not
  # from a marker. The pre-PR range gate must travel with them (GH-268, AC-F7-1).
  printf '#!/usr/bin/env bash\nexit 0\n' > "${base}/scripts/lint-commit-range.sh"
  chmod +x "${base}/scripts/lint-commit-range.sh"

  printf '%s' "${base}"
}

# Create a mock project directory
create_mock_project() {
  local -r base="$1"
  mkdir -p "${base}/.git"  # Fake .git dir
  printf '%s' "${base}"
}

# ============================================================================
# UNIT TESTS — Pure functions
# ============================================================================

test_file_contains_line_found() {
  local test_file="${_test_tmpdir}/test.txt"
  printf '.ai/local/\ntmp/\n' > "${test_file}"
  file_contains_line "${test_file}" ".ai/local/"
}

test_file_contains_line_not_found() {
  local test_file="${_test_tmpdir}/test.txt"
  printf 'tmp/\nnode_modules/\n' > "${test_file}"
  ! file_contains_line "${test_file}" ".ai/local/"
}

test_file_contains_line_missing_file() {
  ! file_contains_line "${_test_tmpdir}/nonexistent.txt" "anything"
}

test_reset_counters() {
  _added=5
  _updated=3
  _unchanged=2
  reset_counters
  assert_eq "0" "${_added}" "added should be reset"
  assert_eq "0" "${_updated}" "updated should be reset"
  assert_eq "0" "${_unchanged}" "unchanged should be reset"
}

# ============================================================================
# INTEGRATION TESTS — copy_file_with_diff
# ============================================================================

test_copy_file_new() {
  local src="${_test_tmpdir}/src.md"
  local dest="${_test_tmpdir}/dest/file.md"
  printf '# Test content\n' > "${src}"

  INSTALL_MODE="global"
  reset_counters
  copy_file_with_diff "${src}" "${dest}" "test.md"

  assert_file_exists "${dest}" "Destination file should be created"
  assert_eq "1" "${_added}" "Should count as added"

  local content
  content="$(cat "${dest}")"
  assert_eq "# Test content" "${content}" "Content should match"
}

test_copy_file_identical() {
  local src="${_test_tmpdir}/src.md"
  local dest="${_test_tmpdir}/dest.md"
  printf '# Same content\n' > "${src}"
  printf '# Same content\n' > "${dest}"

  INSTALL_MODE="global"
  reset_counters
  copy_file_with_diff "${src}" "${dest}" "test.md"

  assert_eq "0" "${_added}" "Should not count as added"
  assert_eq "0" "${_updated}" "Should not count as updated"
  assert_eq "1" "${_unchanged}" "Should count as unchanged"
}

test_copy_file_different_global() {
  local src="${_test_tmpdir}/src.md"
  local dest="${_test_tmpdir}/dest.md"
  printf '# New content\n' > "${src}"
  printf '# Old content\n' > "${dest}"

  INSTALL_MODE="global"
  reset_counters
  copy_file_with_diff "${src}" "${dest}" "test.md"

  assert_eq "1" "${_updated}" "Should count as updated in global mode"

  local content
  content="$(cat "${dest}")"
  assert_eq "# New content" "${content}" "Content should be updated"
}

test_copy_file_different_local_no_force() {
  local src="${_test_tmpdir}/src.md"
  local dest="${_test_tmpdir}/dest.md"
  printf '# New content\n' > "${src}"
  printf '# Old content\n' > "${dest}"

  INSTALL_MODE="local"
  FORCE=false
  reset_counters
  copy_file_with_diff "${src}" "${dest}" "test.md"

  assert_eq "0" "${_updated}" "Should NOT update in local mode without force"
  assert_eq "1" "${_unchanged}" "Should count as unchanged"

  local content
  content="$(cat "${dest}")"
  assert_eq "# Old content" "${content}" "Content should NOT be updated"
}

test_copy_file_different_local_force() {
  local src="${_test_tmpdir}/src.md"
  local dest="${_test_tmpdir}/dest.md"
  printf '# New content\n' > "${src}"
  printf '# Old content\n' > "${dest}"

  INSTALL_MODE="local"
  FORCE=true
  reset_counters
  copy_file_with_diff "${src}" "${dest}" "test.md"

  assert_eq "1" "${_updated}" "Should update in local mode with force"

  local content
  content="$(cat "${dest}")"
  assert_eq "# New content" "${content}" "Content should be updated"
  FORCE=false
}

test_copy_file_symlink_replaced() {
  local src="${_test_tmpdir}/src.md"
  local dest="${_test_tmpdir}/dest.md"
  local target="${_test_tmpdir}/link-target.md"
  printf '# Source content\n' > "${src}"
  printf '# Link target\n' > "${target}"
  ln -sf "${target}" "${dest}"

  INSTALL_MODE="global"
  reset_counters
  copy_file_with_diff "${src}" "${dest}" "test.md"

  assert_eq "1" "${_updated}" "Should count as updated (symlink replaced)"
  [[ ! -L "${dest}" ]] || {
    printf '  File should no longer be a symlink\n' >&2
    return 1
  }
}

test_copy_file_missing_source() {
  local dest="${_test_tmpdir}/dest.md"

  INSTALL_MODE="global"
  reset_counters
  local exit_code=0
  copy_file_with_diff "${_test_tmpdir}/nonexistent.md" "${dest}" "test.md" || exit_code=$?

  assert_eq "1" "${exit_code}" "Should return 1 for missing source"
}

test_copy_updatable_file_updates_without_force() {
  local src="${_test_tmpdir}/src.md"
  local dest="${_test_tmpdir}/dest.md"
  printf '# Updated content\n' > "${src}"
  printf '# Old content\n' > "${dest}"

  INSTALL_MODE="local"
  FORCE=false
  reset_counters
  copy_updatable_file "${src}" "${dest}" "test.md"

  assert_eq "1" "${_updated}" "Should count as updated (updatable file)"

  local content
  content="$(cat "${dest}")"
  assert_eq "# Updated content" "${content}" "Content should be updated without --force"
}

test_copy_user_modifiable_file_skips_when_differs() {
  local src="${_test_tmpdir}/src.md"
  local dest="${_test_tmpdir}/dest.md"
  printf '# Upstream content\n' > "${src}"
  printf '# Local content\n' > "${dest}"

  INSTALL_MODE="local"
  FORCE=false
  reset_counters
  copy_user_modifiable_file "${src}" "${dest}" "test.md"

  # User-modifiable files are NOT auto-updated: copy_user_modifiable_file does
  # not set _updatable=true, so copy_file_with_diff reaches its else branch
  # (skip with a notice pointing to --force / --interactive).
  assert_eq "0" "${_updated}" "Should NOT count as updated (user-modifiable)"
  assert_eq "1" "${_unchanged}" "Should count as unchanged (preserved)"

  local content
  content="$(cat "${dest}")"
  assert_eq "# Local content" "${content}" "Local content should be preserved"
}

# ============================================================================
# INTEGRATION TESTS — ensure_dir
# ============================================================================

test_ensure_dir_creates() {
  local dir="${_test_tmpdir}/new/nested/dir"
  ensure_dir "${dir}" "test-dir"
  assert_dir_exists "${dir}" "Directory should be created"
}

test_ensure_dir_exists_already() {
  local dir="${_test_tmpdir}/existing"
  mkdir -p "${dir}"
  # Should not error
  ensure_dir "${dir}" "test-dir"
  assert_dir_exists "${dir}" "Directory should still exist"
}

# ============================================================================
# INTEGRATION TESTS — ensure_gitignore_entry
# ============================================================================

test_gitignore_add_entry() {
  local gitignore="${_test_tmpdir}/.gitignore"
  printf 'node_modules/\n' > "${gitignore}"

  ensure_gitignore_entry "${gitignore}" ".ai/local/"

  local content
  content="$(cat "${gitignore}")"
  assert_contains "${content}" ".ai/local/" "Entry should be added"
  assert_contains "${content}" "node_modules/" "Existing entries preserved"
}

test_gitignore_skip_existing() {
  local gitignore="${_test_tmpdir}/.gitignore"
  printf 'node_modules/\n.ai/local/\n' > "${gitignore}"

  local original
  original="$(cat "${gitignore}")"

  ensure_gitignore_entry "${gitignore}" ".ai/local/"

  local current
  current="$(cat "${gitignore}")"
  assert_eq "${original}" "${current}" "File should not change if entry exists"
}

test_gitignore_create_new() {
  local gitignore="${_test_tmpdir}/.gitignore"

  ensure_gitignore_entry "${gitignore}" ".ai/local/"

  assert_file_exists "${gitignore}" "Gitignore should be created"
  local content
  content="$(cat "${gitignore}")"
  assert_contains "${content}" ".ai/local/" "Entry should be present"
}

test_gitignore_dry_run() {
  local gitignore="${_test_tmpdir}/.gitignore"
  printf 'tmp/\n' > "${gitignore}"

  DRY_RUN=true
  ensure_gitignore_entry "${gitignore}" ".ai/local/"
  DRY_RUN=false

  local content
  content="$(cat "${gitignore}")"
  assert_not_contains "${content}" ".ai/local/" "Entry should NOT be added in dry-run"
}

# ============================================================================
# INTEGRATION TESTS — Local install end-to-end
# ============================================================================

test_local_install_creates_structure() {
  local source_dir
  source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  local project_dir
  project_dir="$(create_mock_project "${_test_tmpdir}/project")"

  # Run local install in the project directory
  (
    cd "${project_dir}"
    ADOS_SOURCE_DIR="${source_dir}" \
    INSTALL_MODE="local" \
    FORCE=false \
    DRY_RUN=false \
    VERBOSE=false \
    install_local_files "${source_dir}"
  )

  # Check core files were created (pm-instructions.md is NOT installed — it's user-created)
  assert_file_exists "${project_dir}/doc/documentation-handbook.md" "documentation-handbook.md"
  assert_file_exists "${project_dir}/doc/00-index.md" "00-index.md"
  assert_file_exists "${project_dir}/doc/templates/change-spec-template.md" "template file"

  # Check new updatable files were created
  assert_file_exists "${project_dir}/doc/guides/change-lifecycle.md" "change-lifecycle guide"
  assert_file_exists "${project_dir}/doc/decisions/README.md" "decisions README"
  # decisions/00-index.md is `project-generated` (regenerated per-repo per GH-63)
  # and is NOT installed (PR #74 review C3).
  [[ ! -f "${project_dir}/doc/decisions/00-index.md" ]] || {
    printf '  decisions/00-index.md must NOT be installed (project-generated)\n' >&2
    return 1
  }
  assert_file_exists "${project_dir}/.ai/rules/README.md" "rules index"
  assert_file_exists "${project_dir}/.ai/rules/bash.md" "bash rules"

  # Check directories were created
  assert_dir_exists "${project_dir}/doc/overview" "doc/overview"
  assert_dir_exists "${project_dir}/doc/spec/features" "doc/spec/features"
  assert_dir_exists "${project_dir}/doc/decisions" "doc/decisions"
  assert_dir_exists "${project_dir}/doc/changes" "doc/changes"
  assert_dir_exists "${project_dir}/doc/guides" "doc/guides"
  assert_dir_exists "${project_dir}/.ai/agent" ".ai/agent"
  assert_dir_exists "${project_dir}/.ai/local" ".ai/local"
  assert_dir_exists "${project_dir}/.ai/rules" ".ai/rules"
  assert_file_exists "${project_dir}/scripts/hooks/pre-opencode-iteration-zai.sh" "inactive hook example"
  [[ -x "${project_dir}/scripts/hooks/pre-opencode-iteration-zai.sh" ]] || return 1
  assert_file_exists "${project_dir}/scripts/hooks/pre-opencode-iteration-owner-hold.sh" "inactive owner-hold hook example"
  [[ -x "${project_dir}/scripts/hooks/pre-opencode-iteration-owner-hold.sh" ]] || return 1
}

test_local_install_does_not_create_pm_instructions() {
  local -r source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  local -r project_dir="$(create_mock_project "${_test_tmpdir}/project")"

  (
    cd "${project_dir}"
    INSTALL_MODE="local" \
    FORCE=false \
    DRY_RUN=false \
    VERBOSE=false \
    reset_counters
    install_local_files "${source_dir}"
  )

  # pm-instructions.md should NOT be created (it's user-created by /bootstrap)
  [[ ! -f "${project_dir}/.ai/agent/pm-instructions.md" ]] || {
    printf '  pm-instructions.md should NOT be created by install\n' >&2
    return 1
  }
  # But .ai/agent/ directory should exist (for bootstrapper to write into)
  assert_dir_exists "${project_dir}/.ai/agent" ".ai/agent dir should exist"
}

test_local_install_preserves_existing_pm_instructions() {
  local -r source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  local -r project_dir="$(create_mock_project "${_test_tmpdir}/project")"

  # Create existing pm-instructions with custom content (as if created by /bootstrap)
  mkdir -p "${project_dir}/.ai/agent"
  printf '# My custom PM config\n' > "${project_dir}/.ai/agent/pm-instructions.md"

  (
    cd "${project_dir}"
    INSTALL_MODE="local" \
    FORCE=false \
    DRY_RUN=false \
    VERBOSE=false \
    reset_counters
    install_local_files "${source_dir}"
  )

  # Existing pm-instructions.md should be untouched
  local content
  content="$(cat "${project_dir}/.ai/agent/pm-instructions.md")"
  assert_eq "# My custom PM config" "${content}" "Existing pm-instructions should be preserved"
}

test_local_install_updates_shared_files() {
  local -r source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  local -r project_dir="$(create_mock_project "${_test_tmpdir}/project")"

  # Create existing shared files with custom content
  mkdir -p "${project_dir}/doc/templates"
  printf '# My custom handbook\n' > "${project_dir}/doc/documentation-handbook.md"
  printf '# My custom template\n' > "${project_dir}/doc/templates/change-spec-template.md"

  (
    cd "${project_dir}"
    INSTALL_MODE="local" \
    FORCE=false \
    DRY_RUN=false \
    VERBOSE=false \
    reset_counters
    install_local_files "${source_dir}"
  )

  # Shared files SHOULD be updated to upstream content
  local content
  content="$(cat "${project_dir}/doc/documentation-handbook.md")"
  assert_eq "# Documentation Handbook" "${content}" "Shared handbook should be updated"

  content="$(cat "${project_dir}/doc/templates/change-spec-template.md")"
  assert_eq "# Change Spec Template" "${content}" "Shared template should be updated"
}

test_local_install_force_overwrites() {
  local -r source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  local -r project_dir="$(create_mock_project "${_test_tmpdir}/project")"

  # Create existing shared file with different content
  mkdir -p "${project_dir}/doc"
  printf '# My custom handbook\n' > "${project_dir}/doc/documentation-handbook.md"

  # Export vars so subshell inherits them
  INSTALL_MODE="local"
  FORCE=true
  DRY_RUN=false
  VERBOSE=false
  (
    cd "${project_dir}"
    reset_counters
    install_local_files "${source_dir}"
  )
  FORCE=false

  # Shared file SHOULD be overwritten with --force
  local content
  content="$(cat "${project_dir}/doc/documentation-handbook.md")"
  assert_eq "# Documentation Handbook" "${content}" "Handbook should be overwritten with --force"
}

test_local_install_gitignore_entries() {
  local source_dir
  source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  local project_dir
  project_dir="$(create_mock_project "${_test_tmpdir}/project")"

  (
    cd "${project_dir}"
    INSTALL_MODE="local" \
    FORCE=false \
    DRY_RUN=false \
    VERBOSE=false \
    reset_counters
    install_local_files "${source_dir}"
  )

  local content
  content="$(cat "${project_dir}/.gitignore")"
  assert_contains "${content}" ".ai/local/" "Should add .ai/local/ entry"
  assert_contains "${content}" ".ai/local" "Should add .ai/local entry"
}

# ============================================================================
# INTEGRATION TESTS — Global install file copy
# ============================================================================

# Run the real install_global_files for the opencode tool in a fresh shell, so
# the readonly OPENCODE_GLOBAL_DIR is bound from the environment, and print the
# copy counters afterwards as `COUNTERS added=.. updated=.. unchanged=..`.
run_global_install_files() {
  local -r source_dir="$1"
  local -r dest="$2"
  env "OPENCODE_GLOBAL_DIR=${dest}" "ADOS_REPO_DIR=${source_dir}" \
    bash -c '
      source "$1/install.sh"
      TOOL=opencode
      INSTALL_MODE=global
      reset_counters
      install_global_files
      printf "COUNTERS added=%s updated=%s unchanged=%s\n" "${_added}" "${_updated}" "${_unchanged}"
    ' _ "${SCRIPT_DIR}"
}

# Resolve the source directory in a fresh shell where BASH_SOURCE points at a
# copy of install.sh inside the mock root (the script's-own-repo detection).
run_resolve_source_dir() {
  local -r root="$1"
  env -u ADOS_SOURCE_DIR "ADOS_REPO_DIR=${root}/absent-ados-home" \
    bash -c 'source "$1/scripts/install.sh"; resolve_source_dir' _ "${root}"
}

test_global_install_copies_agents() {
  local source_dir
  source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  local global_dir="${_test_tmpdir}/opencode"

  local output
  output="$(run_global_install_files "${source_dir}" "${global_dir}" 2>&1)"

  assert_dir_exists "${global_dir}/agents" "the plural agents destination should be created"
  assert_dir_exists "${global_dir}/commands" "the plural commands destination should be created"
  assert_file_exists "${global_dir}/agents/pm.md" "pm.md should be installed"
  assert_file_exists "${global_dir}/agents/coder.md" "coder.md should be installed"
  assert_file_exists "${global_dir}/agents/reviewer.md" "reviewer.md should be installed"
  assert_file_exists "${global_dir}/commands/run-plan.md" "run-plan.md should be installed"
  assert_file_exists "${global_dir}/commands/commit.md" "commit.md should be installed"
  assert_contains "${output}" "COUNTERS added=5 updated=0 unchanged=0" "five files should be added by name"
  assert_not_contains "${output}" "Agent source directory not found" "the plural agent source should resolve"
}

test_global_install_updates_changed() {
  local source_dir
  source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  local global_dir="${_test_tmpdir}/opencode"
  mkdir -p "${global_dir}/agents"

  # Pre-existing but different file
  printf '# old pm agent\n' > "${global_dir}/agents/pm.md"

  local output
  output="$(run_global_install_files "${source_dir}" "${global_dir}" 2>&1)"

  local content
  content="$(cat "${global_dir}/agents/pm.md")"
  assert_eq "# pm agent" "${content}" "Content should be updated"
  assert_contains "${output}" "updated=1" "exactly one changed source should count as one update"
}

test_global_install_second_run_changes_no_byte() {
  local source_dir
  source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  local global_dir="${_test_tmpdir}/opencode"

  run_global_install_files "${source_dir}" "${global_dir}" >/dev/null 2>&1
  local first_hash
  first_hash="$(find "${global_dir}" -type f -exec sha256sum {} + | sort | sha256sum)"

  local output
  output="$(run_global_install_files "${source_dir}" "${global_dir}" 2>&1)"
  local second_hash
  second_hash="$(find "${global_dir}" -type f -exec sha256sum {} + | sort | sha256sum)"

  assert_eq "${first_hash}" "${second_hash}" "a second run should change no byte"
  assert_contains "${output}" "added=0 updated=0 unchanged=5" "a second run should report zero updates"
}

test_global_install_preserves_unrelated_and_prior_singular_entries() {
  local source_dir
  source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  local global_dir="${_test_tmpdir}/opencode"

  # A pre-seeded unrelated agents/ entry and a prior singular agent/ entry, both
  # adopter-owned, plus a prior singular product copy.
  mkdir -p "${global_dir}/agents" "${global_dir}/agent"
  printf '# my own agent\n' > "${global_dir}/agents/my-own.md"
  printf '# my own prior agent\n' > "${global_dir}/agent/my-own.md"
  printf '# prior pm\n' > "${global_dir}/agent/pm.md"
  local -r own_hash="$(sha256sum "${global_dir}/agents/my-own.md")"
  local -r prior_own_hash="$(sha256sum "${global_dir}/agent/my-own.md")"
  local -r prior_pm_hash="$(sha256sum "${global_dir}/agent/pm.md")"

  local output
  output="$(run_global_install_files "${source_dir}" "${global_dir}" 2>&1)"

  assert_eq "${own_hash}" "$(sha256sum "${global_dir}/agents/my-own.md")" "an unrelated agents/ entry should survive byte-identical"
  assert_eq "${prior_own_hash}" "$(sha256sum "${global_dir}/agent/my-own.md")" "an unrelated prior agent/ entry should survive byte-identical"
  assert_eq "${prior_pm_hash}" "$(sha256sum "${global_dir}/agent/pm.md")" "a prior singular product copy should not be touched"
  assert_not_contains "${output}" "remove " "the installer removes nothing"
}

test_resolve_source_dir_accepts_the_plural_layout() {
  local root="${_test_tmpdir}/repo"
  mkdir -p "${root}/scripts" "${root}/.opencode/agents" "${root}/.opencode/commands"
  printf '# AGENTS\n' > "${root}/AGENTS.md"
  cp "${SCRIPT_DIR}/install.sh" "${root}/scripts/install.sh"

  local resolved
  resolved="$(run_resolve_source_dir "${root}")"

  assert_eq "$(cd "${root}" && pwd -P)" "${resolved}" "the script's-own-repo detection should resolve the plural layout"
}

test_resolve_source_dir_refuses_a_singular_only_layout() {
  local root="${_test_tmpdir}/singular-repo"
  mkdir -p "${root}/scripts" "${root}/.opencode/agent" "${root}/.opencode/command"
  printf '# AGENTS\n' > "${root}/AGENTS.md"
  cp "${SCRIPT_DIR}/install.sh" "${root}/scripts/install.sh"

  local resolved exit_code=0
  resolved="$(run_resolve_source_dir "${root}" 2>/dev/null)" || exit_code=$?

  assert_exit_code 3 "${exit_code}" "a singular-only layout should be refused with the configuration exit"
  assert_eq "" "${resolved}" "a singular-only layout must not resolve a source"
}

# ============================================================================
# BEHAVIOR TESTS — CLI and dry-run
# ============================================================================

test_help_flag() {
  local stdout exit_code=0
  stdout="$("${SCRIPT_DIR}/install.sh" --help 2>&1)" || exit_code=$?
  assert_exit_code 0 "${exit_code}" "Help should succeed"
  assert_contains "${stdout}" "Usage:" "Should show usage"
  assert_contains "${stdout}" "--global" "Should mention global mode"
  assert_contains "${stdout}" "--local" "Should mention local mode"
  # The help names the plural destinations and no singular one (TC-GH418-025).
  assert_contains "${stdout}" "~/.config/opencode/agents/" "Should name the global agents destination"
  assert_contains "${stdout}" "~/.config/opencode/commands/" "Should name the global commands destination"
  # --local installs no OpenCode definitions (F-5 ruling): no local destination row.
  assert_not_contains "${stdout}" "local:  ./" "Should claim no local destination row"
  assert_not_contains "${stdout}" "opencode/agent/" "Should not name a singular agents destination"
  assert_not_contains "${stdout}" "opencode/command/" "Should not name a singular commands destination"
}

test_version_flag() {
  local stdout exit_code=0
  stdout="$("${SCRIPT_DIR}/install.sh" --version 2>&1)" || exit_code=$?
  assert_exit_code 0 "${exit_code}" "Version should succeed"
  assert_contains "${stdout}" "ados-install" "Should show app name"
  assert_contains "${stdout}" "2.0.0" "Should show version"
}

test_unknown_option() {
  local stdout exit_code=0
  stdout="$("${SCRIPT_DIR}/install.sh" --bogus 2>&1)" || exit_code=$?
  assert_exit_code 2 "${exit_code}" "Unknown option should exit 2"
}

test_local_dry_run() {
  local source_dir
  source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  local project_dir
  project_dir="$(create_mock_project "${_test_tmpdir}/project")"

  local stdout exit_code=0
  stdout="$(
    cd "${project_dir}" && \
    ADOS_SOURCE_DIR="${source_dir}" \
    "${SCRIPT_DIR}/install.sh" --local --dry-run 2>&1
  )" || exit_code=$?

  assert_exit_code 0 "${exit_code}" "Dry-run should succeed"
  assert_contains "${stdout}" "DRY-RUN" "Output should contain DRY-RUN"

  # No files should have been created
  [[ ! -f "${project_dir}/doc/documentation-handbook.md" ]] || {
    printf '  File should not exist in dry-run mode\n' >&2
    return 1
  }
}

test_local_requires_git_dir() {
  # Deterministic: create a real git repo and run --local from a subdirectory
  # (no .git in CWD). This reliably hits the "Not a repository root" branch
  # regardless of where TMPDIR lives. (Previously the result depended on
  # whether TMPDIR itself sat inside a git repo.)
  local repo="${_test_tmpdir}/repo"
  mkdir -p "${repo}/subdir"
  git -C "${repo}" init -q

  local stdout exit_code=0
  stdout="$(
    cd "${repo}/subdir" && \
    ADOS_SOURCE_DIR="${_test_tmpdir}" \
    "${SCRIPT_DIR}/install.sh" --local 2>&1
  )" || exit_code=$?

  assert_exit_code 2 "${exit_code}" "Should fail when not at git root"
  assert_contains "${stdout}" "Not a repository root" "Should mention not a repository root"
}

# ============================================================================
# INTEGRATION TESTS — New file installation (guides, decisions, rules)
# ============================================================================

test_local_install_creates_guides() {
  local source_dir
  source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  local project_dir
  project_dir="$(create_mock_project "${_test_tmpdir}/project")"

  (
    cd "${project_dir}"
    INSTALL_MODE="local" FORCE=false DRY_RUN=false VERBOSE=false
    reset_counters
    install_local_files "${source_dir}"
  )

  # Check all marker-derived guide files were created
  assert_file_exists "${project_dir}/doc/guides/change-lifecycle.md"
  assert_file_exists "${project_dir}/doc/guides/claude-code-setup.md"
  assert_file_exists "${project_dir}/doc/guides/copywriting.md"
  assert_file_exists "${project_dir}/doc/guides/decision-making.md"
  assert_file_exists "${project_dir}/doc/guides/decision-records-management.md"
  assert_file_exists "${project_dir}/doc/guides/external-researcher-setup.md"
  assert_file_exists "${project_dir}/doc/guides/meeting-preparation-and-summarization.md"
  assert_file_exists "${project_dir}/doc/guides/onboarding-existing-project.md"
  assert_file_exists "${project_dir}/doc/guides/opencode-agents-and-commands-guide.md"
  assert_file_exists "${project_dir}/doc/guides/opencode-model-configuration.md"
  assert_file_exists "${project_dir}/doc/guides/pr-platform-integration.md"
  assert_file_exists "${project_dir}/doc/guides/unified-change-convention-tracker-agnostic-specification.md"
}

test_local_install_creates_decision_stubs() {
  local source_dir
  source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  local project_dir
  project_dir="$(create_mock_project "${_test_tmpdir}/project")"

  (
    cd "${project_dir}"
    INSTALL_MODE="local" FORCE=false DRY_RUN=false VERBOSE=false
    reset_counters
    install_local_files "${source_dir}"
  )

  assert_file_exists "${project_dir}/doc/decisions/README.md"
  # decisions/00-index.md is `project-generated` (regenerated per-repo per GH-63)
  # and is NOT installed (PR #74 review C3).
  [[ ! -f "${project_dir}/doc/decisions/00-index.md" ]] || {
    printf '  decisions/00-index.md must NOT be installed (project-generated)\n' >&2
    return 1
  }
}

test_local_install_creates_rules_index() {
  local source_dir
  source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  local project_dir
  project_dir="$(create_mock_project "${_test_tmpdir}/project")"

  (
    cd "${project_dir}"
    INSTALL_MODE="local" FORCE=false DRY_RUN=false VERBOSE=false
    reset_counters
    install_local_files "${source_dir}"
  )

  assert_dir_exists "${project_dir}/.ai/rules"
  assert_file_exists "${project_dir}/.ai/rules/README.md"
}

test_local_install_updates_guides() {
  local source_dir
  source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  local project_dir
  project_dir="$(create_mock_project "${_test_tmpdir}/project")"

  # Create project with old guide content
  mkdir -p "${project_dir}/doc/guides"
  printf '# Old Lifecycle\n' > "${project_dir}/doc/guides/change-lifecycle.md"
  printf '# Old Copywriting\n' > "${project_dir}/doc/guides/copywriting.md"

  (
    cd "${project_dir}"
    INSTALL_MODE="local" FORCE=false DRY_RUN=false VERBOSE=false
    reset_counters
    install_local_files "${source_dir}"
  )

  # Guides are updatable — should be content-synced to upstream (now frontmatter + heading)
  local content
  content="$(cat "${project_dir}/doc/guides/change-lifecycle.md")"
  assert_contains "${content}" "ados_distribution: redistributable" "Guide should be synced to upstream (marker present)"
  assert_contains "${content}" "# Change Lifecycle" "Guide should be synced to upstream (heading present)"

  content="$(cat "${project_dir}/doc/guides/copywriting.md")"
  assert_contains "${content}" "ados_distribution: redistributable" "Guide should be synced to upstream (marker present)"
  assert_contains "${content}" "# Copywriting" "Guide should be synced to upstream (heading present)"
}

# ============================================================================
# INTEGRATION TESTS — Recursive templates + marker-driven skip (GH-67)
# ============================================================================

test_local_install_decision_making_blueprint_yaml_internal() {
  local source_dir project_dir
  source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  project_dir="$(create_mock_project "${_test_tmpdir}/project")"

  (
    cd "${project_dir}"
    INSTALL_MODE="local" FORCE=false DRY_RUN=false VERBOSE=false
    reset_counters
    install_local_files "${source_dir}"
  )

  # decision-making.md installs — closes the #62 omission (AC-F2-4 / AC-F7-1).
  assert_file_exists "${project_dir}/doc/guides/decision-making.md" "decision-making.md should install"
  # Recursive templates: a nested blueprint + a YAML register install (AC-F2-2).
  assert_file_exists "${project_dir}/doc/templates/blueprints/code-review-instructions--example.md" "blueprint should install recursively"
  assert_file_exists "${project_dir}/doc/templates/register-template.yaml" "yaml register should install"
  # An internal-marked guide must NOT install (AC-F2-3).
  [[ ! -f "${project_dir}/doc/guides/adding-tool-support.md" ]] || {
    printf '  internal guide adding-tool-support.md should NOT be installed\n' >&2
    return 1
  }
}

# TC-DIST-001 (GH-268, AC-F7-1): the range gate is a registered delivery script,
# installed executable and byte-identical, and refreshed on re-install.
test_local_install_delivery_gate_script() {
  local -r source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  local project_dir
  project_dir="$(create_mock_project "${_test_tmpdir}/project")"

  # Static registration: the declared delivery set carries the gate.
  local registered=false entry
  for entry in "${ADOS_DELIVERY_SCRIPTS[@]}"; do
    [[ "${entry}" == "scripts/lint-commit-range.sh" ]] && registered=true
  done
  assert_eq "true" "${registered}" "ADOS_DELIVERY_SCRIPTS must declare scripts/lint-commit-range.sh"

  # Run 1: install.
  (
    cd "${project_dir}"
    # shellcheck disable=SC2034  # config env read by the sourced install_local_files
    INSTALL_MODE="local" FORCE=false DRY_RUN=false VERBOSE=false
    reset_counters
    install_local_files "${source_dir}"
  )

  assert_file_exists "${project_dir}/scripts/lint-commit-range.sh" "gate must be installed"
  [[ -x "${project_dir}/scripts/lint-commit-range.sh" ]] || {
    printf '  Installed gate is not executable\n' >&2
    return 1
  }
  cmp -s "${source_dir}/scripts/lint-commit-range.sh" "${project_dir}/scripts/lint-commit-range.sh" || {
    printf '  Installed gate is not byte-identical to the source\n' >&2
    return 1
  }

  # Run 2: a locally modified installed copy is refreshed (updatable semantics).
  printf '# locally modified\n' > "${project_dir}/scripts/lint-commit-range.sh"
  (
    cd "${project_dir}"
    # shellcheck disable=SC2034  # config env read by the sourced install_local_files
    INSTALL_MODE="local" FORCE=false DRY_RUN=false VERBOSE=false
    reset_counters
    install_local_files "${source_dir}"
  )
  cmp -s "${source_dir}/scripts/lint-commit-range.sh" "${project_dir}/scripts/lint-commit-range.sh" || {
    printf '  Re-install did not refresh the modified gate\n' >&2
    return 1
  }
}

test_local_install_idempotent_content_sync() {
  local source_dir project_dir snapshot
  source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  project_dir="$(create_mock_project "${_test_tmpdir}/project")"

  # Run 1: install.
  (
    cd "${project_dir}"
    INSTALL_MODE="local" FORCE=false DRY_RUN=false VERBOSE=false
    reset_counters
    install_local_files "${source_dir}"
  )

  # Snapshot the installed tree (content-sync baseline).
  snapshot="${_test_tmpdir}/snapshot"
  mkdir -p "${snapshot}"
  cp -r "${project_dir}/doc" "${snapshot}/doc"
  cp -r "${project_dir}/.ai/rules" "${snapshot}/rules"
  cp "${project_dir}/.gitignore" "${snapshot}/.gitignore" 2>/dev/null || printf '' > "${snapshot}/.gitignore"

  # Run 2: re-install. Content-sync must leave identical files untouched (NFR-5 / AC-F6-1).
  (
    cd "${project_dir}"
    # shellcheck disable=SC2034  # config env read by the sourced install_local_files
    INSTALL_MODE="local" FORCE=false DRY_RUN=false VERBOSE=false
    reset_counters
    install_local_files "${source_dir}"
  )

  # The second run must produce a byte-identical, deterministic tree.
  diff -r "${snapshot}/doc" "${project_dir}/doc" >/dev/null
  assert_exit_code 0 "$?" "doc/ tree must be identical after re-run (content-sync)"
  diff -r "${snapshot}/rules" "${project_dir}/.ai/rules" >/dev/null
  assert_exit_code 0 "$?" ".ai/rules/ tree must be identical after re-run"
  diff -q "${snapshot}/.gitignore" "${project_dir}/.gitignore" >/dev/null
  assert_exit_code 0 "$?" ".gitignore must be identical after re-run"
}

# ============================================================================
# INTEGRATION TESTS — User-modifiable files (install once, preserve local edits)
# ============================================================================

test_local_install_user_modifiable_first_run() {
  local source_dir project_dir
  source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  project_dir="$(create_mock_project "${_test_tmpdir}/project")"

  (
    cd "${project_dir}"
    INSTALL_MODE="local" FORCE=false DRY_RUN=false VERBOSE=false
    reset_counters
    install_local_files "${source_dir}"
  )

  # First run: user-modifiable files are installed (absent -> add path).
  assert_file_exists "${project_dir}/doc/00-index.md" "00-index.md installed on first run"
  local content
  content="$(cat "${project_dir}/doc/00-index.md")"
  assert_eq "# Doc Index" "${content}" "First-run content should match upstream"
}

test_local_install_user_modifiable_preserved_when_differs() {
  local source_dir project_dir
  source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  project_dir="$(create_mock_project "${_test_tmpdir}/project")"

  # Pre-create with locally-customized content (differs from upstream).
  mkdir -p "${project_dir}/doc"
  printf '# My Custom Doc Index\n' > "${project_dir}/doc/00-index.md"

  (
    cd "${project_dir}"
    INSTALL_MODE="local" FORCE=false DRY_RUN=false VERBOSE=false
    reset_counters
    install_local_files "${source_dir}"
  )

  # Non-interactive, non-force: local edits must be PRESERVED (skip branch).
  local content
  content="$(cat "${project_dir}/doc/00-index.md")"
  assert_eq "# My Custom Doc Index" "${content}" "Locally modified user-modifiable file must be preserved"
}

test_local_install_user_modifiable_force_overwrites() {
  local source_dir project_dir
  source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  project_dir="$(create_mock_project "${_test_tmpdir}/project")"

  mkdir -p "${project_dir}/doc"
  printf '# My Custom Doc Index\n' > "${project_dir}/doc/00-index.md"

  (
    cd "${project_dir}"
    # shellcheck disable=SC2034  # config env read by sourced install_local_files
    INSTALL_MODE="local" FORCE=true DRY_RUN=false VERBOSE=false
    reset_counters
    install_local_files "${source_dir}"
  )

  # --force overwrites user-modifiable files unconditionally.
  local content
  content="$(cat "${project_dir}/doc/00-index.md")"
  assert_eq "# Doc Index" "${content}" "User-modifiable file overwritten with --force"
}

test_local_install_user_modifiable_interactive_accept() {
  local source_dir project_dir
  source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  project_dir="$(create_mock_project "${_test_tmpdir}/project")"

  # Only doc/00-index.md pre-exists and differs -> exactly one prompt is issued.
  mkdir -p "${project_dir}/doc"
  printf '# My Custom Doc Index\n' > "${project_dir}/doc/00-index.md"

  printf 'y\n' | (
    cd "${project_dir}"
    # shellcheck disable=SC2034  # config env read by sourced install_local_files
    INSTALL_MODE="local" FORCE=false INTERACTIVE=true DRY_RUN=false VERBOSE=false
    reset_counters
    install_local_files "${source_dir}"
  )

  local content
  content="$(cat "${project_dir}/doc/00-index.md")"
  assert_eq "# Doc Index" "${content}" "Interactive 'y' overwrites user-modifiable file"
}

test_local_install_user_modifiable_interactive_reject() {
  local source_dir project_dir
  source_dir="$(create_mock_ados_source "${_test_tmpdir}/ados-source")"
  project_dir="$(create_mock_project "${_test_tmpdir}/project")"

  mkdir -p "${project_dir}/doc"
  printf '# My Custom Doc Index\n' > "${project_dir}/doc/00-index.md"

  printf 'n\n' | (
    cd "${project_dir}"
    # shellcheck disable=SC2034  # config env read by sourced install_local_files
    INSTALL_MODE="local" FORCE=false INTERACTIVE=true DRY_RUN=false VERBOSE=false
    reset_counters
    install_local_files "${source_dir}"
  )

  local content
  content="$(cat "${project_dir}/doc/00-index.md")"
  assert_eq "# My Custom Doc Index" "${content}" "Interactive 'n' preserves user-modifiable file"
}

# ============================================================================
# INTEGRATION TESTS — Interactive mode
# ============================================================================

test_interactive_flag_parsed() {
  local stdout exit_code=0
  stdout="$("${SCRIPT_DIR}/install.sh" --help 2>&1)" || exit_code=$?
  assert_exit_code 0 "${exit_code}"
  assert_contains "${stdout}" "--interactive" "Should document interactive flag"
}

test_no_fetch_flag_parsed() {
  local stdout exit_code=0
  stdout="$("${SCRIPT_DIR}/install.sh" --help 2>&1)" || exit_code=$?
  assert_exit_code 0 "${exit_code}"
  assert_contains "${stdout}" "--no-fetch" "Should document no-fetch flag"
}

test_prompt_diff_overwrite_accept() {
  local src="${_test_tmpdir}/src.md"
  local dest="${_test_tmpdir}/dest.md"
  printf '# New content\n' > "${src}"
  printf '# Old content\n' > "${dest}"

  # Simulate "y" answer
  local result=0
  printf 'y\n' | prompt_diff_overwrite "${src}" "${dest}" "test.md" || result=$?
  assert_eq "0" "${result}" "Should return 0 on 'y'"
}

test_prompt_diff_overwrite_reject() {
  local src="${_test_tmpdir}/src.md"
  local dest="${_test_tmpdir}/dest.md"
  printf '# New content\n' > "${src}"
  printf '# Old content\n' > "${dest}"

  local result=0
  printf 'n\n' | prompt_diff_overwrite "${src}" "${dest}" "test.md" || result=$?
  assert_eq "1" "${result}" "Should return 1 on 'n'"
}

test_interactive_mode_with_accept() {
  local src="${_test_tmpdir}/src.md"
  local dest="${_test_tmpdir}/dest.md"
  printf '# New content\n' > "${src}"
  printf '# Old content\n' > "${dest}"

  INSTALL_MODE="local"
  FORCE=false
  INTERACTIVE=true
  reset_counters

  # Feed "y" via here-string (NOT a pipe): a pipe would run copy_file_with_diff
  # in a subshell and lose the _updated counter increment.
  copy_file_with_diff "${src}" "${dest}" "test.md" <<< 'y'

  assert_eq "1" "${_updated}" "Should count as updated"
  local content
  content="$(cat "${dest}")"
  assert_eq "# New content" "${content}" "Content should be updated"
  INTERACTIVE=false
}

test_interactive_mode_with_reject() {
  local src="${_test_tmpdir}/src.md"
  local dest="${_test_tmpdir}/dest.md"
  printf '# New content\n' > "${src}"
  printf '# Old content\n' > "${dest}"

  # shellcheck disable=SC2034  # config env read by the sourced copy_file_with_diff
  INSTALL_MODE="local"
  # shellcheck disable=SC2034
  FORCE=false
  INTERACTIVE=true
  reset_counters

  # Feed "n" via here-string (NOT a pipe) so counters stay in this shell.
  copy_file_with_diff "${src}" "${dest}" "test.md" <<< 'n'

  assert_eq "1" "${_unchanged}" "Should count as unchanged"
  local content
  content="$(cat "${dest}")"
  assert_eq "# Old content" "${content}" "Content should NOT be updated"
  # shellcheck disable=SC2034  # reset; read by sourced install functions
  INTERACTIVE=false
}

# ============================================================================
# INTEGRATION TESTS — Auto-fetch
# ============================================================================

test_auto_fetch_skips_with_no_fetch() {
  local source_dir="${_test_tmpdir}/source"
  mkdir -p "${source_dir}/.git"

  NO_FETCH=true
  VERBOSE=true
  local output
  output="$(auto_fetch_source "${source_dir}" 2>&1)"
  # shellcheck disable=SC2034  # reset; read by sourced auto_fetch_source
  NO_FETCH=false
  VERBOSE=false

  assert_contains "${output}" "no-fetch" "Should mention --no-fetch in skip message"
}

test_auto_fetch_skips_explicit_source() {
  local source_dir="${_test_tmpdir}/source"
  mkdir -p "${source_dir}"

  local saved="${ADOS_SOURCE_DIR:-}"
  ADOS_SOURCE_DIR="${source_dir}"
  VERBOSE=true
  local output
  output="$(auto_fetch_source "${source_dir}" 2>&1)"
  # shellcheck disable=SC2034  # reset; read by sourced install functions
  VERBOSE=false
  if [[ -n "${saved}" ]]; then
    ADOS_SOURCE_DIR="${saved}"
  else
    unset ADOS_SOURCE_DIR
  fi

  assert_contains "${output}" "ADOS_SOURCE_DIR" "Should mention ADOS_SOURCE_DIR in skip message"
}

# ============================================================================
# --TOOL FLAG TESTS
# ============================================================================

test_tool_opencode_flag() {
  # Reset TOOL to default before test
  TOOL="opencode"
  
  parse_args --tool opencode
  assert_eq "opencode" "${TOOL}" "TOOL should be opencode"
}

test_tool_claude_flag() {
  # Reset TOOL to default before test
  TOOL="opencode"
  
  parse_args --tool claude
  assert_eq "claude" "${TOOL}" "TOOL should be claude"
}

test_tool_all_flag() {
  # Reset TOOL to default before test
  TOOL="opencode"
  
  parse_args --tool all
  assert_eq "all" "${TOOL}" "TOOL should be all"
}

test_tool_invalid_flag() {
  # Reset TOOL to default before test
  TOOL="opencode"
  
  local exit_code=0
  # parse_args calls die() on invalid tool, which exits
  (parse_args --tool invalid 2>/dev/null) || exit_code=$?
  
  # Should exit with error code 2 (usage error from die())
  assert_exit_code "${EXIT_USAGE}" "${exit_code}" "Should exit with usage error for invalid tool"
}


# ============================================================================
# THE MANAGED-ARTIFACT GUARD (GH-346 F-14, AC-F14-1)
# ============================================================================

# Create a source tree the launcher step can resolve, plus a fake bun that
# answers `--print-install-path` and nothing else.
create_launcher_fixture() {
  local -r base="$1"
  mkdir -p "${base}/source/packages/cli/bin" "${base}/bin" "${base}/uhome"
  printf '#!/usr/bin/env bun\n' > "${base}/source/packages/cli/bin/jaiship.ts"
  cat > "${base}/bin/bun" <<'FAKE_BUN'
#!/usr/bin/env bash
if [[ "$*" == *"--print-install-path"* ]]; then
  printf '%s\n' "~/.fake-product/bin/fake-product"
  exit 0
fi
exit 0
FAKE_BUN
  chmod +x "${base}/bin/bun"
}

# Run the launcher step with the fixture's PATH and HOME; answer its exit code.
run_launcher_step() {
  local -r base="$1"
  PATH="${base}/bin:${PATH}" HOME="${base}/uhome" \
    install_local_launcher "${base}/source" 2>&1
}

test_launcher_guard_refuses_foreign_content_without_a_record() {
  local -r base="${_test_tmpdir}/guard-norecord"
  create_launcher_fixture "${base}"
  local -r install_path="${base}/uhome/.fake-product/bin/fake-product"
  mkdir -p "$(dirname "${install_path}")"
  printf '#!/usr/bin/env bash\nexit 0\n' > "${install_path}"
  local -r before="$(cat "${install_path}")"
  local output exit_code=0
  output="$(run_launcher_step "${base}")" || exit_code=$?
  assert_exit_code "${EXIT_CONFIG}" "${exit_code}" "the record-free state still refuses"
  assert_contains "${output}" "refusing:" "the refusal is classified and named"
  assert_contains "${output}" "install" "the refusal names the lifecycle command"
  assert_eq "${before}" "$(cat "${install_path}")" "the content is byte-untouched"
  assert_eq "" "$(ls -A "${base}/uhome/.fake-product/bin" | grep -v '^fake-product$' || true)" "no launcher or staging file is written"
}

test_launcher_guard_refuses_the_installed_artifact_under_a_current_record() {
  local -r base="${_test_tmpdir}/guard-current"
  create_launcher_fixture "${base}"
  local -r install_path="${base}/uhome/.fake-product/bin/fake-product"
  mkdir -p "$(dirname "${install_path}")"
  printf '\177ELF fixture artifact\n' > "${install_path}"
  local -r before="$(cat "${install_path}")"
  printf '{"schemaVersion":"install.record.v1"}\n' > "${base}/uhome/.fake-product/install.json"
  local output exit_code=0
  output="$(run_launcher_step "${base}")" || exit_code=$?
  assert_exit_code "${EXIT_CONFIG}" "${exit_code}" "a current record does not weaken the guard"
  assert_contains "${output}" "refusing:" "the refusal is classified"
  assert_eq "${before}" "$(cat "${install_path}")" "the artifact is byte-untouched"
}

test_launcher_guard_refuses_after_the_record_is_deleted_or_damaged() {
  local -r base="${_test_tmpdir}/guard-damaged"
  create_launcher_fixture "${base}"
  local -r install_path="${base}/uhome/.fake-product/bin/fake-product"
  mkdir -p "$(dirname "${install_path}")"
  printf '\177ELF fixture artifact\n' > "${install_path}"
  printf '{ damaged\n' > "${base}/uhome/.fake-product/install.json"
  local output exit_code=0
  output="$(run_launcher_step "${base}")" || exit_code=$?
  assert_exit_code "${EXIT_CONFIG}" "${exit_code}"
  assert_contains "${output}" "refusing:"
  rm -f "${base}/uhome/.fake-product/install.json"
  exit_code=0
  output="$(run_launcher_step "${base}")" || exit_code=$?
  assert_exit_code "${EXIT_CONFIG}" "${exit_code}" "the record-free state refuses too"
}

test_launcher_guard_allows_the_absent_path_and_the_delivered_launcher() {
  local -r base="${_test_tmpdir}/guard-allow"
  create_launcher_fixture "${base}"
  local output exit_code=0
  output="$(run_launcher_step "${base}")" || exit_code=$?
  assert_exit_code 0 "${exit_code}" "an absent path is written as delivered"
  local -r install_path="${base}/uhome/.fake-product/bin/fake-product"
  assert_file_exists "${install_path}"
  assert_contains "$(cat "${install_path}")" "# Installed by the local install"
  # A second run over the delivered launcher is the delivered no-op.
  local -r before="$(cat "${install_path}")"
  output="$(run_launcher_step "${base}")" || exit_code=$?
  assert_exit_code 0 "${exit_code}" "the delivered launcher is still owned by this step"
  assert_eq "${before}" "$(cat "${install_path}")"
}

# ============================================================================
# GLOBAL MODE: BRANCH, DELEGATION, AND THE SEED GATE (GH-415 F-9, F-10)
# ============================================================================

# A scratch global fixture: a stub `git`, a stub `bun`, a mock checkout the stub
# clone copies, a scratch HOME, and the stub state the arms need.
create_global_fixture() {
  local -r base="$1"
  mkdir -p "${base}/bin" "${base}/uhome" "${base}/mock" "${base}/logs"
  mkdir -p "${base}/mock/.opencode/agents" "${base}/mock/.opencode/commands"
  mkdir -p "${base}/mock/packages/cli/bin" "${base}/mock/.ados-claude/agents"
  printf '#!/usr/bin/env bun\n' > "${base}/mock/packages/cli/bin/jaiship.ts"
  printf '# pm agent\n' > "${base}/mock/.opencode/agents/pm.md"
  printf '# coder agent\n' > "${base}/mock/.opencode/agents/coder.md"
  printf '# commit command\n' > "${base}/mock/.opencode/commands/commit.md"
  printf '# a claude-only agent\n' > "${base}/mock/.ados-claude/agents/claude-only.md"

  cat > "${base}/bin/bun" <<'FAKE_BUN'
#!/usr/bin/env bash
if [[ "${STUB_BUN_BROKEN:-}" == "1" ]]; then
  exit 1
fi
if [[ "$*" == *"--print-install-path"* ]]; then
  printf '%s\n' "~/.fake-product/bin/fake-product"
  exit 0
fi
exit 0
FAKE_BUN
  chmod +x "${base}/bin/bun"

  cat > "${base}/bin/git" <<'FAKE_GIT'
#!/usr/bin/env bash
set -u
printf '%s\n' "$*" >> "${STUB_GIT_LOG:?}"
if [[ "${1:-}" == "clone" ]]; then
  dest=""
  branch="main"
  prev=""
  for arg in "$@"; do
    if [[ "${prev}" == "--branch" ]]; then branch="${arg}"; fi
    prev="${arg}"
    dest="${arg}"
  done
  mkdir -p "${dest}/.git"
  cp -R "${STUB_CHECKOUT}/." "${dest}/"
  printf '%s' "${branch}" > "${dest}/.git/STUB_BRANCH"
  printf '%s\n' "${STUB_HEAD}" > "${dest}/.git/STUB_HEAD"
  exit 0
fi
dir="."
if [[ "${1:-}" == "-C" ]]; then
  dir="$2"
  shift 2
fi
case "${1:-}" in
  rev-parse)
    case "${2:-}" in
      --abbrev-ref) cat "${dir}/.git/STUB_BRANCH" 2>/dev/null || printf 'main-tools\n' ;;
      --short) printf '123456789\n' ;;
      *) cat "${dir}/.git/STUB_HEAD" 2>/dev/null || printf '%s\n' "${STUB_HEAD}" ;;
    esac
    exit 0
    ;;
  fetch|checkout|pull) exit 0 ;;
esac
exit 0
FAKE_GIT
  chmod +x "${base}/bin/git"
}

STUB_HEAD="4bc7b61a2c3d4e5f60718293a4b5c6d7e8f90123"

# Run the real global install in a fresh shell over the fixture, with the stub
# tools first on PATH; answer its output (stderr merged).
run_global() {
  local -r base="$1"
  shift
  env HOME="${base}/uhome" \
      PATH="${base}/bin:${PATH}" \
      ADOS_HOME="${base}/ados" \
      ADOS_REPO_DIR="${base}/ados/repo" \
      ADOS_REPO_URL="https://example.invalid/ados.git" \
      OPENCODE_GLOBAL_DIR="${base}/uhome/.config/opencode" \
      CLAUDE_GLOBAL_DIR="${base}/uhome/.claude" \
      STUB_GIT_LOG="${base}/logs/git.log" \
      STUB_CHECKOUT="${base}/mock" \
      STUB_HEAD="${STUB_HEAD}" \
      bash -c 'source "$1/install.sh"; shift; main --global "$@"' _ "${SCRIPT_DIR}" "$@" 2>&1
}

# Place an executable artifact stub at the checkout's dist path, answering a
# build token and writing a marker on `install`.
place_artifact_stub() {
  local -r base="$1" token="$2"
  mkdir -p "${base}/mock/dist"
  cat > "${base}/mock/dist/fake-product" <<ARTIFACT
#!/usr/bin/env bash
if [[ "\${1:-}" == "--version" ]]; then
  printf 'fake-product 0.0.0 (build ${token})\n'
  exit 0
fi
if [[ "\${1:-}" == "install" ]]; then
  printf 'delegated\n' > "${base}/logs/delegated.marker"
  exit 0
fi
exit 0
ARTIFACT
  chmod +x "${base}/mock/dist/fake-product"
}

# Place content at the brand install path (what the probe resolves).
place_install_path_content() {
  local -r base="$1" content="$2" mode="${3:-755}"
  local -r install_path="${base}/uhome/.fake-product/bin/fake-product"
  mkdir -p "$(dirname "${install_path}")"
  printf '%s' "${content}" > "${install_path}"
  chmod "${mode}" "${install_path}"
}

test_global_default_branch_is_main_tools_and_reported() {
  local -r base="${_test_tmpdir}/global-branch-default"
  create_global_fixture "${base}"
  local output
  output="$(run_global "${base}")"
  assert_contains "${output}" "Branch:             main-tools" "the default branch is reported"
  assert_contains "${output}" "Commit:             ${STUB_HEAD}" "the resulting commit is reported"
  assert_contains "$(cat "${base}/logs/git.log")" "--branch main-tools" "the clone names main-tools"
  assert_contains "${output}" "Bootstrap state" "the bootstrap state is reported"
}

test_global_branch_main_selects_the_public_baseline() {
  local -r base="${_test_tmpdir}/global-branch-main"
  create_global_fixture "${base}"
  local output
  output="$(run_global "${base}" --branch main)"
  assert_contains "${output}" "Branch:             main"
  assert_contains "$(cat "${base}/logs/git.log")" "--branch main"
  # The short spelling behaves the same on a fresh fixture.
  local -r base2="${_test_tmpdir}/global-branch-main-short"
  create_global_fixture "${base2}"
  local output2
  output2="$(run_global "${base2}" -b main)"
  assert_contains "${output2}" "Branch:             main"
  assert_contains "$(cat "${base2}/logs/git.log")" "--branch main"
}

test_global_ados_branch_env_selects() {
  local -r base="${_test_tmpdir}/global-branch-env"
  create_global_fixture "${base}"
  local output
  output="$(env ADOS_BRANCH=main bash -c "
    HOME='${base}/uhome' PATH='${base}/bin:${PATH}' ADOS_HOME='${base}/ados' \\
    ADOS_REPO_DIR='${base}/ados/repo' ADOS_REPO_URL='https://example.invalid/ados.git' \\
    OPENCODE_GLOBAL_DIR='${base}/uhome/.config/opencode' CLAUDE_GLOBAL_DIR='${base}/uhome/.claude' \\
    STUB_GIT_LOG='${base}/logs/git.log' STUB_CHECKOUT='${base}/mock' STUB_HEAD='${STUB_HEAD}' \\
    bash -c 'source \"\$1/install.sh\"; do_global_install' _ '${SCRIPT_DIR}' 2>&1")"
  assert_contains "${output}" "Branch:             main"
  assert_contains "$(cat "${base}/logs/git.log")" "--branch main"
}

test_global_one_declared_default_branch() {
  local declarations
  declarations="$(grep -c '^readonly ADOS_DEFAULT_BRANCH="main-tools"$' "${SCRIPT_DIR}/install.sh" || true)"
  assert_eq "1" "${declarations}" "exactly one default-branch declaration"
  # Every raw URL in the script derives from that constant.
  local raw_urls
  raw_urls="$(grep -n 'raw.githubusercontent.com' "${SCRIPT_DIR}/install.sh" || true)"
  assert_contains "${raw_urls}" '${ADOS_DEFAULT_BRANCH}' "the raw URL derives from the declared default"
  assert_not_contains "${raw_urls}" '/main/' "no raw URL keeps a second literal"
  # The help's own one-liner fetches the declared default and keeps the override.
  local -r help_text="$(bash "${SCRIPT_DIR}/install.sh" --help 2>&1)"
  assert_contains "${help_text}" "raw.githubusercontent.com/juliusz-cwiakalski/agentic-delivery-os/main-tools/scripts/install.sh"
  assert_contains "${help_text}" "-b feat/my-branch" "a branch override example is documented"
}

test_global_help_states_the_declared_facts() {
  local -r help_text="$(bash "${SCRIPT_DIR}/install.sh" --help 2>&1)"
  assert_contains "${help_text}" "default: main-tools" "the default branch is stated"
  assert_contains "${help_text}" "main selects the public baseline" "the public baseline is stated"
  assert_contains "${help_text}" "ADOS_BRANCH" "the selector is stated"
  assert_contains "${help_text}" "OPENCODE_GLOBAL_DIR when set, otherwise" "the destination root is stated"
  assert_contains "${help_text}" "<home>/.config/opencode" "the home default is stated"
  assert_contains "${help_text}" "by name only" "the copy rule is stated"
  assert_contains "${help_text}" "nothing is ever deleted" "the no-delete rule is stated"
  assert_contains "${help_text}" "only the selected harness's" "the selected-harness rule is stated"
  assert_not_contains "${help_text}" "(default: main)" "no stale default string survives"
}

test_global_delegates_to_an_equal_artifact() {
  local -r base="${_test_tmpdir}/global-delegate"
  create_global_fixture "${base}"
  place_artifact_stub "${base}" "${STUB_HEAD:0:7}"
  local output
  output="$(run_global "${base}")"
  assert_file_exists "${base}/logs/delegated.marker" "the equal artifact's install ran"
  assert_contains "${output}" "Delegating to the checkout's compiled artifact"
  assert_not_contains "${output}" "Bootstrap state" "no seed follows a delegation"
  assert_contains "${output}" "installed the artifact and the definitions"
}

test_global_delegates_on_a_dirty_token() {
  local -r base="${_test_tmpdir}/global-delegate-dirty"
  create_global_fixture "${base}"
  place_artifact_stub "${base}" "${STUB_HEAD:0:7}-dirty"
  run_global "${base}" >/dev/null
  assert_file_exists "${base}/logs/delegated.marker" "-dirty is the same revision"
}

test_global_does_not_delegate_a_stale_artifact() {
  local -r base="${_test_tmpdir}/global-delegate-stale"
  create_global_fixture "${base}"
  place_artifact_stub "${base}" "fffffff"
  local output
  output="$(run_global "${base}")"
  [[ ! -f "${base}/logs/delegated.marker" ]] || {
    printf '  a stale artifact must not install\n' >&2
    _current_test_failed=1
    return 1
  }
  assert_contains "${output}" "bun run build:binary" "the rebuild is named"
  # The nine-character --short is present but irrelevant: delegation is a prefix
  # test over the full HEAD, never a --short string equality.
  assert_contains "${output}" "Bootstrap state"
}

test_global_seeds_when_no_artifact_and_no_managed_install() {
  local -r base="${_test_tmpdir}/global-seed"
  create_global_fixture "${base}"
  printf '# my own agent\n' > "${base}/mock/.opencode/agents/my-own.md"
  local output
  output="$(run_global "${base}")"
  local -r dest="${base}/uhome/.config/opencode"
  assert_file_exists "${dest}/agents/pm.md" "the agent set is seeded by name"
  assert_file_exists "${dest}/commands/commit.md" "the command set is seeded by name"
  assert_file_exists "${dest}/agents/my-own.md" "a non-product name is retained"
  assert_contains "${output}" "bun run build:binary" "the build command is named"
  assert_contains "${output}" "no managed install was detected"
  assert_contains "${output}" "Branch:             main-tools"
  assert_contains "${output}" "Commit:             ${STUB_HEAD}"
  # A second run changes no byte.
  local -r before="$(find "${dest}" -type f -exec sha256sum {} + | sort | sha256sum)"
  run_global "${base}" >/dev/null
  local -r after="$(find "${dest}" -type f -exec sha256sum {} + | sort | sha256sum)"
  assert_eq "${before}" "${after}" "a second seed run changes no byte"
}

test_global_withholds_the_seed_behind_a_managed_install() {
  local -r base="${_test_tmpdir}/global-managed"
  create_global_fixture "${base}"
  place_install_path_content "${base}" "$(printf '\177ELF a compiled artifact')"
  local -r artifact_before="$(sha256sum "${base}/uhome/.fake-product/bin/fake-product")"
  # A record that names a managed install changes nothing: the predicate is what
  # is at the path.
  mkdir -p "${base}/uhome/.fake-product"
  printf '{"schemaVersion":"install.record.v1"}\n' > "${base}/uhome/.fake-product/install.json"
  local output
  output="$(run_global "${base}")"
  assert_not_contains "${output}" "definitions were seeded" "no seed behind a managed install"
  assert_contains "${output}" "a managed install is present"
  assert_contains "${output}" "install" "the update command is named"
  [[ ! -d "${base}/uhome/.config/opencode" ]] || {
    printf '  no definition may be seeded behind a managed install\n' >&2
    _current_test_failed=1
    return 1
  }
  assert_eq "${artifact_before}" "$(sha256sum "${base}/uhome/.fake-product/bin/fake-product")" "the artifact is byte-untouched"
}

test_global_unresolvable_probe_seeds_and_reports() {
  # Arm A: no Bun on PATH.
  local -r basea="${_test_tmpdir}/global-unresolvable-bun"
  create_global_fixture "${basea}"
  local outputa
  outputa="$(STUB_BUN_BROKEN=1 run_global "${basea}")"
  assert_file_exists "${basea}/uhome/.config/opencode/agents/pm.md" "the definitions are seeded"
  assert_contains "${outputa}" "could not be determined"
  assert_not_contains "${outputa}" "no managed install was detected"
  # Arm B: Bun present, no CLI entry in the checkout.
  local -r baseb="${_test_tmpdir}/global-unresolvable-entry"
  create_global_fixture "${baseb}"
  rm -f "${baseb}/mock/packages/cli/bin/jaiship.ts"
  local outputb
  outputb="$(run_global "${baseb}")"
  assert_file_exists "${baseb}/uhome/.config/opencode/agents/pm.md" "the definitions are seeded"
  assert_contains "${outputb}" "could not be determined"
  assert_not_contains "${outputb}" "no managed install was detected"
}

test_global_foreign_content_at_the_install_path_is_untouched() {
  local -r base="${_test_tmpdir}/global-foreign"
  create_global_fixture "${base}"
  place_install_path_content "${base}" '#!/usr/bin/env bash
printf "a script this installer did not write\n"
'
  local -r before="$(sha256sum "${base}/uhome/.fake-product/bin/fake-product")"
  local output
  output="$(run_global "${base}")"
  assert_contains "${output}" "a managed install is present"
  assert_eq "${before}" "$(sha256sum "${base}/uhome/.fake-product/bin/fake-product")" "the foreign content is byte-untouched"
  [[ ! -d "${base}/uhome/.config/opencode" ]] || {
    printf '  no definition may be seeded behind foreign content\n' >&2
    _current_test_failed=1
    return 1
  }
}

test_global_writes_only_the_selected_harness() {
  local -r base="${_test_tmpdir}/global-tool"
  create_global_fixture "${base}"
  run_global "${base}" >/dev/null
  assert_file_exists "${base}/uhome/.config/opencode/agents/pm.md" "the default writes the OpenCode set"
  [[ ! -e "${base}/uhome/.claude/agents/claude-only.md" ]] || {
    printf '  the default run must not write the Claude directory\n' >&2
    _current_test_failed=1
    return 1
  }
  local -r base2="${_test_tmpdir}/global-tool-claude"
  create_global_fixture "${base2}"
  run_global "${base2}" --tool claude >/dev/null
  assert_file_exists "${base2}/uhome/.claude/agents/claude-only.md" "an explicit --tool claude writes it"
  [[ ! -e "${base2}/uhome/.config/opencode/agents/pm.md" ]] || {
    printf '  --tool claude must not write the OpenCode directory\n' >&2
    _current_test_failed=1
    return 1
  }
}

# TC-GH415-SHELL-012: a managed install gates the OpenCode seed only, never a
# selected Claude projection. `--tool claude` and `--tool all` both write the
# Claude directory and neither seeds OpenCode.
test_global_tool_selection_writes_claude_behind_a_managed_install() {
  local -r base="${_test_tmpdir}/global-managed-tool-claude"
  create_global_fixture "${base}"
  place_install_path_content "${base}" "$(printf '\177ELF a compiled artifact')"
  local output
  output="$(run_global "${base}" --tool claude)"
  assert_file_exists "${base}/uhome/.claude/agents/claude-only.md" "a managed install still writes a selected --tool claude"
  [[ ! -d "${base}/uhome/.config/opencode" ]] || {
    printf '  a managed --tool claude run must not seed the OpenCode directory\n' >&2
    _current_test_failed=1
    return 1
  }
  assert_contains "${output}" "a managed install is present" "the managed state is still reported"
  assert_contains "${output}" "install" "the update command is named"

  local -r base2="${_test_tmpdir}/global-managed-tool-all"
  create_global_fixture "${base2}"
  place_install_path_content "${base2}" "$(printf '\177ELF a compiled artifact')"
  output="$(run_global "${base2}" --tool all)"
  assert_file_exists "${base2}/uhome/.claude/agents/claude-only.md" "--tool all writes the Claude directory behind a managed install"
  [[ ! -d "${base2}/uhome/.config/opencode" ]] || {
    printf '  a managed --tool all run must withhold the OpenCode seed\n' >&2
    _current_test_failed=1
    return 1
  }
  assert_contains "${output}" "a managed install is present"
  assert_contains "${output}" "install"
}

# TC-GH415-SHELL-013: a delegated equal artifact runs its own install only when
# OpenCode is selected; a selected Claude projection is written either way.
test_global_tool_selection_on_a_delegated_artifact() {
  local -r base="${_test_tmpdir}/global-delegated-tool-claude"
  create_global_fixture "${base}"
  place_artifact_stub "${base}" "${STUB_HEAD:0:7}"
  local output
  output="$(run_global "${base}" --tool claude)"
  assert_file_exists "${base}/uhome/.claude/agents/claude-only.md" "a delegated --tool claude writes the Claude directory"
  [[ ! -f "${base}/logs/delegated.marker" ]] || {
    printf '  a delegated --tool claude run must not run the artifact install\n' >&2
    _current_test_failed=1
    return 1
  }
  [[ ! -d "${base}/uhome/.config/opencode" ]] || {
    printf '  a delegated --tool claude run must not write the OpenCode destination\n' >&2
    _current_test_failed=1
    return 1
  }
  assert_contains "${output}" "not requested" "the OpenCode omission is stated"

  local -r base2="${_test_tmpdir}/global-delegated-tool-all"
  create_global_fixture "${base2}"
  place_artifact_stub "${base2}" "${STUB_HEAD:0:7}"
  run_global "${base2}" --tool all >/dev/null
  assert_file_exists "${base2}/uhome/.claude/agents/claude-only.md" "a delegated --tool all writes the Claude directory"
  assert_file_exists "${base2}/logs/delegated.marker" "a delegated --tool all runs the artifact install"
}

# TC-GH415-SHELL-014: the help states the true --tool contract: the selected
# harness only, the OpenCode seed gated on the managed-install state, and the
# delegated artifact install conditional on OpenCode.
test_global_help_states_the_true_tool_contract() {
  local -r help_text="$(bash "${SCRIPT_DIR}/install.sh" --help 2>&1)"
  assert_contains "${help_text}" "only the selected harness's directory is written" "the selected-harness rule is stated"
  assert_contains "${help_text}" "--tool claude and --tool all" "the Claude writers are named"
  assert_contains "${help_text}" "OpenCode definitions are seeded only before a product exists" "the seed gate is stated"
  assert_contains "${help_text}" "A delegated artifact's install runs only when OpenCode is selected" "the delegation condition is stated"
  assert_not_contains "${help_text}" "remain the only writers" "the stale unconditional sentence is gone"
}

test_global_seed_deletes_nothing() {
  local -r base="${_test_tmpdir}/global-no-delete"
  create_global_fixture "${base}"
  local -r dest="${base}/uhome/.config/opencode"
  mkdir -p "${dest}/agents" "${dest}/agent"
  printf '# my own agent\n' > "${dest}/agents/my-notes.md"
  printf '# a prior-layout entry\n' > "${dest}/agent/pm.md"
  local -r own_hash="$(sha256sum "${dest}/agents/my-notes.md")"
  local -r prior_hash="$(sha256sum "${dest}/agent/pm.md")"
  local output
  output="$(run_global "${base}")"
  assert_eq "${own_hash}" "$(sha256sum "${dest}/agents/my-notes.md")" "the adopter's own entry survives"
  assert_eq "${prior_hash}" "$(sha256sum "${dest}/agent/pm.md")" "the prior-layout entry survives"
  assert_not_contains "${output}" "remove " "the seed removes nothing"
  assert_contains "${output}" "Branch:             main-tools"
  assert_contains "${output}" "Commit:             ${STUB_HEAD}"
}


# The documented one-liners and the selector statement (GH-415 SHELL-004 steps 2
# and 3). The README arm is green at this commit because README.md moved with
# this suite; the onboarding-guide arm completes at the lifecycle's
# documentation reconciliation.
test_global_documented_one_liners_fetch_the_declared_default() {
  local -r readme="${SCRIPT_DIR}/../README.md"
  local -r onboarding="${SCRIPT_DIR}/../doc/guides/onboarding-existing-project.md"
  local branch segment
  while IFS= read -r line; do
    [[ -n "${line}" ]] || continue
    segment="$(printf '%s' "${line}" | sed -n 's#.*raw.githubusercontent.com[^ ]*\/\([A-Za-z0-9._-]*\)\/scripts\/install.sh.*#\1#p')"
    [[ -n "${segment}" ]] || continue
    branch="${segment}"
    assert_eq "main-tools" "${branch}" "every documented raw URL fetches the declared default"
  done < <(grep -h 'raw.githubusercontent.com' "${readme}" "${onboarding}" 2>/dev/null || true)
  assert_contains "$(cat "${readme}")" "--branch main" "the README states the public-baseline selector"
  assert_contains "$(cat "${onboarding}")" "--branch main" "the onboarding guide states the public-baseline selector"
}

# ============================================================================
# RUN TESTS
# ============================================================================
main() {
  printf '%s Running tests...\n' "${TEST_TAG}"

  # Unit tests
  run_test "file_contains_line finds existing entry" test_file_contains_line_found
  run_test "file_contains_line returns false for missing entry" test_file_contains_line_not_found
  run_test "file_contains_line handles missing file" test_file_contains_line_missing_file
  run_test "reset_counters zeros all counters" test_reset_counters

  # copy_file_with_diff tests
  run_test "copy_file_with_diff creates new file" test_copy_file_new
  run_test "copy_file_with_diff skips identical file" test_copy_file_identical
  run_test "copy_file_with_diff updates in global mode" test_copy_file_different_global
  run_test "copy_file_with_diff skips in local mode without force" test_copy_file_different_local_no_force
  run_test "copy_file_with_diff overwrites in local mode with force" test_copy_file_different_local_force
  run_test "copy_file_with_diff replaces symlink" test_copy_file_symlink_replaced
  run_test "copy_file_with_diff handles missing source" test_copy_file_missing_source
  run_test "copy_updatable_file updates without --force" test_copy_updatable_file_updates_without_force
  run_test "copy_user_modifiable_file skips when differs" test_copy_user_modifiable_file_skips_when_differs

  # ensure_dir tests
  run_test "ensure_dir creates new directory" test_ensure_dir_creates
  run_test "ensure_dir handles existing directory" test_ensure_dir_exists_already

  # gitignore tests
  run_test "ensure_gitignore_entry adds new entry" test_gitignore_add_entry
  run_test "ensure_gitignore_entry skips existing" test_gitignore_skip_existing
  run_test "ensure_gitignore_entry creates new file" test_gitignore_create_new
  run_test "ensure_gitignore_entry respects dry-run" test_gitignore_dry_run

  # Local install integration
  run_test "local install creates full directory structure" test_local_install_creates_structure
  run_test "local install does not create pm-instructions.md" test_local_install_does_not_create_pm_instructions
  run_test "local install preserves existing pm-instructions.md" test_local_install_preserves_existing_pm_instructions
  run_test "local install updates shared files" test_local_install_updates_shared_files
  run_test "local install with --force overwrites" test_local_install_force_overwrites
  run_test "local install adds .gitignore entries" test_local_install_gitignore_entries

  # New file installation tests
  run_test "local install creates guide files" test_local_install_creates_guides
  run_test "local install creates decision stubs" test_local_install_creates_decision_stubs
  run_test "local install creates rules index" test_local_install_creates_rules_index
  run_test "local install updates guides (updatable)" test_local_install_updates_guides
  run_test "local install installs decision-making/blueprint/yaml; skips internal" test_local_install_decision_making_blueprint_yaml_internal
  run_test "local install is idempotent (content-sync re-run)" test_local_install_idempotent_content_sync
  run_test "local install installs the delivery gate executable" test_local_install_delivery_gate_script

  # User-modifiable files (install once, preserve local edits on update)
  run_test "user-modifiable file installed on first run" test_local_install_user_modifiable_first_run
  run_test "user-modifiable file preserved when differs (non-interactive)" test_local_install_user_modifiable_preserved_when_differs
  run_test "user-modifiable file overwritten with --force" test_local_install_user_modifiable_force_overwrites
  run_test "user-modifiable file interactive accept (y)" test_local_install_user_modifiable_interactive_accept
  run_test "user-modifiable file interactive reject (n)" test_local_install_user_modifiable_interactive_reject

  # Global install integration
  run_test "global install copies agent files" test_global_install_copies_agents
  run_test "global install updates changed files" test_global_install_updates_changed
  run_test "global install second run changes no byte" test_global_install_second_run_changes_no_byte
  run_test "global install preserves unrelated and prior singular entries" test_global_install_preserves_unrelated_and_prior_singular_entries
  run_test "source resolution accepts the plural layout" test_resolve_source_dir_accepts_the_plural_layout
  run_test "source resolution refuses a singular-only layout" test_resolve_source_dir_refuses_a_singular_only_layout

  # Behavior tests
  run_test "--help shows usage" test_help_flag
  run_test "--version shows version" test_version_flag
  run_test "unknown option exits with code 2" test_unknown_option
  run_test "local --dry-run doesn't create files" test_local_dry_run
  run_test "local install requires .git directory" test_local_requires_git_dir

  # Interactive mode tests
  run_test "help mentions --interactive flag" test_interactive_flag_parsed
  run_test "help mentions --no-fetch flag" test_no_fetch_flag_parsed
  run_test "prompt_diff_overwrite accepts on 'y'" test_prompt_diff_overwrite_accept
  run_test "prompt_diff_overwrite rejects on 'n'" test_prompt_diff_overwrite_reject
  run_test "interactive mode with accept updates file" test_interactive_mode_with_accept
  run_test "interactive mode with reject preserves file" test_interactive_mode_with_reject

  # Auto-fetch tests
  run_test "auto-fetch skips with --no-fetch" test_auto_fetch_skips_with_no_fetch
  run_test "auto-fetch skips with explicit ADOS_SOURCE_DIR" test_auto_fetch_skips_explicit_source

  # --tool flag tests
  run_test "--tool opencode sets TOOL variable" test_tool_opencode_flag
  run_test "--tool claude sets TOOL variable" test_tool_claude_flag
  run_test "--tool all sets TOOL variable" test_tool_all_flag
  run_test "invalid --tool value shows error" test_tool_invalid_flag

  # Global mode: branch, delegation, and the seed gate (GH-415 F-9, F-10)
  run_test "global default branch is main-tools, and branch and commit are reported" test_global_default_branch_is_main_tools_and_reported
  run_test "--branch main selects the public baseline, in both spellings" test_global_branch_main_selects_the_public_baseline
  run_test "ADOS_BRANCH selects the branch" test_global_ados_branch_env_selects
  run_test "the raw URL and the clone share one declared default branch" test_global_one_declared_default_branch
  run_test "the global help states the default, selector, destination and copy rule" test_global_help_states_the_declared_facts
  run_test "the global mode delegates to an equal artifact" test_global_delegates_to_an_equal_artifact
  run_test "a -dirty token is the same revision and still delegates" test_global_delegates_on_a_dirty_token
  run_test "a stale artifact is never delegated to" test_global_does_not_delegate_a_stale_artifact
  run_test "no artifact and no managed install seeds the bootstrap set" test_global_seeds_when_no_artifact_and_no_managed_install
  run_test "a managed install withholds the seed and names install" test_global_withholds_the_seed_behind_a_managed_install
  run_test "an unresolvable probe seeds and reports could-not-determine" test_global_unresolvable_probe_seeds_and_reports
  run_test "foreign content at the install path withholds the seed, untouched" test_global_foreign_content_at_the_install_path_is_untouched
  run_test "only the selected harness's directory is written" test_global_writes_only_the_selected_harness
  run_test "a managed install still writes a selected Claude projection" test_global_tool_selection_writes_claude_behind_a_managed_install
  run_test "a delegated artifact runs its install only for OpenCode" test_global_tool_selection_on_a_delegated_artifact
  run_test "the global help states the true --tool contract" test_global_help_states_the_true_tool_contract
  run_test "the seed copies by name and deletes nothing" test_global_seed_deletes_nothing
  run_test "both documented one-liners fetch the declared default" test_global_documented_one_liners_fetch_the_declared_default

  # Managed-artifact guard (GH-346 F-14)
  run_test "launcher guard refuses foreign content without a record" test_launcher_guard_refuses_foreign_content_without_a_record
  run_test "launcher guard refuses the installed artifact under a current record" test_launcher_guard_refuses_the_installed_artifact_under_a_current_record
  run_test "launcher guard refuses after the record is deleted or damaged" test_launcher_guard_refuses_after_the_record_is_deleted_or_damaged
  run_test "launcher guard allows the absent path and the delivered launcher" test_launcher_guard_allows_the_absent_path_and_the_delivered_launcher

  print_summary
}

main "$@"
