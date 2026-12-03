#!/usr/bin/env bash
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
# Latest version: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main/scripts/install.sh
# install.sh — Install or update Agentic Delivery OS (ADOS) globally or into a local repository
#
# Dependencies: bash>=4, git, diff, cp, mkdir; the Bun runtime at install time for
#               the local launcher registration step
# Usage: ./install.sh [--global|--local] [options]
#
# Three modes:
#   --global (-g)  Clone ADOS repo to ~/.ados/ and install agent+command definitions
#                  to ~/.config/opencode/ so they're available in every repository.
#                  Re-running --global updates to the latest version (idempotent).
#   --local  (-l)  Copy ADOS artifacts into the CURRENT repository directory.
#                  This is the default mode when neither flag is specified.
#                  Re-running --local content-syncs (overwrites) redistributable
#                  guides/templates/handbook to the latest upstream version while
#                  preserving repository-specific files (pm-instructions.md). Copy a
#                  template to a working file rather than editing it in place.
#                  A local install also registers the tool's executable
#                  launcher at the brand install path (the path the executable
#                  itself answers for --print-install-path). That step requires
#                  the Bun runtime at install time; a missing runtime or a
#                  resolved source tree without the CLI entry is a classified
#                  failure that names what is missing and writes no launcher,
#                  never a silent skip. DRY_RUN reports the planned registration
#                  and writes nothing.
#
# Interactive mode:
#   --interactive (-i)  When a file differs from upstream, show a colored unified
#                       diff and prompt whether to overwrite or keep the local version.
#
# Branch selection:
#   --branch (-b) <name>  Install from a specific branch (default: main-tools,
#                         the declared default below; `main` selects the public
#                         baseline). Useful for testing pre-merge changes.
#
# Auto-fetch:
#   By default, --local pulls the latest ADOS source before copying files.
#   --no-fetch disables auto-fetch (useful for offline or pinned-version installs).
#
# One-liner install:
#   The one-liner derives from the declared default branch and is printed by
#   --help; the raw URL is never written a second time in this file.
#
# Environment:
#   ADOS_REPO_URL          - Override ADOS git clone URL
#   ADOS_RAW_URL           - Override raw GitHub content URL
#   ADOS_HOME              - Override ADOS home directory (default: ~/.ados)
#   ADOS_REPO_DIR          - Override cloned repo location (default: ~/.ados/repo)
#   OPENCODE_GLOBAL_DIR    - Override opencode config dir (default: ~/.config/opencode)
#   ADOS_SOURCE_DIR        - Override source repo for local install (default: auto-detected)
#   DRY_RUN                - Set to 'true' to skip destructive operations
#   VERBOSE                - Set to 'true' for debug output
#
# Exit codes:
#   0 - Success
#   2 - Usage error
#   3 - Configuration error
#   4 - Runtime error (including a launcher precondition the host does not meet:
#       no Bun at install time or a source tree without the CLI entry)
#   5 - External command failure

set -Eeuo pipefail
set -o errtrace
shopt -s inherit_errexit 2>/dev/null || true
IFS=$'\n\t'

# --- bash>=4 capability check (PR #74 review C2). ---
# install.sh uses `shopt -s globstar` for recursive template copying
# (doc/templates/**; see install_local_files). globstar is bash>=4 — on macOS
# system bash 3.2 the option does not exist and, under `set -e`, the failing
# `shopt -s globstar` would abort with an opaque error. Fail loudly instead.
# Mirrors scripts/.tests/test-doc-distribution.sh's capability check.
if ! (shopt -s globstar) >/dev/null 2>&1; then
  printf '[ERROR] %s requires bash>=4 (globstar unsupported by this shell: %s). On macOS install bash 4+ (e.g. "brew install bash") or run via the CI container.\n' \
    "${0##*/}" "${BASH_VERSION:-unknown}" >&2
  exit 1
fi

# ============================================================================
# SETTINGS
# ============================================================================
readonly APP_NAME="ados-install"
readonly APP_VERSION="2.0.0"
readonly LOG_TAG="(${APP_NAME})"

# Exit codes
readonly EXIT_USAGE=2
readonly EXIT_CONFIG=3
readonly EXIT_RUNTIME=4

# ============================================================================
# FILE MANIFEST — What gets installed locally
# Review these arrays to understand exactly what ADOS copies into your repository.
# ============================================================================

# Files that ALWAYS track upstream ADOS (auto-updated on re-run)
# NOTE: Generic ADOS guides (doc/guides/*.md) are NOT hand-listed here. Their
# install set is DERIVED from the `ados_distribution` frontmatter marker (see
# get_marker() + install_local_files) — only guides marked `redistributable`
# install. The standalone non-guide docs below live outside the globbed guide
# class and remain explicit (they are marker-checked by the drift guard).
# NOTE: doc/decisions/00-index.md is `project-generated` — it is regenerated
# per-repo (by the script tracked under GH-63), so it is NOT installed here
# (PR #74 review C3). It is still marker-scanned by the drift guard.
readonly ADOS_UPDATABLE_FILES=(
  # Documentation handbook (ADOS standard)
  "doc/documentation-handbook.md"
  # Decision records stubs (ADOS standard)
  "doc/decisions/README.md"
  # Bash coding rules — an ADOS-owned standard, always tracks upstream.
  # No ados_distribution marker (outside the marker scope; see AGENTS.md).
  ".ai/rules/bash.md"
)

# Files installed on first run but PRESERVED on update if locally modified.
# A repository MAY customize these (documentation index, AI rules index). When the
# file already exists and content differs, copy_user_modifiable_file() reaches
# the skip branch of copy_file_with_diff unless overridden:
#   - Interactive mode (--interactive): show a colored diff and prompt.
#   - Non-interactive (default): SKIP (do not overwrite).
#   - Force mode (--force): overwrite unconditionally.
# These still carry an ados_distribution marker (marker-scanned by the drift
# guard) and still install on a fresh sandbox, so the install set is unchanged.
readonly ADOS_USER_MODIFIABLE_FILES=(
  "doc/00-index.md"
  ".ai/rules/README.md"
)

# Delivery infrastructure scripts — always track upstream, must be executable.
# These wrap the ADOS 11-phase lifecycle with liveness monitoring and batch
# delivery. Installed to ./scripts/ in the target repository.
readonly ADOS_DELIVERY_SCRIPTS=(
  "scripts/opencode-session.sh"
  "scripts/deliver-ticket.sh"
  "scripts/lib/dispatch-authority.sh"
  "scripts/batch-deliver.sh"
  "scripts/ceo-loop.sh"
  "scripts/pm-liveness.sh"
  "scripts/lint-commit-range.sh"
)

# Installed examples remain inactive until an adopter explicitly selects one.
readonly ADOS_HOOK_EXAMPLES=(
  "scripts/hooks/pre-opencode-iteration-zai.sh"
  "scripts/hooks/pre-opencode-iteration-owner-hold.sh"
)

# Delivery infrastructure tools — always track upstream, must be executable.
# Standalone utilities consumed by the delivery scripts. Installed to ./tools/.
readonly ADOS_DELIVERY_TOOLS=(
  "tools/clean-merged-branches"
)

# Template files (also always track upstream) — glob-copied from doc/templates/
readonly ADOS_TEMPLATE_DIR="doc/templates"

# Files that are REPOSITORY-SPECIFIC (skip if exists, preserve local edits)
# Note: pm-instructions.md is NOT copied — it must be generated by /bootstrap
# or created manually per repository. The ADOS version is specific to the ADOS repo.
readonly ADOS_PROJECT_FILES=(
)

# Directories to create as empty stubs
readonly ADOS_LOCAL_DIRS=(
  "doc/overview"
  "doc/spec/features"
  "doc/decisions"
  "doc/changes"
  "doc/guides"
  "scripts"
  "tools"
  ".ai/agent"
  ".ai/local"
  ".ai/rules"
)

