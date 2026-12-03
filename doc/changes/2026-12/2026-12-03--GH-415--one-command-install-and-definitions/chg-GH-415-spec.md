---
change:
  ref: GH-415
  type: feat
  status: Proposed
  slug: one-command-install-and-definitions
  title: "M4-S44: One command installs the product and its agent definitions, and the global install follows the integration branch (M4)"
  owners: ["Juliusz Ćwiąkalski"]
  service: "the install lifecycle family, the OpenCode definitions destination, the install record and status payload, and the shell installer"
  milestone: "M4: Jaiship-native delivery"
  labels:
    - install
    - definitions
    - installer
    - cli
    - m4
  version_impact: minor
  audience: internal
  security_impact: low
  risk_level: medium
  dependencies:
    internal:
      - "the delivered install lifecycle family: the seven-step replace, artifact agreement, the record at `<config root>/install.json`, and the ten declared identities"
      - "the delivered install record (`install.record.v1`) with its one tolerant reader and one staged writer"
      - "the delivered `install.status.v1` payload and its text renderer"
      - "the delivered install admission read, which already returns the artifact's checkout path"
      - "the delivered install file port (`copyStaged`, `digest`, `rename`, `list`, `mkdirp`) and its staged-and-renamed write discipline"
      - "the delivered definitions layout and inventory (25 agents, 20 commands) after GH-418"
      - "the delivered shell installer (`scripts/install.sh --global`) with its `ADOS_BRANCH` selection, `OPENCODE_GLOBAL_DIR` override, copy-by-name rule, and launcher-step content predicate"
      - "the delivered shell uninstaller, which removes the product's agent and command files by name"
      - "TDR-0084 (Proposed): the ownership, source, destination, record, seed and build-boundary rules this change implements; it amends TDR-0048 C-8's definitions clause and its §9 row, and TDR-0048 is not edited"
    external:
      - "the OpenCode harness global configuration directory convention (`~/.config/opencode/agents`, `~/.config/opencode/commands`)"
      - "the `git` checkout read the lifecycle already performs"
---

# CHANGE SPECIFICATION

> **PURPOSE**: Make the product's own `install` the one command that brings the installed binary and the OpenCode agent and command definitions to one revision, record the installed definitions' revision in the existing install record, report it from `install status` with the command that repairs a mismatch, default the shell installer's global install to the integration branch `main-tools`, and guarantee that the install never removes or changes a file the product does not ship.

## 1. SUMMARY

The product binary and its agent and command definitions are installed by two commands with two different revision sources. `install` puts the compiled artifact at the brand install path and records it; `scripts/install.sh --global` clones the repository at `main` — the frozen public baseline — and copies `.opencode/agents` and `.opencode/commands` into the harness's global configuration directory. Because the two commands are independent, nothing ties the definitions to the binary, and on the reference host the definitions were two months older than the binary while every gate stayed green.

This change makes the lifecycle's `install` install both artifact classes from the running build's revision. A new definitions step resolves the running artifact's checkout through the delivered admission read, verifies it is at the running commit, writes only the product's own agent and command names over same-named destination entries, leaves every other entry byte-untouched, and records the installed set's revision, names, and rollup digest in the existing `install.record.v1` record. `install status` gains one group that reports the destination against the running identity — `current`, `stale`, `modified`, `unknown`, or `absent` — and names the command that repairs it. The shell installer's global install follows `main-tools` by default, reports the branch it used, keeps `main` selectable, installs or seeds definitions only through the delivered ownership rules, and writes another harness's directory only when asked.

## 2. CONTEXT

### 2.1 Current State Snapshot

Read-only inspection of the checkout on 2026-12-03, plus the delivered system pages and the delivered scripts. Every value below is evidence, not assumption.

| Observation | Value |
|---|---|
| Binary install owner | The composed `install` family: `install`, `install status`, `install rollback`, `install uninstall`, `install purge`, `install migrate` (`packages/cli/src/help.ts:1158`, `packages/core/src/contracts/install.ts`) |
| Binary install destination | The brand install path derived from the read-free self-description (`--print-install-path`); never an input |
| Definitions install owner | `scripts/install.sh --global`, function `install_global_files` (`scripts/install.sh:476`) |
| Definitions sources | `${ADOS_REPO_DIR}/.opencode/agents` and `${ADOS_REPO_DIR}/.opencode/commands` (`scripts/install.sh:477-478`) |
| Definitions destinations | `${OPENCODE_GLOBAL_DIR}/agents` and `${OPENCODE_GLOBAL_DIR}/commands` (`scripts/install.sh:482-483`), default `${HOME}/.config/opencode` (`scripts/install.sh:185`) |
| Definitions copy rule | One file per source `*.md`, copied over the same-named destination; no other entry is read, removed, or renamed (`scripts/install.sh:490-511`) |
| Declared default branch | `ADOS_BRANCH="${ADOS_BRANCH:-main}"` (`scripts/install.sh:192`); `--branch`/`-b` sets the same variable (`scripts/install.sh:1241`) |
| Branch reporting | Printed only when the branch is not `main` (`scripts/install.sh:587`, `scripts/install.sh:1107`) |
| One-liner URL branch | The raw URL default embeds `main` (`scripts/install.sh:182`), and the help's one-liner uses it (`scripts/install.sh:1210`) |
| Help's default-branch statement | `-b, --branch <name> Install from a specific branch (default: main)` (`scripts/install.sh:1183`) |
| Help's deletion statement | None: the help states neither the no-delete rule nor the copy-by-name rule |
| Definitions inventory | 25 files under `.opencode/agents/`, 20 under `.opencode/commands/` (45 total) |
| Install record | `<config root>/install.json` under `install.record.v1`; tolerant reader, staged-and-renamed writer (`packages/core/src/domain/install-record.ts:66`, `packages/adapters/src/file/install-record.ts`) |
| Record fields today | identity, `stateSchemaVersion`, `sourceCheckout`, `provenance`, `installedAt`, `previous`, launcher disposition, `pathBlock` (`packages/core/src/contracts/install.ts:111-126`) |
| Status payload today | `running`, `installed`, `recordState`, `recordPath`, `rollback`, `targetStability`, `stateFormat`, `pathBlock` (`packages/core/src/contracts/install.ts:157`, `packages/cli/src/commands/install.ts:736`) |
| Admission already yields the checkout | `evaluateInstallAdmission` returns `checkoutPath` for a stable checkout (`packages/core/src/domain/install-admission.ts:57`, declared at `:23`) |
| Install composition | `installRuntime` supplies home, destination, record path, file port, git checkout read, daemon port, environment (`packages/cli/src/production.ts:8189`, `packages/cli/src/production.ts:8230`) |
| Agreement run | An artifact-agreement run evaluates steps 1 and 4 only, performs no staging, no rename, no slot swap, and no daemon action, and reconciles a non-`current` record in place (`doc/spec/features/feature-install-lifecycle.md:166`) |
| Declared ownership split | The lifecycle family owns the binary; the shell installers own repository artifacts including the definitions; the `install status` definitions-revision report is declared outstanding and belongs to #415 (`doc/spec/features/feature-install-lifecycle.md:267`) |
| Prompt-required families | 34, with `install` at position 28; no change is expected (`packages/cli/src/help/prompt-required-commands.ts`) |

Cross-check against the delivered current truth:

| Delivered page | What it states today | Effect of this change |
|---|---|---|
| `feature-install-lifecycle.md` §3.4 | The family's six entry points and flags | `install` and `install status` gain the definitions step and report; no flag or subcommand is added |
| `feature-install-lifecycle.md` §3.6 | The record's field table | One optional `definitions` group is added; the record stays `install.record.v1` |
| `feature-install-lifecycle.md` §3.7 | The seven-step replace and the agreement path | The definitions step sits between the final destination state and the record write; an agreement run repairs definitions and reconciles the record |
| `feature-install-lifecycle.md` §3.13 | The lifecycle owns the binary, the shell installers own repository artifacts; the revision report is outstanding | The definitions' installed authority moves to the lifecycle; the shell installer's global mode follows the declared branch and delegates or seeds under the delivered rules; the outstanding report is delivered here |
| `feature-install-lifecycle.md` §4.1 | The `install.status.v1` groups | One `definitions` group is added, additively |
| `feature-agents-and-commands.md` | The definitions are the product's single source of truth | Adds where the definitions are installed from and how their installed revision is reported |
| `feature-doc-distribution-marker.md` | Repeats the ownership split | The definitions clause is reconciled |
| `local-install.md` | The cadence "install a release, deliver, decide, re-install" | The cadence gains the definitions and the one mismatch command |
| `install.md` (M4 reference page) | The command reference served by the help-coverage gate | Gains the definitions step, the status report, and the repair command |

### 2.2 Pain Points / Gaps

- **Two installers, two revision sources.** The binary comes from a built artifact at one commit; the definitions come from a clone checked out at another branch. No command, record, or report relates them.
- **The default branch is the frozen baseline.** `scripts/install.sh` defaults `ADOS_BRANCH` to `main` (`scripts/install.sh:192`), so the default global install copies definitions from the frozen public baseline while the binary is built from `main-tools`. The default is wrong for every host until the public release.
- **The branch used is invisible.** The run prints the branch only when it is not `main` (`scripts/install.sh:587`), so the default path reports nothing and an operator cannot tell which branch produced the definitions they are running.
- **Nothing reports the drift.** The binary knows its own identity and records it; the definitions have no recorded identity and no reader. The drift on the reference host was found by comparing files by hand.
- **No repair command exists.** Even when the drift is noticed, there is no command that says "your prompts are from another build; run this" — the operator has to know both installers and their flags.
- **The no-delete guarantee is unstated.** The shell installer already copies by name and deletes nothing, but neither its help nor the reference page says so, so an adopter cannot know that their own agent file is safe.
- **The harness scope is implicit.** `--tool` selects the harness, and the default is `opencode`; nothing states that another harness's directory is written only when it is requested.

## 3. PROBLEM STATEMENT

Because the product binary and its agent and command definitions are installed by two independent commands whose recorded and unrecorded revisions can diverge, and no surface compares them, an operator can run a current binary with months-old prompts — carrying retired rules into every session — without any gate, record, or report noticing, and cannot tell which revision of the prompts is installed or which command would repair it.

## 4. GOALS

- **G-1**: One command installs the product and its OpenCode agent and command definitions from one revision, and reports the revision of each.
- **G-2**: The definitions installed are provably the definitions of the running build's revision: the source is the running artifact's checkout, verified at the running commit, and any other state is reported rather than assumed.
- **G-3**: The installed definitions' revision, names, and content digest live in the existing install record — one store, one writer — and `install status` reports the destination against the running identity by revision and by content.
- **G-4**: A mismatch names the command that repairs it, and that command repairs it without a network call and without a second store.
- **G-5**: The install writes each product definition file by name, writes only differing content, and never removes or changes a file the product does not ship.
- **G-6**: The shell installer's global install follows the integration branch `main-tools` by default, reports the branch it used, keeps the public baseline `main` selectable, and states the default and the selector in its help.
- **G-7**: The install writes only the product's declared harness directory; another harness's directory is written only on explicit request.
- **G-8**: Every delivery-convention surface follows: one changeset before the first gate, the pinned help/guide and record/status surfaces updated, and the current-truth pages reconciled.

### 4.1 Success Metrics / KPIs

