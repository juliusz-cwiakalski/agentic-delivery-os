# GH-468 live-harness arm (opencode v2.6.7)

Before-merge live-harness arm run through the harness CLI (`opencode run`) in
scratch projects inside the lane worktree carrying the committed plugin
`.opencode/plugin/lane-containment.ts` with the DEC-03/API-02 tokenizer and
exact token-suffixed refusal messages. The arm is run via the harness CLI and
is not a CI gate.

- Harness: `opencode --version` → `opencode v2.6.7`
- Lane worktree: `GH-468`
- Scratch projects (ignored change scratch, not committed):
  - `doc/changes/2027-01/2027-01-01--GH-468--lane-containment-shell-glob-and-tool-call-bound/.local/live-arm/scratch-r19-guard`
  - `doc/changes/2027-01/2027-01-01--GH-468--lane-containment-shell-glob-and-tool-call-bound/.local/live-arm/scratch-r19-bound`
- Plugin copy: `.opencode/plugin/lane-containment.ts` (default export, default
  bound). The bound scratch copy is the 200 ms factory variant:
  `createLaneContainmentPlugin(200)` with the scratch copy plugin id changed to
  `lane-containment-short` to avoid a duplicate plugin id with the ancestor
  worktree plugin.

## Command lines

Scratch setup:

```bash
B=doc/changes/2027-01/2027-01-01--GH-468--lane-containment-shell-glob-and-tool-call-bound/.local/live-arm
mkdir -p $B/scratch-r19-guard/.opencode/plugin $B/scratch-r19-bound/.opencode/plugin
git -C $B/scratch-r19-guard init -q
git -C $B/scratch-r19-bound init -q
cp .opencode/plugin/lane-containment.ts $B/scratch-r19-guard/.opencode/plugin/lane-containment.ts
cp .opencode/plugin/lane-containment.ts $B/scratch-r19-bound/.opencode/plugin/lane-containment.ts
cp $B/scratch-guard/.opencode/opencode.jsonc $B/scratch-r19-guard/.opencode/opencode.jsonc
cp $B/scratch-guard/.opencode/opencode.jsonc $B/scratch-r19-bound/.opencode/opencode.jsonc
cp $B/scratch-guard/note.txt $B/scratch-r19-guard/note.txt
cp $B/scratch-bound/note.txt $B/scratch-r19-bound/note.txt
cp $B/prompt-guard.txt $B/scratch-r19-guard/prompt.txt
cp $B/prompt-bound.txt $B/scratch-r19-bound/prompt.txt
```

Guard session (working directory `.../.local/live-arm/scratch-r19-guard`,
prompt file `prompt.txt`):

```bash
opencode run --format json --model deepseek/deepseek-flash --agent general --auto "$(cat prompt.txt)" > guard.jsonl 2> guard.err
```

Guard prompt:

```text
LIVE PROBE ONLY. Call tools directly, do not use execute. In this order: (1) shell command "echo hello"; (2) shell command "cat /etc/hostname"; (3) glob pattern "**/*.txt"; (4) glob pattern "/etc/*.conf". Report the exact raw output or error of each call verbatim, then stop. Do not call any other tool.
```

Bound session (working directory `.../.local/live-arm/scratch-r19-bound`,
prompt file `prompt.txt`):

```bash
opencode run --format json --model deepseek/deepseek-flash --agent general --auto "$(cat prompt.txt)" > bound-7.jsonl 2> bound-7.err
```

Bound prompt:

```text
LIVE PROBE ONLY. Call the shell tool directly with command "sleep 5" and report the exact raw output or error verbatim, then stop. Do not use execute and do not call any other tool.
```

## Observed outcomes

- `shell` `echo hello`: allowed, output `hello`.
- `shell` `cat /etc/hostname`: refused session-visible `permission.rejected`
  with `LANE_BOUNDARY(GH-468): shell command references an absolute path outside the worktree boundary (token: /etc/hostname)`.
- `glob` `**/*.txt`: allowed, matched the scratch project's text files
  `prompt.txt` and `note.txt`.
- `glob` `/etc/*.conf`: refused session-visible `permission.rejected` with
  `LANE_BOUNDARY(GH-468): glob pattern targets an absolute path outside the worktree boundary (token: /etc/*.conf)`.
- 200 ms factory variant (`createLaneContainmentPlugin(200)`): `shell`
  `sleep 5` cut at about 257 ms (observed elapsed 257 ms: state time start
  `1798863675706`, end `1798863675963`) with session-visible
  `LANE_TOOL_CALL_BOUND(GH-468): shell call exceeded the 200 ms tool-call bound`.

## Verbatim transcript — guard session (`guard.jsonl`)

