/**
 * The pure state-service supervisor unit renderer (GH-489 AC-09, AC-16;
 * DEC-02).
 *
 * The unit content is data only: `Type=simple`,
 * `ExecStart=<binary> state service start --foreground`, `Restart=on-failure`,
 * `KillMode=process`, no `PartOf`, and the explicit
 * `Environment=<PREFIX>_STATE_DIR=<host root>` binding. `KillMode=process` plus
 * no `PartOf` keeps a lane or daemon stop from signalling the service process,
 * so a service restart never interrupts a lane (lane independence, #417).
 *
 * App tier: string rendering only. It imports no state module and performs no
 * I/O, so the app tier stays independent of the state tier.
 */

export type StateServiceUnitInput = {
  readonly binary: string;
  /** The verified 0700 host root the unit process resolves from. */
  readonly stateDirectory: string;
  readonly environmentName: string;
  readonly unit: string;
  /** The unit's working directory; absent keeps the delivered shape. */
  readonly workingDirectory?: string;
};

/** Render the one Linux user unit for the resident state service. */
export const renderStateServiceUnit = (input: StateServiceUnitInput): string =>
  [
    "[Unit]",
    `Description=${input.unit}`,
    "After=default.target",
    "",
    "[Service]",
    "Type=simple",
    `ExecStart=${input.binary} state service start --foreground`,
    ...(input.workingDirectory === undefined
      ? []
      : [`WorkingDirectory=${input.workingDirectory}`]),
    `Environment=${input.environmentName}=${input.stateDirectory}`,
    "Restart=on-failure",
    "KillMode=process",
    "",
    "[Install]",
    "WantedBy=default.target",
    "",
  ].join("\n");

/** The stable, secret-free unit name for one host state root. */
export const stateServiceUnitName = (binaryName: string): string =>
  `${binaryName}-state.service`;
