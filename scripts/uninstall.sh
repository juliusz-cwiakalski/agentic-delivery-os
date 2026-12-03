#!/usr/bin/env bash
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
# Latest version: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main/scripts/uninstall.sh
# uninstall.sh — Remove Agentic Delivery OS (ADOS) from global or local install
#
# Dependencies: bash>=4, rm, grep
# Usage: ./uninstall.sh [--global|--local] [options]
#
# Two modes:
#   --global (-g)  Remove the product's agent and command files by name from
#                  ~/.config/opencode/agents/ and ~/.config/opencode/commands/,
#                  from the prior singular ~/.config/opencode/agent/ and
#                  ~/.config/opencode/command/ when present, and delete ~/.ados/
#                  The product's install command owns the installed definitions,
#                  so the next install re-creates this removal; run
#                  `install uninstall` first when the definitions must be gone
#                  for good. This by-name removal is not durable on a managed
#                  host.
#   --local  (-l)  Remove ADOS artifacts from the current repository (with confirmation)
#
# Environment:
#   ADOS_HOME              - Override ADOS home directory (default: ~/.ados)
#   ADOS_REPO_DIR          - Override cloned repo location (default: ~/.ados/repo)
#   OPENCODE_GLOBAL_DIR    - Override opencode config dir (default: ~/.config/opencode)
#   DRY_RUN                - Set to 'true' to skip destructive operations
#   VERBOSE                - Set to 'true' for debug output
#
# Exit codes:
#   0 - Success
#   2 - Usage error
#   3 - Configuration error
#   4 - Runtime error
#   5 - External command failure

set -Eeuo pipefail
set -o errtrace
shopt -s inherit_errexit 2>/dev/null || true
IFS=$'\n\t'

# --- bash>=4 capability check (PR #74 review C2). ---
# uninstall.sh uses `shopt -s globstar` for marker-driven recursive template
# removal (doc/templates/**; see remove_local_files). globstar is bash>=4 — on
# macOS system bash 3.2 the option does not exist and, under `set -e`, the
# failing `shopt -s globstar` would abort with an opaque error. Fail loudly
# instead. Mirrors scripts/.tests/test-doc-distribution.sh's capability check.
if ! (shopt -s globstar) >/dev/null 2>&1; then
  printf '[ERROR] %s requires bash>=4 (globstar unsupported by this shell: %s). On macOS install bash 4+ (e.g. "brew install bash") or run via the CI container.\n' \
    "${0##*/}" "${BASH_VERSION:-unknown}" >&2
  exit 1
fi

# ============================================================================
# SETTINGS
# ============================================================================
readonly APP_NAME="ados-uninstall"
readonly APP_VERSION="2.0.0"
readonly LOG_TAG="(${APP_NAME})"

# Exit codes
readonly EXIT_USAGE=2
readonly EXIT_RUNTIME=4

# Configurable via environment
readonly ADOS_HOME="${ADOS_HOME:-${HOME}/.ados}"
readonly ADOS_REPO_DIR="${ADOS_REPO_DIR:-${ADOS_HOME}/repo}"
readonly OPENCODE_GLOBAL_DIR="${OPENCODE_GLOBAL_DIR:-${HOME}/.config/opencode}"

DRY_RUN="${DRY_RUN:-false}"
VERBOSE="${VERBOSE:-false}"
FORCE="${FORCE:-false}"

# Uninstall mode: "global" or "local"
UNINSTALL_MODE=""

# Known ADOS agent files (installed globally)
readonly ADOS_AGENT_FILES=(
  bootstrapper.md doc-syncer.md test-plan-writer.md plan-writer.md
  spec-writer.md decision-advisor.md decision-critic.md pm.md image-reviewer.md image-generator.md
  toolsmith.md committer.md designer.md reviewer.md runner.md coder.md
  fixer.md pr-manager.md external-researcher.md editor.md
  meeting-organizer.md review-feedback-applier.md
  ceo.md ceo-assistant.md
  readiness-reviewer.md
)

# Known ADOS command files (installed globally)
readonly ADOS_COMMAND_FILES=(
  bootstrap.md plan-decision.md write-decision.md review-decision.md plan-change.md review.md
  commit.md pr.md run-plan.md check.md design.md write-spec.md
  review-deep.md write-plan.md write-test-plan.md sync-docs.md check-fix.md
  apply-review-feedback.md check-readiness.md review-remote.md
)

