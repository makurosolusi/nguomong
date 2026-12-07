import { ACCOUNT_PENDING_CODE } from "../../shared/approval";

export type ErrorType = "invalid_request_error" | "rate_limit_error" | "server_error";

/** An error that maps to an OpenAI-shaped JSON response. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly type: ErrorType,
    readonly code: string,
    message: string,
    readonly param: string | null = null,
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }

  static invalid(message: string, param: string | null = null, code = "invalid_request_error"): ApiError {
    return new ApiError(400, "invalid_request_error", code, message, param);
  }
  static unauthorized(message: string): ApiError {
    return new ApiError(401, "invalid_request_error", "invalid_api_key", message);
  }
  static rateLimited(retryAfterSec: number): ApiError {
    return new ApiError(429, "rate_limit_error", "rate_limit_exceeded", "Rate limit exceeded. Slow down and retry.", null, { "Retry-After": String(retryAfterSec) });
  }
  static accountPending(): ApiError {
    return new ApiError(403, "invalid_request_error", ACCOUNT_PENDING_CODE, "Your account is waiting for approval by an administrator.");
  }
  static busy(retryAfterSec: number): ApiError {
    return new ApiError(429, "server_error", "server_busy", "The synthesis queue is full. Retry shortly.", null, { "Retry-After": String(retryAfterSec) });
  }
  static notReady(message: string): ApiError {
    return new ApiError(503, "server_error", "model_not_ready", message, null, { "Retry-After": "5" });
  }
}

export function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}

/** `{error:{message,type,param,code}}`, the shape OpenAI clients parse. */
export function errorResponse(err: ApiError): Response {
  return jsonResponse({ error: { message: err.message, type: err.type, param: err.param, code: err.code } }, err.status, err.headers);
}

export function internalError(): Response {
  return errorResponse(new ApiError(500, "server_error", "internal_error", "Internal server error."));
}
