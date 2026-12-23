/**
 * Line-oriented control connections over ordered byte streams (GH-238 F-5).
 *
 * One NDJSON frame per line. Runtime I/O lives only in this adapter subpath.
 */
import { createInterface } from "node:readline";
import type { Readable, Writable } from "node:stream";
import type { ControlConnection } from "@delivery-os/core/contracts";

export type LineStreamPair = {
  readonly readable: Readable;
  readonly writable: Writable;
};

export const createLineConnection = (
  id: string,
  pair: LineStreamPair,
  onCloseCallback?: () => void,
): ControlConnection => {
  const handlers: Array<(line: string) => void> = [];
  const closeHandlers: Array<() => void> = [];
  let closed = false;
  const reader = createInterface({ input: pair.readable, crlfDelay: Number.POSITIVE_INFINITY });
  reader.on("line", (line) => {
    for (const handler of handlers) handler(line);
  });
  const finish = (): void => {
    if (closed) return;
    closed = true;
    try {
      reader.close();
    } catch {
      // The interface can already be closed when its input stream errors.
    }
    for (const handler of closeHandlers) handler();
    onCloseCallback?.();
  };
  reader.on("error", finish);
  reader.on("close", finish);
  pair.readable.on("end", finish);
  pair.readable.on("error", finish);
  pair.readable.on("close", finish);
  pair.writable.on("error", finish);
  return {
    id,
    write: (line) => {
      if (closed) return;
      try {
        pair.writable.write(line, (error?: Error | null) => {
          if (error !== undefined && error !== null) finish();
        });
      } catch {
        finish();
      }
    },
    onLine: (handler) => {
      handlers.push(handler);
    },
    onClose: (handler) => {
      closeHandlers.push(handler);
      if (closed) handler();
    },
    close: () => {
      finish();
    },
  };
};

/** A deterministic connection-id factory; process-independent. */
export const createConnectionIdFactory = (prefix: string): (() => string) => {
  let counter = 0;
  return () => {
    counter += 1;
    return `${prefix}-${counter}`;
  };
};