# Known ADOS local files — repository-specific (customized per repository)
# Note: pm-instructions.md (.ai/agent/pm-instructions.md) is NOT removed — it's
# user-created (by /bootstrap or manually), never installed by install.sh, and
# lives outside the doc/guides|doc/templates|standalone paths walked below.
readonly ADOS_LOCAL_PROJECT_FILES=(
)

# Standalone non-guide DOC paths to CHECK for marker-driven removal (PR #74
# review C1). These live outside the globbed doc/guides|doc/templates classes,
# so the removal loop walks this explicit list and removes each ONLY when its
# `ados_distribution` marker is `redistributable` (e.g. decisions/00-index.md is
# `project-generated` and is therefore preserved). Mirrors install.sh's
# ADOS_UPDATABLE_FILES non-guide entries. Guides and templates are NOT listed
# here — their removal is glob+marker-driven (see remove_local_files). This list
# MUST stay in sync with install.sh's standalone manifest (independent copies,
# like the guard's STANDALONE set, so a drift is observable).
readonly ADOS_LOCAL_STANDALONE_DOCS=(
  "doc/documentation-handbook.md"
  "doc/00-index.md"
  "doc/decisions/README.md"
  "doc/decisions/00-index.md"
  ".ai/rules/README.md"
)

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
_rm() { command rm "$@"; }

# ----------------------------------------------------------------------------
# get_marker() — TWO-PATH parser, mirrors install.sh's parser EXACTLY (PR #74
# review C1). This is a deliberate byte-for-byte copy so marker-driven removal
# agrees with marker-driven install; consolidating the two into a shared lib is
# a separate future refactor (tracked independently).
#   .md        -> the FIRST `---`-delimited frontmatter block only (line 1 must
#                 be `---`); within it, match `^ados_distribution:[ \t]*(.+)`,
#                 skipping `^#` comment lines; body / second-block occurrences
#                 are ignored.
#   .yaml/.yml -> a TOP-LEVEL `^ados_distribution:` key anywhere (register
#                 templates have no frontmatter; a `---` block would break
#                 yaml.safe_load() consumers).
# CRLF-tolerant and strips surrounding single/double quotes from the value.
# Returns the trimmed marker value, or "missing" if absent / no frontmatter.
# ----------------------------------------------------------------------------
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

# ============================================================================
# DOMAIN FUNCTIONS — Shared
# ============================================================================

_removed=0
_skipped=0

reset_counters() {
  _removed=0
  _skipped=0
}

# Remove a single file if it exists. Increments counters.
remove_file() {
  local -r path="$1"
  local -r label="${2:-${path}}"

  if [[ -f "${path}" || -L "${path}" ]]; then
    run_cmd _rm -f "${path}"
    log_info "remove ${label}"
    ((_removed++)) || true
  else
    log_debug "skip   ${label} (not found)"
    ((_skipped++)) || true
  fi
}

# Safely remove a directory if it exists and is valid
safe_rmdir() {
  local -r dir="$1"
  local -r label="${2:-${dir}}"

  # Safety: refuse empty path
  if [[ -z "${dir}" ]]; then
    log_err "Refusing to remove dangerous path: ''"
    return "${EXIT_RUNTIME}"
  fi

  # Canonicalize paths for safe comparison (resolve trailing slashes, dots, symlinks)
  local canonical_dir canonical_home
  canonical_dir="$(realpath -m "${dir}" 2>/dev/null || readlink -m "${dir}" 2>/dev/null || printf '%s' "${dir}")"
  canonical_home="$(realpath -m "${HOME}" 2>/dev/null || readlink -m "${HOME}" 2>/dev/null || printf '%s' "${HOME}")"

  # Safety: never rm root or home
  if [[ "${canonical_dir}" == "/" || "${canonical_dir}" == "${canonical_home}" ]]; then
    log_err "Refusing to remove dangerous path: '${dir}'"
    return "${EXIT_RUNTIME}"
  fi

  # Safety: minimum path depth (at least 3 components like /home/user/dir)
  local depth
  depth="$(printf '%s' "${canonical_dir}" | tr -cd '/' | wc -c)"
  if [[ "${depth}" -lt 3 ]]; then
    log_err "Refusing to remove shallow path (depth ${depth}): '${dir}'"
    return "${EXIT_RUNTIME}"
  fi

  if [[ -d "${dir}" ]]; then
    run_cmd _rm -rf "${dir}"
    log_info "remove ${label}/"
  else
    log_debug "skip   ${label}/ (not found)"
  fi
}

