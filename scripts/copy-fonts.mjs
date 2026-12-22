// Fonts are served from the app itself, never from a CDN.
import { cpSync } from "node:fs"

for (const family of ["geist", "geist-mono", "space-grotesk"]) {
  cpSync(`node_modules/@fontsource-variable/${family}/files`, "public/fonts", { recursive: true })
}