# ============================================================================
# CONFIGURABLE VIA ENVIRONMENT
# ============================================================================
# The one declared default branch (DEC-7). The clone/update and the raw URL the
# documented one-liner fetches both derive from it; `--branch <name>` and
# ADOS_BRANCH select another, and `main` selects the public baseline.
readonly ADOS_DEFAULT_BRANCH="main-tools"
readonly ADOS_REPO_URL="${ADOS_REPO_URL:-https://github.com/juliusz-cwiakalski/agentic-delivery-os.git}"
readonly ADOS_RAW_URL="${ADOS_RAW_URL:-https://raw.githubusercontent.com/juliusz-cwiakalski/agentic-delivery-os/${ADOS_DEFAULT_BRANCH}}"
readonly ADOS_HOME="${ADOS_HOME:-${HOME}/.ados}"
readonly ADOS_REPO_DIR="${ADOS_REPO_DIR:-${ADOS_HOME}/repo}"
readonly OPENCODE_GLOBAL_DIR="${OPENCODE_GLOBAL_DIR:-${HOME}/.config/opencode}"

DRY_RUN="${DRY_RUN:-false}"
VERBOSE="${VERBOSE:-false}"
FORCE="${FORCE:-false}"
INTERACTIVE="${INTERACTIVE:-false}"
NO_FETCH="${NO_FETCH:-false}"
ADOS_BRANCH="${ADOS_BRANCH:-${ADOS_DEFAULT_BRANCH}}"
ALLOW_NON_ROOT="${ALLOW_NON_ROOT:-false}"

# Install mode: "global" or "local"
INSTALL_MODE=""

# Tool selection: "opencode", "claude", or "all"
TOOL="${TOOL:-opencode}"
CLAUDE_GLOBAL_DIR="${CLAUDE_GLOBAL_DIR:-${HOME}/.claude}"

# ============================================================================
# TRAPS
# ============================================================================
_on_err() {
  local -r line="$1" cmd="$2" code="$3"
  log_err "line ${line}: '${cmd}' exited with ${code}"
}

_on_exit() {
  :
}

_on_interrupt() {
  log_warn "Interrupted"
  exit 130
}

trap '_on_err $LINENO "$BASH_COMMAND" $?' ERR
trap '_on_exit' EXIT
trap '_on_interrupt' INT TERM

# ============================================================================
# UTILITIES
# ============================================================================
log_info()  { printf '[INFO]  %s %s\n' "${LOG_TAG}" "$*"; }
log_warn()  { printf '[WARN]  %s %s\n' "${LOG_TAG}" "$*"; }
log_err()   { printf '[ERROR] %s %s\n' "${LOG_TAG}" "$*" >&2; }
log_debug() { [[ "${VERBOSE}" == "true" ]] && printf '[DEBUG] %s %s\n' "${LOG_TAG}" "$*"; true; }
log_fatal() { log_err "$@"; exit "${EXIT_RUNTIME}"; }

die() { log_err "$@"; exit "${EXIT_USAGE}"; }

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "Required command not found: $1"
}

run_cmd() {
  if [[ "${DRY_RUN}" == "true" ]]; then
    log_info "[DRY-RUN] Would execute: $*"
    return 0
  fi
  "$@"
}

# ============================================================================
# MOCKABLE WRAPPERS (for testing)
# ============================================================================
_git() { command git "$@"; }
_diff() { command diff "$@"; }
_cp() { command cp "$@"; }
_mkdir() { command mkdir "$@"; }

# ============================================================================
# DOMAIN FUNCTIONS — Shared
# ============================================================================

# Copy a single file with diff-check. Returns 0 if copied, 1 if skipped.
# Sets global counters: _added, _updated, _unchanged
_added=0
_updated=0
_unchanged=0

reset_counters() {
  _added=0
  _updated=0
  _unchanged=0
}

# Show a colored unified diff between local and upstream, then prompt.
# Returns 0 (overwrite) or 1 (skip).
prompt_diff_overwrite() {
  local -r src="$1"
  local -r dest="$2"
  local -r label="${3:-$(basename "${dest}")}"

  printf '\n--- %s differs from upstream ---\n' "${label}"
  _diff --color=auto -u "${dest}" "${src}" 2>/dev/null || _diff -u "${dest}" "${src}" || true
  printf '\n'

  printf 'Overwrite %s with upstream version? [y/n]: ' "${label}"
  local answer
  read -r answer
  case "${answer}" in
    [yY]|[yY][eE][sS]) return 0 ;;
    *) return 1 ;;
  esac
}

copy_file_with_diff() {
  local -r src="$1"
  local -r dest="$2"
  local -r label="${3:-$(basename "${dest}")}"

  if [[ ! -f "${src}" ]]; then
    log_warn "Source file not found: ${src}"
    return 1
  fi

  if [[ -L "${dest}" ]]; then
    # Replace old symlinks
    run_cmd rm -f "${dest}"
    run_cmd _cp "${src}" "${dest}"
    log_info "update ${label} (replaced symlink with copy)"
    ((_updated++)) || true
  elif [[ -f "${dest}" ]]; then
    if _diff -q "${src}" "${dest}" >/dev/null 2>&1; then
      log_debug "skip   ${label} (already up to date)"
      ((_unchanged++)) || true
    else
      if [[ "${FORCE}" == "true" || "${INSTALL_MODE}" == "global" ]]; then
        # Always update in global mode or with --force
        run_cmd _cp "${src}" "${dest}"
        log_info "update ${label}"
        ((_updated++)) || true
      elif [[ "${INTERACTIVE}" == "true" ]]; then
        # Interactive: show diff and ask
        if prompt_diff_overwrite "${src}" "${dest}" "${label}"; then
          run_cmd _cp "${src}" "${dest}"
          log_info "update ${label}"
          ((_updated++)) || true
        else
          log_info "skip   ${label} (kept local version)"
          ((_unchanged++)) || true
        fi
      elif [[ "${_updatable:-false}" == "true" ]]; then
        # Updatable file: auto-update
        run_cmd _cp "${src}" "${dest}"
        log_info "update ${label}"
        ((_updated++)) || true
      else
        # Repository-specific: preserve
        log_info "skip   ${label} (local changes; use --force or --interactive)"
        ((_unchanged++)) || true
      fi
    fi
  else
    run_cmd _mkdir -p "$(dirname "${dest}")"
    run_cmd _cp "${src}" "${dest}"
    log_info "add    ${label}"
    ((_added++)) || true
  fi
}

# Copy a file that should always be updated to match upstream (templates, handbook)
copy_updatable_file() {
  local _updatable=true
  copy_file_with_diff "$@"
}

# Copy a user-modifiable file: installed on first run, preserved on update when
# the local copy differs from upstream. Mirrors copy_updatable_file() but
# deliberately does NOT set _updatable=true, so copy_file_with_diff reaches its
# else branch (skip with a notice pointing to --force / --interactive) when
# content differs in non-interactive / non-force mode. _user_modifiable is a
# documentation marker only and is intentionally not read by copy_file_with_diff.
copy_user_modifiable_file() {
  # shellcheck disable=SC2034  # documentation marker; intentionally unread
  local _user_modifiable=true
  copy_file_with_diff "$@"
}

# Ensure a directory exists; create stub if missing
ensure_dir() {
  local -r dir="$1"
  local -r label="${2:-${dir}}"

  if [[ -d "${dir}" ]]; then
    log_debug "skip   ${label}/ (already exists)"
  else
    run_cmd _mkdir -p "${dir}"
    log_info "create ${label}/"
  fi
}

# Check if a pattern exists in a file
file_contains_line() {
  local -r file="$1"
  local -r pattern="$2"

  [[ -f "${file}" ]] && grep -qF "${pattern}" "${file}" 2>/dev/null
}

# Add line to .gitignore if not already present
ensure_gitignore_entry() {
  local -r gitignore="$1"
  local -r entry="$2"

  if file_contains_line "${gitignore}" "${entry}"; then
    log_debug "skip   .gitignore entry '${entry}' (already present)"
    return 0
  fi

  if [[ "${DRY_RUN}" == "true" ]]; then
    log_info "[DRY-RUN] Would add '${entry}' to ${gitignore}"
    return 0
  fi

  # Create .gitignore if it doesn't exist
  if [[ ! -f "${gitignore}" ]]; then
    printf '%s\n' "${entry}" > "${gitignore}"
  else
    printf '\n%s\n' "${entry}" >> "${gitignore}"
  fi
  log_info "add    .gitignore entry '${entry}'"
}

