export type ProviderType =
  | "lmstudio"
  | "ollama"
  | "openai"
  | "anthropic"
  | "gemini"
  | "openrouter"
  | "custom"

export interface ProviderInfo {
  id: ProviderType
  name: string
  defaultUrl: string
  /** Cloud providers receive the text and need a key. */
  cloud: boolean
  defaultModel: string
  /** Where to get the app or a key. */
  help?: string
}

export const PROVIDERS: Record<ProviderType, ProviderInfo> = {
  lmstudio: {
    id: "lmstudio",
    name: "LM Studio",
    defaultUrl: "http://localhost:1234",
    cloud: false,
    defaultModel: "",
    help: "https://lmstudio.ai",
  },
  ollama: {
    id: "ollama",
    name: "Ollama",
    defaultUrl: "http://localhost:11434",
    cloud: false,
    defaultModel: "",
    help: "https://ollama.com",
  },
  custom: {
    id: "custom",
    name: "OpenAI-compatible",
    defaultUrl: "",
    cloud: false,
    defaultModel: "",
  },
  openai: {
    id: "openai",
    name: "OpenAI",
    defaultUrl: "https://api.openai.com",
    cloud: true,
    defaultModel: "gpt-4o-mini",
    help: "https://platform.openai.com/api-keys",
  },
  anthropic: {
    id: "anthropic",
    name: "Anthropic",
    defaultUrl: "https://api.anthropic.com",
    cloud: true,
    defaultModel: "claude-sonnet-5-6",
    help: "https://console.anthropic.com/settings/keys",
  },
  gemini: {
    id: "gemini",
    name: "Google Gemini",
    defaultUrl: "https://generativelanguage.googleapis.com",
    cloud: true,
    defaultModel: "gemini-flash-latest",
    help: "https://aistudio.google.com/apikey",
  },
  openrouter: {
    id: "openrouter",
    name: "OpenRouter",
    defaultUrl: "https://openrouter.ai/api",
    cloud: true,
    defaultModel: "",
    help: "https://openrouter.ai/keys",
  },
}

/** Whether text sent to this engine stays on the user's machine or network. */
export function staysLocal(provider: ProviderType, baseUrl: string): boolean {
  if (PROVIDERS[provider].cloud) return false
  if (provider !== "custom") return true
  try {
    const url = new URL(baseUrl.includes("://") ? baseUrl : `http://${baseUrl}`)
    const host = url.hostname.toLowerCase()
    if (!host.includes(".") || /\.(local|localhost)$/.test(host)) return true
    const ip = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(host)?.slice(1).map(Number)
    if (!ip) return false
    const [a, b] = ip
    return (
      a === 127 ||
      a === 10 ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b < 32) ||
      (a === 100 && b >= 64 && b < 128)
    )
  } catch {
    return false
  }
}