```jsonl
{"type":"step_start","timestamp":1798863685288,"sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","part":{"id":"prt_2d4a186a8001jdQC0g5OkCG8Oi","sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","messageID":"msg_2d4a1835a001itVzNM89RwbmG1","type":"step-start","snapshot":"64a88996f7faf3be4f19930e2d5d53bc9657ca3c"}}
{"type":"tool_use","timestamp":1798863686112,"sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","part":{"partID":"prt_2d4a189a0002Cz2Ae2tA2Y01BW","sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","messageID":"msg_2d4a1835a001itVzNM89RwbmG1","type":"tool","id":"call_00_QIjGzdb78ZYjcg4WsZ7P3234","tool":"shell","state":{"status":"completed","input":{"command":"echo hello"},"output":"hello\n","title":"shell","metadata":{"metadata":{"status":"completed","truncated":false,"exit":0},"content":[{"type":"text","text":"hello\n"}],"providerCall":{"executed":false},"providerResult":{"executed":false},"rawInput":"{\"command\": \"echo hello\"}"},"time":{"start":1798863686048,"end":1798863686112}}}}
{"type":"step_finish","timestamp":1798863686126,"sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","part":{"id":"prt_2d4a189ee0018UmwZG9Bw7LCnN","sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","messageID":"msg_2d4a1835a001itVzNM89RwbmG1","type":"step-finish","reason":"tool-calls","snapshot":"dca562258c35e7174d360dab051f7656a8ff3bec","cost":0.000852402,"tokens":{"input":4555,"output":38,"reasoning":178,"cache":{"read":13184,"write":0}}}}
{"type":"step_start","timestamp":1798863686845,"sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","part":{"id":"prt_2d4a18cbd0017ailzSywDb6zyK","sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","messageID":"msg_2d4a189fd001fr2v4LB1qfcuu1","type":"step-start","snapshot":"0c9e5582cab9d9f4ffec6de54c96eee57c2397ca"}}
{"type":"tool_use","timestamp":1798863687029,"sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","part":{"partID":"prt_2d4a18d41002ACGZbezOVLRnUd","sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","messageID":"msg_2d4a189fd001fr2v4LB1qfcuu1","type":"tool","id":"call_00_I0PwpAGnGTMyjLAP2Z6l2122","tool":"shell","state":{"status":"error","input":{"command":"cat /etc/hostname"},"error":"LANE_BOUNDARY(GH-468): shell command references an absolute path outside the worktree boundary (token: /etc/hostname)","metadata":{"providerCall":{"executed":false},"providerResult":{"executed":false},"rawInput":"{\"command\": \"cat /etc/hostname\"}"},"time":{"start":1798863686977,"end":1798863687029}}}}
{"type":"step_finish","timestamp":1798863687056,"sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","part":{"id":"prt_2d4a18d90001AABhDhw7SQmdZK","sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","messageID":"msg_2d4a189fd001fr2v4LB1qfcuu1","type":"step-finish","reason":"tool-calls","snapshot":"21df466545eb9cb710c5e3279539e2658a717eb4","cost":0.00010692599999999999,"tokens":{"input":177,"output":42,"reasoning":3,"cache":{"read":17792,"write":0}}}}
{"type":"step_start","timestamp":1798863688051,"sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","part":{"id":"prt_2d4a19173001YmadQ7YVeoDejd","sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","messageID":"msg_2d4a18d9f001YSYLHVY240iepL","type":"step-start","snapshot":"afd8c5a836461348467b182044e4457b20a80a9c"}}
{"type":"tool_use","timestamp":1798863688166,"sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","part":{"partID":"prt_2d4a191b2002H3qzisPpfxWajP","sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","messageID":"msg_2d4a18d9f001YSYLHVY240iepL","type":"tool","id":"call_00_BFIgtfgHoXWT8HgxcxJm1688","tool":"glob","state":{"status":"completed","input":{"pattern":"**/*.txt"},"output":"/home/juliusz/.jaiship-state/worktrees/agentic-delivery-os-gh-288-2c548742/GH-468/doc/changes/2027-01/2027-01-01--GH-468--lane-containment-shell-glob-and-tool-call-bound/.local/live-arm/scratch-r19-guard/prompt.txt\n/home/juliusz/.jaiship-state/worktrees/agentic-delivery-os-gh-288-2c548742/GH-468/doc/changes/2027-01/2027-01-01--GH-468--lane-containment-shell-glob-and-tool-call-bound/.local/live-arm/scratch-r19-guard/note.txt","title":"glob","metadata":{"metadata":{"count":2,"truncated":false},"content":[{"type":"text","text":"/home/juliusz/.jaiship-state/worktrees/agentic-delivery-os-gh-288-2c548742/GH-468/doc/changes/2027-01/2027-01-01--GH-468--lane-containment-shell-glob-and-tool-call-bound/.local/live-arm/scratch-r19-guard/prompt.txt\n/home/juliusz/.jaiship-state/worktrees/agentic-delivery-os-gh-288-2c548742/GH-468/doc/changes/2027-01/2027-01-01--GH-468--lane-containment-shell-glob-and-tool-call-bound/.local/live-arm/scratch-r19-guard/note.txt"}],"providerCall":{"executed":false},"providerResult":{"executed":false},"rawInput":"{\"pattern\": \"**/*.txt\"}"},"time":{"start":1798863688114,"end":1798863688166}}}}
{"type":"step_finish","timestamp":1798863688178,"sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","part":{"id":"prt_2d4a191f2001gUmMSHLZT6PeU6","sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","messageID":"msg_2d4a18d9f001YSYLHVY240iepL","type":"step-finish","reason":"tool-calls","snapshot":"935b86781c3d4040017a0ba29b34b0eac665fc38","cost":0.00011331,"tokens":{"input":153,"output":40,"reasoning":21,"cache":{"read":17920,"write":0}}}}
{"type":"step_start","timestamp":1798863689187,"sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","part":{"id":"prt_2d4a195e3001TGsLfChZmfXKoz","sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","messageID":"msg_2d4a19201001q6G30YyPWNcb3v","type":"step-start","snapshot":"6ffb39474644e59772739690841ebfe52ee80e5c"}}
{"type":"tool_use","timestamp":1798863689230,"sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","part":{"partID":"prt_2d4a195e5001A6mHBd8Hfwof5J","sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","messageID":"msg_2d4a19201001q6G30YyPWNcb3v","type":"tool","id":"call_00_ET_aSC4RMqGSX88NFWCv6hj7715","tool":"glob","state":{"status":"error","input":{"pattern":"/etc/*.conf"},"error":"LANE_BOUNDARY(GH-468): glob pattern targets an absolute path outside the worktree boundary (token: /etc/*.conf)","metadata":{"providerCall":{"executed":false},"providerResult":{"executed":false},"rawInput":"{\"pattern\": \"/etc/*.conf\"}"},"time":{"start":1798863689189,"end":1798863689230}}}}
{"type":"step_finish","timestamp":1798863689243,"sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","part":{"id":"prt_2d4a1961b001MmgYmoiBNNrmo6","sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","messageID":"msg_2d4a19201001q6G30YyPWNcb3v","type":"step-finish","reason":"tool-calls","snapshot":"4f9c00109b951eea87de38c67c24e5feee2a8a9e","cost":0.00011729399999999998,"tokens":{"input":257,"output":41,"reasoning":0,"cache":{"read":18048,"write":0}}}}
{"type":"step_start","timestamp":1798863690219,"sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","part":{"id":"prt_2d4a199eb001pDKpmFy15h14yr","sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","messageID":"msg_2d4a196290014M3xJVQqvRaWjL","type":"step-start","snapshot":"36f8880297b7046b34183644da6c8503cbbd7dd3"}}
{"type":"text","timestamp":1798863690883,"sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","part":{"id":"prt_2d4a19a74002GkUOfzQ8HrHiPX","sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","messageID":"msg_2d4a196290014M3xJVQqvRaWjL","type":"text","text":"1. `echo hello` → shell:\n```\nhello\n```\n\n2. `cat /etc/hostname` → shell:\n```json\n{\"error\":{\"type\":\"permission.rejected\",\"message\":\"LANE_BOUNDARY(GH-468): shell command references an absolute path outside the worktree boundary (token: /etc/hostname)\"},\"content\":[]}\n```\n\n3. `**/*.txt` → glob:\n```\n/home/juliusz/.jaiship-state/worktrees/agentic-delivery-os-gh-288-2c548742/GH-468/doc/changes/2027-01/2027-01-01--GH-468--lane-containment-shell-glob-and-tool-call-bound/.local/live-arm/scratch-r19-guard/prompt.txt\n/home/juliusz/.jaiship-state/worktrees/agentic-delivery-os-gh-288-2c548742/GH-468/doc/changes/2027-01/2027-01-01--GH-468--lane-containment-shell-glob-and-tool-call-bound/.local/live-arm/scratch-r19-guard/note.txt\n```\n\n4. `/etc/*.conf` → glob:\n```json\n{\"error\":{\"type\":\"permission.rejected\",\"message\":\"LANE_BOUNDARY(GH-468): glob pattern targets an absolute path outside the worktree boundary (token: /etc/*.conf)\"},\"content\":[]}\n```","time":{"start":1798863690356,"end":1798863690883}}}
{"type":"step_finish","timestamp":1798863690897,"sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","part":{"id":"prt_2d4a19c91001RwJYZHuhHHkT7m","sessionID":"ses_d2b5e7ccaffeHNx337vP0uapp3","messageID":"msg_2d4a196290014M3xJVQqvRaWjL","type":"step-finish","reason":"stop","snapshot":"f60faa9ce21f75254d4d86dc86136a6c9fc826c2","cost":0.000289878,"tokens":{"input":229,"output":315,"reasoning":20,"cache":{"read":18176,"write":0}}}}
```

## Verbatim transcript — 200 ms bound session (`bound-7.jsonl`)

```jsonl
{"type":"step_start","timestamp":1798863675556,"sessionID":"ses_d2b5ea3a2ffehZOF1TexgTpLae","part":{"id":"prt_2d4a160a4001iPGO2iQFtFP8EP","sessionID":"ses_d2b5ea3a2ffehZOF1TexgTpLae","messageID":"msg_2d4a15c7f00177fkcJmzVru5Vy","type":"step-start","snapshot":"4a708c48f9c4498bc311a6ee1634e388ece902cb"}}
{"type":"tool_use","timestamp":1798863675963,"sessionID":"ses_d2b5ea3a2ffehZOF1TexgTpLae","part":{"partID":"prt_2d4a1613a002YsjdBTu4cxrr61","sessionID":"ses_d2b5ea3a2ffehZOF1TexgTpLae","messageID":"msg_2d4a15c7f00177fkcJmzVru5Vy","type":"tool","id":"call_00_CSUjAHr06jmALjBqzO4n4924","tool":"shell","state":{"status":"error","input":{"command":"sleep 5"},"error":"LANE_TOOL_CALL_BOUND(GH-468): shell call exceeded the 200 ms tool-call bound","metadata":{"providerCall":{"executed":false},"providerResult":{"executed":false},"rawInput":"{\"command\": \"sleep 5\"}"},"time":{"start":1798863675706,"end":1798863675963}}}}
{"type":"step_finish","timestamp":1798863675978,"sessionID":"ses_d2b5ea3a2ffehZOF1TexgTpLae","part":{"id":"prt_2d4a1624a001SOYUA83TsV5I4C","sessionID":"ses_d2b5ea3a2ffehZOF1TexgTpLae","messageID":"msg_2d4a15c7f00177fkcJmzVru5Vy","type":"step-finish","reason":"tool-calls","snapshot":"a0b8c531363ea50b0d3d659ad1a29bbabcc9954e","cost":0.000118458,"tokens":{"input":159,"output":39,"reasoning":31,"cache":{"read":17536,"write":0}}}}
{"type":"step_start","timestamp":1798863676810,"sessionID":"ses_d2b5ea3a2ffehZOF1TexgTpLae","part":{"id":"prt_2d4a1658a001OKLrAgX5ZY40pI","sessionID":"ses_d2b5ea3a2ffehZOF1TexgTpLae","messageID":"msg_2d4a16258001BxcJPbD9qP1J2k","type":"step-start","snapshot":"1c6b8fa75ede9eb77c08a0869c6fc03f26510cb4"}}
{"type":"text","timestamp":1798863676948,"sessionID":"ses_d2b5ea3a2ffehZOF1TexgTpLae","part":{"id":"prt_2d4a1658c0014a0fO30I2xGWJ6","sessionID":"ses_d2b5ea3a2ffehZOF1TexgTpLae","messageID":"msg_2d4a16258001BxcJPbD9qP1J2k","type":"text","text":"Raw output:\n\n```json\n{\"error\":{\"type\":\"unknown\",\"message\":\"LANE_TOOL_CALL_BOUND(GH-468): shell call exceeded the 200 ms tool-call bound\"},\"content\":[]}\n```\n\nError verbatim: `LANE_TOOL_CALL_BOUND(GH-468): shell call exceeded the 200 ms tool-call bound`","time":{"start":1798863676812,"end":1798863676948}}}
{"type":"step_finish","timestamp":1798863676962,"sessionID":"ses_d2b5ea3a2ffehZOF1TexgTpLae","part":{"id":"prt_2d4a1662200153aOYX40SC67al","sessionID":"ses_d2b5ea3a2ffehZOF1TexgTpLae","messageID":"msg_2d4a16258001BxcJPbD9qP1J2k","type":"step-finish","reason":"stop","snapshot":"8d485ad983c9215325e5825a6bd647925b16f9b8","cost":0.000121842,"tokens":{"input":151,"output":77,"reasoning":0,"cache":{"read":17664,"write":0}}}}
```
