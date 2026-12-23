#!/usr/bin/env bash
# ==============================================================================
# build-claude-plugin.sh - Generate Claude Code plugin from .opencode/ source
# ==============================================================================
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski
# Apache-2.0 License - see LICENSE file for full terms
#
# PURPOSE:
#   Transform .opencode/ agent/command definitions to Claude Code plugin format.
#   This script reads the single source of truth (.opencode/) and generates
#   a Claude Code-compatible plugin directory (.ados-claude/).
#
# EXTENSIBILITY:
#   This script is designed to support multiple coding tools in the future.
#   To add a new tool (e.g., Copilot CLI, Codex, Cursor):
#
#   1. Add a new tool case to the build_plugin() function
#   2. Create tool-specific transformation functions if needed:
#      - transform_<tool>_agent_frontmatter()
#      - transform_<tool>_command_to_skill()
#      - generate_<tool>_manifest()
#   3. Call the build script with the tool name:
#      ./scripts/build-<tool>-plugin.sh
#
#   Current tools:
#   - claude: Claude Code by Anthropic
#   - Future: copilot, codex, cursor, windsurf
#
# USAGE:
#   ./scripts/build-claude-plugin.sh [--output-dir <path>] [--dry-run] [--verbose]
#
# OUTPUT:
#   .ados-claude/ by default; a validated absolute --output-dir when supplied
#   (tests generate into per-test scratch and compare against the checked-in tree)
#   ├── .claude-plugin/
#   │   └── plugin.json
#   ├── agents/
#   │   └── *.md
#   └── skills/
#       └── */SKILL.md
#
# DESIGN DECISIONS (from spec DEC-1 to DEC-8):
#   - Plugin location: .ados-claude/ (short, distinctive)
#   - Plugin name: ados
#   - Source of truth: .opencode/ (no duplication)
#   - Model assignment: from claude.model frontmatter (optional, default: sonnet)
#   - License headers: applied to all generated files
#   - Build idempotency: removes existing output before regeneration
# ==============================================================================

set -euo pipefail

# ==============================================================================
# Configuration
# ==============================================================================

SCRIPT_SOURCE="${BASH_SOURCE[0]}"
readonly SCRIPT_SOURCE
SCRIPT_NAME="$(basename "${SCRIPT_SOURCE}")"
readonly SCRIPT_NAME
SCRIPT_DIR="$(cd "$(dirname "${SCRIPT_SOURCE}")" && pwd)"
readonly SCRIPT_DIR
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
readonly REPO_ROOT

# Tool configuration (extensible pattern)
readonly TOOL="${TOOL:-claude}"

# Branch used in generated source links. Tooling docs live on main-tools until
# the public release; set GITHUB_BRANCH=main when flipping to the public baseline.
GITHUB_BRANCH="${GITHUB_BRANCH:-main-tools}"
readonly GITHUB_BRANCH

# Verbosity flags (needed by log() below)
VERBOSE="${VERBOSE:-false}"
DRY_RUN="${DRY_RUN:-false}"

# ==============================================================================
# Utility Functions (defined before first use — shellcheck SC2218)
# ==============================================================================

log() {
    if [[ "${VERBOSE}" == "true" ]]; then
        echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*"
    fi
}

error() {
    echo "ERROR: $*" >&2
    exit 1
}

warn() {
    echo "WARN: $*" >&2
}

# ==============================================================================
# Validation
# ==============================================================================

# Safety: TOOL flows into OUTPUT_DIR and is later rm -rf'd. Validate it is a
# simple identifier (letters, digits, hyphen, underscore) to prevent path
# traversal via values like "../../evil".
if [[ ! "${TOOL}" =~ ^[A-Za-z0-9_-]+$ ]]; then
    error "Invalid TOOL value: '${TOOL}'. Only letters, digits, hyphen, and underscore are allowed."
fi

readonly SOURCE_DIR="${REPO_ROOT}/.opencode"
readonly DEFAULT_OUTPUT_DIR="${REPO_ROOT}/.ados-${TOOL}"
OUTPUT_DIR="${DEFAULT_OUTPUT_DIR}"
OUTPUT_DIR_OVERRIDDEN="false"

