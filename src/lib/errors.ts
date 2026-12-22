import type { EngineError, ErrorCode } from "@/lib/engine-types"
import { PROVIDERS, type ProviderType } from "@/lib/providers"
import { fill, type Strings } from "@/lib/translations"

const KEYS: Record<Exclude<ErrorCode, "cancelled">, keyof Strings> = {
  emptyResponse: "errEmptyResponse",
  invalidUrl: "errInvalidUrl",
  missingKey: "errMissingKey",
  missingModel: "errMissingModel",
  modelNotFound: "errModelNotFound",
  rateLimited: "errRateLimited",
  rejected: "errRejected",
  serverError: "errServerError",
  timeout: "errTimeout",
  unauthorized: "errUnauthorized",
  unreachable: "errUnreachable",
}

export function describeError(error: EngineError, provider: ProviderType, t: Strings): string {
  if (error.code === "cancelled") return ""
  return fill(t[KEYS[error.code] ?? "errServerError"], { name: PROVIDERS[provider].name })
}

/** Problems the user fixes in Settings rather than by trying again. */
export const needsSettings = (code: ErrorCode) =>
  ["invalidUrl", "missingKey", "missingModel", "modelNotFound", "unauthorized"].includes(code)
