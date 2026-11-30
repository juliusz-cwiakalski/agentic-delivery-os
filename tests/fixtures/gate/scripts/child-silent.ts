/**
 * A scripted green child that writes nothing, leaving an unreadable step-1
 * report for the selective run's widening path.
 */
import type { ChildRunner } from "../../../../scripts/gate/battery-durations";

export const childSilent: ChildRunner = () => ({ code: 0 });
