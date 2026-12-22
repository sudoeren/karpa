import { listModels } from "@/lib/engine"
import { EngineError, type EngineConfig } from "@/lib/engine-types"
import { prefs } from "@/lib/prefs"
import { PROVIDERS } from "@/lib/providers"
import { createStore, useStore } from "@/lib/store"

interface EngineStatus {
  state: "checking" | "online" | "offline"
  models: string[]
  error: EngineError | null
}

export const engineStatus = createStore<EngineStatus>({ state: "checking", models: [], error: null })
export const useEngineStatus = () => useStore(engineStatus)

export function currentConfig(): EngineConfig {
  const { provider, baseUrl, model, temperature } = prefs.get()
  return { provider, baseUrl, model, temperature }
}

let latest = 0

/** Ask the configured engine for its models and pick one if none is chosen. */
export async function checkEngine(quiet = false): Promise<void> {
  const check = ++latest
  if (!quiet) engineStatus.set({ state: "checking", models: [], error: null })
  const config = currentConfig()
  try {
    const models = await listModels(config)
    if (check !== latest) return
    engineStatus.set({ state: "online", models, error: null })
    const { model } = prefs.get()
    // Local servers know exactly what they have; cloud lists may be partial.
    const missing = !model || (!PROVIDERS[config.provider].cloud && !models.includes(model))
    if (missing && models.length > 0) prefs.set({ model: models[0] })
  } catch (error) {
    if (check === latest) {
      engineStatus.set({ state: "offline", models: [], error: EngineError.from(error) })
    }
  }
}

/** Local engines come and go, so look again now and then. Cloud ones are asked once. */
export function watchEngine(): () => void {
  void checkEngine()
  const recheck = () => {
    if (!document.hidden && !PROVIDERS[prefs.get().provider].cloud) void checkEngine(true)
  }
  const timer = setInterval(recheck, 20_000)
  window.addEventListener("focus", recheck)
  return () => {
    clearInterval(timer)
    window.removeEventListener("focus", recheck)
  }
}
