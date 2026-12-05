/**
 * GH-375 — the four-static selection fixture and the two-file control
 * (TC-MIG-023). Names are distinct so the mapped set identifies the files read.
 */

export const SELECTION_FILES: Readonly<Record<string, string>> = {
  "a.sh": "ADOS_ZAI_PEAK_START_UTC=21600\n",
  "b.sh": "ADOS_ZAI_PEAK_END_UTC=36000\n",
  "c.sh": "ADOS_ZAI_BUFFER_SECONDS=7200\n",
  "d.sh": "ADOS_ZAI_MAX_SLEEP_LOOPS=12\n",
};

export const SELECTION_CONTROL: Readonly<Record<string, string>> = {
  "b.sh": SELECTION_FILES["b.sh"] as string,
  "d.sh": SELECTION_FILES["d.sh"] as string,
};
