"use client"

import { useCallback, useEffect, useState, useSyncExternalStore } from "react"
import { languageCode } from "@/lib/languages"

const synth = () => (typeof window !== "undefined" && "speechSynthesis" in window ? speechSynthesis : null)

function subscribe(listener: () => void) {
  synth()?.addEventListener?.("voiceschanged", listener)
  return () => synth()?.removeEventListener?.("voiceschanged", listener)
}

const voiceCount = () => synth()?.getVoices().length ?? 0

/** Read text aloud with the system's voices. */
export function useTTS() {
  const [speaking, setSpeaking] = useState<string | null>(null)
  useSyncExternalStore(subscribe, voiceCount, () => 0)

  const voiceFor = (language: string) => {
    const code = languageCode(language)
    return code ? synth()?.getVoices().find((voice) => voice.lang.toLowerCase().startsWith(code)) : undefined
  }

  const stop = useCallback(() => {
    synth()?.cancel()
    setSpeaking(null)
  }, [])

  useEffect(() => stop, [stop])

  const toggle = (text: string, language: string) => {
    if (speaking === text) return stop()
    const voice = voiceFor(language)
    if (!voice) return
    synth()!.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.voice = voice
    utterance.lang = voice.lang
    // Cancelling the previous utterance also ends it; only the latest counts.
    const done = () => setSpeaking((current) => (current === text ? null : current))
    utterance.onend = done
    utterance.onerror = done
    setSpeaking(text)
    synth()!.speak(utterance)
  }

  return {
    toggle,
    isSpeaking: (text: string) => speaking === text,
    /** A foreign voice would only produce gibberish, so there is no fallback. */
    canSpeak: (language: string) => voiceFor(language) !== undefined,
  }
}
