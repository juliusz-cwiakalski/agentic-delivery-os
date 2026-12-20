---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Ship the resuming-lane admission rule for parked lanes on the offline state store.

- Admit a recorded-lane resume (`lane.resume` true) when several parked lanes resume together: live declared scopes are re-resolved outside the state fence, and a live lease missing from the pre-fence snapshot re-resolves and re-decides instead of refusing `queue.lease-conflict` `scope:unresolved`.
- Retry every `state.store.torn` and `state.lock.busy` on a resuming lane through the injected `claim-fence` delay until the queue lease TTL (90 000 ms) is spent, a budget-alone retry at `claimDispatchLease`, pre-fence scope resolution and lane resolution (`resolveDispatchLane`) before answering no lane; a tear outliving the budget returns typed `state.store.torn`, never no lane or a fresh dispatch.
- Attribute unreadable records: tolerance of another live lane's unreadable lease or declared-scope record (it contributes no scope and does not refuse a readable resuming lane), while a refusal for the requesting lane's own unreadable record names that lane and the bounded record key; resolved overlap still refuses `queue.lease-conflict` naming the overlap.
- Fresh dispatch admission, readable no-lane resolution and the park are unchanged.