# Prompt user for confirmation (unless --force or DRY_RUN)
confirm_action() {
  local -r message="$1"

  if [[ "${FORCE}" == "true" || "${DRY_RUN}" == "true" ]]; then
    return 0
  fi

  printf '%s [y/N] ' "${message}"
  local answer
  read -r answer
  case "${answer}" in
    [yY]|[yY][eE][sS]) return 0 ;;
    *) return 1 ;;
  esac
}

# ============================================================================
# DOMAIN FUNCTIONS — Global Uninstall
# ============================================================================

remove_global_agents() {
  local -r agents_dir="${OPENCODE_GLOBAL_DIR}/agents"
  local -r legacy_agent_dir="${OPENCODE_GLOBAL_DIR}/agent"

  local name
  if [[ -d "${agents_dir}" ]]; then
    for name in "${ADOS_AGENT_FILES[@]}"; do
      remove_file "${agents_dir}/${name}" "agents/${name}"
    done
  else
    log_debug "Agent directory not found: ${agents_dir}"
  fi

  # Prior singular destination (pre-GH-418 layout); only the product's own
  # names are removed, so an adopter's custom definitions stay.
  if [[ -d "${legacy_agent_dir}" ]]; then
    for name in "${ADOS_AGENT_FILES[@]}"; do
      remove_file "${legacy_agent_dir}/${name}" "agent/${name}"
    done
  fi
}

remove_global_commands() {
  local -r commands_dir="${OPENCODE_GLOBAL_DIR}/commands"
  local -r legacy_command_dir="${OPENCODE_GLOBAL_DIR}/command"

  local name
  if [[ -d "${commands_dir}" ]]; then
    for name in "${ADOS_COMMAND_FILES[@]}"; do
      remove_file "${commands_dir}/${name}" "commands/${name}"
    done
  else
    log_debug "Command directory not found: ${commands_dir}"
  fi

  # Prior singular destination (pre-GH-418 layout); only the product's own
  # names are removed, so an adopter's custom commands stay.
  if [[ -d "${legacy_command_dir}" ]]; then
    for name in "${ADOS_COMMAND_FILES[@]}"; do
      remove_file "${legacy_command_dir}/${name}" "command/${name}"
    done
  fi
}

# The one declared layout reference to the primary-identity CLI entry. It is an
# independent copy of install.sh's reference (a drift is observable), and no
# brand install path or record path is written here.
readonly CLI_ENTRY_RELATIVE="packages/cli/bin/jaiship.ts"