| Metric | Target |
|---|---|
| Documented two-step upgrades of binary plus definitions | 0; `install` is the one command |
| Definitions revision sources | 1 (the running build's checkout at the running commit and clean against it); 0 unverified or dirty sources silently installed |
| Installed definitions attributable to a revision | 100% of lifecycle installs record revision, names, and digest, from a clean accepted source |
| Mismatch classes reported by `install status` | 5/5 (`current`, `stale`, `modified`, `unknown`, `absent`) |
| Non-product destination entries changed or removed by an install | 0, byte-for-byte and by name |
| Second identical install run | 0 bytes written, 0 record writes, `unchanged` reported |
| Default branch reported on a global install | 100% of runs, including the default |
| Harness directories written without an explicit request | 0 |
| New command families, subcommands, flags, or error identities | 0 |
| Gate status after delivery | `pnpm check` and CI green, one `minor` changeset present |

### 4.2 Non-Goals

- **NG-1**: No new command family, subcommand, or flag; the definitions step is part of `install` and its result part of `install status`.
- **NG-2**: No new product error identity; the install domain stays at ten rows and the declared table and allowlist counts are unchanged.
- **NG-3**: No definitions transport inside the compiled artifact (no embedded assets, no build-time sidecar) and no download of definitions from the network.
- **NG-4**: No removal of any destination entry by the install; the definitions leave the removal matrix and the rollback slot untouched.
- **NG-5**: No change to the binary install path, the admission gates, the replace steps, rollback, purge, or the migration verb.
- **NG-6**: No second harness written by the lifecycle; the Claude Code projection stays a generated plugin installed only by an explicit `--tool claude|all`.
- **NG-7**: No change to the definitions' content, inventory, frontmatter, or the generated plugin.
- **NG-8**: No automatic pruning of destinations the product no longer ships, including a stale file whose name was removed upstream.
- **NG-9**: No rewrite of historical decision records or old change folders.

## 5. FUNCTIONAL CAPABILITIES

| ID | Capability | Rationale |
|----|------------|-----------|
| F-1 | `install` installs the artifact and the definitions in one run | The ticket's core: one command, one revision, both artifact classes |
| F-2 | Definitions source resolution with a single non-resolving fall-through, revision verification, source cleanliness, and a declared outcome when a source cannot be read | The definitions must be the running build's, not "whatever the clone is at", must be the committed content of that revision rather than a working tree's edits, a resolved candidate's outcome must never be replaced by a second candidate's, and a read that cannot be performed must be reported rather than thrown |
| F-3 | Declared harness destination derivation | One derivation shared with the shell installer's seed and the shell uninstaller's removal; the destination must be predictable, overridable, and inside the operator's home |
| F-4 | Copy-by-name, write-only-differences, delete-nothing | An adopter's own files and the product's unchanged files stay byte-identical |
| F-5 | Installed definitions recorded in the existing install record | One store, one writer; the record is the status surface's only input |
| F-6 | `install status` definitions report and named remedy | The ticket's reporting requirement, by revision and by content |
| F-7 | Agreement-run repair and dry-run plan | Repair without a replace; plan without a write |
| F-8 | Install output reports both revisions | "The command reports the revision of each" |
| F-9 | Shell installer follows and reports the integration branch | The default must stop installing from the frozen baseline |
| F-10 | Shell installer delegates or seeds under the declared ownership rules, with a stated token comparison and declared unresolvable-probe and foreign-content arms | One writer in the steady state; the bootstrap keeps working; nothing is seeded behind content the product does not own |
| F-11 | A definitions condition never invalidates a completed artifact install | The two artifact classes have different failure consequences; a harness write must not make a working binary look failed |

### 5.1 Capability Details

#### 5.1.1 One command (F-1)

`install` installs both artifact classes. The documented upgrade cadence becomes: pull the checkout, build the artifact (`bun run build:binary`), and run *that artifact's* `install`. The same run installs the binary at the brand install path, installs the 25 agent and 20 command definitions into the harness's global destination, and reports the revision of each.

The definitions step is a step of `install`, not a new command: it runs after the artifact's destination is final — after step 6 of a replacing install, or unchanged on an artifact-agreement run — and before the record write (step 7), so the record written last describes both what is at the destination and what is installed as definitions.

| Run shape | Artifact destination | Definitions step | Record write |
|---|---|---|---|
| Replacing install | Renamed into place at step 6 | Copies differing product files; verifies every other name | Step 7, after the definitions outcome is known |
| Artifact-agreement run | Untouched (no staging, no rename, no slot swap) | Copies differing product files only when the destination is not `current` | In-place reconciliation, and only when the definitions step wrote something or adopted an unrecorded set |
| Dry-run | Untouched | Nothing written; the plan names destination, source revision, file count, and would-be disposition | Nothing |
| Refused install (admission, identity, daemon, grammar) | Untouched | Nothing written | Nothing |

No new entry point, subcommand, or flag is introduced. `install --json` and `install status --json` carry the new data additively. The step belongs to `install` only: `install rollback`, `install uninstall`, `install purge`, and `install migrate` do not read, write, or remove a definition file (DEC-8).

#### 5.1.2 Definitions source, revision verification, and cleanliness (F-2)

The definitions source is the running build's own revision, resolved in one declared order in which **only a candidate that does not resolve to a stable checkout falls through**:

| Order | Source | Condition | Outcome |
|---|---|---|---|
| 1 | The running artifact's checkout | The delivered admission read resolves the artifact's directory to a stable checkout (`install-admission.ts` returns `checkoutPath`). When it does, it is the only candidate read: accepted when its current commit equals the running identity's commit **and** the path-scoped status over both source directories is empty, ignored files included | Source accepted at the running revision; otherwise `revision-mismatch` (commit differs) or `source-dirty` (same commit, non-empty status), and no later candidate is tried |
| 2 | The recorded source checkout | The artifact's directory did **not** resolve to a stable checkout, the record names `sourceCheckout`, and that path resolves to a stable checkout. It is then the only candidate read: accepted when its current commit equals the running identity's commit and the path-scoped status over both source directories is empty, ignored files included | Source accepted at the running revision; otherwise `revision-mismatch` or `source-dirty`, and no further candidate is tried |
| 3 | None | No candidate resolves to a stable checkout, or a required read cannot be performed | `unavailable` with cause `no-source` (neither candidate resolves, or a source directory holds no `*.md`) or `git-unreadable` (the read mechanism is absent or errors); nothing is written |

**The order is normative, and only a non-resolving candidate falls through.** Resolve the first candidate that resolves to a stable checkout. When the running artifact's directory resolves to a stable checkout, it is the only candidate read and its outcome is reported: accept when its current commit equals the running commit and its path-scoped status is empty; otherwise report `revision-mismatch` (the commit differs) or `source-dirty` (the same commit with a non-empty status), and **do not try the recorded `sourceCheckout`**. Only when the running artifact's directory does **not** resolve to a stable checkout is the recorded `sourceCheckout` tried, under the same two conditions; when it resolves, its outcome is reported and no further candidate is tried. Only when neither resolves is `unavailable` reported, with cause `no-source`; a read that cannot be performed is `unavailable` with cause `git-unreadable`. There is no cross-candidate precedence: the first resolved candidate's outcome — acceptance, `revision-mismatch`, or `source-dirty` — or `unavailable` when none resolves is the one reported, and the report names the candidate it judged. The handler has no discretion over this order, and no candidate is read after a resolved candidate has been judged.

The checkout's current commit and the path-scoped status are read through the install git port. The port today exposes only the worktree topology read (`InstallGitRead`); it gains the declared commit read and a path-scoped status read over the two source directories — because a revision claim that is not verified is not a revision claim, and a working tree's content is not the revision's content. Both reads are performed in a new adapters sibling module that takes the delivered runner by injection and whose own text carries no spawn or `execFile` token, so the handler holds no spawn and the composition-absence guard stays green.

**A read that cannot be performed is a declared outcome.** No `git` binary on `PATH` or a command error is not a new error identity: the read mechanism itself is unavailable, so the definitions step writes nothing and reports `unavailable` with cause `git-unreadable`, while the binary installs at its delivered outcome and exit code. That report is terminal — a failed read is not a fall-through reason and is never followed by another candidate. A candidate whose topology read succeeds and finds no repository simply does not resolve, which is the one case that falls through; `no-source` is the report when neither candidate resolves, or when a source directory holds no `*.md`.

**Cleanliness is part of acceptance, and it is stated totally.** The source is accepted only when the path-scoped status output for `<checkout>/.opencode/agents` and `<checkout>/.opencode/commands` is empty, **ignored files included**: one `git status` read scoped to those two paths, with ignored entries included, yields no line. The total statement needs no case list to stay complete — it covers an unstaged or staged modification, a staged addition or rename, a deletion, and an untracked or ignored file alike. Any non-empty output is `source-dirty`: nothing is written — no definition file, no record-group advance — and the run names the offending paths. This is what makes "the definitions of this revision" true rather than "the definitions this tree happens to hold". The build's own `dirty` flag stays reported and is not the test: what matters is the source at install time. A build made from a dirty tree whose tree is later cleaned installs that commit's definitions — its declared revision; a build whose tree still carries the edits reports `source-dirty` and writes nothing.

An unverified source is never installed silently. A `revision-mismatch` is reported even though nothing is written, because "your checkout is at a different revision than this build" is exactly the condition the change exists to surface; `source-dirty` is reported for the same reason, because "your definitions carry uncommitted edits" is a second way the installed set could stop being the build's.

The cost is declared, not smoothed: **a checkout that still carries uncommitted definition edits cannot install its definitions** — it reports `source-dirty` and the binary installs normally — and the repair has two arms. **Revert** the named edits so the source is clean at the running commit X, then re-run the same artifact's `install`: it installs X's definitions and advances the group. **Commit** them as a new commit Y, which moves `HEAD` past the running build: the same artifact's next `install` correctly reports `revision-mismatch`, so rebuild at Y (`bun run build:binary`) and run the new build's `install`, which installs Y's definitions. The documented flow builds and installs from a clean checkout.

The source directories are `<checkout>/.opencode/agents` and `<checkout>/.opencode/commands`. A source that exists but contains no `*.md` file is `unavailable` with cause `no-source`, never a vacuous success.

#### 5.1.3 Harness destination (F-3)

The destination is derived, never passed:

| Step | Rule |
|---|---|
| Root | `OPENCODE_GLOBAL_DIR` when set (the delivered override the shell installer and the shell uninstaller already use, `scripts/install.sh:185`, `scripts/uninstall.sh:62`); otherwise `<home>/.config/opencode` |
| Subdirectories | `<root>/agents` and `<root>/commands`, created when absent |
| One derivation | The lifecycle, the shell installer's pre-product seed, and the shell uninstaller's removal resolve the same root by the same two rungs in this change; a root resolved by one surface and not the others is a defect, not a variation |
| Home boundary | Without an explicit `OPENCODE_GLOBAL_DIR` the destination is inside the operator's home by construction. An explicit override that resolves outside the home is admitted as the operator's request and named in the output and the status report |
| Other harnesses | No other harness root is derived or written; the Claude Code directory is out of the lifecycle's scope |

The destination is a declared fact of the install and status payloads, so an operator can see exactly which directory was written or judged.

`XDG_CONFIG_HOME` is not consulted by this change (DEC-13). The harness's handling of an absolute `XDG_CONFIG_HOME` is not probed, and the delivered shell installer's seed and the shell uninstaller's removal read only `OPENCODE_GLOBAL_DIR` with the home default. A lifecycle-only XDG rung would therefore derive a different root on an XDG host — the seed, the install and the removal would land in three places, reproducing the two-writer defect by another route. The rung is deferred (§7.3) and lands only as one change that moves all three surfaces together; until then the delivered `OPENCODE_GLOBAL_DIR` is a single variable that pins an XDG host's root on every surface.

#### 5.1.4 Copy rule and the preservation guarantee (F-4)

The definitions step writes exactly the product's own names:

- The source set is the sorted list of `*.md` basenames under `<checkout>/.opencode/agents` and `<checkout>/.opencode/commands` (currently 25 and 20).
- Each name is compared with the same-named destination entry. Identical content is not written. Different content is written to a fresh temporary file beside the destination entry and renamed over it, so no destination entry is ever partially written.
- No other destination entry is opened for writing, renamed, unlinked, or removed. A destination entry whose name the product does not ship is never touched — not even if it looks like a product file.
- A same-named destination entry that is a symlink or a directory is **not followed and not replaced**. It is reported as `blocked` by name, the rest of the set continues, and the record's definitions group is not advanced, so `install status` keeps reporting a condition rather than a false success.
- The step never removes a stale product name: a file whose name the product shipped in an earlier revision and no longer ships stays where it is (NG-8). By-name removal remains the shell uninstaller's explicit act.

The guarantee is stated in `install --help`, in the reference page, and in the local install guide: an entry the product does not ship is byte-identical before and after any install.

#### 5.1.5 The record's definitions group (F-5)

The installed definitions are recorded in the existing install record, under one optional additive group. There is no second store: `install status` reads this record and the destination, nothing else.

| Field | Meaning |
|---|---|
| `revision.commit`, `revision.dirty` | The running identity's commit and dirty flag at the install that wrote the set |
| `agents`, `commands` | The sorted names written (the destination entries the digest covers) |
| `digest` | One rollup digest over the sorted `name` and per-file SHA-256 pairs, so `install status` can recompute it over the destination without any source copy |
| `installedAt` | When this set was written or adopted |

The group is written only when the set was completed from a clean accepted source — `installed`, `unchanged`, or `adopted`. A `blocked`, `failed`, `unavailable`, `revision-mismatch`, or `source-dirty` run writes nothing to the group and lets the record keep its previous claim, so the status surface keeps reporting a real condition.

An agreement run may write this group. That is why the delivered agreement sentence "nothing is written" moves: an agreement run that repairs differing definitions, or adopts a set the record does not name, reconciles the record in place and therefore writes the definitions group — the only write that run performs. When the destination is `current` and the group already names it, the agreement run writes nothing at all (§16.1.1).

Compatibility is declared in both directions: an older binary's tolerant reader ignores the unknown group (the parser reconstructs only declared fields), and a newer binary treats its absence as `unknown`. Rolling back to an older artifact therefore never makes the record unreadable; it makes the group disappear at that binary's next record write, and status reports `unknown` afterwards.

#### 5.1.6 `install status` definitions report (F-6)

`install status` gains one group, always present in the payload, reported against the running identity. It reads the record and the destination only: no network, no build, no source checkout, no daemon action, and no write.

| Condition | When | What the report names |
|---|---|---|
| `current` | The recorded revision equals the running commit, and the destination digest over the recorded names equals the recorded digest | The recorded revision and the destination |
| `stale` | The recorded revision differs from the running commit while the destination still matches its record | Both revisions (the installed set's and the running build's) |
| `modified` | The recorded revision equals the running commit but the destination digest differs | The destination and the count or names that differ |
| `unknown` | The record carries no definitions group, the record is unreadable, or a group was written by a binary that dropped it; destination state unrecorded | That the set is unattributed, and the remedy |
| `absent` | The destination holds none of the recorded product names, or (no group) no `*.md` at all | The destination |

Every condition other than `current` carries one remedy line naming the command that updates the definitions: run `<invoked identity> install` from the build at the running revision (the documented one command), and, when no definitions source is available to the installed binary, the bootstrap path (`scripts/install.sh --global` from a clone, then the rebuild-and-install command). The remedy is text, never an action.

The conditions are evaluated in one declared order: `absent` first (none of the recorded names exist at the destination), then the revision comparison (`stale`), then the digest comparison (`modified`), so an emptied destination reports `absent` rather than `modified`, and `unknown` covers every state without a readable group.

The exit code is unchanged: `install status` still exits `0` for a successfully judged report and `1` only for the delivered `install.state.incompatible` verdict. A definitions mismatch is reported data, not a refusal, because it is repairable by an install and the status surface must stay able to describe the host.

#### 5.1.7 Agreement-run repair and dry-run plan (F-7)

- **Repair.** On an artifact-agreement run whose destination definitions are not `current`, the run copies the differing product files and reconciles the record in place. It performs no staging, no destination rename, no slot swap, and no artifact daemon action; the delivered daemon guard still precedes any write. This is the delivered agreement path extended by one write class, not a new path.
- **Adoption.** When the destination already holds exactly the running revision's set but the record carries no group (for example a set seeded by the shell installer), the run writes nothing to the destination and records the set in place — the one write that turns an unattributed set into an attributed one.
- **Dry-run.** `install --dry-run` prints the definitions destination, the resolved source revision, the source file count, the would-be disposition (`installed`, `unchanged`, `adopted`, `unavailable`, `revision-mismatch`, `source-dirty`, `blocked`), the paths a `source-dirty` decision would name, and the names that would be blocked. It creates no directory, writes no file, and touches no record — extending the delivered zero-write dry-run contract.

#### 5.1.8 Shell installer: branch and ownership (F-9, F-10)

The shell installer's global mode keeps one job — obtain the checkout at the declared branch — and hands the artifact classes to their owners.

| Concern | Required behaviour |
|---|---|
| Default branch | One declared default branch value, `main-tools`, used by the clone/update **and** by the raw URL the documented one-liner fetches. The value is declared once; `--branch <name>` and `ADOS_BRANCH` select another, and `main` selects the public baseline |
| Branch reporting | Every global run reports the branch it used and the resulting commit — not only when the branch differs from `main` |
| Help | `--help` states the default branch, the selector (`--branch` and `ADOS_BRANCH`), the destination root it writes (`OPENCODE_GLOBAL_DIR`, otherwise `<home>/.config/opencode`), the copy-by-name and no-delete rule, and that only the selected harness's directory is written |
| Artifact at the checkout's revision | The comparison is stated and length-independent: the artifact's `--version` build token carries a fixed seven-character commit with an optional `-dirty` suffix (`doc/spec/features/feature-install-lifecycle.md` §3.2), while the installer's `git rev-parse --short HEAD` length is host-configured and can differ (nine in this repository). The installer therefore strips any `-dirty` suffix and accepts the artifact only when the token's commit part — its leading seven characters — is a **prefix of the checkout's full `HEAD` commit**; the comparison never depends on the host's `--short` length and is never a string equality against a `--short` value. A `-dirty` suffix is accepted as that same revision, because a dirty build of the checkout's revision is still that revision and the lifecycle re-verifies the definitions source at the install it performs. On a match, the global mode runs *that artifact's* `install`; the lifecycle then installs the binary and the definitions and reports both revisions |
| No equal artifact | The global mode installs no artifact. It reports the two commands that produce one (`bun run build:binary` in the checkout, then `dist/<binary-name> install`) and installs no definitions behind the lifecycle's back when a managed install is detected |
| Fresh host (no managed install) | The global mode keeps the delivered definitions seed — the same sources, the same by-name copy, the same no-delete rule — as the pre-product bootstrap, and reports the branch and commit it seeded from. It installs no artifact |
| Managed install detected | Detection uses the delivered read-free self-description at the brand install path (the same source the launcher step and the uninstaller use), never the install record. When an artifact or any non-launcher content is there, the definitions are not seeded; the run names `install` as the update path |
| Seed gate: probe unresolvable | When the brand-install-path probe cannot resolve — no build toolchain on `PATH`, or no CLI entry in the checkout — the gate cannot determine the managed-install state. The global mode then seeds the definitions as delivered (the same sources, the same by-name copy, the same no-delete rule), reports that the managed-install state could not be determined, never fails the bootstrap, and never reports that no managed install exists. The never-behind rule holds whenever the path resolves and is reported, not assumed, when it does not |
| Seed gate: foreign content at the path | When the brand-install-path probe resolves and the content at that path is neither the delivered launcher nor a compiled artifact — a foreign file, a symlink, a directory, or a script this installer did not write — the global mode seeds nothing and names `install` as the update path. The predicate is the delivered launcher step's own: **what is at the path, never the install record** (TDR-0044 C-6). Foreign content is managed content for this rule, so no definition is written behind it |
| Another harness | `--tool opencode` remains the default; `--tool claude` and `--tool all` are the only writers of the Claude Code directory and stay explicit. The lifecycle never writes it |

The result is one writer in the steady state: the lifecycle owns the installed definitions; the shell installer seeds them only where no product exists, and a later `install` adopts or replaces the seed and records its revision.

#### 5.1.9 Output reports both revisions (F-8)

`install`'s outcome and `install status`'s report name the artifact and the definitions separately, in text and in `--json`:

- The artifact: the existing running-identity line and destination.
- The definitions: the destination, the count (`25 agents, 20 commands`), the short revision with the `-dirty` suffix when dirty, and the disposition.
- On any `install status` condition other than `current`: one remedy line naming the command.
- The reported disposition carries its own remedy, and the three are distinguishable: `unavailable` names the bootstrap path (`scripts/install.sh --global` from a clone, then the rebuild-and-install command); `revision-mismatch` names the rebuild; and `source-dirty` names the offending paths and its two arms — revert those paths and re-run the same artifact's `install`, or commit them, rebuild at the new commit, and run the new build's `install` (the pre-commit artifact cannot install the new commit's definitions and reports `revision-mismatch`).

`install status` reports the definitions group beside the existing groups; `install --json` gains one additive `definitions` member in its outcome.

#### 5.1.10 Failure consequence (F-11)

The definitions are harness inputs; the binary is the product. A definitions condition (`unavailable`, `revision-mismatch`, `source-dirty`, `blocked`, `failed`) is reported as a loud advisory line, carried in the outcome and its text, while the record keeps its previous claim, but it does not turn a completed binary install into a refusal: there is no new error identity and no exit-code change. This follows the delivered discipline for a record write that fails after the artifact is valid — both artifacts are valid and the status surface reports the condition. A definitions write therefore never causes an operator to roll back a working binary.

The reverse direction is also explicit: a refused or failed artifact install performs no definitions write at all, because the definitions step runs after the artifact destination is final.

## 6. USER & SYSTEM FLOWS

```
The one command (normal upgrade after a merge)
  → pull the checkout to the tip of main-tools
  → bun run build:binary                      (the delivered build entry; identity = commit + dirty)
  → dist/<binary> install
      → admission: stable checkout, identity present, daemon guard
      → artifact replace (or artifact agreement)
      → definitions step: source = this checkout, verified at the running commit and clean against HEAD
          → copy only differing product names over same-named entries
          → leave every other entry byte-untouched
      → record write (artifact identity + definitions revision, names, digest)
  → reports: artifact <commit>, definitions <commit> (25 agents, 20 commands)

`install status` on a host with older definitions
  → reads the record and the destination (no network, no build)
  → definitions: stale (installed <older commit>, running <commit>) — run `<binary> install`
  → the operator runs the one command; the next status reads `current`

Shell global install
  → clone/update at the declared branch (default main-tools) and report branch + commit
  → an equal compiled artifact at the checkout? yes → run its `install`
  → no → resolve the brand install path (probe)
      → cannot resolve (no build toolchain, no CLI entry) → seed definitions (by name, no delete) and report that the managed-install state could not be determined
      → resolves to content that is neither the delivered launcher nor a compiled artifact (foreign file, symlink, directory, unowned script) → seed nothing and name `install`
      → resolves to a managed install → seed nothing and name `install`
      → resolves to nothing (or only the delivered launcher) → seed definitions and report the bootstrap state

The failure the change prevents
  → the binary is replaced and the definitions are not
  → nothing compares them, so sessions run retired rules while every gate is green
  → now: the record names the installed definitions, `install status` compares them with the running build, and the remedy is named
```

## 7. SCOPE & BOUNDARIES

### 7.1 In Scope

- The definitions step of `install`: source resolution and revision verification, destination derivation, copy rule, and the record group.
- The `definitions` group of `install.status.v1` and of `install`'s outcome, in text and `--json`.
- The agreement-run repair and adoption, and the dry-run plan for the definitions step.
- The install git port's two added reads: the checkout's current commit and the path-scoped status read over the two source directories.
- `scripts/install.sh`: the declared default branch, branch reporting, the equal-artifact delegation, the managed-install detection for the seed branch, the help statements, and the raw-URL default.
- The delivered copy-by-name and no-delete semantics stated in help and docs.
- The tests, fixtures, help entries, reference page, and current-truth pages named in §16.
- One changeset for the five fixed packages.

### 7.2 Out of Scope

- [OUT] A new command family, subcommand, or flag (NG-1).
- [OUT] A new product error identity or a change to the install domain's ten rows (NG-2).
- [OUT] Definitions embedded in the artifact, shipped as a build-time sidecar, or downloaded (NG-3).
- [OUT] Removing any destination entry, including a stale product name (NG-4, NG-8).
- [OUT] Changing the binary replace, admission, rollback, purge, or migration behaviour (NG-5).
- [OUT] Writing the Claude Code directory from the lifecycle (NG-6).
- [OUT] Changing definition content, inventory, frontmatter, or the generated plugin (NG-7).
- [OUT] Adding definitions to the uninstall removal matrix or to the rollback slot (DEC-8).
- [OUT] Installing definitions from a checkout with uncommitted or untracked definition changes: such a source reports `source-dirty` and writes nothing, and the documented flow builds and installs from a clean checkout (§5.1.2, RSK-13).
- [OUT] Rewriting historical records or old change folders (NG-9).

### 7.3 Deferred / Maybe-Later

- Retiring the shell installer's pre-product definitions seed once the one command is proven on a fresh host with no product (OQ-1, resolved by TDR-0084 DC-7: keep it for this change and revisit after one release).
- The `XDG_CONFIG_HOME` rung of the destination derivation. The harness's handling of an absolute `XDG_CONFIG_HOME` is not probed, and the shell installer's seed and the shell uninstaller's removal read only `OPENCODE_GLOBAL_DIR` with the home default, so a lifecycle-only rung would derive a different root and reproduce the two-writer defect. The rung lands only as one change that moves the lifecycle, the seed and the removal together, and it lives in TDR-0084's seventh revisit trigger (DEC-13 matches the record's decided two-rung derivation).
- A `--no-definitions` opt-out for an operator who manages the harness destination themselves.
- Carrying the definitions with the build (embedded assets or a build-time sidecar) so a prepared-directory artifact installs them too; this becomes relevant when a release channel exists (OQ-4, resolved by TDR-0084 DC-6).
- Restoring the definitions on rollback from a definitions slot; today the rollback reports `stale`.
- Reporting a stale destination name the product no longer ships; it needs an owner decision because it is adjacent to deletion.

## 8. INTERFACES & INTEGRATION CONTRACTS

### 8.1 REST / HTTP Endpoints

N/A. This change adds no HTTP surface.

### 8.2 Events / Messages

N/A. This change adds no event or message.

### 8.3 Data Model Impact

| ID | Element | Description |
|----|---------|-------------|
| DM-1 | Installed definitions set | The product's `*.md` names under the two destination subdirectories, with their content; currently 25 agents and 20 commands |
| DM-2 | Definitions source | A stable checkout whose current commit equals the running identity's commit and whose path-scoped status over the two source directories is empty, ignored files included; resolved from the artifact's directory first, then the recorded `sourceCheckout` |
| DM-3 | Definitions record group | Optional additive group on `install.record.v1`: `revision`, `agents`, `commands`, `digest`, `installedAt`; written only for a clean accepted source |
| DM-4 | Definitions status group | Additive group on `install.status.v1`: condition, recorded revision, running revision, destination root and subdirectories, counts, differing/blocked names, remedy |
| DM-5 | Definitions outcome | Additive member of the `install` outcome: disposition, source revision, destination, counts, blocked names, offending paths, failure reason |
| DM-6 | Definitions vocabularies (closed) | Dispositions: `installed`, `unchanged`, `adopted`, `unavailable`, `revision-mismatch`, `source-dirty`, `blocked`, `failed`. `unavailable` carries a reported cause — `no-source` (no candidate resolves, or a source directory holds no `*.md`) or `git-unreadable` (a required read cannot be performed); `blocked` names its blocked names and `failed` reports its reason. Status conditions: `current`, `stale`, `modified`, `unknown`, `absent` |
| DM-7 | Install git reads | The checkout's current commit and a path-scoped status read of the two source directories, ignored files included, on the delivered install git port |

### 8.4 External Integrations

| Integration | Contract |
|---|---|
| Harness global configuration directory | The OpenCode harness loads agent and command definitions from its global configuration directory (`agents/`, `commands/` under `~/.config/opencode` by default); the lifecycle writes exactly that layout |
| Destination derivation | The lifecycle, the shell installer's seed and the shell uninstaller's removal resolve one root: `OPENCODE_GLOBAL_DIR` when set, otherwise `<home>/.config/opencode`. `XDG_CONFIG_HOME` is not read by any of the three in this change; the rung is deferred (§7.3, DEC-13) |
| Git checkout read | The delivered checkout read (git dir and common dir) is extended by the current-commit read and a path-scoped status read (tracked modifications and untracked files under the two source directories) over the same adapter; no new git invocation surface, no network |
| Harness scope | The lifecycle writes the OpenCode destination only; the Claude Code plugin projection is not written by any lifecycle path |

### 8.5 Backward Compatibility

- **The record stays `install.record.v1`.** The new group is optional and additive; the tolerant reader ignores unknown fields, so an older binary reads a newer record and a newer binary reads an older one. A rollback to an older artifact cannot make the record unreadable.
- **The status payload stays `install.status.v1`.** One group is added; consumers that do not know it ignore it. Field order and content stay deterministic for a given machine state.
- **No grammar change.** `install`, `install status`, and their flags are unchanged; no subcommand or flag is added or retired.
- **A behaviour change, stated once.** A host that installed before this change gains definitions on its next `install` (the destination may already hold a seeded set; the run adopts or replaces it and records it). The release notes say so.
- **A dirty definition source installs no definition.** A build from a tree with uncommitted definition edits, or a checkout that still carries them, reports `source-dirty` and writes no definition file; the binary installs normally. The repair has two arms: revert the named edits and re-run the same artifact's `install`, or commit them, rebuild at the new commit, and run the new build's `install` — the same artifact after a commit correctly reports `revision-mismatch` (AC-22, RSK-13).
- **The shell uninstaller's removal is not durable on a managed host.** The next `install` re-creates the definitions set, so `install uninstall` runs first when the definitions must be gone for good (AC-18, RSK-14).
- **The seed is withheld from foreign content.** A global install that finds content at the brand install path which is neither the delivered launcher nor a compiled artifact seeds no definition and names `install` (AC-19).
- **The destination does not move.** The lifecycle resolves the same root the delivered shell installer and shell uninstaller already use (`OPENCODE_GLOBAL_DIR`, else `<home>/.config/opencode`), so no adopter's installed definitions change location on this change (AC-21, DEC-13).
- **The shell installer's default changes.** `--global` now clones `main-tools` by default; `--branch main` restores the public baseline. A pinned automation that relied on the old default must pass the branch or set `ADOS_BRANCH`.
- **The definitions keep their content and names**, so seats, dispatch admission, prompt conformance, and the generated plugin are unaffected.

## 9. NON-FUNCTIONAL REQUIREMENTS (NFRs)

| ID | Requirement | Threshold |
|----|-------------|-----------|
| NFR-1 | Idempotence | A second `install` over an identical destination and the same running artifact writes 0 bytes to the destination, performs 0 record writes, and reports `unchanged` for the definitions |
| NFR-2 | Preservation | 0 destination entries outside the product's 45 names are opened for writing, renamed, unlinked, or removed; a seeded non-product file is byte-identical (and is not a symlink target followed) |
| NFR-3 | Definitions step cost | ≤ 1 s for 45 files on the reference host; one `list` per source directory, one `digest` per compared file, and the two local reads (commit and path-scoped status) issued at most once each per run — exactly once each only when a candidate checkout resolves, zero when none does, and never after a resolved candidate has been judged; no network, no build, no harness invocation |
| NFR-4 | Status cost and posture | `install status` completes in ≤ 2 s, writes nothing, and makes no network, build, harness, or daemon call; it reads the record and at most the recorded destination entries |
| NFR-5 | Write atomicity | Every definition file is written staged-and-renamed in the destination directory; no destination file is ever observed partially written; a failed write leaves the previous bytes in place |
| NFR-6 | Record compatibility | A newer reader accepts every older record; an older reader accepts every newer record; the parser reconstructs only declared fields; two runs over the same state produce identical payloads |
| NFR-7 | Help accuracy | `scripts/install.sh --help` states the default branch, the selector, the copy-by-name/no-delete rule, and the destination root it writes (`OPENCODE_GLOBAL_DIR` or `<home>/.config/opencode`); `install --help` and `install status --help` state the definitions step and the report; the help-coverage gate is green |
| NFR-8 | Write confinement | Every lifecycle write lands under the operator's home (`OPENCODE_GLOBAL_DIR` explicitly outside is admitted and named), the config root, or the destination; the Claude Code directory is never written |
| NFR-9 | Surface stability | Prompt-required families stay 34; the install domain stays 10 identities; the declared identity table and the two-segment allowlist counts are unchanged; no new flag or subcommand |
| NFR-10 | Revision honesty | 100% of installed definition sets carry a verified revision equal to the running commit at the writing install **and** came from a source clean against that commit; 0 sets are recorded from an unverified or dirty source |
| NFR-11 | Determinism | The status group and the outcome group are byte-identical across two reads of the same state; no timestamp is invented by `install status` |

## 10. TELEMETRY & OBSERVABILITY REQUIREMENTS

No metric, span, ledger event, telemetry record, or store write is added. The observable surfaces are the operator-facing lines and the record:

- `install` prints one definitions line per run: destination, counts, short revision with `-dirty` when dirty, and the disposition; a non-`current` condition adds one remedy line, and a `source-dirty` line names the offending paths and its two arms (revert and re-run the same artifact, or commit, rebuild at the new commit, and run the new build), distinct from the bootstrap remedy `unavailable` names and the rebuild `revision-mismatch` names.
- `install status` prints one definitions line per run and, on a mismatch, the recorded and running revisions and the remedy.
- The record's definitions group is the durable evidence; it is readable without the product (`install.json` is plain JSON).
- The shell installer prints the branch, the commit, and whether it delegated to the artifact, seeded the bootstrap set, or refused to seed (unresolvable probe or foreign content at the install path).
- A definitions condition is visible in the install outcome and the status report, with the record's previous claim left standing, so support can reconstruct "which prompts were installed, from which build, and when" without inspecting files.

## 11. RISKS & MITIGATIONS

| ID | Risk | Impact | Probability | Mitigation | Residual Risk |
|----|------|--------|-------------|------------|---------------|
| RSK-1 | The installed binary runs outside any checkout (`~/.jaiship/bin`), so its `install` cannot resolve a definitions source and reports `unavailable` | M | M | Source resolution includes the recorded `sourceCheckout` at the running commit; the output and status name the bootstrap command; the documented flow runs the artifact from its build checkout | A host whose checkout has moved cannot repair without a rebuild; the report says so |
| RSK-2 | The checkout has moved past the build, so the definitions would come from another revision | H | M | The step verifies the checkout commit against the running commit and writes nothing on a mismatch; the advisory names both revisions | The operator must rebuild or check out the running commit |
| RSK-3 | A definitions write fails part-way and a session loads a mixed set | H | L | Per-file staged rename, the record written last, the group advanced only on a complete set, and `install status` reporting `modified` with the remedy | A mixed set is loadable until repaired; it is always reported |
| RSK-4 | A same-named destination entry is a symlink or directory, so a write would follow or replace it | M | L | Symlinks and directories are not followed and not replaced; they are reported by name as `blocked`; the record is not advanced | The operator must remove the entry; the report names it |
| RSK-5 | An adopter's hand-edited product file is overwritten | M | H | Overwriting the product's own names is intended (the product owns them); the no-delete and by-name rules are stated in help and docs; non-product names are never touched; status reports a hand edit as `modified` before the next install | The edit is lost; the report and docs make that explicit |
| RSK-6 | The destination is a third-party harness directory and the three surfaces could diverge on an XDG host | M | M | One declared two-rung derivation on the lifecycle, the seed and the removal (DEC-13); the XDG rung is deferred until all three move together; the destination is named in every report; the status report is read-only | An XDG host needs the delivered override to pin the root on all three surfaces; the report shows the resolved path |
| RSK-7 | The shell installer's new default branch, the delegation, or the seed gate's unresolvable arm changes the bootstrap for adopters | M | M | `main` stays selectable and the help states the default and the selector; the fresh-host seed is preserved; an unresolvable brand-install-path probe seeds as delivered and reports that the managed-install state could not be determined, so the bootstrap never fails and no "no managed install" claim is made; pinned shell tests are updated in the same change | A pinned automation that relied on `main` must pass the branch; a host without the build toolchain keeps the seed and the report, not a binary |
| RSK-8 | The shell installer delegates to a stale artifact and installs an older binary | H | L | Delegation requires the token's commit part to be a prefix of the checkout's full `HEAD` commit; a mismatch installs nothing and names the rebuild | A stale artifact remains until the operator rebuilds |
| RSK-9 | The two writers (the bootstrap seed and the lifecycle) disagree between a seed and the next install | M | M | The seed runs only when no managed install is detected; a later install adopts or replaces it and records it; status reports `modified`/`unknown` in the window | A pre-install window can hold an unattributed set; it is not claimed as current |
| RSK-10 | Adding a group to the record and the payload breaks pinned shape tests or older binaries | H | M | The group is optional and additive; the tolerant reader is proved against an older and a newer record; pinned shape fixtures are updated in the same change | A consumer that compares payloads by exact key set must be updated |
| RSK-11 | The shared command registry and help inventory collide with A5 (#435) | M | M | Both sides are kept: the install entries gain text only; #435's new command entries are additive; the conflict is resolved at merge keeping both | A merge-order conflict on `packages/cli/src/commands/index.ts` and the help inventory |
| RSK-12 | The status report is wrong because the destination was edited but the digest still matches | L | L | The digest covers every recorded name's content; a name added or removed changes it; the record is advanced only on a complete set | A same-content edit cannot be detected, which is correct |
| RSK-13 | A checkout that still carries uncommitted or untracked definition edits (including a dirty build whose tree was not cleaned) cannot install its definitions and reports `source-dirty` | M | H | The condition is declared and reported with the offending paths, not a silent skip or a refusal; the documented flow builds and installs from a clean checkout; the remedy is split by arm — revert and re-run the same artifact, or commit, rebuild at the new commit, and run the new build (a same-artifact re-run after a commit correctly reports `revision-mismatch`) | The operator must revert-and-rerun or commit-rebuild-install; the binary still installs at the delivered outcome, so a working artifact is never blocked by a prompt edit |
| RSK-14 | An operator expects `scripts/uninstall.sh --global` to remove the definitions for good, but on a managed host the next `install` re-creates the set | M | M | Declared as a consequence, not new behaviour: the shell uninstaller's by-name removal is not durable on a managed host, so `install uninstall` must run first when the definitions must be gone; both surfaces name each other as delivered (DEC-8) | An operator who runs only the shell uninstaller sees the prompts return on the next install; the documentation states the order |

## 12. ASSUMPTIONS

- **A-1**: The harness loads global definitions from `agents/` and `commands/` under the config root the delivered shell installer already uses (`scripts/install.sh:482-483`).
- **A-2**: The product ships exactly 25 agents and 20 commands at this commit; the step derives the names from the source, so a later inventory change needs no code change.
- **A-3**: The documented install flow builds and installs from a **clean** checkout (`dist/<binary> install`), so the artifact's directory resolves to the build's checkout at the build's commit with both source directories clean. A dirty definition source is the declared `source-dirty` limit (§5.1.2), not a supported install input.
- **A-4**: `OPENCODE_GLOBAL_DIR` remains the single delivered override for the harness destination, shared with the shell installer's seed and the shell uninstaller's removal; no `XDG_CONFIG_HOME` rung is taken in this change (DEC-13).
- **A-5**: GH-418 is merged (plural layout, 25 agents, 20 commands); GH-435 shares only the CLI registry and the install destinations; #423 is the base.
- **A-6**: The install record's reader is field-tolerant and reconstructs only declared fields (`install-record.ts:66`), so an unknown group is ignored rather than fatal.
- **A-7**: The five fixed packages take one `minor` changeset together.

## 13. DEPENDENCIES

| Direction | Item | Notes |
|---|---|---|
| Depends on | The delivered install family and its runtime | The definitions step composes into the existing family; no new family |
| Depends on | The delivered install record and its tolerant reader | The group is additive and optional |
| Depends on | The delivered admission checkout read | The primary source location; extended by the commit read and the path-scoped status read (cleanliness) |
| Depends on | The delivered install file port | `copyStaged`, `digest`, `rename`, `list`, `mkdirp` cover the step without new I/O seams |
| Depends on | The delivered git adapter runner | The new install-source sibling takes it by injection; the sibling adds no spawn surface of its own |
| Depends on | GH-418's definitions layout | The source and destination basenames are the plural set |
| Depends on | The shell uninstaller's by-name list | The only removal path for definitions; unchanged |
| Depends on | TDR-0084 (Proposed) | The ownership, source, destination, record, seed and build-boundary rules; it amends TDR-0048 C-8's definitions clause and its §9 row, and TDR-0048 is not edited. Proposed pending the owner's acceptance at the GH-415 pull request |
| Blocks | The CEO wrapper's single-command upgrade (workspace local tooling) | The wrapper switches to the one command once delivered |
| Blocks | Any later release channel that must ship definitions with the artifact | TDR-0084 DC-6 resolves OQ-4 to "the build carries none" for this change; the question reopens when a channel exists |
| External | The OpenCode harness global configuration convention (`agents/`, `commands/` under the config root) | The destination contract; `XDG_CONFIG_HOME` is deferred (DEC-13) |

## 14. OPEN QUESTIONS

| ID | Question | Context | Status |
|----|----------|---------|--------|
| OQ-1 | Should the shell installer's pre-product definitions seed be retired once the one command is proven on a fresh host? | Keeping it preserves the `curl … --global` bootstrap; retiring it leaves one writer and one path | **Resolved by TDR-0084 DC-7:** keep the seed for this change, gated on no managed install, and revisit after one release has shipped with the one command proven on a fresh host |
| OQ-2 | Does the definitions set belong in `install uninstall`'s removal matrix? | DEC-8 keeps it out; the delivered uninstaller removes the 45 by name | Deferred, unchanged by TDR-0084 (DC-8 decides neither): keep the current split; the owner re-decides if it is contested |
| OQ-3 | Should `install rollback` restore the definitions of the build it rolls back to? | It would need a definitions snapshot beside the slot; today the status report names the mismatch | Deferred, unchanged by TDR-0084 (DC-8): no restore, report only; a definitions snapshot does not enter the slot |
| OQ-4 | Should the build carry the definitions (embedded assets or a build-time sidecar) so a prepared-directory artifact installs them? | The checkout-derived design needs no new build mechanism; a release channel would change the trade-off | **Resolved by TDR-0084 DC-6:** the build carries no definitions in this change; the question reopens only when a release channel exists (TDR-0084's first revisit trigger) |

## 15. DECISION LOG

| ID | Decision | Rationale | Date |
|----|----------|-----------|------|
| DEC-1 | One command is the product's `install`; it installs both the artifact and the OpenCode definitions, and the definitions source is the running build's checkout verified at the running commit **and clean against it** (fallback, only when the artifact's checkout does not resolve to a stable checkout: the recorded `sourceCheckout` under the same two conditions) | The lifecycle is the only writer that can record and report; the delivered admission read already returns the checkout; a commit claim without a cleanliness claim would install a working tree's edits as the build's definitions (F-2, RSK-13); a resolved candidate's outcome is reported rather than replaced by a second candidate's, so the order has exactly one fall-through; embedding or a sidecar would be a new build mechanism (NG-3) | 2026-12-03 |
| DEC-2 | The destination is derived from `OPENCODE_GLOBAL_DIR`, otherwise `<home>/.config/opencode`, with `agents/` and `commands/`, and the lifecycle, the shell installer's seed and the shell uninstaller's removal use that same derivation | Reuses the delivered override and the harness convention the shell scripts already implement (`scripts/install.sh:185`, `scripts/uninstall.sh:62`), so one variable governs all three surfaces; a lifecycle-only rung would derive a different root on an XDG host (TDR-0084 DC-2; DEC-13 matches the record's decision) | 2026-12-03 |
| DEC-3 | The installed set is recorded in the existing install record under one optional additive group (revision, names, rollup digest, instant), and `install status` recomputes the digest over the recorded names | One store, one writer; no second store and no network; the names make the digest recomputable without a source copy, so a non-product file cannot affect the report | 2026-12-03 |
| DEC-4 | A definitions condition is reported data with a named remedy, never a new error identity and never an exit-code change | The binary is the product and stays valid; the delivered discipline already reports a post-rename record failure the same way; the install domain stays at ten rows (NG-2, F-11) | 2026-12-03 |
| DEC-5 | The step writes only the product's names over same-named entries, staged-and-renamed per file, advances the record only on a complete set, and does not follow or replace a symlink or a directory | The preservation guarantee must be testable by name and by byte; a blocked name must not be recorded as success | 2026-12-03 |
| DEC-6 | The install git port gains two declared local reads: the checkout's current commit, and a path-scoped status read of the two source directories, ignored files included | A revision claim that is not verified against the running commit is not a revision claim, and the source set is a directory listing, so the commit read alone cannot prove the installed files are that commit's (F-2, NFR-10) | 2026-12-03 |
| DEC-7 | `scripts/install.sh` declares `main-tools` as the single default branch for the clone and the raw URL, reports the branch on every run, and keeps `main` selectable through `--branch`/`ADOS_BRANCH` | The default must stop installing the frozen baseline, and the one-liner must fetch the script that carries the new default; the public baseline stays one flag away | 2026-12-03 |
| DEC-8 | The definitions are outside the uninstall removal matrix and outside the rollback slot; the shell uninstaller's by-name removal remains the only removal, and its removal is not durable on a managed host because the next `install` re-creates the set — so `install uninstall` runs first when the definitions must be gone for good | Removing harness files from a binary lifecycle expands the destructive surface; the delivered uninstaller already owns it. The durability consequence is declared rather than fixed here (RSK-14, §22) | 2026-12-03 |
| DEC-9 | The shell installer delegates to an artifact only when the artifact's `--version` build token identifies the checkout's commit — the token's commit part (the leading seven characters, any `-dirty` suffix stripped) is a **prefix of the checkout's full `HEAD` commit**, so the comparison never depends on the host's `--short` length, and a `-dirty` suffix is accepted as that same revision; otherwise it installs no artifact and seeds definitions only when no managed install is detected, never behind a managed install's back or behind foreign content at the brand install path, and when the brand-install-path probe cannot resolve it seeds as delivered and reports that the managed-install state could not be determined | One writer in the steady state without breaking the fresh-host bootstrap or installing a stale artifact; a dirty build of the checkout's revision is still that revision, and the lifecycle re-verifies the definitions source at the install it performs; the build token is fixed at seven characters while `--short` is host-configured, so a prefix test is the only length-independent comparison; the probe's unresolvable and foreign-content arms are declared rather than left to the plan (TDR-0084 DC-7; TDR-0044 C-6) | 2026-12-03 |
| DEC-10 | No new flag or subcommand; the definitions step is part of `install` and is unconditional | Keeps the family count, the help inventory, and the grammar stable while delivering the one-command contract; an opt-out is deferred (7.3) | 2026-12-03 |
| DEC-11 | The definitions' installed authority moves from the shell installer to the lifecycle family; the shell installer becomes a bootstrap seeder and an integration-branch checkout source | Only the lifecycle can write the record the status surface reads; two writers to one destination is the defect this change removes | 2026-12-03 |
| DEC-12 | The one-command design is recorded as a precedent-setting ownership and build-boundary decision. **TDR-0084 was authored (Proposed) and resolves it in the amendment form:** for the installed OpenCode definitions only, it amends TDR-0048 C-8's definitions clause and its §9 ownership row, the three agreement-run write statements (`:326`, `:340`, `:361`) with their restatements (`:321`, `:341-342`), and the two additive extensions the agreement run requires (`:296-307`, `:406`). TDR-0048 is not edited and is not superseded, and TDR-0044 C-6 and TDR-0045 C-1 are retained. The record is Proposed pending the owner's acceptance at the GH-415 pull request | It changes who owns a delivered artifact class and it states that the build does not carry the definitions (OQ-4); both bind later changes. TDR-0048's clause stays true where the bootstrap seed and the shell uninstaller's removal run, so the amendment form — extended to the agreement-run write statements the repair and adoption path makes incomplete — is the smallest change that keeps one owner per artifact class | 2026-12-03 |
| DEC-13 | The destination derivation takes exactly the shell scripts' two rungs — `OPENCODE_GLOBAL_DIR`, else `<home>/.config/opencode` — on the lifecycle, the shell installer's seed and the shell uninstaller's removal; the `XDG_CONFIG_HOME` rung is deferred to one change that moves all three together | TDR-0084 DC-2 decides exactly this two-rung derivation — the shell scripts' own — and records that `XDG_CONFIG_HOME` is not read; this decision matches the record, and the rung lives only in the record's seventh revisit trigger. The harness's `XDG_CONFIG_HOME` behaviour is not probed, and a lifecycle-only rung would make the seed, the install and the removal land in three roots on an XDG host, reproducing the two-writer defect; the delivered override already pins an XDG host's root on every surface | 2026-12-03 |

## 16. AFFECTED COMPONENTS (HIGH-LEVEL)

| Component | Impact |
|---|---|
| Install family handler and outcome | The definitions step, the agreement-run repair/adoption, the dry-run plan, and the outcome member |
| Install status handler and renderer | The definitions group and the remedy lines |
| Install contracts | The record group, the status group, the outcome member, the closed vocabularies, and the two added git reads (commit and path-scoped status) |
| Install record domain | Build, parse, and serialize the optional group |
| Install file adapter | Reuses the delivered port; the definitions copy runs through `copyStaged`/`digest`/`rename` |
| Install git source adapter | New sibling module (for example `packages/adapters/src/git/install-source.ts`) performing the commit read and the path-scoped `git status --ignored` read through the delivered runner by injection; its own text carries no spawn or `execFile` token, so the composition-absence guard stays green |
| Install composition | Supplies `environment` and the destination facts; no network or build client added |
| Shell installer | Default branch, branch reporting, equal-artifact delegation, managed-install detection for the seed branch, help statements, raw-URL default |
| Shell installer tests | The branch default, the delegation branch, the seed branch, and the no-delete fixture |
| Help inventory | The `install` and `install status` entries' descriptions and usage lines |
| M4 reference page | The definitions step, the status report, and the repair command |
| Current-truth specs and guides | As listed in §16.1 |
| Release metadata | One `minor` changeset for the five fixed packages |

### 16.1 File and Path Impact Inventory

| Path | Impact |
|---|---|
| `packages/core/src/contracts/install.ts` | DM-3, DM-4, DM-5, DM-6, DM-7: the optional record group, the status group, the outcome member, the closed vocabularies, the git read |
| `packages/core/src/domain/install-record.ts` | Build, parse (tolerant, optional), serialize the group |
| `packages/core/src/domain/install-status.ts` | The condition computation from the record and the destination digest |
| `packages/cli/src/commands/install.ts` | The definitions step in `runInstall`, the agreement-run repair, `runStatus`'s group, the outcome member |
| `packages/cli/src/output/install-text.ts` | The outcome and status definitions lines and the remedy |
| `packages/cli/src/production.ts` | The install runtime's destination facts (environment, home) and the added git reads (commit and path-scoped status); no network/build client |
| `packages/adapters/src/git/install-source.ts` | New sibling module (or the delivered equivalent) for the two reads: the commit read and the path-scoped `git status --ignored` read over the two source directories. It takes the delivered runner by injection; its own text carries no spawn or `execFile` token, so the composition-absence guard stays green while the handler holds no spawn |
| `packages/cli/src/help.ts` | The `install` and `install status` entry descriptions and usage |
| `scripts/install.sh` | One default-branch constant (clone and raw URL), always-on branch reporting, the equal-artifact delegation with the stated token comparison, the managed-install detection and the seed gate's unresolvable arm, the help statements for the branch, the destination root and the copy rule |
| `scripts/uninstall.sh` | No behaviour change: its destination root stays `OPENCODE_GLOBAL_DIR` else the home default, which AC-21 proves equal to the lifecycle's |
| `scripts/.tests/test-install.sh` | Branch default and reporting, delegation and seed branches, the unresolvable-probe arm, the no-delete fixture, the destination-root equality, the help assertions |
| `tests/behaviour/install-*.test.ts` | The definitions step, source resolution, the copy rule, the record group, the agreement repair, the status conditions |
| `tests/checks/install-*.test.ts` | The zero-write dry-run arm for the definitions step, the end-to-end one-command arm, the conformance and docs arms |
| `tests/structure/install-ownership-split.test.ts` | The ownership statement moves from "shell installers own the definitions" to "the lifecycle owns the installed definitions; the shell installer seeds only before a product exists" |
| `tests/structure/install-launcher.test.ts`, `tests/checks/install-launcher-installer.test.ts` | The delegation and seed branches of the global mode |
| `tests/fixtures/**` | A seeded destination fixture (product set at an older revision plus a non-product sentinel), a dirty-source fixture (one modified tracked and one untracked definition), a record fixture with and without the group |
| `doc/planning/oss-tooling/milestones/m4/commands/install.md` | Reference page: the definitions step, the status group, the repair command, the no-delete rule — **delivery**, not phase 7 (write-root split) |
| `doc/planning/oss-tooling/milestones/m4/install-model.md` | Build/install flow and layout — **delivery**, not phase 7 |
| `README.md` | The documented one-liner's branch and the install paragraph — **delivery**, not phase 7 |
| `doc/guides/onboarding-existing-project.md` | Phase-7 page (`doc/guides/**` is an admitted write root): both documented one-liners fetch the declared default branch (`main-tools`; `--branch main` selects the public baseline), and the unconditional "installs all agent and command definitions globally" becomes the product's `install`, with the shell seed only before a product exists |
| `AGENTS.md` | The branch-model paragraph's install cadence, if it states one — **delivery**, not phase 7 |
| `doc/spec/features/feature-install-lifecycle.md` | Phase-7 page: §3.4, §3.5, §3.6, §3.7, §3.9, §3.13, §3.14, §4.1, §5, §6, §7, §8 |
| `doc/spec/features/feature-agents-and-commands.md` | Phase-7 page: where definitions are installed from and how the installed revision is reported |
| `doc/spec/features/feature-doc-distribution-marker.md` | Phase-7 page: the ownership-split paragraph |
| `doc/spec/features/feature-cli-entrypoint.md` | Phase-7 page: the install family paragraph's one-command and definitions clause |
| `doc/guides/local-install.md` | Phase-7 page: the cadence, the one command, the status report, the no-delete rule, the shell bootstrap |
| `doc/guides/opencode-agents-and-commands-guide.md` | Phase-7 page: how global definitions are installed, updated, and checked |
| `doc/overview/glossary.md` | Phase-7 page: "definitions revision" entry |
| `doc/00-index.md` | Phase-7 page only if it names the install surfaces |
| `doc/decisions/TDR-0084-definitions-ownership-and-build-boundary.md` | Decision record (Proposed), **already committed on the change branch** (`6adf39061`) with its index row: the ownership move, the verified and clean source, the decided two-rung destination (`OPENCODE_GLOBAL_DIR`, else `<home>/.config/opencode`; `XDG_CONFIG_HOME` not read, matching DEC-13), the record and status groups, the seed rule and the build boundary; it amends TDR-0048's definitions clause, its §9 row and its agreement-run write statements, and TDR-0048 is not edited. No delivery phase re-stages it; the plan treats it as declared-and-unchanged unless the record is revised |
| `doc/decisions/00-index.md` | Carries the TDR-0084 row already (committed); no phase re-stages it, and the plan treats it as declared-and-unchanged unless the record is revised |
| `.changeset/<new>.md` | New `minor` changeset for the five fixed packages |

Phase-7 write-root split: `@doc-syncer`'s safety rule admits `doc/00-index.md` and `doc/{guides,overview,spec,contracts,domain,quality,ops,diagrams,decisions}/**`. The reference page, the install model, `README.md`, and `AGENTS.md` cannot land in phase 7; delivery lands them, and phase 7 covers only the pages its write roots admit. TDR-0084 and its index row are already committed on the change branch, so no phase re-stages them; phase 7 neither creates nor rewrites the record and reconciles the pages that cite it.

#### 16.1.1 Current-Truth Phrase Table (phase 7)

| Page | Stale phrase(s) | Required phrase(s) | Owner |
|---|---|---|---|
| `feature-install-lifecycle.md` | `"the shell installers own repository artifacts"` (definitions clause only), `"belongs to #415 and is outstanding"`, the §4.1 group list without definitions, `"seven-step replace"` where it excludes the definitions step, any XDG destination statement, and the agreement-run sentence "nothing is written" / "no step-7 write" (`:180-186`, restated in TDR-0048 `:326`, `:340`, `:361`), and `"at install time only the delivered git read is used"` (§5, `:328`) | `"the lifecycle installs the OpenCode definitions"`, `"the running build's revision"`, `"the source's path-scoped status is empty, ignored files included"`, `"source-dirty"`, `"copies by name and deletes nothing"`, `"definitions group"`, `"install status reports the definitions condition"`, `"the shell installer seeds only before a product exists"`, `"one destination derivation: OPENCODE_GLOBAL_DIR else <home>/.config/opencode, shared with the shell installer and the shell uninstaller"`, `"XDG_CONFIG_HOME is not read"`, `"the agreement run writes only the definitions that differ and reconciles the record in place"`, `"at install time the delivered git reads are the checkout topology, the current commit, and the path-scoped status of the two definitions source directories; no network and no build"`, `"a host without git installs the binary and reports the definitions unavailable"` | phase 7 (`@doc-syncer`) |
| `feature-agents-and-commands.md` | the installed-definitions sentence absent | `"installed to the harness's global agents and commands directories"`, `"the installed revision is recorded in the install record"`, `"install status reports it"` | engineering |
| `feature-doc-distribution-marker.md` | `"agent and command definitions ... belong to the shell installers"` | `"the lifecycle owns the installed definitions; the shell installer seeds them only before a product exists"` | engineering |
| `feature-cli-entrypoint.md` | the install family paragraph without the definitions clause | `"install installs the artifact and the OpenCode definitions"` | engineering |
| `doc/guides/local-install.md` | `"build it and run its install"` without the definitions; `"run the shell installer to refresh the definitions"` | `"one command installs both"`, `"install status"`, `"run `<binary> install` from the build at the running revision"`, `"copies by name and deletes nothing"`, `"<home>/.config/opencode"`, `"the default branch main-tools and how to select main"` | engineering |
| `doc/guides/opencode-agents-and-commands-guide.md` | any statement that definitions are refreshed by re-running the shell installer | `"install"`, `"install status"`, `"definitions revision"` | engineering |
| `doc/guides/onboarding-existing-project.md` | the raw URL at the frozen `main` branch (`.../agentic-delivery-os/main/scripts/install.sh`, `:85` and `:159`); `"installs all agent and command definitions globally"` (`:87`) | `"the declared default branch main-tools"`, `"--branch main selects the public baseline"`, `"the product install installs the definitions"`, `"the shell seed runs only before a product exists"` | phase 7 (`@doc-syncer`) |
| `doc/overview/glossary.md` | — | `"definitions revision"` | engineering |
| `README.md` | the one-liner at the `main` raw URL; the install paragraph | the declared default branch, the one command, `install status` | delivery |
| `AGENTS.md` | any install cadence that names two commands | the one command, the declared default branch | delivery |
| `doc/planning/oss-tooling/milestones/m4/commands/install.md` | no definitions entry | the definitions step, the status group, the repair command, the no-delete rule, the destination root, the length-independent token comparison (token commit part as a prefix of the full `HEAD` commit) | delivery |

`engineering` in this table is phase 7 (`@doc-syncer`); `delivery` is a delivery phase, which lands the pages its write roots cannot admit (see the write-root split above).

### 16.2 Release and Changeset Note

The change edits release-affecting surfaces, so it adds one changeset before the first gate run. The five packages in the fixed group (`@delivery-os/core`, `@delivery-os/adapters`, `@delivery-os/cli`, `@delivery-os/mcp`, `@delivery-os/opencode`) carry the same `minor` bump. Release notes state: `install` now installs the OpenCode agent and command definitions as well as the artifact; `install status` reports the definitions' revision and names the repair command; a file the product does not ship is never removed or changed; a source that still carries uncommitted definition edits reports `source-dirty` and installs no definition, repaired by reverting and re-running the same artifact or by committing, rebuilding at the new commit, and running the new build (the pre-commit artifact reports `revision-mismatch`); the shell installer's global install now defaults to `main-tools` with `main` selectable by flag; the definitions are not removed by `install uninstall`, and the shell uninstaller's by-name removal is not durable on a managed host because the next `install` re-creates the set; and a global install withholds the seed from a host whose brand install path holds foreign content, naming `install` as the update path.

## 17. ACCEPTANCE CRITERIA

Each criterion is mechanically checkable by the named test, fixture, command, or inspection.

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-1 | **Given** a built artifact at commit X and an empty or absent definitions destination, **when** that artifact's `install` runs from its checkout, **then** the destination holds the checkout's 25 agent and 20 command files, the record's definitions group names revision X and the 45 names, and the run reports the artifact revision and the definitions revision separately | F-1, F-2, F-5, F-8, NFR-10 |
| AC-2 | **Given** a destination seeded at an older revision and a record group naming that older revision, **when** `install status` runs against the running build X, **then** it reports `stale`, names both revisions, exits `0`, and names the repair command; **when** the repair command runs, **then** the destination holds X's set and the next status reports `current` | F-6, DEC-3 |
| AC-3 | **Given** a completed install, **when** the identical artifact installs again, **then** the destination bytes are unchanged, no record write occurs (the record's content is byte-identical), and the definitions disposition is `unchanged` | F-4, NFR-1 |
| AC-4 | **Given** a non-product file in the destination `agents/` directory and a non-product file in `commands/`, **when** any install runs, **then** both are byte-identical before and after, and no entry outside the product's 45 names was opened for writing, renamed, or removed | F-4, NFR-2 |
| AC-5 | **Given** a same-named destination entry that is a symlink or a directory, **when** the definitions step runs, **then** the entry is not followed and not replaced, it is reported by name as `blocked`, the other names continue, and the record's group is not advanced | F-4, DEC-5 |
| AC-6 | **Given** `scripts/install.sh --help`, the local install guide, and `doc/guides/onboarding-existing-project.md`, **when** read, **then** each states the default branch `main-tools` and how to select another (`--branch`/`ADOS_BRANCH`, with `main` as the public baseline); the shell help and the local install guide state that the install copies by name and deletes nothing and name the destination root the install writes (`OPENCODE_GLOBAL_DIR`, otherwise `<home>/.config/opencode`), and the onboarding guide's one-liner section names the same default branch and selector | F-9, NFR-7 |
| AC-7 | **Given** a global run with no branch argument, **when** it runs, **then** it clones or updates `main-tools` and prints the branch and commit; **given** `--branch main`, **then** it clones or updates `main` and prints that branch | F-9, DEC-7 |
| AC-8 | **Given** the default raw URL, **when** the documented one-liners are read — in `README.md` and in `doc/guides/onboarding-existing-project.md` — **then** every one of them fetches the script from the same declared default branch the clone uses (`main-tools`, with `--branch main` selecting the public baseline), so the fetched script carries the new default; the test plan traces both documents — the README one-liner under its SHELL family, the guide's under its DOC family | F-9, DEC-7 |
| AC-9 | **Given** `install status` on each mismatch class, **when** it runs, **then** `current`, `stale`, `modified`, `unknown`, and `absent` are each reported with the declared destination and, for every non-`current` class, the repair command; it writes nothing and makes no network, build, harness, or daemon call | F-6, NFR-4 |
| AC-10 | **Given** a destination whose product set is identical to the running set but has no record group (a seeded set), **when** `install` runs, **then** it writes nothing to the destination, records the set in place, and reports the disposition `adopted`; the next status reports `current` | F-7, F-5 |
| AC-11 | **Given** a checkout whose current commit differs from the running artifact's commit, **when** `install` runs, **then** no definition file is written, the run reports `revision-mismatch` naming both revisions, the record's group is unchanged, and the exit code is the delivered install outcome (no new identity) | F-2, F-11, NFR-10 |
| AC-12 | **Given** a compiled artifact in a directory that resolves to no stable checkout, **or** whose commit or path-scoped status read cannot be performed, **when** `install` runs, **then** the binary installs at the delivered outcome and exit code; the definitions disposition is `unavailable` with its reported cause (`no-source` or `git-unreadable`), carried in the install outcome and its text; the record keeps its previous claim; and `install status` reports the destination's true condition — one of `current`, `stale`, `modified`, `unknown`, or `absent` — with the remedy. `unavailable` is a disposition and is never a status condition | F-2, F-11, DEC-4 |
| AC-13 | **Given** `install --dry-run`, **when** the definitions destination or the source is inspected afterwards, **then** no directory was created, no file was written, no record was touched, and the plan named the destination, the source revision, the file count, and the would-be disposition | F-7, NFR-3 |
| AC-14 | **Given** any lifecycle install, **when** the Claude Code directory is compared before and after, **then** it is byte-identical; only `scripts/install.sh --tool claude` or `--tool all` writes it | F-3, F-10, NFR-8 |
| AC-15 | **Given** the install domain and the command surface, **when** they are inspected, **then** the prompt-required families are 34, the install rows are 10, no error identity was added, and no flag or subcommand was added; `install --json` and `install status --json` carry the new data additively | NFR-9, NG-1, NG-2 |
| AC-16 | **Given** an older record without the group and a newer record with it, **when** each is parsed by the current reader and the older field set is serialized, **then** both read as a record, the absent group is reported `unknown`, and the payload is deterministic across two runs | DM-3, NFR-6 |
| AC-17 | **Given** `install rollback` after an install, **when** it runs, **then** the definitions are untouched, the record's group is preserved, and `install status` reports `stale` naming both revisions and the repair command | F-6, DEC-8 |
| AC-18 | **Given** `install uninstall`, **when** it runs, **then** no definition file is removed and the residual set is unchanged; **given** `scripts/uninstall.sh --global`, **then** it still removes the product's 45 names by name and `scripts/.tests/test-uninstall.sh` is green, and a later `install` on the same managed host re-creates the set — the removal is not durable, so `install uninstall` must run first when the definitions must be gone for good | DEC-8, RSK-14 |
| AC-19 | **Given** the shell global mode, **when** the checkout holds an artifact whose `--version` build token identifies the checkout's commit — the token's commit part (the leading seven characters, any `-dirty` suffix stripped) is a prefix of the checkout's full `HEAD` commit, independent of the host's `--short` length, with `-dirty` accepted as the same revision — **then** it runs that artifact's `install`; **when** it holds no matching artifact, **then** it installs no artifact and, only if no managed install is detected, seeds the definitions by name and reports the bootstrap state; **when** a managed install is detected, **then** it seeds nothing and names `install`; **when** the brand-install-path probe cannot resolve (no build toolchain on `PATH`, or no CLI entry in the checkout), **then** it seeds the definitions as delivered, reports that the managed-install state could not be determined, does not fail the bootstrap, and does not report that no managed install exists; **when** the probe resolves and the content at the path is neither the delivered launcher nor a compiled artifact (a foreign file, symlink, directory, or unowned script), **then** it seeds nothing, names `install` as the update path, and leaves the path's content byte-untouched, on the delivered "what is at the path, never the record" predicate | F-10, DEC-9, DEC-7, RSK-7, RSK-8 |
| AC-20 | **Given** the delivered change, **when** the gates run, **then** one `minor` changeset for the five fixed packages was added before the first gate run, `pnpm check` is green, and the phase-7 pages contain their required phrases with no stale phrase | F-9, §16.1.1, §16.2 |
| AC-21 | **Given** a host with `OPENCODE_GLOBAL_DIR` unset, **when** the lifecycle resolves its destination and the shell installer and shell uninstaller resolve theirs, **then** all three resolve `<home>/.config/opencode` with `agents/` and `commands/`; **given** `OPENCODE_GLOBAL_DIR` set, **then** all three resolve that root; no surface reads `XDG_CONFIG_HOME` in this change, and a fixture asserts the three resolved roots are equal | F-3, DEC-2, DEC-13, NFR-8 |
| AC-22 | **Given** a checkout at the running commit X with one modified tracked definition and one untracked definition, **when** `install` runs, **then** zero definition files are written, the run reports `source-dirty` naming both offending paths, the record's definitions group is unchanged, the binary installs at the delivered outcome and exit code, and `install status` still reports the destination's true condition; **given** any other non-empty path-scoped status for the two source directories, ignored files included — a staged addition or rename, a deletion, or an untracked or ignored file — **then** the same `source-dirty` outcome holds; **when** the edits are reverted so the source is clean at X, **then** the same artifact's `install` installs X's set and advances the group; **when** the edits are committed as a new commit Y, **then** the same artifact's next `install` reports `revision-mismatch` naming X and Y, and a rebuilt artifact at Y installs Y's set and advances the group | F-2, F-5, F-11, NFR-10, RSK-13 |

### 17.1 Definition of Done

The change's Definition of Done is the union of the 22 acceptance criteria and the NFR thresholds with their named test cases. `dod_check` reads that union. The deferred items in §7.3 are explicitly outside it, and no release note may claim them.

## 18. ROLLOUT & CHANGE MANAGEMENT (HIGH-LEVEL)

- One delivery on `feat/GH-415/one-command-install-and-definitions`, based on `main-tools` after #418, following the 11-phase lifecycle; PR targets `main-tools`.
- The change shares only the CLI command registry and the install destinations (non-core) with A5 (#435); the merge keeps both sides.
- **TDR-0084 (`doc/decisions/TDR-0084-definitions-ownership-and-build-boundary.md`) is authored and Proposed.** It resolves DEC-12, OQ-1 and OQ-4, amends TDR-0048 C-8's definitions clause and its §9 ownership row for the definitions only, leaves TDR-0048 unedited, and retains TDR-0044 C-6 and TDR-0045 C-1. Its status stays `Proposed` until the owner accepts it at the GH-415 pull request; the record and its index row are already committed on the change branch (`6adf39061`), and the delivery does not treat its `Proposed` state as acceptance.
- The destination takes exactly the two delivered rungs on the lifecycle, the shell installer's seed and the shell uninstaller's removal (`OPENCODE_GLOBAL_DIR`, else `<home>/.config/opencode`); the `XDG_CONFIG_HOME` rung is deferred (DEC-13, §7.3) and is not delivered by this change.
- The reference host's wrapper switches from two commands to the one command after merge; the definitions then carry the build's revision and `install status` reads `current`.
- Adopters who never installed the product keep the shell bootstrap, including on a host where the brand-install-path probe cannot resolve (the run seeds and reports that it could not check) or where foreign content sits at the install path (the run seeds nothing and names `install`); adopters with a product run `install` and gain the recorded definitions.
- The documented cadence builds and installs from a clean checkout; a checkout that still carries uncommitted definition edits reports `source-dirty` and installs no definition (the binary installs normally). Release notes name this condition and its two repair arms: revert the edits and re-run the same artifact's `install`; or commit them, rebuild at the new commit, and run the new build's `install` — the pre-commit artifact cannot install the new commit's definitions and reports `revision-mismatch`.
- Release notes state the behaviour change (definitions on the next install), the default-branch change, the uninstall boundary and the shell uninstaller's non-durable removal on a managed host, and the length-independent build-token comparison the delegation uses (the token's commit part as a prefix of the checkout's full `HEAD` commit).
- If a pinned help/guide, record-shape, or payload-shape test fails, the fix is the documented update, not a bypass.

## 19. DATA MIGRATION / SEEDING (IF APPLICABLE)

No migration is required. The record's new group is optional and absent on existing records, which the reader reports as `unknown`; the next successful install records it. No destination file is moved, deleted, or rewritten in place: differing product files are replaced by staged rename, identical files are left untouched, and non-product files are never opened for writing. A destination seeded by the shell installer is adopted or replaced by the next install.

## 20. PRIVACY / COMPLIANCE REVIEW

N/A for personal data. The step reads the product's own markdown definitions and writes them to a harness configuration directory; no customer data, secret, or credential is read or written. The record's new group holds names, a commit, a dirty flag, a digest, and an instant — no content and no secret. The destination is named in the report, which is operator-local output.

## 21. SECURITY REVIEW HIGHLIGHTS

- The change adds a write path to a directory outside the product's own roots. Controls: the destination is derived from one variable and the home default, the same derivation the shell installer's seed and the shell uninstaller's removal use (DEC-13); the lifecycle writes only the 45 product names; nothing else is opened for writing; symlinks and directories are never followed or replaced.
- The definitions are prompts with declared permissions. Installing a set from a different revision than the running binary is exactly the hazard this change removes; the source is verified at the running commit and clean against it; any other state writes nothing.
- No privilege change: no `sudo`, no system path, no executable is created, and file modes stay non-executable for definitions.
- The new status report is read-only and cannot be used to write; it names paths and revisions only.
- The two added git reads are local reads on the delivered adapter — the checkout's current commit and the two source directories' path-scoped status, ignored files included; no network, no credential, no remote.
- The install never writes another harness's directory; the Claude Code projection remains an explicit request.

## 22. MAINTENANCE & OPERATIONS IMPACT

- The next author who changes the definitions inventory changes nothing in the install code: the names are derived from the source.
- The destination derivation, the copy rule, and the record group are one declared contract; a future destination change moves the shell installer, the shell uninstaller, and the lifecycle together, never one of them alone. DEC-13 matches TDR-0084 DC-2's decided two-rung derivation (`XDG_CONFIG_HOME` not read), and that rung lives only in the record's seventh revisit trigger, landing exactly that way.
- The deferred build-carried definitions question (OQ-4) is resolved for this change by TDR-0084 DC-6; a future release channel reopens it through that record's first revisit trigger.
- A future uninstall/removal decision (OQ-2) must state whether the definitions join the removal matrix; TDR-0084 DC-8 leaves the split as delivered.
- The seed's retirement (OQ-1) is revisited only after one release has shipped with the one command proven on a fresh host (TDR-0084 DC-7).
- **The shell uninstaller's removal is not durable on a managed host.** `scripts/uninstall.sh --global` removes the product's 45 names by name, but the next `install` re-creates the set from its source; an operator who wants the definitions gone for good runs `install uninstall` first (which removes no definition file and leaves the destination as it is). This is a declared consequence, not a new behaviour (DEC-8, RSK-14).
- A checkout that still carries uncommitted definition edits cannot install its definitions: the source is accepted only when it is clean against its commit (§5.1.2, RSK-13). The documented cadence builds and installs from a clean checkout, and a `source-dirty` report names the paths and the two arms — revert and re-run the same artifact, or commit, rebuild at the new commit, and run the new build.
- Support can answer "which prompts are installed, from which build, and when" from `install.json` and one status read.

## 23. GLOSSARY

| Term | Meaning |
|---|---|
| Definitions | The OpenCode agent (`agents/*.md`) and command (`commands/*.md`) prompt files; the product's 45 files at this commit |
| Definitions set | The installed files named by the record's definitions group, with their content |
| Definitions revision | The running identity's commit and dirty flag at the install that wrote the set |
| Clean source | A checkout at the running commit whose path-scoped status over the two definition directories is empty, ignored files included; the only accepted definitions source (`source-dirty` otherwise) |
| Definitions destination | The harness configuration root plus `agents/` and `commands/` |
| Rollup digest | One SHA-256 over the sorted name and per-file digest pairs of the recorded set, recomputable from the destination alone |
| Disposition | What one run did: `installed`, `unchanged`, `adopted`, `unavailable`, `revision-mismatch`, `source-dirty`, `blocked`, `failed` |
| Status condition | What the destination is against the running identity: `current`, `stale`, `modified`, `unknown`, `absent` |
| Managed install | A compiled artifact at the brand install path, detected through the delivered read-free self-description, never through the record |
| Bootstrap seed | The shell installer's pre-product copy of the definitions, performed only when no managed install exists |
| One command | The product's `install`, which installs the artifact and the definitions from one revision |

## 24. APPENDICES

### A. Ticket traceability

| Ticket item | Delivered as | Split or restatement |
|---|---|---|
| Required 1: one command installs the product and its definitions from one build, reporting the revision of each | AC-1, AC-3, AC-10, AC-13 | "One build" is restated as "one revision verified against the running commit"; carrying the definitions inside the build is resolved **no** for this change by TDR-0084 DC-6 (NG-3, OQ-4) |
| Required 2: the global install follows `main-tools` and reports the branch; the public baseline stays selectable | AC-6, AC-7, AC-8 | None |
| Required 3: a file the product does not ship is never removed or changed; the help says so | AC-4, AC-5, AC-6 | Also covers a symlink or directory at a product name (blocked, untouched) |
| Required 4: `install status` reports whether the definitions match the installed build and names the updating command | AC-2, AC-9, AC-10, AC-17 | Reported as five conditions; a mismatch is data, not a refusal |
| Required 5: another harness's directories are written only on request | AC-14, AC-19 | The lifecycle writes only the OpenCode destination; `--tool` remains the only writer of the Claude Code directory |
| AC: mismatch reported by revision and repaired by the documented command (fixture) | AC-2 | The fixture seeds a record group and a destination at an older revision |
| AC: running the install twice changes nothing the second time | AC-3 | Zero bytes and zero record writes |
| AC: a global agent file the product does not ship is byte-identical | AC-4 | Byte comparison, both destination subdirectories |
| AC: the help states the default branch and how to select another | AC-6 | Both the shell help and the guide |

### B. Probe evidence (2026-12-03)

- `scripts/install.sh:192` — `ADOS_BRANCH="${ADOS_BRANCH:-main}"`.
- `scripts/install.sh:182` — the raw URL default embeds `main`; `scripts/install.sh:1210` uses it in the one-liner.
- `scripts/install.sh:185` — `OPENCODE_GLOBAL_DIR` default `${HOME}/.config/opencode`.
- `scripts/install.sh:477-483` — plural sources and destinations.
- `scripts/install.sh:490-511` — one copy per source `*.md`, same-named destination, no removal.
- `scripts/install.sh:587`, `scripts/install.sh:1107` — the branch is printed only when it is not `main`.
- `scripts/install.sh:1183`, `scripts/install.sh:1223` — the help and environment sections state `main` as the default.
- `packages/core/src/domain/install-admission.ts:38-55` — admission returns `checkoutPath` for a stable checkout.
- `packages/core/src/contracts/install.ts:157-168` — the status payload's groups today.
- `packages/core/src/contracts/install.ts:226-245` — the install file port's `copyStaged`, `digest`, `rename`, `list`, `mkdirp`.
- `packages/core/src/domain/install-record.ts:66-127` — the tolerant parse that reconstructs only declared fields.
- `packages/adapters/src/file/install-record.ts` — the one staged-and-renamed record write.
- `packages/cli/src/commands/install.ts:722-758` — `runStatus` and its payload.
- `packages/cli/src/output/install-text.ts:18-52` — the status renderer.
- `packages/cli/src/production.ts:8189-8300` — the install runtime's facts, file port, and git read (`:8254`).
- `.opencode/agents/*.md` — 25 files; `.opencode/commands/*.md` — 20 files.
- `doc/spec/features/feature-install-lifecycle.md:267` — the ownership split and the outstanding #415 report.

### C. Contract summary

- **One command:** `install` (and its agreement run) installs the artifact and the OpenCode definitions.
- **Source:** the running artifact's stable checkout at the running commit **and clean against it** — the path-scoped status over the two source directories is empty, ignored files included; fallback, **only when the artifact's checkout does not resolve to a stable checkout**, the recorded `sourceCheckout` under the same two conditions. A resolved candidate's outcome is reported and no further candidate is tried; otherwise `unavailable`, `revision-mismatch`, or `source-dirty`, with nothing written.
- **Destination:** `OPENCODE_GLOBAL_DIR`, else `<home>/.config/opencode`; subdirectories `agents/` and `commands/`; the same two rungs on the lifecycle, the shell installer's seed and the shell uninstaller's removal; `XDG_CONFIG_HOME` is not read in this change (DEC-13).
- **Write rule:** product names only; staged-and-renamed per file; identical content not written; symlinks and directories not followed or replaced; nothing removed.
- **Record:** `install.record.v1` plus one optional `definitions` group (`revision`, `agents`, `commands`, `digest`, `installedAt`); advanced only on a complete set from a clean accepted source, including by an agreement run that repairs or adopts.
- **Status:** `install.status.v1` plus one `definitions` group reporting `current`, `stale`, `modified`, `unknown`, or `absent`, with the recorded and running revisions and the remedy on every non-`current` condition.
- **Outcome vocabulary:** `installed`, `unchanged`, `adopted`, `unavailable`, `revision-mismatch`, `source-dirty`, `blocked`, `failed`.
- **Failure consequence:** reported data, no new identity, no exit-code change.
- **Shell installer:** one declared default branch `main-tools` for the clone and the raw URL; reported on every run; `main` selectable; delegates to an artifact whose build-token commit part (the leading seven characters, any `-dirty` suffix stripped) is a prefix of the checkout's full `HEAD` commit — never a `--short` string equality, so the host's `--short` length cannot change the verdict — with `-dirty` accepted as the same revision; seeds only when no managed install exists, seeds as delivered with a reported "could not determine" when the probe cannot resolve, and seeds nothing when foreign content sits at the install path.
- **Uninstall:** `install uninstall` removes no definition file; the shell uninstaller's by-name removal is the only removal and is not durable on a managed host, so `install uninstall` runs first when the definitions must be gone for good.
- **Decision record:** TDR-0084 (Proposed) — the ownership move, the verified source, the one-root destination, the record and status groups, the seed rule and the build boundary; it amends TDR-0048 C-8's definitions clause and §9 row, and TDR-0048 is not edited.

### D. Fixture design (acceptance)

| Fixture | Shape | Proves |
|---|---|---|
| One-command install | A scratch home, a scratch harness destination, an artifact built from a scratch checkout | AC-1 |
| Older set | The same scratch, a record group at an older commit, the destination set at that commit | AC-2, AC-9 (`stale`) |
| Idempotent second run | The one-command fixture run twice | AC-3 |
| Non-product sentinel | One non-product `agents/*.md` and one `commands/*.md`, plus a symlink and a directory at product names | AC-4, AC-5 |
| Moved checkout | The artifact built at X, the checkout at Y | AC-11 |
| Dirty source | A checkout at X with one modified tracked definition and one untracked definition in the source directories | AC-22 |
| Clean-then-rerun (revert arm) | The dirty-source fixture with the edits reverted; the same artifact installs X's set | AC-22 |
| Commit arm | The dirty-source fixture with the edits committed as Y: the same artifact reports `revision-mismatch`, then a rebuilt artifact installs Y's set | AC-22 |
| No checkout | The artifact copied to a scratch directory with no git metadata | AC-12 |
| Seeded set | A destination set at X and no record group | AC-10 |
| Edited set | A destination set at X with one file edited | AC-9 (`modified`) |
| Shell branches | A mock checkout with and without an equal artifact, with and without a managed install, with an unresolvable brand-install-path probe, and with foreign content at the brand install path | AC-19 |
| Destination equality | A scratch home with `OPENCODE_GLOBAL_DIR` unset, and one with it set; the lifecycle destination and the roots the shell installer's seed and the shell uninstaller's removal derive | AC-21 |
| Rollback | An install, then a rollback | AC-17 |
| Uninstaller durability | `scripts/uninstall.sh --global` after an install, then `install` again | AC-18 |

### E. Decision record linkage

| Item | Value |
|---|---|
| Record | `doc/decisions/TDR-0084-definitions-ownership-and-build-boundary.md` |
| Status | `Proposed`; the owner accepts it at the GH-415 pull request, and `decision_date` stays null until then |
| Mandate | GH-415 DEC-11 and DEC-12 |
| Resolves | OQ-1 (DC-7: keep the seed, gated on no managed install, revisit after one release) and OQ-4 (DC-6: the build carries no definitions; reopened only when a release channel exists) |
| Amends | TDR-0048, for the installed OpenCode definitions only, in the amendment form: C-8's definitions clause and its §9 ownership row; the three agreement-run write statements (`:326`, `:340`, `:361`) with their restatements (`:321`, `:341-342`); and the two additive extensions the agreement run requires (`:296-307`, `:406`). TDR-0048 is not edited and is not superseded |
| Retains | TDR-0044 C-6 (the launcher arms keyed on what is at the path) and TDR-0045 C-1 (the artifact runs with no checkout) |
| Leaves open | OQ-2 (the removal matrix) and OQ-3 (rollback restoration), as deferred with their defaults |
| Destination rung | TDR-0084 DC-2 decides the two-rung derivation — `OPENCODE_GLOBAL_DIR`, else `<home>/.config/opencode` — on all three surfaces, and records that `XDG_CONFIG_HOME` is not read. DEC-13 matches the record's decision; the rung lives only in the record's seventh revisit trigger (§7.3) |
| Revisit triggers used by this change | The seventh (the harness's `XDG_CONFIG_HOME` behaviour is probed; the derivation is re-decided for all three surfaces together) and the ninth (the default branch flips back to `main`) |

## 25. DOCUMENT HISTORY

| Version | Date | Author | Changes |
|---|---|---|---|
| 1.0 | 2026-12-03 | spec-writer | Initial specification |
| 1.1 | 2026-12-03 | spec-writer | TDR-0084 corrections. DEC-2 and §5.1.3 replace the three-rung destination ladder with the record's recommended default (`OPENCODE_GLOBAL_DIR`, else `<home>/.config/opencode`) and add DEC-13, which defers the `XDG_CONFIG_HOME` rung to one change that moves the lifecycle, the shell installer's seed and the shell uninstaller's removal together; §8.4, §11 RSK-6, §12 A-4, §21, §22 and Appendix C follow. §5.1.8 and DEC-9 state the seven-character short-commit `-dirty` token comparison and add the seed gate's declared unresolvable-probe arm; AC-19 and RSK-7 carry both. AC-6 adds the destination root the help must state; NFR-7 follows. AC-9 says "the declared destination". New AC-21 proves the three surfaces resolve one root. §14 resolves OQ-1 and OQ-4 by TDR-0084, leaves OQ-2 and OQ-3 deferred, and DEC-12 records that TDR-0084 was authored (Proposed), amends TDR-0048 C-8's definitions clause and its §9 row, and leaves TDR-0048 unedited. §13, §16.1 (TDR-0084 and its index row, staged by delivery), §16.1.1, §18 and Appendix E link the record; Appendix D adds the destination-equality fixture. |
| 1.2 | 2026-12-03 | spec-writer | Decision-critic corrections B1 and B2. B1: the source is accepted only at the running commit **and** clean against it — no tracked modification and no untracked `*.md` under either source directory; the new reported-data condition `source-dirty` joins the closed disposition vocabulary, writes nothing and advances no record group, and the binary still installs at the delivered outcome. Updated F-2, §5.1.2 (source table, cleanliness, declared cost), §5.1.5 (clean accepted source; the agreement run may write the group), §5.1.10, §6, DM-2/DM-3/DM-5/DM-6/DM-7, §8.4, §4.1, NFR-10, §7.2, §11 (RSK-13), §12 A-3, DEC-1, §18 and Appendices C/D; new AC-22 proves the dirty-source fixture and its clean rerun. B2: §16.1.1 gains the stale agreement-run phrase ("nothing is written" / "no step-7 write", `feature-install-lifecycle.md:179-186`, restated in TDR-0048 `:326`, `:340`, `:361`) with the required phrase that the agreement run writes only the differing definitions and reconciles the record in place; §5.1.5 states why the sentence moves. Also: §5.1.8, DEC-9 and AC-19 gain the seed gate's foreign-content arm; DEC-8, §11 (RSK-14), §22, AC-18 and Appendix C declare the shell uninstaller's non-durable removal on a managed host. |
| 1.3 | 2026-12-03 | spec-writer | Reworked-TDR-0084 residue corrections, eight items. (1) DEC-6 and every singular restatement now say the port gains **two** declared local reads — the commit read and the path-scoped status read — with §7.1, §16's install-contracts and `production.ts` rows, §21 and NFR-3's bound matching §5.1.2/DM-7/§13/Appendix C. (2) §5.1.7's dry-run names `source-dirty` and the paths it would report. (3) §5.1.9 and §10 state the `source-dirty` remedy — commit or revert the named paths, then run `install` again — distinct from `unavailable`'s bootstrap remedy and `revision-mismatch`'s rebuild. (4) DEC-12 and Appendix E's Amends row carry the full amendment: C-8's definitions clause, the §9 row, the three agreement-run write statements (`:326`, `:340`, `:361`) with restatements (`:321`, `:341-342`) and the additive extensions (`:296-307`, `:406`); amendment form, TDR-0048 unedited. (5) DEC-2, DEC-13, §7.3, §22, §16.1's TDR row and Appendix E's Destination-rung row now read that DEC-13 matches the record's decided two-rung derivation and that the `XDG_CONFIG_HOME` rung lives only in revisit trigger 7 — no alignment condition, no open rung, no recommended default. (6) §6's shell flow carries the unresolvable-probe and foreign-content arms. (7) §8.5 and §16.2 state the three behaviour changes: `source-dirty` for a dirty source, the non-durable shell-uninstaller removal, and the seed withheld from foreign content. (8) §5.1.2's cleanliness sentence adds "or deleted" (with DM-2 and the glossary entry), and AC-22 carries the deletion arm of the C-1 fixture. |
| 1.4 | 2026-12-03 | spec-writer | Decision-critic PASS_WITH_RISKS wording correction. The delegation token comparison is now length-independent in every restatement — DEC-9, §5.1.8's "Artifact at the checkout's revision" row, AC-19, Appendix C's Shell-installer bullet, §18's release-note clause, RSK-8 and §16.1.1's reference-page row: the token's commit part (the leading seven characters, any `-dirty` suffix stripped) must be a **prefix of the checkout's full `HEAD` commit**, never a string equality against a host-configured `--short` value (nine characters in this repository), and the lifecycle re-verifies the source at the install it performs. The cleanliness rule is stated totally in §5.1.2, DM-2, DM-7, DEC-6, the glossary, §21, Appendix C and AC-22: the path-scoped status output over the two source directories must be empty, **ignored files included**, which covers tracked and staged modifications, staged additions and renames, deletions, and untracked or ignored files without a case list; §16.1.1's required phrase follows. |
| 1.5 | 2026-12-03 | spec-writer | DoR iteration-1 remediation. (1) B2: the `source-dirty` remedy is split by arm in every restatement — §5.1.2's cost paragraph, §5.1.9, §8.5, §10, RSK-13, §16.2, §18, §22 and AC-22: **revert** the named edits and re-run the same artifact's `install` (installs X's set and advances the group), or **commit** them, which moves `HEAD` past the running build so the same artifact correctly reports `revision-mismatch`; rebuild at the new commit and run the new build's `install`. Appendix D gains the revert and commit fixture arms. (2) B3: `doc/guides/onboarding-existing-project.md` is added to §16.1 as a phase-7 page and to §16.1.1 with its stale frozen-`main` one-liners (`:85`, `:159`) and the unconditional definitions claim (`:87`); AC-8 now names both documented one-liners. (3) AC-12 reworded: `unavailable` is a disposition with a reported cause, never a sixth status condition; the status report stays the five conditions. (4) The failed-read/no-git arm is declared in F-2, §5.1.2 and DM-6: `unavailable` with cause `git-unreadable` (or `no-checkout`), nothing written, binary installs at the delivered outcome; AC-12 carries it. (5) The source-resolution fall-through and its fixed failure precedence (`revision-mismatch` > `source-dirty` > `unavailable`) are stated normatively in §5.1.2, with NFR-3's read bound adjusted to at most once per candidate. (6) §16, §16.1 and §13 add the new adapters sibling `packages/adapters/src/git/install-source.ts`, taking the delivered runner by injection and carrying no spawn or `execFile` token. |
| 1.6 | 2026-12-03 | spec-writer | DoR iteration-1 advisory finding 7: the §5.1.2 fall-through was stated backwards in v1.5. The order is now rewritten so that **only a candidate that does not resolve to a stable checkout falls through**: the first candidate that resolves — the running artifact's directory, else the recorded `sourceCheckout` — is the only candidate read, and its outcome is reported (accept, `revision-mismatch`, or `source-dirty`), with no later candidate tried; `unavailable` is reported only when neither resolves (cause `no-source`), and a read that cannot be performed is `unavailable` with cause `git-unreadable`, terminal and never a fall-through reason. The "fixed precedence revision-mismatch > source-dirty > unavailable" wording is removed. The §5.1.2 table and normative paragraphs, F-2, NFR-3 (at most once each per run; exactly once when a candidate resolves; zero when none does), DEC-1 and Appendix C's Source bullet are aligned; DM-6 and DEC-6 already stated the causes and needed no change. AC-12 and AC-22 do not restate the order and are unchanged. |
| 1.7 | 2026-12-03 | spec-writer | DoR iteration-2 remediation. (1) AC-12 no longer claims the record carries `unavailable`: the disposition and its cause are carried in the install outcome and its text, and the record keeps its previous claim; §5.1.10 and §10 lose their two loose "reflected in the record" / "three places" phrases. (2) §16.1.1's `feature-install-lifecycle.md` row gains the stale phrase "at install time only the delivered git read is used" (§5, `:328`) and the required phrases for the three local reads with no network or build, and for a host without `git` reporting `unavailable`. (3) AC-6 adds `doc/guides/onboarding-existing-project.md` to the default-branch and selector requirement, and the `local-install.md` phrase row gains the branch phrase. (4) The untracked-TDR narrative is corrected: §16.1's two decision rows, the phase-7 write-root paragraph and §18 now state that TDR-0084 and its index row are already committed on the change branch (`6adf39061`) and that no phase re-stages them. Also DM-2's doubled "and and" and AC-8's trace note (README under SHELL, the guide under DOC) are fixed. |

---

## AUTHORING GUIDELINES

This spec was authored from the GH-415 ticket and its one owner comment, the GH-415 pm-notes, the delivered install lifecycle spec (§3.4, §3.5, §3.6, §3.7, §3.13, §4.1) and its reference page, a read-only inspection of the install handler, the record and status contracts, the install file and git ports, the production composition, the shell installer, and the definitions inventory (25 agents, 20 commands) on 2026-12-03. It follows `doc/templates/change-spec-template.md`. It records what is not delivered (removal from the lifecycle, rollback restoration, build-carried definitions) and the one ownership change that needs a decision record, instead of smoothing them over. No implementation steps, no commit instructions, and no code-level tasks are included; the delivery plan owns those.

## VALIDATION CHECKLIST

- [x] `change.ref` matches GH-415
- [x] `owners` has at least one entry
- [x] `status` is "Proposed"
- [x] `change.milestone` equals the pm-notes milestone (`M4: Jaiship-native delivery`)
- [x] All sections present in order (1-25 + guidelines + checklist)
- [x] ID prefixes consistent and unique (F-, AC-, NFR-, RSK-, DEC-, DM-, OQ-, NG-, G-, A-)
- [x] Acceptance criteria reference at least one F-/NFR-/DM-/DEC- ID and use Given/When/Then
- [x] NFRs include measurable values
- [x] Risks include Impact & Probability
- [x] No implementation steps or code-level tasks
- [x] Front matter validates per the template rules