# Validate that configurable paths are safe
validate_paths() {
  local canonical_home
  canonical_home="$(realpath -m "${HOME}" 2>/dev/null || readlink -m "${HOME}" 2>/dev/null || printf '%s' "${HOME}")"

  # Validate ADOS_HOME is under $HOME
  local canonical_ados_home
  canonical_ados_home="$(realpath -m "${ADOS_HOME}" 2>/dev/null || readlink -m "${ADOS_HOME}" 2>/dev/null || printf '%s' "${ADOS_HOME}")"
  if [[ "${canonical_ados_home}" != "${canonical_home}"/* ]]; then
    log_warn "ADOS_HOME is outside \$HOME: ${ADOS_HOME}"
  fi

  # Validate OPENCODE_GLOBAL_DIR is under $HOME
  local canonical_opencode
  canonical_opencode="$(realpath -m "${OPENCODE_GLOBAL_DIR}" 2>/dev/null || readlink -m "${OPENCODE_GLOBAL_DIR}" 2>/dev/null || printf '%s' "${OPENCODE_GLOBAL_DIR}")"
  if [[ "${canonical_opencode}" != "${canonical_home}"/* ]]; then
    log_warn "OPENCODE_GLOBAL_DIR is outside \$HOME: ${OPENCODE_GLOBAL_DIR}"
  fi

  # Validate ADOS_REPO_URL scheme (warn on non-https)
  if [[ -n "${ADOS_REPO_URL:-}" && "${ADOS_REPO_URL}" != https://* ]]; then
    log_warn "ADOS_REPO_URL does not use HTTPS: ${ADOS_REPO_URL}"
  fi
}

# ============================================================================
# DOMAIN FUNCTIONS — Global Install
# ============================================================================

clone_or_update_repo() {
  local before_sha=""

  if [[ -d "${ADOS_REPO_DIR}/.git" ]]; then
    before_sha="$(_git -C "${ADOS_REPO_DIR}" rev-parse --short HEAD 2>/dev/null || true)"
    log_info "Updating existing ADOS repo at ${ADOS_REPO_DIR} (current: ${before_sha:-unknown})"

    # Switch branch if needed
    local current_branch
    current_branch="$(_git -C "${ADOS_REPO_DIR}" rev-parse --abbrev-ref HEAD 2>/dev/null || true)"
    if [[ "${current_branch}" != "${ADOS_BRANCH}" ]]; then
      log_info "Switching branch: ${current_branch} → ${ADOS_BRANCH}"
      run_cmd _git -C "${ADOS_REPO_DIR}" fetch origin
      run_cmd _git -C "${ADOS_REPO_DIR}" checkout "${ADOS_BRANCH}" 2>/dev/null \
        || run_cmd _git -C "${ADOS_REPO_DIR}" checkout -b "${ADOS_BRANCH}" "origin/${ADOS_BRANCH}"
    fi

    run_cmd _git -C "${ADOS_REPO_DIR}" pull --ff-only
  else
    log_info "Cloning ADOS repo to ${ADOS_REPO_DIR} (branch: ${ADOS_BRANCH})"
    run_cmd _mkdir -p "${ADOS_HOME}"
    run_cmd _git clone --branch "${ADOS_BRANCH}" "${ADOS_REPO_URL}" "${ADOS_REPO_DIR}"
  fi

  # Report installed version
  if [[ -d "${ADOS_REPO_DIR}/.git" && "${DRY_RUN}" != "true" ]]; then
    local after_sha after_branch
    after_sha="$(_git -C "${ADOS_REPO_DIR}" rev-parse --short HEAD 2>/dev/null || true)"
    after_branch="$(_git -C "${ADOS_REPO_DIR}" rev-parse --abbrev-ref HEAD 2>/dev/null || true)"
    if [[ -n "${before_sha}" && "${before_sha}" != "${after_sha}" ]]; then
      log_info "Updated: ${before_sha} → ${after_sha} (${after_branch})"
    elif [[ -z "${before_sha}" ]]; then
      log_info "Installed at: ${after_sha:-unknown} (${after_branch})"
    else
      log_info "Already at latest: ${after_sha} (${after_branch})"
    fi
  fi
}

# Copy the selected harness's definitions from the checkout. `$1` narrows one
# call to `opencode` or `claude` so the definitions step can gate the OpenCode
# seed without repeating the Claude projection; absent, it writes both selected
# harnesses, the delivered default.
install_global_files() {
  local -r scope="${1:-all}"
  local -r agent_src="${ADOS_REPO_DIR}/.opencode/agents"
  local -r command_src="${ADOS_REPO_DIR}/.opencode/commands"
  
  # Install for OpenCode (skipped when this call is scoped to the Claude harness)
  if [[ "${scope}" != "claude" ]]; then
    if [[ "${TOOL}" == "opencode" || "${TOOL}" == "all" ]]; then
    local -r agent_dest="${OPENCODE_GLOBAL_DIR}/agents"
    local -r command_dest="${OPENCODE_GLOBAL_DIR}/commands"

    # shellcheck disable=SC2088  # 2nd arg is a cosmetic log label; tilde is intentional
    ensure_dir "${agent_dest}" "~/.config/opencode/agents"
    # shellcheck disable=SC2088
    ensure_dir "${command_dest}" "~/.config/opencode/commands"

    # Copy agent definitions
    if [[ -d "${agent_src}" ]]; then
      local agent_file
      for agent_file in "${agent_src}"/*.md; do
        [[ -f "${agent_file}" ]] || continue
        local name
        name="$(basename "${agent_file}")"
        copy_file_with_diff "${agent_file}" "${agent_dest}/${name}" "agents/${name}"
      done
    else
      log_warn "Agent source directory not found: ${agent_src}"
    fi

    # Copy command definitions
    if [[ -d "${command_src}" ]]; then
      local cmd_file
      for cmd_file in "${command_src}"/*.md; do
        [[ -f "${cmd_file}" ]] || continue
        local name
        name="$(basename "${cmd_file}")"
        copy_file_with_diff "${cmd_file}" "${command_dest}/${name}" "commands/${name}"
      done
    else
      log_warn "Command source directory not found: ${command_src}"
    fi
    fi
  fi

  # Install for Claude Code (skipped when this call is scoped to OpenCode)
  if [[ "${scope}" != "opencode" ]]; then
    if [[ "${TOOL}" == "claude" || "${TOOL}" == "all" ]]; then
      install_claude_files "${CLAUDE_GLOBAL_DIR}"
    fi
  fi
}

# Copy the Claude Code projection into the given root by name, deleting nothing.
# It is its own step so the definitions handler can write a selected Claude
# harness on the delegation and managed-install arms, where the OpenCode seed is
# withheld.
install_claude_files() {
  local -r root="$1"
  log_warn ""
  log_warn "=== DEPRECATION NOTICE ==="
  log_warn "The --tool claude option is deprecated."
  log_warn ""
  log_warn "Claude Code has its own plugin system. Instead, use:"
  log_warn "  /plugin marketplace add juliusz-cwiakalski/agentic-delivery-os"
  log_warn "  /plugin install ados@ados"
  log_warn ""
  log_warn "For local development: claude --plugin-dir .ados-claude"
  log_warn "=========================="
  log_warn ""

  local -r claude_agent_src="${ADOS_REPO_DIR}/.ados-claude/agents"
  local -r claude_skill_src="${ADOS_REPO_DIR}/.ados-claude/skills"
  local -r claude_agent_dest="${root}/agents"
  local -r claude_skill_dest="${root}/skills"

  # shellcheck disable=SC2088  # 2nd arg is a cosmetic log label; tilde is intentional
  ensure_dir "${claude_agent_dest}" "~/.claude/agents"
  # shellcheck disable=SC2088
  ensure_dir "${claude_skill_dest}" "~/.claude/skills"

  # Copy agent definitions
  if [[ -d "${claude_agent_src}" ]]; then
    local agent_file
    for agent_file in "${claude_agent_src}"/*.md; do
      [[ -f "${agent_file}" ]] || continue
      local name
      name="$(basename "${agent_file}")"
      copy_file_with_diff "${agent_file}" "${claude_agent_dest}/${name}" "agents/${name}"
    done
  else
    log_warn "Claude agent source directory not found: ${claude_agent_src}"
  fi

  # Copy skill directories
  if [[ -d "${claude_skill_src}" ]]; then
    local skill_dir
    for skill_dir in "${claude_skill_src}"/*/; do
      [[ -d "${skill_dir}" ]] || continue
      local skill_name
      skill_name="$(basename "${skill_dir}")"
      local skill_file="${skill_dir}SKILL.md"
      if [[ -f "${skill_file}" ]]; then
        ensure_dir "${claude_skill_dest}/${skill_name}" "skills/${skill_name}"
        copy_file_with_diff "${skill_file}" "${claude_skill_dest}/${skill_name}/SKILL.md" "skills/${skill_name}/SKILL.md"
      fi
    done
  else
    log_warn "Claude skill source directory not found: ${claude_skill_src}"
  fi
}

# The checkout's full HEAD commit, or empty when it cannot be read.
checkout_head_commit() {
  local -r repo="$1"
  _git -C "${repo}" rev-parse HEAD 2>/dev/null || true
}

# The candidate compiled artifact of one checkout: `dist/<binary-name>`, where
# the name is the basename of the path the executable itself answers. The path is
# never composed here beyond the declared `dist/` layout.
candidate_artifact_path() {
  local -r repo="$1"
  local -r install_path="$2"
  printf '%s/dist/%s' "${repo}" "$(basename "${install_path}")"
}

# One executable's `--version` build token, or empty when it answers none.
artifact_build_token() {
  local -r artifact="$1"
  [[ -f "${artifact}" ]] || return 0
  local line
  line="$("${artifact}" --version 2>/dev/null || true)"
  printf '%s' "${line}" | sed -n 's/.*(build \([^)]*\)).*/\1/p'
}

# Whether one artifact's build token identifies the checkout's commit (DEC-9).
#
# The token carries the build's short commit (a fixed seven characters) with an
# optional `-dirty` suffix; the installer's `rev-parse --short` length is
# host-configured and may differ, so the comparison strips `-dirty`, takes the
# token's leading seven characters, and asks whether the checkout's FULL `HEAD`
# begins with them. A string equality against a `--short` value is never used.
artifact_matches_checkout() {
  local -r artifact="$1"
  local -r head="$2"
  [[ -n "${head}" ]] || return 1
  local token stripped
  token="$(artifact_build_token "${artifact}")"
  [[ -n "${token}" ]] || return 1
  stripped="${token%-dirty}"
  [[ "${#stripped}" -ge 7 ]] || return 1
  local -r prefix="${stripped:0:7}"
  [[ "${head}" == "${prefix}"* ]]
}

# The managed-install state at the brand install path (TDR-0044 C-6: what is at
# the path, never the install record).
#
#   unresolvable  the probe cannot resolve (no build runtime, or no CLI entry)
#   absent        nothing at the path
#   launcher      the delivered launcher this installer wrote
#   managed       a compiled artifact or any other content this installer does not own
install_path_state() {
  local -r repo="$1"
  local -r entry="${repo}/${CLI_ENTRY_RELATIVE}"
  if [[ ! -f "${entry}" ]] || ! command -v bun >/dev/null 2>&1; then
    printf 'unresolvable'
    return 0
  fi
  local install_path
  if ! install_path="$(resolve_launcher_path "${repo}")"; then
    printf 'unresolvable'
    return 0
  fi
  if [[ -L "${install_path}" ]]; then
    printf 'managed'
    return 0
  fi
  if [[ -d "${install_path}" ]]; then
    printf 'managed'
    return 0
  fi
  if [[ ! -e "${install_path}" ]]; then
    printf 'absent'
    return 0
  fi
  # The same bounded probe window the launcher step uses, read with `dd` so the
  # predicate is one declared byte count and no whole-file read.
  local head_bytes
  head_bytes="$(
    dd if="${install_path}" bs=1 count="${LAUNCHER_PROBE_BYTES}" 2>/dev/null | LC_ALL=C tr -d '\000' || true
  )"
  if [[ "${head_bytes}" == *"${LAUNCHER_CONTENT_MARKER}"* && "${head_bytes}" == *"${LAUNCHER_TARGET_MARKER}"* ]]; then
    printf 'launcher'
    return 0
  fi
  printf 'managed'
}

# Name the two commands that produce a compiled artifact (DEC-9).
name_build_and_install_commands() {
  local -r repo="$1"
  log_info "To build and install the artifact and the definitions: (cd ${repo} && bun run build:binary), then run the built artifact's own \`install\` from its dist/ directory"
}

# The ownership split (GH-415 DEC-11, TDR-0084): the lifecycle owns the installed
# definitions; the shell installer seeds them only before a product exists, and
# names the lifecycle's `install` as the update path once one does.
#
# Report that no compiled artifact was delegated to, and why, then seed or not.
do_global_definitions() {
  local -r repo="$1"
  local -r head="$2"

  # The harness selection is computed once from TOOL. The Claude projection and
  # the OpenCode side are independent: the managed-install state gates only the
  # OpenCode seed, never a selected Claude write (GH-415 review F-1, NFR-8).
  local want_claude="false"
  local want_opencode="false"
  if [[ "${TOOL}" == "claude" || "${TOOL}" == "all" ]]; then
    want_claude="true"
  fi
  if [[ "${TOOL}" == "opencode" || "${TOOL}" == "all" ]]; then
    want_opencode="true"
  fi

  if [[ "${DRY_RUN}" == "true" ]]; then
    if [[ "${want_claude}" == "true" ]]; then
      log_info "[DRY-RUN] Would write the Claude Code projection to ${CLAUDE_GLOBAL_DIR}"
    fi
    if [[ "${want_opencode}" == "true" ]]; then
      log_info "[DRY-RUN] Would delegate to an equal artifact or seed the OpenCode definitions from ${ADOS_BRANCH}"
    else
      log_info "[DRY-RUN] The OpenCode install was not requested (--tool ${TOOL}); the artifact would not run"
    fi
    reset_counters
    install_global_files
    return 0
  fi

  local state="unresolvable"
  state="$(install_path_state "${repo}")"
  local install_path=""
  if [[ "${state}" != "unresolvable" ]]; then
    install_path="$(resolve_launcher_path "${repo}")"
  fi

  # 1) Delegate to the checkout's own artifact when its token identifies HEAD.
  local artifact=""
  if [[ -n "${install_path}" ]]; then
    artifact="$(candidate_artifact_path "${repo}" "${install_path}")"
  fi
  if [[ -n "${artifact}" ]] && artifact_matches_checkout "${artifact}" "${head}"; then
    # A selected Claude harness is written before this arm returns; the
    # artifact's own install runs only when OpenCode was requested.
    if [[ "${want_claude}" == "true" ]]; then
      reset_counters
      install_claude_files "${CLAUDE_GLOBAL_DIR}"
    fi
    if [[ "${want_opencode}" == "true" ]]; then
      log_info "Delegating to the checkout's compiled artifact: ${artifact}"
      if ! "${artifact}" install; then
        log_fatal "the equal artifact's \`install\` failed"
      fi
      log_info "The lifecycle installed the artifact and the definitions from ${ADOS_BRANCH} (${head})"
    else
      log_info "Delegating to the checkout's compiled artifact: ${artifact}"
      log_info "The OpenCode install was not requested (--tool ${TOOL}); the equal artifact was not run"
    fi
    return 0
  fi

  # 2) No equal artifact: seed only where no managed install exists. The
  # selected Claude harness is written first, whichever arm follows.
  case "${state}" in
    absent|launcher)
      reset_counters
      if [[ "${want_claude}" == "true" ]]; then
        install_claude_files "${CLAUDE_GLOBAL_DIR}"
      fi
      if [[ "${want_opencode}" == "true" ]]; then
        install_global_files opencode
        log_info "Bootstrap state: no managed install was detected; the definitions were seeded from ${ADOS_BRANCH} (${head})"
      else
        log_info "Bootstrap state: no managed install was detected; the OpenCode definitions were not seeded because the OpenCode install was not requested (--tool ${TOOL})"
      fi
      name_build_and_install_commands "${repo}"
      ;;
    unresolvable)
      reset_counters
      if [[ "${want_claude}" == "true" ]]; then
        install_claude_files "${CLAUDE_GLOBAL_DIR}"
      fi
      if [[ "${want_opencode}" == "true" ]]; then
        install_global_files opencode
        log_info "Bootstrap state: the managed-install state could not be determined (no Bun runtime or no CLI entry in the checkout); the definitions were seeded from ${ADOS_BRANCH} (${head})"
      else
        log_info "Bootstrap state: the managed-install state could not be determined; the OpenCode definitions were not seeded because the OpenCode install was not requested (--tool ${TOOL})"
      fi
      name_build_and_install_commands "${repo}"
      ;;
    *)
      if [[ "${want_claude}" == "true" ]]; then
        reset_counters
        install_claude_files "${CLAUDE_GLOBAL_DIR}"
      fi
      log_info "Bootstrap state: a managed install is present at ${install_path}; the OpenCode definitions are not seeded here"
      log_info "Update the product with its own \`install\` (the one command): it installs the artifact and the definitions from one revision"
      ;;
  esac
}

