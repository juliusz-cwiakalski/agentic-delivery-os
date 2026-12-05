/**
 * GH-375 — a name declared by two admitted sources is carried once, from the
 * first in selection order (TC-MIG-043, RSK-10).
 */

export const DUPLICATE_NAME = "ADOS_ZAI_BUFFER_SECONDS";
export const FIRST_LITERAL = 1800;
export const LATER_LITERAL = 7200;

export const duplicateFiles = (): Readonly<Record<string, string>> => ({
  "a.sh": `${DUPLICATE_NAME}=${FIRST_LITERAL}\n`,
  "b.sh": `${DUPLICATE_NAME}=${LATER_LITERAL}\nADOS_ZAI_MAX_SLEEP_LOOPS=12\n`,
});

export const duplicateWithHook = (): Readonly<Record<string, string>> => ({
  ...duplicateFiles(),
});

export const duplicateHook = (): string => `${DUPLICATE_NAME}=${LATER_LITERAL}\n`;
