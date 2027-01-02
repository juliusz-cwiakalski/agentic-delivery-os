/**
 * TC-BOARD-033 and TC-BOARD-034 — parked work carries reason and until with the
 * classified owner-hold absence, excludes provider-quota, and carries the
 * host-wide owner hold once (AC-F6-1, AC-F6-2, DM-6, DM-7, DEC-18).
 */
import { describe, expect, test } from "bun:test";
import { boardData, boardParked, createBoardHarness } from "../fixtures/board/harness";
import {
  activeOwnerHold,
  BOARD_REPOSITORY,
  ownerHoldPark,
  peakPark,
} from "../fixtures/board/sections";
import {
  BOARD_BALANCE_BELOW_FLOOR_NO_RESUME,
  type BoardParkedFact,
} from "../../packages/core/src/contracts/index";

const quotaPark = (overrides: Partial<BoardParkedFact> = {}): BoardParkedFact => ({
  ref: "GH-3012",
  reason: "quota-exhausted",
  until: "2026-11-06T21:00:00Z",
  preservation: "preserved",
  providerProfile: "delivery",
  owner: null,
  ...overrides,
});

const balancePark = (overrides: Partial<BoardParkedFact> = {}): BoardParkedFact => ({
  ref: "GH-3013",
  reason: "balance-below-floor",
  until: null,
  untilReason: BOARD_BALANCE_BELOW_FLOOR_NO_RESUME,
  preservation: "preserved",
  providerProfile: "delivery",
  owner: null,
  ...overrides,
});

describe("TC-BOARD-033/034 parked work and owner hold", () => {
  test("both lane-park causes render with their honest absences", async () => {
    const board = createBoardHarness({
      repositories: [
        {
          key: BOARD_REPOSITORY,
          gates: [],
          lanes: [],
          asks: [],
          parks: [peakPark(), ownerHoldPark()],
        },
      ],
    });
    try {
      const run = await board.run([], { json: true });
      const parked = boardParked(run);
      expect(parked).toHaveLength(2);
      const peak = parked.find((row) => row.reason === "peak-window");
      expect(peak?.until).toBe("2026-11-06T18:00:00Z");
      expect(Object.hasOwn(peak ?? {}, "untilReason")).toBe(false);
      expect(peak?.preservation).toBe("preserved");
      expect(peak?.providerProfile).toBe("primary");
      const hold = parked.find((row) => row.reason === "owner-hold");
      expect(hold?.until).toBeNull();
      expect(hold?.untilReason).toBe("owner-hold-no-expiry");
    } finally {
      board.cleanup();
    }
  });

  test("quota-exhausted carries its reset until and balance-below-floor the no-resume token (GH-421 TC-12)", async () => {
    const board = createBoardHarness({
      repositories: [
        {
          key: BOARD_REPOSITORY,
          gates: [],
          lanes: [],
          asks: [],
          parks: [peakPark(), ownerHoldPark(), quotaPark(), balancePark()],
        },
      ],
    });
    try {
      const run = await board.run([], { json: true });
      const parked = boardParked(run);
      expect(parked).toHaveLength(4);
      const quota = parked.find((row) => row.reason === "quota-exhausted");
      expect(quota?.until).toBe("2026-11-06T21:00:00Z");
      expect(Object.hasOwn(quota ?? {}, "untilReason")).toBe(false);
      const balance = parked.find((row) => row.reason === "balance-below-floor");
      expect(balance?.until).toBeNull();
      expect(balance?.untilReason).toBe("balance-below-floor-no-resume");
      // Peak-window and owner-hold rows stay unchanged.
      expect(parked.find((row) => row.reason === "peak-window")?.until).toBe(
        "2026-11-06T18:00:00Z",
      );
      expect(parked.find((row) => row.reason === "owner-hold")?.untilReason).toBe(
        "owner-hold-no-expiry",
      );
      const human = await board.run([], { json: false });
      expect(human.stdout).toContain("reason=quota-exhausted");
      expect(human.stdout).toContain("PARKED +1 more parked omitted");
    } finally {
      board.cleanup();
    }
    const humanBoard = createBoardHarness({
      repositories: [
        {
          key: BOARD_REPOSITORY,
          gates: [],
          lanes: [],
          asks: [],
          parks: [quotaPark(), balancePark()],
        },
      ],
    });
    try {
      const human = await humanBoard.run([], { json: false });
      expect(human.stdout).toContain("reason=quota-exhausted");
      expect(human.stdout).toContain("reason=balance-below-floor");
      expect(human.stdout).toContain("until=balance-below-floor-no-resume");
    } finally {
      humanBoard.cleanup();
    }
  });

  test("a provider-quota park is not a parked row", async () => {
    const board = createBoardHarness({
      repositories: [
        {
          key: BOARD_REPOSITORY,
          gates: [],
          lanes: [],
          asks: [],
          parks: [peakPark({ reason: "provider-quota" as never, until: null })],
        },
      ],
    });
    try {
      const run = await board.run([], { json: true });
      expect(boardParked(run)).toEqual([]);
      expect(boardData(run)?.omittedBySection).toEqual({
        repositories: 0,
        lanes: 0,
        held: 0,
        gates: 0,
        asks: 0,
        actions: 0,
        parked: 0,
      });
    } finally {
      board.cleanup();
    }
  });

  test("an active owner hold is carried once with its source and reason", async () => {
    const board = createBoardHarness({
      repositories: [{ key: BOARD_REPOSITORY, gates: [], lanes: [], asks: [], parks: [] }],
      ownerHold: activeOwnerHold,
    });
    try {
      const run = await board.run([], { json: true });
      expect(boardData(run)?.ownerHold).toEqual(activeOwnerHold);
      expect(boardParked(run)).toEqual([]);
    } finally {
      board.cleanup();
    }
  });
});