do_global_install() {
  require_cmd git
  validate_paths

  log_info "=== ADOS Global Install ==="
  log_info "ADOS_HOME:          ${ADOS_HOME}"
  log_info "ADOS_REPO_DIR:      ${ADOS_REPO_DIR}"
  log_info "TOOL:               ${TOOL}"
  if [[ "${TOOL}" == "opencode" || "${TOOL}" == "all" ]]; then
    log_info "OPENCODE_GLOBAL_DIR: ${OPENCODE_GLOBAL_DIR}"
  fi
  if [[ "${TOOL}" == "claude" || "${TOOL}" == "all" ]]; then
    log_info "CLAUDE_GLOBAL_DIR:  ${CLAUDE_GLOBAL_DIR}"
  fi
  log_info "Branch:             ${ADOS_BRANCH}"

  clone_or_update_repo
  local head
  head="$(checkout_head_commit "${ADOS_REPO_DIR}")"
  log_info "Commit:             ${head:-unknown}"

  do_global_definitions "${ADOS_REPO_DIR}" "${head}"

  printf '\n'
  log_info "Done — ${_added} added, ${_updated} updated, ${_unchanged} unchanged"
  printf '\n'
  log_info "To set up a repository: run '${ADOS_REPO_DIR}/scripts/install.sh --local' in a repository root"
}

