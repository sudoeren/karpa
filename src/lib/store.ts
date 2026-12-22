import { useSyncExternalStore } from "react"

export interface Store<T> {
  get: () => T
  set: (patch: Partial<T>) => void
  subscribe: (listener: () => void) => () => void
}

/** A tiny observable object. Lives outside React, so state survives navigation. */
export function createStore<T extends object>(initial: T, onChange?: (state: T) => void): Store<T> {
  let state = initial
  const listeners = new Set<() => void>()
  return {
    get: () => state,
    set(patch) {
      state = { ...state, ...patch }
      onChange?.(state)
      listeners.forEach((listener) => listener())
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

export function useStore<T extends object>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get)
}

const never = () => () => {}

/** False while rendering the static page, true once running in the browser. */
export function useHydrated(): boolean {
  return useSyncExternalStore(never, () => true, () => false)
}
