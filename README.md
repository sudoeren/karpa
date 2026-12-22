<p align="center">
  <img src="public/logo.png" alt="Karpa" width="80" height="80" />
</p>

<h1 align="center">Karpa</h1>

<p align="center">
  <strong>Privacy-first AI translation that runs entirely on your machine</strong>
</p>

<p align="center">
  <a href="https://github.com/sudoeren/karpa/releases"><img src="https://img.shields.io/github/v/release/sudoeren/karpa?label=version&color=blue" alt="Version"></a>
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey" alt="Platform">
  <a href="https://github.com/sudoeren/karpa/blob/main/LICENSE"><img src="https://img.shields.io/github/license/sudoeren/karpa" alt="License"></a>
</p>

<p align="center">
  <a href="https://karpa.erencakar.com">Website</a> •
  <a href="https://karpa.erencakar.com/docs">Docs</a> •
  <a href="#download">Download</a> •
  <a href="#features">Features</a> •
  <a href="#quick-start">Quick Start</a> •
  <a href="#usage">Usage</a> •
  <a href="#build-from-source">Build from Source</a>
</p>

Karpa is a desktop translator for Linux, Windows and macOS. It translates with an
AI model you choose. Run one with LM Studio or Ollama and your text never leaves
your computer, or connect a cloud provider with your own key. The engine is
written in Rust.

<p align="center">
  <img src="screenshot.png" alt="Karpa translating a Turkish sentence into English" />
</p>

---

## Documentation

Guides, provider setup and troubleshooting: **https://karpa.erencakar.com/docs**

---

## Features

| Feature | Description |
|---|---|
| **Local first** | With a local model, text stays on your device. The badge next to the Translate button always says where it goes. No account, no telemetry. |
| **Live output** | The translation appears as the model writes it. Stop it at any time. |
| **Files that keep their structure** | In subtitles (`.srt`, `.vtt`), `.json` and `.csv`, only the text is sent to the model, so timestamps, keys and columns can't break. Markdown, HTML, code and plain text work too. |
| **Glossary** | Names and terms are always translated your way. |
| **Tone and rewording** | Standard, formal, casual, technical or concise. Not quite right? Ask for a different wording. |
| **Quick translate** | Copy text anywhere, press a shortcut, and Karpa opens with the translation. |
| **27 languages** | Offline language detection, and an interface in English, Turkish, German, French and Spanish. |
| **History and favorites** | Searchable, and stored only on your device. |
| **Safe keys** | API keys are kept in your system's keychain. |

---

## Quick Start

### Prerequisites

Pick one of the supported providers:
- **[LM Studio](https://lmstudio.ai/)**: Download, load a model, and start the local server
- **[Ollama](https://ollama.com/)**: Download and pull a model
- **OpenAI / Anthropic / Google Gemini / OpenRouter**: Create an account and get an API key

<a id="download"></a>
### Desktop App

Get Karpa for your platform from **[GitHub Releases](https://github.com/sudoeren/karpa/releases)**. Open the latest release and download the file for your OS:

| Platform | File | How to install |
|----------|------|----------------|
| **Windows** | `.exe` (NSIS) or `.msi` | Download and run the installer. Follow the setup wizard. |
| **macOS** | `.dmg` (Intel and Apple Silicon) | Open the `.dmg`, drag Karpa to Applications, then launch it. |
| **Linux** | `.deb`, `.AppImage`, `.rpm` | `.deb`/`.rpm`: install with your package manager (`sudo dpkg -i karpa_*.deb` or `sudo rpm -i karpa_*.rpm`). `AppImage`: `chmod +x Karpa_*.AppImage && ./Karpa_*.AppImage` |

Tip: You can also find all past versions and checksums on the Releases page. No account or signup required.

## Usage

On first launch Karpa looks for LM Studio and Ollama on your computer and connects
to what it finds. Type or paste text, or drop a file on the window, then press
`Ctrl+Enter`.

| Shortcut | Action |
|---|---|
| `Ctrl+Enter` | Translate |
| `Esc` | Stop |
| `Ctrl+Shift+C` | Copy the translation |
| `Ctrl+Shift+S` | Swap languages |
| `Ctrl+Shift+L` | Switch light and dark |
| `Ctrl+1` to `Ctrl+4` | Translate, History, Favorites, Settings |
| `Ctrl+/` | Show all shortcuts |

On macOS, use `⌘` instead of `Ctrl`.

### Quick translate

Turn it on in Settings, then copy text in any app and press `Ctrl+Alt+K`. Wayland
does not let apps claim global keys, so there you bind this command to a key in
your desktop's keyboard settings instead:

```bash
karpa --clipboard
```

---

## Build from Source

```bash
git clone https://github.com/sudoeren/karpa.git
cd karpa
npm install
```

**Desktop app:**
```bash
npm run desktop:build      # Windows → .exe/.msi | macOS → .dmg | Linux → .deb/.AppImage
npm run desktop:dev        # Dev mode with hot reload
```

You need Node.js 20 or newer, Rust, and [Tauri's system
packages](https://v2.tauri.app/start/prerequisites/).

**Tests:**
```bash
npm test               # frontend
npm run test:rust      # translation engine
```

**Docker:** a browser version for self-hosting. It uses a smaller engine that
treats every file as plain text, and the model server must allow cross-origin
requests.
```bash
docker compose up -d
# or
docker run -p 7250:7250 ghcr.io/sudoeren/karpa:latest
```

---

## Project Structure

```
karpa/
├── src-tauri/
│   ├── core/          # karpa-core: the translation engine, free of any UI
│   │   ├── src/       #   providers, streaming, documents, prompts, cleanup
│   │   └── tests/     #   end-to-end tests against a scripted server
│   └── src/           # Desktop shell: commands, keychain, quick translate
└── src/
    ├── app/           # Pages (Next.js, exported as static files)
    ├── components/    # Interface
    └── lib/           # State, settings, engine bridge, UI strings
```

---

## Uninstall

### Desktop App

- **Windows**: Settings → Apps, or re-run the installer
- **macOS**: Drag from Applications to Trash
- **Linux**: `sudo dpkg -r karpa` or remove the AppImage file

### Docker

Run the script inside the karpa folder:
```bash
./uninstall.sh          # macOS / Linux
uninstall.bat           # Windows
```

To remove your history, settings and API keys, use **Settings → Your data → Erase everything** before uninstalling.

---

## License

MIT License. See [LICENSE](LICENSE) for details.
