"use client"

import { useEffect, useState } from "react"
import { ArrowUpRight, Check, CircleNotch, Cloud, Desktop } from "@phosphor-icons/react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { hasKey, isDesktop, setKey } from "@/lib/engine"
import { checkEngine, engineStatus, useEngineStatus } from "@/lib/engine-status"
import { describeError } from "@/lib/errors"
import { openExternal } from "@/lib/open-external"
import { prefs, useLanguage, usePrefs } from "@/lib/prefs"
import { PROVIDERS, type ProviderType } from "@/lib/providers"
import { fill } from "@/lib/translations"
import { cn } from "@/lib/utils"

/** Pick a provider, connect to it and choose a model. Changes apply at once. */
export function EngineForm() {
  const { provider, baseUrl, model } = usePrefs()
  const { state, models, error } = useEngineStatus()
  const { t } = useLanguage()
  const info = PROVIDERS[provider]
  const [address, setAddress] = useState(baseUrl)
  const [key, setKeyText] = useState("")
  const [stored, setStored] = useState(false)
  const [session, setSession] = useState(false)

  useEffect(() => {
    let current = true
    void hasKey(provider).then((has) => current && setStored(has))
    return () => {
      current = false
    }
  }, [provider])

  const select = (next: ProviderType) => {
    if (next === provider) return
    setAddress(PROVIDERS[next].defaultUrl)
    setKeyText("")
    setStored(false)
    setSession(false)
    prefs.set({ provider: next, baseUrl: PROVIDERS[next].defaultUrl, model: PROVIDERS[next].defaultModel })
    // Nothing to ask yet for an endpoint without an address.
    if (next === "custom") engineStatus.set({ state: "offline", models: [], error: null })
    else void checkEngine()
  }

  const connect = async () => {
    if (key.trim()) {
      setSession(!(await setKey(provider, key)))
      setStored(true)
      setKeyText("")
    }
    prefs.set({ baseUrl: address.trim() })
    await checkEngine()
  }

  const forget = async () => {
    await setKey(provider, "")
    setStored(false)
    setSession(false)
    void checkEngine()
  }

  const group = (cloud: boolean) => (
    <fieldset>
      <legend className="text-muted-foreground mb-2 flex items-center gap-1.5 text-sm">
        {cloud ? <Cloud className="size-4" /> : <Desktop className="size-4" />}
        {cloud ? t.cloud : t.onThisDevice}
      </legend>
      <div className="flex flex-wrap gap-2">
        {Object.values(PROVIDERS)
          .filter((option) => option.cloud === cloud)
          .map((option) => (
            <label
              key={option.id}
              className={cn(
                "has-focus-visible:ring-ring relative cursor-pointer rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors has-focus-visible:ring-2",
                option.id === provider ? "border-primary bg-accent text-primary" : "border-input hover:border-primary"
              )}
            >
              <input type="radio" name="provider" className="absolute inset-0 cursor-pointer opacity-0" checked={option.id === provider} onChange={() => select(option.id)} />
              {option.name}
            </label>
          ))}
      </div>
    </fieldset>
  )

  return (
    <div className="space-y-6">
      {group(false)}
      {group(true)}

      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          void connect()
        }}
      >
        {!info.cloud && (
          <Field label={t.address} htmlFor="engine-address">
            <Input id="engine-address" value={address} onChange={(event) => setAddress(event.target.value)} placeholder={info.defaultUrl || "http://localhost:8080"} className="font-mono text-sm" spellCheck={false} />
          </Field>
        )}
        {(info.cloud || provider === "custom") && (
          <Field label={info.cloud ? t.apiKey : t.apiKeyOptional} htmlFor="engine-key">
            {stored ? (
              <div className="flex items-center gap-3">
                <p className="text-muted-foreground min-w-0 flex-1 text-sm">
                  {session || !isDesktop() ? t.keySession : t.keyStored}
                </p>
                <Button type="button" variant="outline" size="sm" onClick={forget}>
                  {t.remove}
                </Button>
              </div>
            ) : (
              <Input id="engine-key" type="password" autoComplete="off" value={key} onChange={(event) => setKeyText(event.target.value)} className="font-mono text-sm" />
            )}
          </Field>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant={state === "online" ? "outline" : "default"} disabled={state === "checking"}>
            {state === "online" ? t.lookAgain : t.connect}
          </Button>
          <p className="text-sm" aria-live="polite">
            {state === "checking" ? (
              <span className="text-muted-foreground flex items-center gap-1.5">
                <CircleNotch className="size-4 animate-spin" /> {t.checking}
              </span>
            ) : state === "online" ? (
              <span className="text-local flex items-center gap-1.5">
                <Check weight="bold" className="size-4" /> {t.connected}
              </span>
            ) : error ? (
              <span className="text-destructive">{describeError(error, provider, t)}</span>
            ) : null}
          </p>
          {info.help && state !== "online" && (
            <Button type="button" variant="link" className="ml-auto px-0" onClick={() => void openExternal(info.help!)}>
              {info.cloud ? t.getKey : fill(t.getApp, { name: info.name })} <ArrowUpRight />
            </Button>
          )}
        </div>
      </form>

      {state === "online" && models.length === 0 && !info.cloud && (
        <p className="text-muted-foreground text-sm">{fill(t.noModels, { name: info.name })}</p>
      )}
      {(state === "online" || info.cloud) && (
        <Field label={t.model} htmlFor="engine-model">
          <Input
            id="engine-model"
            list="engine-models"
            value={model}
            onChange={(event) => prefs.set({ model: event.target.value })}
            // Shows the whole list again instead of only what matches the current model.
            onFocus={(event) => event.target.select()}
            placeholder={t.modelPlaceholder}
            className="font-mono text-sm"
            spellCheck={false}
          />
          {models.length > 0 && models.length <= 12 && (
            <div className="mt-2">
              <ModelChips models={models} />
            </div>
          )}
          <datalist id="engine-models">
            {models.map((id) => (
              <option key={id} value={id} />
            ))}
          </datalist>
        </Field>
      )}
    </div>
  )
}

export function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  )
}

export function ModelChips({ models }: { models: string[] }) {
  const { model } = usePrefs()
  return (
    <div className="flex flex-wrap gap-1.5">
      {models.map((id) => (
        <button
          type="button"
          key={id}
          onClick={() => prefs.set({ model: id })}
          aria-pressed={id === model}
          className={cn(
            "rounded-md px-2.5 py-1 font-mono text-xs",
            id === model ? "bg-accent text-primary" : "bg-muted text-muted-foreground hover:text-foreground"
          )}
        >
          {id}
        </button>
      ))}
    </div>
  )
}
