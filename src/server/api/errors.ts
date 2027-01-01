export type ApiCode =
  | "invalid_argument"
  | "failed_precondition"
  | "not_found"
  | "already_exists"
  | "aborted"
  | "permission_denied"
  | "unavailable";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: ApiCode,
  ) {
    super(message);
  }
}

export function invalidArgument(message: string): never {
  throw new ApiError(400, message);
}

export function failedPrecondition(message: string): never {
  throw new ApiError(400, message, "failed_precondition");
}
