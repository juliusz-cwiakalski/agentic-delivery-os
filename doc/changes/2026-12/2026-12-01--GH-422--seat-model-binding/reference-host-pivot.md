# GH-422 reference-host pivot (AC-F5-4, clause (a))

`ados_distribution: project-generated`

The in-change, gated half of the ticket's acceptance: the delivered pivot reads
the recorded store groups of ONE pre-change lane on this host — every root the
lane's records name, and each root's whole session tree — and classifies them
against the nominated profile. The ticket's "matches seat for seat" is the
POST-MERGE OBLIGATION of clause (b) below and is **not** claimed here.

## 1. What was read

| Fact | Value |
|---|---|
| Lane | `GH-412` (a delivery lane of this repository that ran before this change) |
| Read surface | the `dispatch status <ref>` verification read: the comparison computed at read time over the one declared identity-only projection, appended nowhere |
| Path read | the **live projection** (the lane carries no `dispatch.seat-binding` record, so no recorded pass exists to read) |
| Lane record's `seats[]` | **absent** — the pre-change record shape |
| Disclosed basis | `resolved-at-read` (the set is resolved from the current configuration for the recorded nomination `delivery`, marked non-authoritative, never written back) |
| Roots requested | `ses_de0e81466ffekIZj7ZEaaN0gKk`, `ses_de11fb9b2ffeZgQp8qspeCqtkt` — every session id the lane's attempt records carry, plus its lane record's own (`laneSeatSessionIds`) |
| Sessions read | **127** classified sessions over both roots' whole trees |
| Walk bound | `1024` sessions (the pivot's own bound, not the capture's 64-session spend cap) |
| Walk truncation | **absent** — the whole tree was classified |
| Recorded agent identities | **13** (`coder`, `decision-advisor`, `doc-syncer`, `fixer`, `plan-writer`, `pm`, `pr-manager`, `readiness-reviewer`, `reviewer`, `runner`, `spec-writer`, `test-plan-writer`, `toolsmith`) |
| Nomination | `delivery` |
| Read instant | `2026-12-02T00:07:18.334Z` |

The walk classified **the whole tree** under both roots: 127 sessions, inside the declared 1024-session bound. No truncation member is present.

The read selected no `cost` column, no `tokens_*` column and no body, text,
parts or tool-output path: it reads no account figure and no content. The
sessions' groups are the delivered extractor's groups for the same nodes; the
`rootGroups: 17`, `switched`, `multi-group` and case-specific stores assert that
equality field for field in `TC-SEATB-PIVOT-001`.

## 2. One line per recorded group

Group grain `(session, agent, recorded model, verdict)`, in the record's own
order (the roster order of the recorded agent, then session identity, then
recorded model — all ascending byte order):