# ============================================================================
# DOMAIN FUNCTIONS — Local Install
# ============================================================================

# Resolve the ADOS source directory (where to copy artifacts from)
resolve_source_dir() {
  # 1. Explicit override via environment
  if [[ -n "${ADOS_SOURCE_DIR:-}" ]]; then
    if [[ -d "${ADOS_SOURCE_DIR}" ]]; then
      printf '%s' "${ADOS_SOURCE_DIR}"
      return 0
    else
      log_err "ADOS_SOURCE_DIR does not exist: ${ADOS_SOURCE_DIR}"
      return "${EXIT_CONFIG}"
    fi
  fi

  # 2. Running from the ADOS repo itself (script's own repo)
  # Note: BASH_SOURCE is unset when piped via curl|bash; skip this check in that case
  if [[ -n "${BASH_SOURCE[0]:-}" ]]; then
    local script_dir
    script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
    local candidate="${script_dir}/.."
    if [[ -f "${candidate}/AGENTS.md" && -d "${candidate}/.opencode/agents" ]]; then
      printf '%s' "$(cd "${candidate}" && pwd -P)"
      return 0
    fi
  fi

  # 3. Global install location
  if [[ -d "${ADOS_REPO_DIR}/.opencode/agents" ]]; then
    printf '%s' "${ADOS_REPO_DIR}"
    return 0
  fi

  log_err "Cannot find ADOS source. Install globally first (--global) or set ADOS_SOURCE_DIR"
  return "${EXIT_CONFIG}"
}

# Pull latest ADOS source before copying files (unless disabled)
auto_fetch_source() {
  local -r source_dir="$1"

  # Skip if auto-fetch is disabled
  if [[ "${NO_FETCH}" == "true" ]]; then
    log_debug "Auto-fetch disabled (--no-fetch)"
    return 0
  fi

  # Skip if ADOS_SOURCE_DIR is explicitly set (user controls source)
  if [[ -n "${ADOS_SOURCE_DIR:-}" ]]; then
    log_debug "Auto-fetch skipped (ADOS_SOURCE_DIR is set by user)"
    return 0
  fi

  # Only fetch if source is a git repo
  if [[ ! -d "${source_dir}/.git" ]]; then
    log_debug "Auto-fetch skipped (source is not a git repo)"
    return 0
  fi

  log_info "Fetching latest ADOS source..."

  # Switch branch if needed
  local current_branch
  current_branch="$(_git -C "${source_dir}" rev-parse --abbrev-ref HEAD 2>/dev/null || true)"
  if [[ -n "${current_branch}" && "${current_branch}" != "${ADOS_BRANCH}" ]]; then
    log_info "Switching source branch: ${current_branch} → ${ADOS_BRANCH}"
    run_cmd _git -C "${source_dir}" fetch origin 2>/dev/null || true
    run_cmd _git -C "${source_dir}" checkout "${ADOS_BRANCH}" 2>/dev/null \
      || run_cmd _git -C "${source_dir}" checkout -b "${ADOS_BRANCH}" "origin/${ADOS_BRANCH}" 2>/dev/null \
      || log_warn "Could not switch to branch ${ADOS_BRANCH}"
  fi

  if run_cmd _git -C "${source_dir}" pull --ff-only 2>/dev/null; then
    log_debug "Auto-fetch completed"
  else
    log_warn "Auto-fetch failed (continuing with current version; use --no-fetch to suppress)"
  fi

  # Show version info
  if [[ "${DRY_RUN}" != "true" ]]; then
    local short_sha
    short_sha="$(_git -C "${source_dir}" rev-parse --short HEAD 2>/dev/null || true)"
    if [[ -n "${short_sha}" ]]; then
      log_info "Source version: ${short_sha}"
    fi
  fi
}

# Verify we're in a git repository (root or subdir with --allow-non-root)
require_project_root() {
  if [[ -d ".git" ]]; then
    return 0
  fi

  # Check if we're inside a git repo at all
  local git_root
  git_root="$(_git rev-parse --show-toplevel 2>/dev/null || true)"

  if [[ -z "${git_root}" ]]; then
    die "Not inside a git repository. Run from a repository directory."
  fi

  # We're inside a git repo but not at the root
  if [[ "${ALLOW_NON_ROOT}" == "true" ]]; then
    log_warn "Not at git root. Installing into subdirectory: $(pwd)"
    log_warn "Git root is: ${git_root}"
    return 0
  fi

  log_err "Not a repository root (no .git directory in current directory)."
  log_err "  Current directory: $(pwd)"
  log_err "  Git root:          ${git_root}"
  log_err ""
  log_err "If you want to install into this subdirectory (e.g., monorepo subproject),"
  log_err "add --allow-non-root to the command."
  exit "${EXIT_USAGE}"
}

# Read the `ados_distribution` marker from a doc using a TWO-PATH parser (CRIT-1):
#   .md        -> the FIRST `---`-delimited frontmatter block only (line 1 must be
#                 `---`); within it, match `^ados_distribution:[ \t]*(.+)`, skipping
#                 `^#` comment lines; occurrences in the body or a second block are
#                 ignored.
#   .yaml/.yml -> a TOP-LEVEL `^ados_distribution:` key anywhere (these register
#                 templates have no frontmatter; a `---` block would break
#                 yaml.safe_load() consumers).
# CRLF-tolerant (a trailing \r is stripped per record so the regexes still match
# on a Windows working tree) and strips surrounding single/double quotes from the
# value (valid YAML `ados_distribution: "x"` / '"x"' returns the bare enum).
# Returns the trimmed marker value, or "missing" if absent / no frontmatter.
# (Pure POSIX awk — NFR-4: no YAML library.) Mirrors the guard's parser EXACTLY.
get_marker() {
  local -r file="$1"
  local ext
  ext="${file##*.}"
  case "${ext}" in
    md)
      awk '
        BEGIN { in_fm = 0; val = "missing" }
        { sub(/\r$/, "") }
        NR == 1 && /^---[ \t]*$/ { in_fm = 1; next }
        in_fm && /^---[ \t]*$/ { in_fm = 0 }
        in_fm && /^[#]/ { next }
        in_fm && /^ados_distribution:[ \t]*.+$/ {
          s = $0
          sub(/^ados_distribution:[ \t]*/, "", s)
          sub(/[ \t]+$/, "", s)
          sub(/^['"'"'"]/, "", s)
          sub(/['"'"'"]$/, "", s)
          val = s
          in_fm = 0
        }
        END { print val }
      ' "${file}"
      ;;
    yaml|yml)
      awk '
        BEGIN { val = "missing" }
        { sub(/\r$/, "") }
        /^ados_distribution:[ \t]*.+$/ {
          s = $0
          sub(/^ados_distribution:[ \t]*/, "", s)
          sub(/[ \t]+$/, "", s)
          sub(/^['"'"'"]/, "", s)
          sub(/['"'"'"]$/, "", s)
          val = s
        }
        END { print val }
      ' "${file}"
      ;;
    *)
      printf 'missing'
      ;;
  esac
}