# Canonicalize an absolute path for safety comparisons: collapse repeated
# slashes, resolve symlinks in the existing prefix (and the target when it
# exists), and leave missing components in place. Never touches the filesystem
# beyond read-only path resolution.
canonicalize_path() {
    local -r raw="$1"
    if command -v realpath >/dev/null 2>&1; then
        local resolved=""
        if resolved="$(realpath -m -- "${raw}" 2>/dev/null)" && [[ -n "${resolved}" ]]; then
            printf '%s\n' "${resolved}"
            return 0
        fi
    fi
    local p="${raw}"
    local suffix=""
    while [[ ! -e "${p}" && "${p}" != "/" ]]; do
        local base
        base="$(basename "${p}")"
        suffix="/${base}${suffix}"
        p="$(dirname "${p}")"
    done
    local physical
    if [[ -d "${p}" ]]; then
        physical="$(cd -P -- "${p}" && pwd -P)"
    elif [[ -e "${p}" ]]; then
        physical="$(cd -P -- "$(dirname -- "${p}")" && pwd -P)/$(basename -- "${p}")"
    else
        physical="${p}"
    fi
    printf '%s%s\n' "${physical}" "${suffix}"
}

# Validate an explicit --output-dir scratch destination. The override is opt-in
# for tests: it must be an absolute path that canonicalizes (repeated slashes
# collapsed, symlinks resolved, trailing slash stripped) away from the
# filesystem root and outside the repository tree, except for the dedicated
# repository-local scratch root ${REPO_ROOT}/tmp/tmpdir/<per-test>.
validate_output_dir_override() {
    local -r candidate="$1"
    if [[ -z "${candidate}" ]]; then
        error "Invalid --output-dir value: empty path."
    fi
    if [[ "${candidate}" != /* ]]; then
        error "Invalid --output-dir value '${candidate}': must be an absolute path."
    fi

    # Collapse repeated slashes first so validation inspects the same path the
    # filesystem will traverse.
    local collapsed
    collapsed="$(printf '%s' "${candidate}" | tr -s '/')"
    if [[ "/${collapsed}/" == *"/../"* || "/${collapsed}/" == *"/./"* ]]; then
        error "Invalid --output-dir value '${candidate}': path segments '.' and '..' are not allowed."
    fi
    while [[ "${collapsed}" == */ && "${collapsed}" != "/" ]]; do
        collapsed="${collapsed%/}"
    done
    if [[ "${collapsed}" == "/" ]]; then
        error "Invalid --output-dir value '${candidate}': refusing to write or remove the filesystem root."
    fi

    local resolved
    resolved="$(canonicalize_path "${collapsed}")"
    while [[ "${resolved}" == */ && "${resolved}" != "/" ]]; do
        resolved="${resolved%/}"
    done
    if [[ -z "${resolved}" || "${resolved}" != /* || "${resolved}" == "/" ]]; then
        error "Invalid --output-dir value '${candidate}': refusing to write or remove the filesystem root."
    fi

    local repo_root_canon
    repo_root_canon="$(canonicalize_path "${REPO_ROOT}")"
    while [[ "${repo_root_canon}" == */ && "${repo_root_canon}" != "/" ]]; do
        repo_root_canon="${repo_root_canon%/}"
    done
    local allowed_scratch_canon
    allowed_scratch_canon="$(canonicalize_path "${REPO_ROOT}/tmp/tmpdir")"
    while [[ "${allowed_scratch_canon}" == */ && "${allowed_scratch_canon}" != "/" ]]; do
        allowed_scratch_canon="${allowed_scratch_canon%/}"
    done

    local check_path
    for check_path in "${collapsed}" "${resolved}"; do
        if [[ "${check_path}" == "/" ]]; then
            error "Invalid --output-dir value '${candidate}': refusing to write or remove the filesystem root."
        fi
        if [[ "${check_path}" == "${repo_root_canon}" ||
              "${check_path}" == "${repo_root_canon}/"* ]]; then
            # Only a per-test directory strictly below the dedicated
            # repository-local scratch root is tolerated inside the repo.
            if [[ "${check_path}" == "${allowed_scratch_canon}/"* ]]; then
                continue
            fi
            error "Invalid --output-dir value '${candidate}': repository paths are not scratch destinations (allowed repository scratch root: ${allowed_scratch_canon}/<per-test>)."
        fi
    done
}

# Generated-file header for generated Markdown frontmatter.
# Note: Each file gets a clear generated warning, local source path,
# regeneration command, copyright, license, and source URL.
generate_generated_header() {
    local source_path="$1"
    cat <<EOF
# GENERATED FILE — DO NOT EDIT DIRECTLY.
# Source of truth: ${source_path}
# Regenerate with: scripts/build-claude-plugin.sh
# If behavior must change, edit the source file above and rebuild.
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
# source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/${GITHUB_BRANCH}/${source_path}
EOF
}

# Default model for files without claude.model
readonly DEFAULT_MODEL="sonnet"

# ==============================================================================
# YAML Frontmatter Parsing
# ==============================================================================