describe("GH-557 the board parked section renders maintenance beside the delivered causes", () => {
  const maintenancePark = (overrides: Partial<BoardParkedFact> = {}): BoardParkedFact => ({
    ref: "GH-5591",
    reason: "maintenance",
    until: "2027-01-05T04:00:00Z",
    preservation: "preserved",
    providerProfile: "delivery",
    owner: null,
    ...overrides,
  });

  test("a maintenance row renders its until beside the delivered rows, none removed", async () => {
    const board = createBoardHarness({
      repositories: [
        {
          key: BOARD_REPOSITORY,
          gates: [],
          lanes: [],
          asks: [],
          parks: [peakPark(), ownerHoldPark(), maintenancePark()],
        },
      ],
    });
    try {
      const run = await board.run([], { json: true });
      const parked = boardParked(run);
      expect(parked).toHaveLength(3);
      const maintenance = parked.find((row) => row.reason === "maintenance");
      expect(maintenance?.ref).toBe("GH-5591");
      expect(maintenance?.until).toBe("2027-01-05T04:00:00Z");
      expect(Object.hasOwn(maintenance ?? {}, "untilReason")).toBe(false);
      expect(maintenance?.preservation).toBe("preserved");
      // The delivered rows stay byte-identical.
      expect(parked.find((row) => row.reason === "peak-window")?.until).toBe(
        "2026-11-06T18:00:00Z",
      );
      expect(parked.find((row) => row.reason === "owner-hold")?.untilReason).toBe(
        "owner-hold-no-expiry",
      );
      const human = await board.run([], { json: false });
      expect(human.stdout).toContain("reason=maintenance");
      expect(human.stdout).toContain("reason=peak-window");
      expect(human.stdout).toContain("reason=owner-hold");
    } finally {
      board.cleanup();
    }
  });

  test("a maintenance park without a declared end renders the null until", async () => {
    const board = createBoardHarness({
      repositories: [
        {
          key: BOARD_REPOSITORY,
          gates: [],
          lanes: [],
          asks: [],
          parks: [maintenancePark({ until: null })],
        },
      ],
    });
    try {
      const run = await board.run([], { json: true });
      const parked = boardParked(run);
      expect(parked).toHaveLength(1);
      expect(parked[0]?.reason).toBe("maintenance");
      expect(parked[0]?.until).toBeNull();
    } finally {
      board.cleanup();
    }
  });
});
