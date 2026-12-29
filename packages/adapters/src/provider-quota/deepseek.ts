/**
 * DeepSeek balance watch mapping (GH-234 F-5, DM-9; GH-419 F-1, F-4, F-5, F-6).
 *
 * Reads the documented live shape: a boolean `is_available` evaluated before
 * any balance parsing, and a non-empty `balance_infos[]` whose entries carry a
 * currency code and a decimal-string `total_balance`. A declared currency
 * selects the one exact entry; no declaration sums every entry. An unavailable
 * account is the delivered exhaustion-class refusal, and an unknown shape fails
 * with bounded documented-field evidence. Pure: no runtime API and no secret
 * survives.
 */
import type { ProviderWatchNormalization } from "@delivery-os/core/contracts";
import { boundObservedFields, DEEPSEEK_DOCUMENTED_FIELDS } from "./evidence.js";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const failed = (
  errorCode: string,
  announcementCode: string,
  failureClass: string,
  httpStatus: number,
  observedFields?: readonly string[],
  balanceEvidence?: {
    readonly sourceSummary: string;
    readonly balance: number;
    readonly basis: string;
    readonly floor: number;
  },
): ProviderWatchNormalization => ({
  status: "failed",
  errorCode,
  announcementCode,
  failureClass,
  httpStatus,
  ...(observedFields === undefined ? {} : { observedFields }),
  ...(balanceEvidence ?? {}),
});

const httpFailure = (status: number): ProviderWatchNormalization | undefined => {
  if (status === 401 || status === 403) {
    return failed(
      "provider.auth.rejected",
      "provider.quota.auth_rejected",
      `http_${status}`,
      status,
    );
  }
  if (status < 200 || status >= 300) {
    return failed("provider.outage", "provider.quota.http_error", `http_${status}`, status);
  }
  return undefined;
};

type Decimal = {
  readonly units: bigint;
  readonly scale: number;
};

const DECIMAL_TEXT = /^\d+(?:\.\d+)?$/;

const parseDecimal = (text: string): Decimal | undefined => {
  if (!DECIMAL_TEXT.test(text)) return undefined;
  const [integerPart = "0", fractionPart = ""] = text.split(".");
  return { units: BigInt(`${integerPart}${fractionPart}`), scale: fractionPart.length };
};

const decimalFromNumber = (value: number): Decimal => {
  const text = Number.isInteger(value) ? value.toFixed(0) : String(value);
  const parsed = parseDecimal(text);
  if (parsed !== undefined) return parsed;
  const fixed = value.toFixed(12).replace(/0+$/u, "").replace(/\.$/u, "");
  return parseDecimal(fixed) ?? { units: 0n, scale: 0 };
};

const scaleTo = (value: Decimal, scale: number): bigint =>
  value.units * 10n ** BigInt(scale - value.scale);

const compareDecimal = (left: Decimal, right: Decimal): number => {
  const scale = Math.max(left.scale, right.scale);
  const a = scaleTo(left, scale);
  const b = scaleTo(right, scale);
  return a < b ? -1 : a > b ? 1 : 0;
};

const addDecimal = (left: Decimal, right: Decimal): Decimal => {
  const scale = Math.max(left.scale, right.scale);
  return { units: scaleTo(left, scale) + scaleTo(right, scale), scale };
};

/** Two-fractional-digit display, rounded half-up; never used for comparison. */
const formatDecimal = (value: Decimal): string => {
  const units =
    value.scale <= 2
      ? scaleTo(value, 2)
      : (value.units + 10n ** BigInt(value.scale - 2) / 2n) / 10n ** BigInt(value.scale - 2);
  const text = units.toString().padStart(3, "0");
  return `${text.slice(0, -2)}.${text.slice(-2)}`;
};

/** Exact decimal to a bounded JSON number (trailing fractional zeros removed). */
const decimalToNumber = (value: Decimal): number => {
  const digits = value.units.toString();
  if (value.scale === 0) return Number(digits);
  const padded = digits.padStart(value.scale + 1, "0");
  const plain = `${padded.slice(0, -value.scale)}.${padded.slice(-value.scale)}`;
  return Number(plain);
};

type BalanceEntry = {
  readonly currency: string;
  readonly totalBalance: Decimal;
};

export type DeepseekWatchInput = {
  readonly status: number;
  readonly bodyText: string;
  readonly floor: number;
  /** The declared balance basis; absent keeps the sum basis. */
  readonly currency?: string;
};