# Report a managed install and name the owning removal command.
#
# The detection source is DECIDED: ask a REACHABLE primary-identity binary for its
# read-free `--print-install-path`, with the working-name override SCRUBBED from
# the child environment (the delivered install.sh probe pattern), and derive the
# record path from that answer. When no binary is reachable this reports NO
# managed install WITHOUT an error, guesses no path, and leaves the exit taxonomy
# unchanged. This surface never removes a binary, a slot, a record, or a Jaiship
# root.
report_managed_install() {
  local project_root="${1:-$(pwd)}"
  local entry="${project_root}/${CLI_ENTRY_RELATIVE}"
  local answer install_path record_path dir install_dir state_dir
  if [[ ! -f "${entry}" ]] || ! command -v bun >/dev/null 2>&1; then
    log_info "No managed install detected: no reachable product binary answers a brand install path; this surface removed no binary, slot, record, or Jaiship root"
    return 0
  fi
  if ! answer="$(env -u DELIVERY_OS_WORKING_NAME bun "${entry}" --print-install-path 2>/dev/null)"; then
    log_info "No managed install detected: the product binary did not answer --print-install-path; this surface removed no binary, slot, record, or Jaiship root"
    return 0
  fi
  case "${answer}" in
    "~/"*) install_path="${HOME}/${answer#\~/}" ;;
    /*)    install_path="${answer}" ;;
    *)
      log_info "No managed install detected: the product binary answered an unusable install path; this surface removed no binary, slot, record, or Jaiship root"
      return 0
      ;;
  esac
  install_dir="$(dirname "${install_path}")"
  dir="$(dirname "${install_dir}")"
  record_path="${dir}/install.json"
  if [[ -e "${install_path}" || -e "${install_path}.previous" || -e "${record_path}" ]]; then
    log_info "Managed install detected at ${install_path} (record ${record_path}); removal belongs to the lifecycle command 'install uninstall' — run it through the installed product binary. This surface removes no binary, slot, record, or Jaiship root."
  else
    log_info "No managed install detected at ${install_path} (record ${record_path}); this surface removes no binary, slot, record, or Jaiship root"
  fi
  return 0
}

do_global_uninstall() {
  log_info "=== ADOS Global Uninstall ==="
  log_info "ADOS_HOME:          ${ADOS_HOME}"
  log_info "OPENCODE_GLOBAL_DIR: ${OPENCODE_GLOBAL_DIR}"

  if ! confirm_action "Remove ADOS global installation? This will delete agent/command files and ${ADOS_HOME}"; then
    log_info "Aborted"
    return 0
  fi

  reset_counters
  remove_global_agents
  remove_global_commands

  # Remove ADOS home directory
  # shellcheck disable=SC2088  # 2nd arg is a cosmetic log label; tilde is intentional
  safe_rmdir "${ADOS_HOME}" "~/.ados"

  printf '\n'
  log_info "Done — ${_removed} files removed, ${_skipped} not found"
  log_info "ADOS global installation has been removed"
}

# ============================================================================
# DOMAIN FUNCTIONS — Local Uninstall
# ============================================================================

# Verify we're in a repository root (has .git directory)
require_project_root() {
  if [[ ! -d ".git" ]]; then
    die "Not a repository root (no .git directory). Run from your repository's root directory."
  fi
}

remove_local_files() {
  # Marker-driven removal (PR #74 review C1) — symmetric to install.sh's
  # marker-driven install. The removal set is DERIVED from each installed
  # repository file's `ados_distribution` marker: only `redistributable` files are
  # removed; `internal` / `project-generated` / unmarked files are preserved.
  # This eliminates the stale hand-list that orphaned newly-added redistributable
  # guides/templates on uninstall.
  #
  # Note: pm-instructions.md (.ai/agent/pm-instructions.md) is NOT removed — it
  # is user-created (by /bootstrap or manually), never installed by install.sh,
  # and lives outside the paths walked below.
  local file marker

  # --- Repository-specific files ---
  for file in "${ADOS_LOCAL_PROJECT_FILES[@]}"; do
    remove_file "${file}" "${file}"
  done

  # --- Guides: marker-driven (remove only redistributable-marked) ---
  if [[ -d "doc/guides" ]]; then
    for file in doc/guides/*.md; do
      [[ -f "${file}" ]] || continue
      marker="$(get_marker "${file}")"
      if [[ "${marker}" == "redistributable" ]]; then
        remove_file "${file}" "${file}"
      else
        log_debug "keep   ${file} (ados_distribution=${marker})"
      fi
    done
  fi

  # --- Templates: marker-driven recursive (md + yaml incl. blueprints/**) ---
  if [[ -d "doc/templates" ]]; then
    local _gs_was_on="off" _ng_was_on="off"
    shopt -q globstar && _gs_was_on="on"
    shopt -q nullglob && _ng_was_on="on"
    shopt -s globstar nullglob
    for file in doc/templates/**/*.md doc/templates/**/*.yaml; do
      [[ -f "${file}" ]] || continue
      marker="$(get_marker "${file}")"
      if [[ "${marker}" == "redistributable" ]]; then
        remove_file "${file}" "${file}"
      else
        log_debug "keep   ${file} (ados_distribution=${marker})"
      fi
    done
    [[ "${_gs_was_on}" == "off" ]] && shopt -u globstar
    [[ "${_ng_was_on}" == "off" ]] && shopt -u nullglob
  fi

  # --- Standalone non-guide docs: marker-driven (explicit check list) ---
  for file in "${ADOS_LOCAL_STANDALONE_DOCS[@]}"; do
    [[ -f "${file}" ]] || continue
    marker="$(get_marker "${file}")"
    if [[ "${marker}" == "redistributable" ]]; then
      remove_file "${file}" "${file}"
    else
      log_debug "keep   ${file} (ados_distribution=${marker})"
    fi
  done

  # --- Delivery scripts and tools ---
  # M-4: These are installed unconditionally by install.sh's
  # ADOS_DELIVERY_SCRIPTS / ADOS_DELIVERY_TOOLS arrays (not marker-driven),
  # so remove them unconditionally if present.
  local delivery_file
  for delivery_file in \
    "scripts/opencode-session.sh" \
    "scripts/deliver-ticket.sh" \
    "scripts/batch-deliver.sh" \
    "scripts/ceo-loop.sh" \
    "scripts/pm-liveness.sh" \
    "scripts/lint-commit-range.sh" \
    "scripts/hooks/pre-opencode-iteration-zai.sh" \
    "scripts/hooks/pre-opencode-iteration-owner-hold.sh" \
    "tools/clean-merged-branches"; do
    remove_file "${delivery_file}" "${delivery_file}"
  done

  # --- Remove empty directories (only if empty) ---
  local dir
  for dir in "scripts/hooks" "doc/templates" "doc/overview" "doc/spec/features" "doc/spec" "doc/decisions" "doc/changes" "doc/guides" ".ai/agent" ".ai/rules" ".ai/local" ".ai"; do
    if [[ -d "${dir}" ]]; then
      if [[ -z "$(ls -A "${dir}" 2>/dev/null)" ]]; then
        run_cmd rmdir "${dir}"
        log_info "remove ${dir}/ (empty)"
      else
        log_debug "skip   ${dir}/ (not empty)"
      fi
    fi
  done
}

