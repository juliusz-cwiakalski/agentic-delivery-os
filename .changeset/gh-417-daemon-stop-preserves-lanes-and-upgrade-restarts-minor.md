---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Stop the resident daemon without taking down active lanes, report detached lanes
durably across processes, and let an install upgrade bring a supervised daemon
back on the new artifact:

- Render the daemon systemd user unit with `KillMode=process` so stopping the
  unit signals only the service's own process and leaves lane process trees
  alive; keep the state-service unit unchanged and omit unit dependencies
  between the units.
- Poll the daemon's terminal release record across processes in drain mode,
  return `detachedLanes` with the refs recorded detached, render
  `detached_lanes=<count>` with the refs, and show `lane=<ref>:detached` in
  `daemon status`; a wait timeout fails without releasing capacity or signalling
  a lane.
- Let `install --stop-daemon` restart a supervised daemon after the artifact
  swap, confirm the start with the service manager, wait for a fresh instance,
  and report `drained-and-started-again`; report `stopped-not-supervised` with
  `jaiship daemon start` for an unsupervised daemon; keep dry-run read-free and
  write-free with `daemon: unchecked`.
- Serve every canonical project root under one host root from one host-scoped
  resident state service with one host lock, one socket and one logical
  database surface, isolated per-root engines, ledgers, snapshots and shards,
  and no second per-root service or file-path fallback while the host service
  is live.
- Recognise a restart survivor only by launcher process-group census or a
  vouched re-presented launch with kernel-checked identity; park and quarantine
  unvouchable lanes, and release lane capacity only on confirmed finish,
  kernel-checked identity absence, service-manager report, or the effect
  owner's terminal applied/failed `CommandReceiptRecord` provider evidence.
- Write lane output directly to lane-owned files passed as inherited file
  descriptors, with bounded file tailing and no parent-held pipe.

Rollback plan: revert the change commits as a normal five-package minor revert;
no state record schema, ledger format or migration is rewritten by this change.
The owner-confirmed irreversible gate was answered for this change (owner sign-off
recorded in the change's owner gate and blockers; merge authority remains the
human owner), so the five-package minor changeset is added only after that
confirmation.
