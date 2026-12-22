import type { Term } from "@/lib/prefs"
import type { ProviderType } from "@/lib/providers"

export type Tone = "standard" | "formal" | "casual" | "technical" | "concise"
export const TONES: Tone[] = ["standard", "formal", "casual", "technical", "concise"]

export interface EngineConfig {
  provider: ProviderType
  baseUrl: string
  model: string
  temperature: number
  /** Only while testing a key that has not been saved yet. */
  apiKey?: string
}

export interface TranslateRequest {
  text: string
  targetLanguage: string
  sourceLanguage?: string
  tone: Tone
  glossary: Term[]
  fileName?: string
  avoid?: string
}

export type EngineEvent =
  | { type: "thinking" }
  | { type: "delta"; text: string }
  | { type: "replace"; text: string }
  | { type: "progress"; done: number; total: number }

export interface TranslateResult {
  text: string
  detectedLanguage: string | null
  truncated: boolean
  untranslated: number
}

export interface DiscoveredEngine {
  provider: ProviderType
  baseUrl: string
  models: string[]
}

/** Mirrors `ErrorCode` in src-tauri/core/src/error.rs. */
export type ErrorCode =
  | "cancelled"
  | "emptyResponse"
  | "invalidUrl"
  | "missingKey"
  | "missingModel"
  | "modelNotFound"
  | "rateLimited"
  | "rejected"
  | "serverError"
  | "timeout"
  | "unauthorized"
  | "unreachable"

export class EngineError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly detail = ""
  ) {
    super(detail || code)
  }

  static from(error: unknown): EngineError {
    if (error instanceof EngineError) return error
    if (error && typeof error === "object" && "code" in error && typeof error.code === "string") {
      const detail = "detail" in error ? String(error.detail) : ""
      return new EngineError(error.code as ErrorCode, detail)
    }
    return new EngineError("serverError", String(error))
  }
}