do_local_uninstall() {
  require_project_root

  log_info "=== ADOS Local Uninstall ==="
  log_info "Project: $(pwd)"

  if ! confirm_action "Remove ADOS artifacts from this project?"; then
    log_info "Aborted"
    return 0
  fi

  reset_counters
  remove_local_files

  printf '\n'
  log_info "Done — ${_removed} files removed, ${_skipped} not found"
  log_info "Note: .gitignore entries for .ai/local/ were NOT removed (manual cleanup if needed)"
}

# ============================================================================
# CLI
# ============================================================================
usage() {
  cat <<EOF
Usage: ${APP_NAME} [--global|--local] [options]

Remove Agentic Delivery OS (ADOS) from global or local install.

Modes:
  -g, --global    Remove the product's agent and command files by name from
                  ~/.config/opencode/agents/ and ~/.config/opencode/commands/
                  (and from the prior singular ~/.config/opencode/agent/ and
                  ~/.config/opencode/command/ when present), then delete ~/.ados/
                  The product's install command owns the installed definitions,
                  so a managed host re-creates this removal on its next install;
                  run the product's own uninstall verb first when the
                  definitions must be gone for good.
  -l, --local     Remove ADOS artifacts from the current repository

Options:
  -h, --help      Show this help message
  -V, --version   Show version
  -n, --dry-run   Show what would be removed without doing it
  -v, --verbose   Enable debug output
  -f, --force     Skip confirmation prompt

Environment:
  ADOS_HOME              Override ~/.ados directory
  ADOS_REPO_DIR          Override ~/.ados/repo directory
  OPENCODE_GLOBAL_DIR    Override ~/.config/opencode directory
  DRY_RUN                Set to 'true' to preview removals
  VERBOSE                Set to 'true' for debug output
EOF
}

parse_args() {
  while (($#)); do
    case "$1" in
      -h|--help) usage; exit 0 ;;
      -V|--version) printf '%s %s\n' "${APP_NAME}" "${APP_VERSION}"; exit 0 ;;
      -g|--global) UNINSTALL_MODE="global" ;;
      -l|--local) UNINSTALL_MODE="local" ;;
      -n|--dry-run) DRY_RUN=true ;;
      -v|--verbose) VERBOSE=true ;;
      -f|--force) FORCE=true ;;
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

  if [[ -z "${UNINSTALL_MODE}" ]]; then
    die "Must specify --global or --local. See --help."
  fi

  log_debug "UNINSTALL_MODE=${UNINSTALL_MODE}"
  log_debug "DRY_RUN=${DRY_RUN}"
  log_debug "VERBOSE=${VERBOSE}"
  log_debug "FORCE=${FORCE}"

  # The ownership report runs in both modes: a managed install is reported and
  # never touched, and its absence is not an error.
  report_managed_install "$(pwd)"

  case "${UNINSTALL_MODE}" in
    global) do_global_uninstall ;;
    local)  do_local_uninstall ;;
    *)      die "Invalid uninstall mode: ${UNINSTALL_MODE}" ;;
  esac
}

# Testable main guard
if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  main "$@"
fi