| Session | Agent | Recorded model | Verdict | Binding model |
|---|---|---|---|---|
| `ses_dda307417ffeEr3aguppUxToOM` | `coder` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddf03bf13ffeWqVMmVow0tmFUp` | `coder` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dde9cbfbfffeJkg9dbQPudtPqg` | `decision-advisor` | `zai-coding-plan/glm-5.4` | `matched` | `zai-coding-plan/glm-5.4` |
| `ses_dd9aa737dffePMB75x17f1sbBw` | `doc-syncer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dde85919dffeSr37R89kqC1H1b` | `doc-syncer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dddbec2d5ffer4ye3quDAx9nZ4` | `fixer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dd9dc4142ffd7r36qJTH1n6l75` | `plan-writer` | `zai-coding-plan/glm-5.4` | `matched` | `zai-coding-plan/glm-5.4` |
| `ses_dda305a3cffd6uzT24keHGGhDZ` | `plan-writer` | `zai-coding-plan/glm-5.4` | `matched` | `zai-coding-plan/glm-5.4` |
| `ses_dde5a11baffdkMsXnUjRDugJJ3` | `plan-writer` | `zai-coding-plan/glm-5.4` | `matched` | `zai-coding-plan/glm-5.4` |
| `ses_ddef50108ffeJ20TiZHIOZpFiw` | `plan-writer` | `zai-coding-plan/glm-5.4` | `matched` | `zai-coding-plan/glm-5.4` |
| `ses_ddf244375ffedU6FAuLF5zSwDe` | `plan-writer` | `zai-coding-plan/glm-5.4` | `matched` | `zai-coding-plan/glm-5.4` |
| `ses_ddf8b992effeXLLdhKtyOFQGSJ` | `plan-writer` | `zai-coding-plan/glm-5.4` | `matched` | `zai-coding-plan/glm-5.4` |
| `ses_de0bcb318ffe5qv4u6sDeMPMDI` | `plan-writer` | `zai-coding-plan/glm-5.4` | `matched` | `zai-coding-plan/glm-5.4` |
| `ses_de108400fffeO4ZGnHvzZVTHBM` | `plan-writer` | `zai-coding-plan/glm-5.4` | `matched` | `zai-coding-plan/glm-5.4` |
| `ses_de0e81466ffekIZj7ZEaaN0gKk` | `pm` | `deepseek/deepseek-flash` | `diverged` | `zai-coding-plan/glm-5.3-flash` |
| `ses_de11fb9b2ffeZgQp8qspeCqtkt` | `pm` | `deepseek/deepseek-flash` | `diverged` | `zai-coding-plan/glm-5.3-flash` |
| `ses_dd9667016ffeEXZlpOZqvAcNI2` | `pr-manager` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddf145596ffeyG1YbdOaVu9hiC` | `readiness-reviewer` | `zai-coding-plan/glm-5.4` | `matched` | `zai-coding-plan/glm-5.4` |
| `ses_ddf337121ffebwWzP4WAHXDKh3` | `readiness-reviewer` | `zai-coding-plan/glm-5.4` | `matched` | `zai-coding-plan/glm-5.4` |
| `ses_ddf7a1178ffew1y9pmM2XxRoQc` | `readiness-reviewer` | `zai-coding-plan/glm-5.4` | `matched` | `zai-coding-plan/glm-5.4` |
| `ses_de09280c3ffeMTNrQ8c3tcGPM4` | `readiness-reviewer` | `zai-coding-plan/glm-5.4` | `matched` | `zai-coding-plan/glm-5.4` |
| `ses_de0e38fecffeGD4gTYZGQRj4qi` | `readiness-reviewer` | `zai-coding-plan/glm-5.4` | `matched` | `zai-coding-plan/glm-5.4` |
| `ses_dd9bffa4effenjxXiZpphivp25` | `reviewer` | `zai-coding-plan/glm-5.4` | `matched` | `zai-coding-plan/glm-5.4` |
| `ses_dd9ec17f9ffe2CI9YjxtsActPy` | `reviewer` | `zai-coding-plan/glm-5.4` | `matched` | `zai-coding-plan/glm-5.4` |
| `ses_dda449fcbffdLWRX4hBRklKDn3` | `reviewer` | `zai-coding-plan/glm-5.4` | `matched` | `zai-coding-plan/glm-5.4` |
| `ses_dddd0a09effeG2DbwFQqF4IvBs` | `reviewer` | `zai-coding-plan/glm-5.4` | `matched` | `zai-coding-plan/glm-5.4` |
| `ses_dde384826ffedsVnmiEjpXRpft` | `reviewer` | `zai-coding-plan/glm-5.4` | `matched` | `zai-coding-plan/glm-5.4` |
| `ses_dde716793ffezdTzsWMuuVFKO8` | `reviewer` | `zai-coding-plan/glm-5.4` | `matched` | `zai-coding-plan/glm-5.4` |
| `ses_dd9652c3bffeOf7t6mbiMGhgZy` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dd97b7d5effekO33eBMIfenkk7` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dd97be850ffeqJz2XcpsbCrk3Z` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dd97e359effeuU9tyUyWqEbHUF` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dd97f106cffeS137h34L5sTt7O` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dd992b70fffeY5QM2LXOXO7bLt` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dd992ec3bffeU01wBZb9TDmpJc` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dd993787bffezs1Rxk3AG3Qp76` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dd993b899ffe412ZINAtTdq7jx` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dd9942d28ffeNUNliwRkAAAg50` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dd994821affevpEWKQWyonQFs5` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dd994cbfbffeleP5RgvAlJRfdR` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dd9956de9ffejGJpGsdWLi3r2E` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dd995edaeffeIJwk0eYc35mZwC` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dd99679d4ffeYR8BpvTSP6ATCM` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dd9a7e02dffetV8IGxaebUjkpr` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dd9a887f0ffe6ak1Enx3iTzT4E` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dda43fb4cffeopuqtxvQ4aFgeS` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dda449fcbffeJ69ZYLKRnMu0Be` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dda4516edffePPZkYyEcUauFx5` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dddabc203ffeekGzDC3EL8KWM9` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dddbdff25ffe4JR4QMbsPadnK1` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dddd05035ffeLH3MoK1KshC8DY` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dddd06150ffeZfSdwn6yQwQaWr` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dde38d94bffetcYf0MRxrNOyf5` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dde725a45ffe0eH2mxCRaWiMJe` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dde72effefferE8Ekzec3a4r5h` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dde73ee8bffepdOb9iaopr7d5k` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dde753e39ffel3ST4MkvF5rE0B` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dde8636c9ffe4XYZOzh1KFpeJV` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dde894af9ffefqiIPU9WCqNVVe` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dde8be632ffevOR2uCXA9sN3Jf` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddebfff8fffeNo4h1w8jpIpuaU` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddec6e874ffed5YP6qABSifkOZ` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dded65f48ffegKQFzabcCcYqHp` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddef5b137ffePxxwArQ40waIIu` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddf0476b2ffeBiqQx4J2s8pz20` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddf15a0e4ffe01iDoyj1K2vfaj` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddf25713affe13fW2191KEHzC9` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddf25fbfcffevmYu7wM2lXjeuS` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddf33bce7ffeVje1DO9o5EPIgq` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddf34341affeAF0b5sQJYlk88h` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddf6ec4dcffelT9rc6I1XE8F53` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddf6f3c0fffeGsBrKh87QCNgU0` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddf6fabbbffejZ1N2nBBe9Jcm4` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddf6fff55ffe1tSAfobUOwTF3e` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddf706375ffenKX7CmCQC0zxJw` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddf7b2dc7ffeGZPy67JQUFIf1m` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddf7cfe87ffemGUMyycK2BJunN` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddf8beda7ffegpWNFPKgu1mil6` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de07e4b77ffem1R0PDYxEfWiQc` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de08485f0ffeEL2fPTpRrSgIS1` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0937269ffeHzSpP8zYpaeBZB` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de094a68dffeRwnpmOgo7m7i0q` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0a00ae5ffeuPGXmQ62gaML8y` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0a1930cffei1beq21x8IjZbk` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0a22735ffeYWtc218YhXRNfu` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0bdc6e6ffeJlezf9w3e5XQ8s` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0be1ddaffed6XLmQ4Qk72Ul3` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0cb6ffbffeNF2jH8d68dpIdd` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0cbd375ffe8clarecVus1F5Z` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0d45940ffe7I51D7GI1D5L4s` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0d4a82bffe2h2S2U3utBKM6h` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0e4343effeUPXcYHpCSE35h8` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0e4a99effeNQZXqHGlpUrljP` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0e551bfffebRnrx9jpqVDk1U` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0e65888ffeUlb0Ag4FF96Tkc` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0e66398ffeVMWzby2pTal9sa` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0e74a7effenZTg7W5J58CJcO` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0e7ad3dffeAcfgXLROTej0cU` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0e7e8fcffeXg7jGIK8L2MYfw` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de1091228ffeMNGI28jpciz2vM` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de1113e8dffe76BczjmvwMz9yL` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de11d1462ffeNgQU9U3PfQQHa0` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de11e0c8effeNatL2HMHLHfMBN` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de11eda95ffeyrX9lck05Ct8lE` | `runner` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dd9c47979ffeJskhWh6hAtUfK2` | `spec-writer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dd9dc4147ffexsne342hUnU1R9` | `spec-writer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dda305a3cffeD7pWqmkmWxxYLA` | `spec-writer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dde40b39affepHirZIyfO64GYi` | `spec-writer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dde5a11bfffeMmVY70yLdzp75W` | `spec-writer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddf244377ffe2L1wzxs5yEk12S` | `spec-writer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddf7c9c0fffeANauB1jR3QC62o` | `spec-writer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0839959ffeIzNE7AJh7iQu2N` | `spec-writer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0a12ed2ffeFoMnP3vVi2SuNI` | `spec-writer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0d39f84ffeaEIPfKREz8TAKu` | `spec-writer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0eac45cffe7Wjcmhe1Uvy6zG` | `spec-writer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de11d21c7ffeqlAfz46Aqi3toS` | `spec-writer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dd9c47977ffe7DPUhBPY0tXTil` | `test-plan-writer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dd9dc4144ffe08X2mE5FKi9Yf5` | `test-plan-writer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dda107844ffel4i751CAIitQoq` | `test-plan-writer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_dde5a11bcffeviEoQpMRbQsXXh` | `test-plan-writer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddf244376ffexnuEf03Nn5dw8U` | `test-plan-writer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de07da380ffe4VK9cu3fKh7m4n` | `test-plan-writer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de09f55a3ffekieWVr4tNGzyrw` | `test-plan-writer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0cab9f7ffebLYpNUUFxhm247` | `test-plan-writer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de0eac45cffdpbsiOMI9U8DeBp` | `test-plan-writer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_de1109908ffePygtREALoxDmEA` | `test-plan-writer` | `deepseek/deepseek-flash` | `matched` | `deepseek/deepseek-flash` |
| `ses_ddeb2607dffeG39ebKVRD5ps8o` | `toolsmith` | `zai-coding-plan/glm-5.4` | `matched` | `zai-coding-plan/glm-5.4` |

Per-verdict counts: `matched 125`, `diverged 2`, `unobserved 0`, `unbound 0` — over 127 recorded group(s) and 127 `(attempt, session, agent)` divergence identities.

## 3. Per-seat rollup

One row per seat that the lane's groups name, with its group count, its
**distinct recorded models** and its verdict set. Every seat carrying more than
one group is named: `coder`, `doc-syncer`, `plan-writer`, `pm`, `readiness-reviewer`, `reviewer`, `runner`, `spec-writer`, `test-plan-writer`.

| Seat | Groups | Distinct recorded models | Verdicts |
|---|---|---|---|
| `coder` | 2 | `deepseek/deepseek-flash` | `matched` |
| `decision-advisor` | 1 | `zai-coding-plan/glm-5.4` | `matched` |
| `doc-syncer` | 2 | `deepseek/deepseek-flash` | `matched` |
| `fixer` | 1 | `deepseek/deepseek-flash` | `matched` |
| `plan-writer` | 8 | `zai-coding-plan/glm-5.4` | `matched` |
| `pm` | 2 | `deepseek/deepseek-flash` | `diverged` |
| `pr-manager` | 1 | `deepseek/deepseek-flash` | `matched` |
| `readiness-reviewer` | 5 | `zai-coding-plan/glm-5.4` | `matched` |
| `reviewer` | 6 | `zai-coding-plan/glm-5.4` | `matched` |
| `runner` | 76 | `deepseek/deepseek-flash` | `matched` |
| `spec-writer` | 12 | `deepseek/deepseek-flash` | `matched` |
| `test-plan-writer` | 10 | `deepseek/deepseek-flash` | `matched` |
| `toolsmith` | 1 | `zai-coding-plan/glm-5.4` | `matched` |

The group counts sum to the entry count (127 = 127), and the seat set is the entries' seat set.

## 4. The nominated profile's binding, beside it

`bootstrapper` → `bootstrapper` (`zai-coding-plan/glm-5.4`)
`ceo` → `ceo` (`zai-coding-plan/glm-5.4`)
`ceo-assistant` → `ceo-assistant` (`deepseek/deepseek-flash`)
`coder` → `coder` (`deepseek/deepseek-flash`)
`committer` → `committer` (`deepseek/deepseek-flash`)
`decision-advisor` → `decision-advisor` (`zai-coding-plan/glm-5.4`)
`decision-critic` → `decision-critic` (`zai-coding-plan/glm-5.4`)
`designer` → `designer` (`zai-coding-plan/glm-5.4`)
`doc-syncer` → `doc-syncer` (`deepseek/deepseek-flash`)
`editor` → `editor` (`zai-coding-plan/glm-5.3-flash`)
`external-researcher` → `external-researcher` (`deepseek/deepseek-flash`)
`fixer` → `fixer` (`deepseek/deepseek-flash`)
`image-generator` → `image-generator` (`deepseek/deepseek-flash`)
`image-reviewer` → `image-reviewer` (`zai-coding-plan/glm-5.4`)
`meeting-organizer` → `meeting-organizer` (`deepseek/deepseek-flash`)
`plan-writer` → `plan-writer` (`zai-coding-plan/glm-5.4`)
`pm` → `pm` (`zai-coding-plan/glm-5.3-flash`)
`pr-manager` → `pr-manager` (`deepseek/deepseek-flash`)
`readiness-reviewer` → `readiness-reviewer` (`zai-coding-plan/glm-5.4`)
`review-feedback-applier` → `review-feedback-applier` (`deepseek/deepseek-flash`)
`reviewer` → `reviewer` (`zai-coding-plan/glm-5.4`)
`runner` → `runner` (`deepseek/deepseek-flash`)
`spec-writer` → `spec-writer` (`deepseek/deepseek-flash`)
`test-plan-writer` → `test-plan-writer` (`deepseek/deepseek-flash`)
`toolsmith` → `toolsmith` (`zai-coding-plan/glm-5.4`)

## 5. Classification correctness and its stated limit

The same declared projection was enumerated a second time and compared
one-for-one against the entries: every recorded group appears exactly once, each
carries the verdict its recorded model and binding imply under the closed rule
(`matched` when the identities are equal, `diverged` when both are present and
unequal, `unobserved` with the closed reason when the group states no model
identity, `unbound` when the recorded agent has no binding entry), and
`basis` is `resolved-at-read` because the lane's record carries no recorded
set. Any of the four verdicts is a correct outcome and is reported as observed:
this lane ran before the binding existed, so a `diverged` group is the correct
classification rather than a defect of the read.

**The limit**: the second enumeration runs through the same declared projection,
so it validates the classification over what the projection yields and **not**
the projection's completeness. That half is `TC-SEATB-PIVOT-001`'s
group-for-group comparison against the delivered grouping, and no completeness
claim is made here. The read itself is complete over the roots this lane records: the whole tree fits inside the declared bound, so every recorded group is classified.

A reading of this evidence that smooths a `diverged` group into a match, drops a
group, collapses a multi-group seat into one line, or presents the
`resolved-at-read` set as the lane's recorded set fails the case.

## 6. Clause (b): the post-merge obligation, never claimed satisfied

The ticket's "the recorded seats match the nominated profile, seat for seat" is
**not claimed at this commit** and is not claimed by any artifact of this change.
It is discharged by the **first lane dispatched after this change merges**, read
back on the ticket with the same per-group lines and the same per-seat rollup —
compared row by row, with every seat carrying more than one recorded group
reported explicitly rather than assumed to run one model, so a seat that ran
more than one model is a non-match — and the per-verdict counts, with no account
figure. `dod_check` records it as outstanding.

## 7. What this lane actually holds

The corrected reading of the store, replacing the earlier claim that a lane's
store records one grouped identity per session:

- The lane's records name **two roots** (`ses_de0e81466ffekIZj7ZEaaN0gKk` and `ses_de11fb9b2ffeZgQp8qspeCqtkt`);
  both are read, each with its whole session tree. The earlier revision of this
  file read one root's subtree and named the other as unread.
- The tree holds **127 nodes** at read time and records
  **13 distinct agent identities**
  (`coder`, `decision-advisor`, `doc-syncer`, `fixer`, `plan-writer`, `pm`, `pr-manager`, `readiness-reviewer`, `reviewer`, `runner`, `spec-writer`, `test-plan-writer`, `toolsmith`). That is why a root-only read
  could never see the seats the ticket measured: the root records only the `pm` pair.
- Each node here states **one** grouped `(agent, model)` identity, so the read
  nodes yield 127 groups; a node that changed agent or model
  mid-way would yield more than one and is covered by the `switched` and
  `multi-group` stores rather than by this lane.
- The walk is bounded at the pivot's **1024**-session
  bound, which this lane's 127 nodes fit inside; no cut is disclosed because none occurred, and every recorded group above is classified.
- The evidence classifies the whole recorded tree and still makes no claim about
  the wider 25-seat roster, which is clause (b)'s subject.
- No account figure of any kind appears in this document, and no lane was
  dispatched, parked, stopped, resumed or synthesised to produce it. The read
  wrote nothing.