# Extract YAML frontmatter from a file
# Returns: frontmatter content (without --- delimiters)
extract_frontmatter() {
    local file="$1"
    local in_frontmatter=false
    local content=""

    while IFS= read -r line || [[ -n "$line" ]]; do
        if [[ "$line" == "---" ]]; then
            if [[ "$in_frontmatter" == "false" ]]; then
                in_frontmatter=true
                continue
            else
                break
            fi
        fi
        if [[ "$in_frontmatter" == "true" ]]; then
            content+="$line"$'\n'
        fi
    done < "$file"

    echo "$content"
}

# Extract body content (after frontmatter) from a file
extract_body() {
    local file="$1"
    local in_frontmatter=false
    local after_frontmatter=false
    local content=""

    while IFS= read -r line || [[ -n "$line" ]]; do
        if [[ "$line" == "---" ]]; then
            if [[ "$in_frontmatter" == "false" ]]; then
                in_frontmatter=true
            else
                after_frontmatter=true
                continue
            fi
        elif [[ "$after_frontmatter" == "true" ]]; then
            content+="$line"$'\n'
        fi
    done < "$file"

    echo "$content"
}

# Extract a value from YAML frontmatter
# Usage: get_yaml_value "yaml_content" "key"
# Handles: simple keys, nested keys (e.g., "claude.model")
# For arrays, returns the first element or "true" for boolean flags
get_yaml_value() {
    local yaml="$1"
    local key="$2"
    local value=""

    # Handle nested keys like "claude.model"
    local parent_key=""
    local child_key="$key"
    if [[ "$key" == *"."* ]]; then
        parent_key="${key%%.*}"
        child_key="${key#*.}"
    fi

    # Parse YAML line by line
    while IFS= read -r line || [[ -n "$line" ]]; do
        # Skip empty lines and comments
        [[ -z "$line" || "$line" =~ ^[[:space:]]*# ]] && continue

        # Handle nested key context
        if [[ -n "$parent_key" ]]; then
            # Look for parent key
            if [[ "$line" =~ ^[[:space:]]*${parent_key}:[[:space:]]*$ ]]; then
                # Parent found, continue to next line which should have child key
                continue
            fi
            # Check if we're in the parent's nested block (indented)
            if [[ "$line" =~ ^[[:space:]]+${child_key}:[[:space:]]+(.+)$ ]]; then
                value="${BASH_REMATCH[1]}"
                # Remove quotes if present
                value="${value#\"}"
                value="${value%\"}"
                value="${value#\'}"
                value="${value%\'}"
                break
            fi
        else
            # Simple key matching
            if [[ "$line" =~ ^[[:space:]]*${child_key}:[[:space:]]+(.+)$ ]]; then
                value="${BASH_REMATCH[1]}"
                # Remove quotes if present
                value="${value#\"}"
                value="${value%\"}"
                value="${value#\'}"
                value="${value%\'}"

                # Handle multiline strings (description with >-)
                if [[ "$value" == ">-" || "$value" == ">" || "$value" == "|-" || "$value" == "|" ]]; then
                    local multiline_value=""
                    while IFS= read -r ml_line; do
                        # Stop at next key
                        if [[ "$ml_line" =~ ^[[:space:]]*[a-zA-Z_-]+:[[:space:]] ]]; then
                            break
                        fi
                        multiline_value+="$ml_line "
                    done
                    value="${multiline_value#"${multiline_value%%[![:space:]]*}"}"  # trim leading
                    value="${value%"${value##*[![:space:]]}"}"  # trim trailing
                    break
                fi

                # Handle arrays
                if [[ "$value" == "[]" ]]; then
                    value=""
                    break
                fi

                break
            fi
        fi
    done <<< "$yaml"

    echo "$value"
}

# ==============================================================================
# Claude Code Transformation Functions
# ==============================================================================

# Transform agent frontmatter from OpenCode to Claude Code format
# Input: source agent file
# Output: transformed frontmatter
transform_agent_frontmatter() {
    local source_file="$1"
    local agent_name
    agent_name="$(basename "$source_file" .md)"

    local frontmatter
    frontmatter="$(extract_frontmatter "$source_file")"

    # Extract values from source frontmatter
    local description model
    description="$(get_yaml_value "$frontmatter" "description")"
    model="$(get_yaml_value "$frontmatter" "claude.model")"

    # Apply defaults
    description="${description:-${agent_name} agent}"
    model="${model:-${DEFAULT_MODEL}}"

    # Generate Claude Code frontmatter
    # Note: allowed-tools is set to mcp__* for MCP tool access
    # The user can override this in Claude Code settings
    cat <<EOF
---
$(generate_generated_header ".opencode/agents/${agent_name}.md")
name: ${agent_name}
description: ${description}
model: ${model}
allowed-tools:
  - Read
  - Write
  - Edit
  - Glob
  - Grep
  - Bash
  - WebFetch
  - "mcp__*"
---
EOF
}

# Transform command to skill for Claude Code
# Input: source command file
# Output: skill file content with transformed frontmatter
transform_command_to_skill() {
    local source_file="$1"
    local skill_name
    skill_name="$(basename "$source_file" .md)"

    local frontmatter
    frontmatter="$(extract_frontmatter "$source_file")"

    # Extract values from source frontmatter
    local description model
    description="$(get_yaml_value "$frontmatter" "description")"
    model="$(get_yaml_value "$frontmatter" "claude.model")"

    # Apply defaults
    description="${description:-${skill_name} skill}"
    model="${model:-${DEFAULT_MODEL}}"

    # Generate Claude Code skill frontmatter
    # Skills typically need read/analysis tools
    cat <<EOF
---
$(generate_generated_header ".opencode/commands/${skill_name}.md")
name: ${skill_name}
description: ${description}
model: ${model}
allowed-tools:
  - Read
  - Write
  - Edit
  - Glob
  - Grep
  - Bash
  - WebFetch
  - "mcp__*"
---
EOF
}

# Generate plugin manifest for Claude Code
# Output: JSON manifest content
generate_manifest() {
    cat <<'EOF'
{
  "$schema": "https://json.schemastore.org/claude-code-plugin-manifest.json",
  "name": "ados",
  "version": "1.0.0",
  "description": "Agentic Delivery OS - AI-powered software delivery system",
  "author": {
    "name": "Juliusz Ćwiąkalski",
    "url": "https://www.linkedin.com/in/juliusz-cwiakalski/"
  },
  "homepage": "https://github.com/juliusz-cwiakalski/agentic-delivery-os",
  "repository": "https://github.com/juliusz-cwiakalski/agentic-delivery-os",
  "license": "Apache-2.0",
  "keywords": ["agentic-delivery-os", "ados", "spec-driven", "software-delivery", "opencode", "claude-code"]
}
EOF
}

# ==============================================================================
# Build Functions
# ==============================================================================

# Build the complete plugin
build_plugin() {
    local tool="$1"
    local source_dir="$2"
    local output_dir="$3"

    log "Building ${tool} plugin..."
    log "Source: ${source_dir}"
    log "Output: ${output_dir}"

    # Clean existing output. Guard the rm against an empty, root (including
    # repeated-slash or symlink spellings) or relative path: only the owned
    # destination passed by the caller is removed.
    if [[ -z "${output_dir}" || "${output_dir}" != /* ]]; then
        error "Refusing to remove unsafe output directory: '${output_dir}'"
    fi
    local canonical_output_dir
    canonical_output_dir="$(canonicalize_path "${output_dir}")"
    while [[ "${canonical_output_dir}" == */ && "${canonical_output_dir}" != "/" ]]; do
        canonical_output_dir="${canonical_output_dir%/}"
    done
    if [[ -z "${canonical_output_dir}" || "${canonical_output_dir}" == "/" ]]; then
        error "Refusing to remove unsafe output directory: '${output_dir}'"
    fi
    if [[ -d "${output_dir}" ]]; then
        log "Removing existing output directory..."
        rm -rf "${output_dir}"
    fi

    # Create output structure
    mkdir -p "${output_dir}/agents"
    mkdir -p "${output_dir}/.claude-plugin"

    # Transform agents
    log "Transforming agents..."
    local agent_count=0
    for agent_file in "${source_dir}/agents"/*.md; do
        [[ -f "$agent_file" ]] || continue
        # Only skip git-ignored sources inside the canonical repo source dir.
        # Temp test sources outside it (or under a git-ignored tmp/) must still
        # build, so the harness stays hermetic.
        if [[ "${agent_file}" == "${REPO_ROOT}/.opencode/agents/"* ]] && git -C "${REPO_ROOT}" check-ignore -q "$agent_file" 2>/dev/null; then
            log "Skipping ignored agent: ${agent_file}"
            continue
        fi

        local agent_name
        agent_name="$(basename "$agent_file" .md)"
        local output_file="${output_dir}/agents/${agent_name}.md"

        # Transform frontmatter
        local transformed_frontmatter body
        transformed_frontmatter="$(transform_agent_frontmatter "$agent_file")"
        body="$(extract_body "$agent_file")"

        # Write output file
        {
            echo "$transformed_frontmatter"
            echo "$body"
        } > "$output_file"

        ((agent_count++)) || true
    done

    log "Transformed ${agent_count} agents"

    # Transform commands to skills
    log "Transforming commands to skills..."
    local skill_count=0
    for command_file in "${source_dir}/commands"/*.md; do
        [[ -f "$command_file" ]] || continue
        if [[ "${command_file}" == "${REPO_ROOT}/.opencode/commands/"* ]] && git -C "${REPO_ROOT}" check-ignore -q "$command_file" 2>/dev/null; then
            log "Skipping ignored command: ${command_file}"
            continue
        fi

        local skill_name
        skill_name="$(basename "$command_file" .md)"
        local skill_dir="${output_dir}/skills/${skill_name}"
        local output_file="${skill_dir}/SKILL.md"

        mkdir -p "$skill_dir"

        # Transform frontmatter
        local transformed_frontmatter body
        transformed_frontmatter="$(transform_command_to_skill "$command_file")"
        body="$(extract_body "$command_file")"

        # Write output file
        {
            echo "$transformed_frontmatter"
            echo "$body"
        } > "$output_file"

        ((skill_count++)) || true
    done

    log "Transformed ${skill_count} skills"

    # Generate manifest
    log "Generating manifest..."
    generate_manifest > "${output_dir}/.claude-plugin/plugin.json"

    echo "✓ Built ${tool} plugin successfully"
    echo "  - Agents: ${agent_count}"
    echo "  - Skills: ${skill_count}"
    echo "  - Output: ${output_dir}"
}

# ==============================================================================
# Main
# ==============================================================================

main() {
    # Parse arguments
    while [[ $# -gt 0 ]]; do
        case "$1" in
            --output-dir)
                if [[ $# -lt 2 ]]; then
                    error "--output-dir requires a path argument."
                fi
                OUTPUT_DIR="$2"
                OUTPUT_DIR_OVERRIDDEN="true"
                shift 2
                ;;
            --output-dir=*)
                OUTPUT_DIR="${1#*=}"
                OUTPUT_DIR_OVERRIDDEN="true"
                shift
                ;;
            --dry-run)
                DRY_RUN="true"
                shift
                ;;
            --verbose|-v)
                VERBOSE="true"
                shift
                ;;
            --help|-h)
                cat <<EOF
Usage: ${SCRIPT_NAME} [OPTIONS]

Generate Claude Code plugin from .opencode/ source definitions.

Options:
  --output-dir <path>  Write the plugin into a validated absolute scratch
                       destination instead of the default .ados-<tool> tree
  --dry-run            Show what would be done without making changes
  --verbose            Enable verbose output
  --help               Show this help message

Environment:
  TOOL           Tool name (default: claude)
  GITHUB_BRANCH  Branch used in generated source URLs (default: main-tools)

Examples:
  ${SCRIPT_NAME}
  ${SCRIPT_NAME} --verbose
  ${SCRIPT_NAME} --output-dir /tmp/ados-plugin-scratch
  TOOL=copilot ${SCRIPT_NAME}  # Future: build Copilot plugin
EOF
                exit 0
                ;;
            *)
                error "Unknown option: $1"
                ;;
        esac
    done

    if [[ "${OUTPUT_DIR_OVERRIDDEN}" == "true" ]]; then
        validate_output_dir_override "${OUTPUT_DIR}"
    else
        OUTPUT_DIR="${DEFAULT_OUTPUT_DIR}"
    fi

    # Validate source
    if [[ ! -d "${SOURCE_DIR}" ]]; then
        error "Source directory not found: ${SOURCE_DIR}"
    fi

    if [[ ! -d "${SOURCE_DIR}/agents" ]]; then
        error "Agent directory not found: ${SOURCE_DIR}/agents"
    fi

    if [[ ! -d "${SOURCE_DIR}/commands" ]]; then
        error "Command directory not found: ${SOURCE_DIR}/commands"
    fi

    # Dry run mode
    if [[ "${DRY_RUN}" == "true" ]]; then
        echo "DRY RUN - would build ${TOOL} plugin:"
        echo "  Source: ${SOURCE_DIR}"
        echo "  Output: ${OUTPUT_DIR}"
        echo "  Agents: $(ls -1 "${SOURCE_DIR}/agents"/*.md 2>/dev/null | wc -l) files"
        echo "  Skills: $(ls -1 "${SOURCE_DIR}/commands"/*.md 2>/dev/null | wc -l) files"
        exit 0
    fi

    # Build plugin
    build_plugin "${TOOL}" "${SOURCE_DIR}" "${OUTPUT_DIR}"
}

# Testable main guard (allows sourcing for tests)
if [[ "${BASH_SOURCE[0]:-}" == "${0}" ]]; then
    main "$@"
fi
