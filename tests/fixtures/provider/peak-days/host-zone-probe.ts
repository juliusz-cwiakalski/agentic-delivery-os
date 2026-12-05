/**
 * GH-382 TC-WDAY-008 host-zone probe (a fixture, never a `*.test.ts`).
 *
 * Evaluates one fixed instant against one fixed declaration and fixed injected
 * zone facts, then prints canonical JSON of both verdicts and the evidence.
 * It reads no ambient environment, clock, or host zone database, so two child
 * processes under different `TZ`/`LANG`/`LC_ALL` must print identical bytes.
 */
import { peakWindowOpenAt } from "../../../../packages/core/src/domain/daemon-peak-pause";
import { evaluatePeakWindow } from "../../../../packages/core/src/provider/peak";

const INSTANT = Date.UTC(2026, 5, 1, 7, 0, 0); // Monday 07:00Z
const DECLARED_ZONE = { offsetSecondsAt: () => 32_400, nextTransitionAtOrAfter: () => undefined };
const WINDOW = {
  timezone: "Asia/Tokyo",
  startSecondsOfDay: 0,
  endSecondsOfDay: 86_399,
  bufferSeconds: 0,
  days: ["mon", "tue", "wed", "thu", "fri"] as const,
};
const RULES = {
  windows: [
    {
      timezone: "Asia/Tokyo",
      startSecondsOfDay: 0,
      endSecondsOfDay: 86_399,
      multiplier: 1,
      bufferBeforeSeconds: 0,
      bufferAfterSeconds: 0,
      days: ["mon", "tue", "wed", "thu", "fri"],
    },
  ],
  graceSecondsDefault: 120,
  graceSecondsMax: 0,
};

const provider = evaluatePeakWindow(WINDOW, INSTANT, DECLARED_ZONE);
const lane = peakWindowOpenAt(RULES, INSTANT, () => DECLARED_ZONE);
process.stdout.write(`${JSON.stringify({ provider, lane })}\n`);
