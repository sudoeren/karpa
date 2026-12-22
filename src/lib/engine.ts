import { Channel, invoke, isTauri } from "@tauri-apps/api/core"
import { listen } from "@tauri-apps/api/event"
import * as browser from "@/lib/browser-engine"
import {
  EngineError,
  type DiscoveredEngine,
  type EngineConfig,
  type EngineEvent,
  type TranslateRequest,
  type TranslateResult,
} from "@/lib/engine-types"
import type { ProviderType } from "@/lib/providers"

/** True in the desktop app, false when self-hosted in a browser. */
export const isDesktop = isTauri

let nextId = 0

/** The desktop app does the work in Rust; the browser build has its own small engine. */
export async function translate(
  config: EngineConfig,
  request: TranslateRequest,
  onEvent: (event: EngineEvent) => void,
  signal: AbortSignal
): Promise<TranslateResult> {
  if (!isDesktop()) return browser.translate(config, request, onEvent, signal)

  const id = String(++nextId)
  const channel = new Channel<EngineEvent>()
  channel.onmessage = (event) => {
    if (!signal.aborted) onEvent(event)
  }
  const cancel = () => void invoke("cancel", { id })
  signal.addEventListener("abort", cancel, { once: true })
  try {
    return await invoke<TranslateResult>("translate", { id, config, request, onEvent: channel })
  } catch (error) {
    throw EngineError.from(error)
  } finally {
    signal.removeEventListener("abort", cancel)
  }
}

export async function listModels(config: EngineConfig): Promise<string[]> {
  if (!isDesktop()) return browser.listModels(config)
  try {
    return await invoke<string[]>("list_models", { config })
  } catch (error) {
    throw EngineError.from(error)
  }
}

export async function discover(): Promise<DiscoveredEngine[]> {
  return isDesktop() ? invoke("discover") : browser.discover()
}

export async function detectLanguage(text: string): Promise<string | null> {
  return isDesktop() ? invoke("detect_language", { text }) : null
}

export async function hasKey(provider: ProviderType): Promise<boolean> {
  return isDesktop() ? invoke("has_key", { provider }) : browser.getKey(provider) !== undefined
}

/** Returns whether the key will still be there after a restart. */
export async function setKey(provider: ProviderType, key: string): Promise<boolean> {
  if (isDesktop()) return invoke("set_key", { provider, key })
  browser.setKey(provider, key)
  return false
}

export async function copyText(text: string): Promise<boolean> {
  if (isDesktop()) return invoke("copy_text", { text })
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

/** Returns false if the user cancelled. */
export async function saveFile(name: string, contents: string): Promise<boolean> {
  if (isDesktop()) return invoke("save_file", { name, contents })
  const url = URL.createObjectURL(new Blob([contents], { type: "text/plain;charset=utf-8" }))
  const link = document.createElement("a")
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
  return true
}

/** Text handed over by the global shortcut or `karpa --clipboard`. */
export function onQuickTranslate(handler: (text: string) => void): () => void {
  if (!isDesktop()) return () => {}
  const unlisten = listen<string>("quick-translate", (event) => handler(event.payload))
  void invoke<string | null>("take_quick_text").then((text) => text && handler(text))
  return () => void unlisten.then((stop) => stop())
}

export const shortcutSupported = (): Promise<boolean> =>
  isDesktop() ? invoke("shortcut_support") : Promise.resolve(false)

export const setShortcut = (keys: string | null): Promise<void> =>
  isDesktop() ? invoke("set_shortcut", { keys }) : Promise.resolve()
