import type { ErrorCode, Location } from "./types";

/** Why a document is not valid. `code` and `at` are part of the contract, the text is not. */
export class Problem extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly at: Location,
    message: string,
  ) {
    super(message);
    this.name = "Problem";
  }
}