install_local_files() {
  local -r source_dir="$1"

  # --- Repository-specific files (preserve local edits) ---
  local file
  for file in "${ADOS_PROJECT_FILES[@]}"; do
    if [[ -f "${source_dir}/${file}" ]]; then
      copy_file_with_diff "${source_dir}/${file}" "${file}" "${file}"
    else
      log_warn "Skipping (not in source): ${file}"
    fi
  done

  # --- User-modifiable files (install if missing; preserve local edits on update) ---
  for file in "${ADOS_USER_MODIFIABLE_FILES[@]}"; do
    if [[ -f "${source_dir}/${file}" ]]; then
      copy_user_modifiable_file "${source_dir}/${file}" "${file}" "${file}"
    else
      log_warn "Skipping (not in source): ${file}"
    fi
  done

  # --- Updatable files (always track upstream) ---
  # A stale manifest entry (file renamed/removed upstream) must not abort the
  # whole install: warn and skip so the remaining files still get installed.
  for file in "${ADOS_UPDATABLE_FILES[@]}"; do
    if [[ -f "${source_dir}/${file}" ]]; then
      copy_updatable_file "${source_dir}/${file}" "${file}" "${file}"
    else
      log_warn "Skipping (not in source): ${file}"
    fi
  done

  # --- Guides: install set DERIVED from the ados_distribution marker ---
  # Only guides marked `redistributable` are installed (the hand-list is gone).
  # This is the marker-driven half of F-2: adding a redistributable guide needs
  # no manifest edit; the guard (test-doc-distribution.sh) keeps the set correct.
  if [[ -d "${source_dir}/doc/guides" ]]; then
    local guide_file marker guide_name
    for guide_file in "${source_dir}/doc/guides"/*.md; do
      [[ -f "${guide_file}" ]] || continue
      marker="$(get_marker "${guide_file}")"
      if [[ "${marker}" != "redistributable" ]]; then
        log_debug "skip   doc/guides/$(basename "${guide_file}") (ados_distribution=${marker})"
        continue
      fi
      guide_name="$(basename "${guide_file}")"
      copy_updatable_file "${guide_file}" "doc/guides/${guide_name}" "doc/guides/${guide_name}"
    done
  fi

  # --- Templates: recursive install (*.md + *.yaml + blueprints/**) ---
  # Per ODR-0001 / DEC-1 / DEC-2 — blueprints and the 4 YAML register templates
  # now install (previously the flat `*.md` glob silently dropped them).
  # Reuses copy_updatable_file (content-sync: overwrite only when content differs).
  if [[ -d "${source_dir}/${ADOS_TEMPLATE_DIR}" ]]; then
    ensure_dir "${ADOS_TEMPLATE_DIR}" "${ADOS_TEMPLATE_DIR}"
    # globstar covers nested blueprints/**; nullglob keeps unmatched globs empty.
    local _gs_was_on="off" _ng_was_on="off"
    shopt -q globstar && _gs_was_on="on"
    shopt -q nullglob && _ng_was_on="on"
    shopt -s globstar nullglob
    local tmpl_file tmpl_rel
    for tmpl_file in "${source_dir}/${ADOS_TEMPLATE_DIR}"/**/*.md "${source_dir}/${ADOS_TEMPLATE_DIR}"/**/*.yaml; do
      [[ -f "${tmpl_file}" ]] || continue
      # Preserve the relative path under doc/templates/ (e.g. blueprints/x.md).
      tmpl_rel="${tmpl_file#"${source_dir}/"}"
      copy_updatable_file "${tmpl_file}" "${tmpl_rel}" "${tmpl_rel}"
    done
    [[ "${_gs_was_on}" == "off" ]] && shopt -u globstar
    [[ "${_ng_was_on}" == "off" ]] && shopt -u nullglob
  else
    log_warn "Templates directory not found: ${source_dir}/${ADOS_TEMPLATE_DIR}"
  fi

  # --- Delivery scripts (always track upstream, must be executable) ---
  if [[ -d "${source_dir}/scripts" ]]; then
    ensure_dir "scripts" "scripts"
    local script_file
    for script_file in "${ADOS_DELIVERY_SCRIPTS[@]}"; do
      if [[ -f "${source_dir}/${script_file}" ]]; then
        copy_updatable_file "${source_dir}/${script_file}" "${script_file}" "${script_file}"
        chmod +x "${script_file}" 2>/dev/null || true
      else
        log_warn "Skipping (not in source): ${script_file}"
      fi
    done
  else
    log_warn "Scripts directory not found in source"
  fi

  # --- Hook examples (installed but never activated) ---
  local hook_example
  for hook_example in "${ADOS_HOOK_EXAMPLES[@]}"; do
    if [[ -f "${source_dir}/${hook_example}" ]]; then
      copy_updatable_file "${source_dir}/${hook_example}" "${hook_example}" "${hook_example}"
      chmod +x "${hook_example}" 2>/dev/null || true
    fi
  done

  # --- Delivery tools (always track upstream, must be executable) ---
  if [[ -d "${source_dir}/tools" ]]; then
    ensure_dir "tools" "tools"
    local tool_file
    for tool_file in "${ADOS_DELIVERY_TOOLS[@]}"; do
      if [[ -f "${source_dir}/${tool_file}" ]]; then
        copy_updatable_file "${source_dir}/${tool_file}" "${tool_file}" "${tool_file}"
        chmod +x "${tool_file}" 2>/dev/null || true
      else
        log_warn "Skipping (not in source): ${tool_file}"
      fi
    done
  else
    log_warn "Tools directory not found in source"
  fi

  # --- Directory stubs ---
  local dir
  for dir in "${ADOS_LOCAL_DIRS[@]}"; do
    ensure_dir "${dir}" "${dir}"
  done

  # --- .gitignore entries ---
  ensure_gitignore_entry ".gitignore" ".ai/local/"
  ensure_gitignore_entry ".gitignore" ".ai/local"
  
  # Tool-specific: Copy .ados-claude/ for Claude Code
  # NOTE: --tool claude is deprecated for local mode too.
  # For local development, use: claude --plugin-dir .ados-claude
  # For global installation, use Claude Code's plugin system:
  #   /plugin marketplace add juliusz-cwiakalski/agentic-delivery-os
  #   /plugin install ados@ados
  if [[ "${TOOL}" == "claude" || "${TOOL}" == "all" ]]; then
    log_warn ""
    log_warn "=== DEPRECATION NOTICE ==="
    log_warn "The --tool claude option is deprecated."
    log_warn "For local development: claude --plugin-dir .ados-claude"
    log_warn "For global installation, use Claude Code's plugin system:"
    log_warn "  /plugin marketplace add juliusz-cwiakalski/agentic-delivery-os"
    log_warn "  /plugin install ados@ados"
    log_warn "=========================="
    log_warn ""
    
    local -r claude_src="${source_dir}/.ados-claude"
    if [[ -d "${claude_src}" ]]; then
      log_info "Copying Claude Code plugin..."
      
      # Copy agents
      if [[ -d "${claude_src}/agents" ]]; then
        local claude_agent_dest="./.claude/agents"
        ensure_dir "${claude_agent_dest}" "./.claude/agents"
        local agent_file
        for agent_file in "${claude_src}/agents"/*.md; do
          [[ -f "${agent_file}" ]] || continue
          local agent_name
          agent_name="$(basename "${agent_file}")"
          copy_file_with_diff "${agent_file}" "${claude_agent_dest}/${agent_name}" ".claude/agents/${agent_name}"
        done
      fi
      
      # Copy skills
      if [[ -d "${claude_src}/skills" ]]; then
        local claude_skill_dest="./.claude/skills"
        ensure_dir "${claude_skill_dest}" "./.claude/skills"
        local skill_dir
        for skill_dir in "${claude_src}/skills"/*/; do
          [[ -d "${skill_dir}" ]] || continue
          local skill_name
          skill_name="$(basename "${skill_dir}")"
          local skill_file="${skill_dir}SKILL.md"
          if [[ -f "${skill_file}" ]]; then
            ensure_dir "${claude_skill_dest}/${skill_name}" ".claude/skills/${skill_name}"
            copy_file_with_diff "${skill_file}" "${claude_skill_dest}/${skill_name}/SKILL.md" ".claude/skills/${skill_name}/SKILL.md"
          fi
        done
      fi
    else
      log_warn "Claude Code plugin directory not found: ${claude_src}"
    fi
  fi
}