const malformed = (
  status: number,
  failureClass: string,
  observedFields: readonly string[],
): ProviderWatchNormalization =>
  failed("provider.outage", "provider.quota.malformed", failureClass, status, observedFields);

const parseEntry = (value: unknown): BalanceEntry | undefined => {
  if (!isRecord(value)) return undefined;
  const currency = value.currency;
  if (typeof currency !== "string" || currency.length === 0) return undefined;
  const totalBalance = value.total_balance;
  if (typeof totalBalance !== "string") return undefined;
  const parsed = parseDecimal(totalBalance);
  if (parsed === undefined) return undefined;
  return { currency, totalBalance: parsed };
};

/** Normalize the live balance response and compare it to the configured floor. */
export const normalizeDeepseekBalance = (input: DeepseekWatchInput): ProviderWatchNormalization => {
  const http = httpFailure(input.status);
  if (http !== undefined) return http;
  let parsed: unknown;
  try {
    parsed = JSON.parse(input.bodyText);
  } catch {
    return failed("provider.outage", "provider.quota.malformed", "malformed_json", input.status);
  }
  if (!isRecord(parsed)) {
    return failed("provider.outage", "provider.quota.malformed", "invalid_envelope", input.status);
  }
  const observedFields = boundObservedFields(parsed, DEEPSEEK_DOCUMENTED_FIELDS);
  const available = parsed.is_available;
  if (typeof available !== "boolean") {
    return malformed(input.status, "unknown_shape", observedFields);
  }
  // The flag decides before any balance is parsed, so an unavailable account
  // is an honest top-up refusal rather than a malformed body or an outage.
  if (!available) {
    return failed(
      "provider.quota.exceeded",
      "provider.quota.reset_missing",
      "account-unavailable:top-up",
      input.status,
    );
  }
  const balanceInfos = parsed.balance_infos;
  if (!Array.isArray(balanceInfos)) {
    return malformed(input.status, "unknown_shape", observedFields);
  }
  if (balanceInfos.length === 0) {
    return malformed(input.status, "balance_list_empty", observedFields);
  }
  const entries: BalanceEntry[] = [];
  for (const raw of balanceInfos) {
    const entry = parseEntry(raw);
    if (entry === undefined) return malformed(input.status, "balance_invalid", observedFields);
    entries.push(entry);
  }
  let resolved: Decimal;
  let basis: string;
  if (input.currency !== undefined) {
    const matching = entries.filter((entry) => entry.currency === input.currency);
    if (matching.length === 0) {
      const met = [...new Set(entries.map((entry) => entry.currency))].sort((left, right) =>
        left < right ? -1 : left > right ? 1 : 0,
      );
      return malformed(
        input.status,
        `currency-absent:${input.currency}:met:${met.length === 0 ? "none" : met.join(",")}`,
        observedFields,
      );
    }
    if (matching.length > 1) {
      return malformed(input.status, `duplicate-currency:${input.currency}`, observedFields);
    }
    const selected = matching[0];
    if (selected === undefined) return malformed(input.status, "balance_invalid", observedFields);
    resolved = selected.totalBalance;
    basis = input.currency;
  } else {
    resolved = entries
      .map((entry) => entry.totalBalance)
      .reduce((total, entry) => addDecimal(total, entry), { units: 0n, scale: 0 });
    basis = entries.length === 1 ? "sum of 1 currency" : `sum of ${entries.length} currencies`;
  }
  const amount = formatDecimal(resolved);
  const floor = formatDecimal(decimalFromNumber(input.floor));
  const balance = decimalToNumber(resolved);
  const sourceSummary =
    input.currency === undefined
      ? `balance ${amount} (${basis}) vs floor ${floor}`
      : `balance ${amount} ${basis} vs floor ${floor}`;
  if (compareDecimal(resolved, decimalFromNumber(input.floor)) >= 0) {
    return {
      status: "clear",
      snapshot: {
        mapping: "deepseek-balance",
        limits: [],
        sourceSummary,
        balance,
        basis,
        floor: input.floor,
      },
    };
  }
  // Below floor: the engine's exhaustion class. The recovery condition is
  // operator top-up; no reset instant is invented.
  return failed(
    "provider.quota.exceeded",
    "provider.quota.reset_missing",
    "below-floor:top-up",
    input.status,
    undefined,
    { sourceSummary, balance, basis, floor: input.floor },
  );
};
