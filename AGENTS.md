# AGENTS.md

Notes for coding agents working in `karpa`.

## What this project is
A desktop AI translator (Tauri 2) for Linux, Windows and macOS. The invariant:
**text goes only to the engine the user configured**, and with a local engine it
never leaves their machine. No analytics, remote fonts, CDNs or phone-home.

## Layout
- `src-tauri/core/` is `karpa-core`, the translation engine: providers, SSE
  streaming, chunking, structured documents, prompts, output cleanup. No UI and
  no Tauri dependency. **Translation behavior belongs here.**
- `src-tauri/src/` is the thin desktop shell: `commands.rs` (IPC), `secrets.rs`
  (system keychain), `quick.rs` (global shortcut and `--clipboard`).
- `src/lib/engine.ts` is the only bridge to Rust. In a plain browser (the Docker
  image) it falls back to `browser-engine.ts`, a deliberately smaller engine.
- `src/lib/{prefs,translator,history,engine-status}.ts` are small stores outside
  React (`store.ts`), so state survives navigation.
- `src/lib/translations.ts` holds every UI string. A key must exist in all five
  languages; types and a test enforce it.
- `src/components/ui/` are shadcn primitives; add new ones with the shadcn CLI.
- Next.js 16 is exported as static files (`output: "export"`): no API routes and
  no server code.

## Commands
- `npm run desktop:dev` / `npm run desktop:build`: the app / the installers.
- `npm run lint`, `npm run typecheck`, `npm test`: frontend checks.
- `npm run test:rust`: all Rust tests. In `src-tauri`, also run
  `cargo fmt --all` and `cargo clippy --workspace --all-targets`.
- Compiling the shell needs an `out/` folder; run `npm run build` once.

CI runs all of this, with Rust on Linux, Windows and macOS.

## Rules that are easy to break
- **Keys never reach the web view.** `has_key` answers yes or no; the shell adds
  the key to a request itself. Keep `EngineConfig`'s `Debug` redacted.
- **`EngineConfig::base` is the address check.** Cloud providers are pinned to
  their official host, LM Studio and Ollama to local addresses. Redirects are off.
- **The CSP allows no outbound connections.** All traffic goes through Rust.
- `clean` and `strip_*` in `text.rs` compare with the source before removing
  anything. A rule that looks at the output alone will delete real text.
- `Document` pieces must concatenate back to the original file. Add a format to
  the round-trip test when you add one.
- `ErrorCode` in Rust and `engine-types.ts` must match, as must the strings in
  `errors.ts`.
- `dragDropEnabled: false` in `tauri.conf.json` is what makes file drops reach
  the page.
- `native-tls` is used so Windows and macOS builds need no C toolchain.
- npm `@tauri-apps/*` plugins must share the minor version of their crates.
- Tailwind v4 has no JS config; tokens are in `src/app/globals.css`.
- The version lives in `package.json`, `src-tauri/tauri.conf.json` and both
  `Cargo.toml` files.

## Commits
Conventional Commits; Release Drafter reads them. Types: `feat`, `fix`, `docs`,
`style`, `refactor`, `test`, `chore`, `ci`, `perf`, `build`.