# ============================================================================
# LAUNCHER REGISTRATION (GH-320 F-6, DEC-12, DEC-15)
# ============================================================================

# The one declared layout reference to the CLI entry the launcher executes.
readonly CLI_ENTRY_RELATIVE="packages/cli/bin/jaiship.ts"

# The delivered launcher's own content marker. The launcher step owns exactly the
# content this script writes; anything else at the brand install path is a
# managed or foreign artifact, decided by WHAT IS AT THE PATH and never by the
# install record.
readonly LAUNCHER_CONTENT_MARKER="# Installed by the local install"
readonly LAUNCHER_TARGET_MARKER="readonly TARGET="
# The probe window that decides launcher ownership: both markers are in the
# header, so a bounded read never touches the whole installed binary.
readonly LAUNCHER_PROBE_BYTES=4096

# Ask the executable's own state-free self-description for the brand install
# path, with the working-name override scrubbed from that child's environment,
# and expand only the leading home marker. The path is never composed here.
resolve_launcher_path() {
  local -r source_dir="$1"
  local -r entry="${source_dir}/${CLI_ENTRY_RELATIVE}"
  local declared
  if ! declared="$(env -u DELIVERY_OS_WORKING_NAME bun "${entry}" --print-install-path 2>/dev/null)"; then
    log_err "the executable did not answer --print-install-path: ${entry}"
    return 1
  fi
  case "${declared}" in
    "~/"*) printf '%s' "${HOME}/${declared#\~/}" ;;
    /*)    printf '%s' "${declared}" ;;
    *)
      log_err "the executable answered an unusable install path: ${declared}"
      return 1
      ;;
  esac
}

# Register the executable launcher at the brand install path.
#
# Exactly one absolute target is recorded at install time; the launcher execs it
# with the invocation arguments passed through and the environment unmodified.
# Re-running an unchanged install rewrites nothing, a different source repoints
# the launcher, and a missing target answers one bounded diagnostic. A missing
# runtime or a source tree without the CLI entry is a classified failure, never
# a silent skip.
install_local_launcher() {
  local -r source_dir="$1"
  local -r entry="${source_dir}/${CLI_ENTRY_RELATIVE}"

  # A dry run is a PLAN-ONLY PREVIEW (DEC-15, NFR-5): it evaluates no install-time
  # precondition — no runtime probe, no CLI-entry existence check, no launcher
  # write — and prints one line marked as a plan naming the target it would
  # record. It never claims a launcher exists, and it is not a silent skip.
  if [[ "${DRY_RUN}" == "true" ]]; then
    log_info "[DRY-RUN] Would register the launcher for the CLI entry ${entry} (preview only; install-time preconditions are not evaluated)"
    return 0
  fi

  if [[ ! -f "${entry}" ]]; then
    log_fatal "the resolved source tree has no CLI entry: expected ${entry}"
  fi
  if ! command -v bun >/dev/null 2>&1; then
    log_fatal "the Bun runtime is required at install time for the launcher step but is not on PATH"
  fi

  local install_path
  if ! install_path="$(resolve_launcher_path "${source_dir}")"; then
    log_fatal "the executable did not answer a usable install path for the launcher"
  fi

  # The recorded target is rendered as one safely quoted shell word: `printf %q`
  # escapes every byte bash needs escaped, so a source path containing a single
  # quote, a backslash, or a space still yields a valid, non-injectable launcher.
  local quoted_entry
  quoted_entry="$(printf '%q' "${entry}")"
  local content
  content="$(
    cat <<LAUNCHER
#!/usr/bin/env bash
# Installed by the local install; re-run the local install to update or repoint.
readonly TARGET=${quoted_entry}
if [[ ! -f "\${TARGET}" ]]; then
  printf 'the installed target %s no longer exists; re-run the local install to repoint it\n' "\${TARGET}" >&2
  exit 1
fi
exec bun "\${TARGET}" "\$@"
LAUNCHER
  )"

  # One predicate governs this step: anything at the brand install path that is
  # not the delivered launcher — the installed artifact, the slot, or any other
  # content, and whether or not a record exists — belongs to the lifecycle family
  # and is refused here. A symlink and a directory are refused for the same
  # reason; a record-free state is still a refusal.
  if [[ -L "${install_path}" ]] || [[ -d "${install_path}" ]]; then
    log_err "refusing: ${install_path} is not the delivered launcher; update the product with the lifecycle command \`install\` (it owns the artifact, the slot, and the record); no launcher was written"
    return "${EXIT_CONFIG}"
  fi
  local existing=""
  if [[ -f "${install_path}" ]]; then
    # Bounded and byte-safe: the installed artifact is the compiled binary, so
    # read only the launcher header's worth of bytes and drop NUL bytes before
    # the bytes become a shell variable. Both markers live in that header, so a
    # 4 KiB probe decides ownership exactly as the whole file would.
    existing="$(
      head -c "${LAUNCHER_PROBE_BYTES}" "${install_path}" 2>/dev/null | LC_ALL=C tr -d '\000' || true
    )"
    if [[ "${existing}" != *"${LAUNCHER_CONTENT_MARKER}"* || "${existing}" != *"${LAUNCHER_TARGET_MARKER}"* ]]; then
      log_err "refusing: ${install_path} holds content this installer does not own; update the product with the lifecycle command \`install\` (it owns the artifact, the slot, and the record); no launcher was written"
      return "${EXIT_CONFIG}"
    fi
  fi
  if [[ "${existing}" == "${content}" ]]; then
    log_debug "Launcher unchanged: ${install_path}"
    return 0
  fi

  local launcher_dir
  launcher_dir="$(dirname "${install_path}")"
  run_cmd _mkdir -p "${launcher_dir}"
  local -r staging="${install_path}.tmp.$$"
  printf '%s\n' "${content}" >"${staging}"
  chmod 755 "${staging}"
  mv -f "${staging}" "${install_path}"
  log_info "Launcher registered: ${install_path} -> ${entry}"
}

do_local_install() {
  require_project_root
  validate_paths

  local source_dir
  source_dir="$(resolve_source_dir)" || exit $?
  # The recorded launcher target must be absolute even when the operator names a
  # relative source (F-6/DEC-13); resolve once here, with logical `pwd`, so a
  # symlinked source keeps the path the operator gave.
  source_dir="$(cd -- "${source_dir}" && pwd)" || exit $?

  # Auto-fetch latest source before installing
  auto_fetch_source "${source_dir}"

  log_info "=== ADOS Local Install ==="
  log_info "Source:  ${source_dir}"
  log_info "Target:  $(pwd)"
  log_info "TOOL:    ${TOOL}"
  [[ "${ADOS_BRANCH}" != "main" ]] && log_info "Branch:  ${ADOS_BRANCH}"
  [[ "${FORCE}" == "true" ]] && log_info "Mode:    force (overwrite existing files)"
  [[ "${INTERACTIVE}" == "true" ]] && log_info "Mode:    interactive (prompt on diff)"

  reset_counters
  install_local_files "${source_dir}"

  install_local_launcher "${source_dir}" || return $?

  printf '\n'
  log_info "Done — ${_added} added, ${_updated} updated, ${_unchanged} unchanged"
  printf '\n'
  if [[ "${_added}" -gt 0 ]]; then
    log_info "Next steps:"
    if [[ "${TOOL}" == "opencode" || "${TOOL}" == "all" ]]; then
      log_info "  1. Open this project in OpenCode (https://opencode.ai)"
      log_info "  2. Run /bootstrap to complete setup with AI-guided configuration"
      log_info "     The bootstrapper will detect your tracker, generate PM instructions,"
      log_info "     and customize AGENTS.md for your project."
    fi
    if [[ "${TOOL}" == "claude" || "${TOOL}" == "all" ]]; then
      log_info ""
      log_info "  For Claude Code: Use Claude Code's plugin system instead:"
      log_info "    /plugin marketplace add juliusz-cwiakalski/agentic-delivery-os"
      log_info "    /plugin install ados@ados"
      log_info ""
      log_info "  For local development: claude --plugin-dir .ados-claude"
    fi
  else
    log_info "Project artifacts updated to latest ADOS version"
    log_info "Templates, guides, and handbook updated; project-specific files preserved"
  fi
}

# ============================================================================
# CLI
# ============================================================================
usage() {
  cat <<EOF
Usage: ${APP_NAME} [--global|--local] [options]

Install or update Agentic Delivery OS (ADOS) globally or into a local repository.
Re-running is safe and idempotent — only changed files are updated.

Modes:
  -g, --global       Clone/update ADOS repo at ~/.ados/ and hand the artifact
                     classes to their owners: when the checkout carries a compiled
                     artifact whose build token identifies its HEAD, that
                     artifact's own install runs (one command installs the
                     product and the definitions); otherwise the definitions are
                     seeded by name only where no managed install exists.
  -l, --local        Copy ADOS artifacts into the current repository (default).
                     Re-running content-syncs (overwrites) redistributable guides,
                     templates, and handbook to the latest ADOS version while
                     preserving repository-specific files (pm-instructions.md).
                     NOTE: copy a template to a working file rather than editing
                     it in place — re-running will overwrite in-place edits to
                     redistributable docs.
                     A local install ALSO registers the tool's executable
                     launcher at the brand install path (the path the executable
                     answers for --print-install-path). That step requires the
                     Bun runtime at install time; a missing runtime or a source
                     tree without the CLI entry is a classified failure naming
                     what is missing, and no launcher is written. DRY_RUN reports
                     the planned registration and writes nothing.

Dependencies:
  bash>=4, git, diff, cp, mkdir, and Bun at install time (the local launcher
  registration asks the executable for its install path).

Tool Selection:
      --tool <name>  Which AI coding tool to install for (default: opencode)
                     opencode: Install for OpenCode only
                     claude:   [DEPRECATED] Use /plugin marketplace add instead
                     all:      [DEPRECATED] Install for both tools

Options:
  -h, --help             Show this help message
  -V, --version          Show version
  -b, --branch <name>    Install from a specific branch (default: main-tools,
                         the declared default; main selects the public baseline)
  -n, --dry-run          Show what would be done without doing it
  -v, --verbose          Enable debug output
  -f, --force            Overwrite ALL existing files (including repository-specific)
  -i, --interactive      Show diff and prompt before overwriting changed files
      --no-fetch         Skip auto-fetching latest ADOS source before local install
      --allow-non-root   Allow local install in a subdirectory (for monorepo subprojects)

File handling (--local mode):
  Updatable files (guides, templates, handbook, bash.md) are CONTENT-SYNCED to
  upstream — overwritten when content differs.
  User-modifiable files (doc/00-index.md, .ai/rules/README.md) are installed on
  first run but PRESERVED on update if locally modified. Use --interactive to
  review diffs before overwriting, or --force to overwrite everything.
  Repository-specific files (pm-instructions.md) are never overwritten.

Definitions (--global):
  The lifecycle's install command owns the installed definitions: one command
  installs the artifact and the OpenCode agent and command definitions from one
  verified revision. The install status report names the definitions condition
  and the update command.
  Destination root: OPENCODE_GLOBAL_DIR when set, otherwise
  <home>/.config/opencode, with agents/ and commands/.
  Copy rule: by name only — each product file is compared with its same-named
  entry and only differing content is written; nothing is ever deleted, so a
  file the installer does not ship is never changed or removed.
  only the selected harness's directory is written: --tool claude and --tool all
  write the Claude Code directory, and --tool opencode is the default. The
  OpenCode definitions are seeded only before a product exists (no managed
  install at the brand install path); a selected Claude projection is written
  even then. A delegated artifact's install runs only when OpenCode is selected.

Installation targets:
  OpenCode (default):
    --global: ~/.config/opencode/agents/ and ~/.config/opencode/commands/
    --local installs no OpenCode definitions (repository docs and scripts only)
  Claude Code:
    --tool claude is DEPRECATED. Use Claude Code's plugin system instead:
      /plugin marketplace add juliusz-cwiakalski/agentic-delivery-os
      /plugin install ados@ados
    For local development: claude --plugin-dir .ados-claude

One-liner global install (the raw URL derives from the declared default branch):
  curl -fsSL ${ADOS_RAW_URL}/scripts/install.sh | bash -s -- --global

Install from a specific branch (for testing pre-merge changes):
  curl -fsSL ${ADOS_RAW_URL}/scripts/install.sh | bash -s -- --global -b feat/my-branch

Install for Claude Code globally:
  curl -fsSL ${ADOS_RAW_URL}/scripts/install.sh | bash -s -- --global --tool claude

Local repository install (after global install):
  ${ADOS_REPO_DIR}/scripts/install.sh --local

Environment:
  ADOS_REPO_URL          Override git clone URL
  ADOS_BRANCH            Override branch (default: main-tools, the declared
                         default; main selects the public baseline; same as --branch)
  ADOS_HOME              Override ~/.ados directory
  ADOS_REPO_DIR          Override ~/.ados/repo directory
  OPENCODE_GLOBAL_DIR    Override ~/.config/opencode directory
  CLAUDE_GLOBAL_DIR      Override ~/.claude directory
  ADOS_SOURCE_DIR        Override source repo for local install (disables auto-fetch)
  DRY_RUN                Set to 'true' to preview changes
  VERBOSE                Set to 'true' for debug output
EOF
}

parse_args() {
  while (($#)); do
    case "$1" in
      -h|--help) usage; exit 0 ;;
      -V|--version) printf '%s %s\n' "${APP_NAME}" "${APP_VERSION}"; exit 0 ;;
      -g|--global) INSTALL_MODE="global" ;;
      -l|--local) INSTALL_MODE="local" ;;
      -b|--branch) shift; ADOS_BRANCH="${1:?--branch requires a branch name}" ;;
      -n|--dry-run) DRY_RUN=true ;;
      -v|--verbose) VERBOSE=true ;;
      -f|--force) FORCE=true ;;
      -i|--interactive) INTERACTIVE=true ;;
      --no-fetch) NO_FETCH=true ;;
      --allow-non-root) ALLOW_NON_ROOT=true ;;
      --tool)
        shift
        case "${1}" in
          opencode|claude|all) TOOL="${1}" ;;
          *) die "Invalid tool: ${1}. Must be opencode, claude, or all" ;;
        esac
        ;;
      --) shift; break ;;
      -*) die "Unknown option: $1" ;;
      *) break ;;
    esac
    shift
  done
}

# ============================================================================
# MAIN
# ============================================================================
main() {
  parse_args "$@"

  # Default to local if no mode specified
  if [[ -z "${INSTALL_MODE}" ]]; then
    INSTALL_MODE="local"
  fi

  log_debug "INSTALL_MODE=${INSTALL_MODE}"
  log_debug "ADOS_BRANCH=${ADOS_BRANCH}"
  log_debug "TOOL=${TOOL}"
  log_debug "DRY_RUN=${DRY_RUN}"
  log_debug "VERBOSE=${VERBOSE}"
  log_debug "FORCE=${FORCE}"
  log_debug "INTERACTIVE=${INTERACTIVE}"
  log_debug "NO_FETCH=${NO_FETCH}"

  case "${INSTALL_MODE}" in
    global) do_global_install ;;
    local)  do_local_install ;;
    *)      die "Invalid install mode: ${INSTALL_MODE}" ;;
  esac
}

# Testable main guard (${BASH_SOURCE[0]:-} handles curl|bash where BASH_SOURCE is unset)
if [[ -z "${BASH_SOURCE[0]:-}" || "${BASH_SOURCE[0]}" == "${0}" ]]; then
  main "$@"
fi
