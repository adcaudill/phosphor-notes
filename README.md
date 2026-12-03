# Phosphor Notes

**A minimal, secure, and focused knowledge studio for the modern thinker.**

Phosphor Notes is designed to bridge the gap between "outliner" tools (like Logseq) and "long-form" writing environments (like iA Writer). It is built on a simple philosophy: **Your thoughts belong to you.** There are no proprietary databases, no cloud lock-ins, and no subscriptions. Just a folder of plain text files, supercharged by a local graph engine.

Whether you are managing complex projects, journaling your daily life, or writing your next book, Phosphor adapts to your flow - offering a distraction-free writing experience when you need it, and a powerful task management engine when you don't.

> [!WARNING]
> This project is under active development and may be unstable. Expect breaking changes, incomplete features, and bugs. Use on non-critical data or keep backups of your notes.

## Features

![Phosphor Notes Screenshot](/docs/images/screenshot1.png)

### Personal Knowledge Management (PKM)

- **Local First:** All data is stored as plain Markdown (`.md`) files on your hard drive. You own your data forever.
- **Wiki-Links:** Connect thoughts instantly using `[[WikiLinks]]`. Supports nested namespaces (e.g., `[[Projects/Phosphor/Roadmap]]`).
- **The Graph:** An integrated graph engine maps your knowledge, automatically generating **Backlinks** so you can see every page that references your current note. A rich graph visualization shows connections between notes.
- **Omni-Search:** A lightning-fast Command Palette (`Cmd+K`) lets you fuzzy-search thousands of notes and jump to content instantly.

### The Writer's Studio

- **Focus Mode:** Toggle `Cmd+D` to fade away the UI, sidebar, and window chrome, leaving only your text.
- **Typewriter Scrolling:** Keeps your active line vertically centered on the screen so you never have to crane your neck to look at the bottom of the monitor.
- **Active Paragraph Dimming:** Automatically dims inactive paragraphs, helping you focus strictly on the sentence you are writing right now.
- **Predictive Text & Completion:** An intelligent text prediction engine suggests word completions and next-word predictions based on your personal writing style and vocabulary.
- **Live Stats:** Unobtrusive word count and reading time metrics.
- **Grammar & Style Checking:** Real-time feedback on passive voice, sentence simplification, inclusive language, readability, profanities, and more - all customizable in preferences.
- **Markdown Support:** Full support for GitHub-Flavored Markdown (GFM) including tables, task lists, code blocks with syntax highlighting, footnotes, block folding, admonitions / callouts, and more.
- **PDF & Image Embeds:** Drag-and-drop images and PDFs directly into your notes. View images inline and expand PDFs into a full viewer.

### Productivity Engine

- **Tasks & Todo Lists:** Manage tasks directly in your text using standard syntax (`- [ ]`, `- [/]`, `- [x]`).
- **Recurring & Scheduled:** Support for due dates and recurrence logic (e.g., `📅 2026-01-15 🔁 +1w`).
- **Task Dashboard:** A dynamic view to aggregate and manage open tasks across your entire vault.
- **Daily Journals:** Automatic creation of daily notes (`YYYY-MM-DD.md`) to capture fleeting thoughts and logs - in freeform or outliner mode.

### Security & Architecture

- **Zero-Knowledge Encryption:** Optional, robust vault encryption using **Argon2id** (Key Derivation) and **XChaCha20-Poly1305** (Authenticated Encryption). Your password is never stored; your data is unreadable without it.
- **Local AI Access (MCP):** Optional, off-by-default local [Model Context Protocol](https://modelcontextprotocol.io/) server so AI apps like Claude Desktop or Claude Code can read your vault, and - behind a second, separate opt-in - create notes and append to existing ones. Token-authenticated, loopback-only. See [the MCP docs](docs/docs/technical_notes/mcp-server.md) for details.
- **Rich Media:** Drag-and-drop images (`.png`, `.jpg`) directly into the editor. Assets are stored locally (and encrypted if the vault is locked).
- **Color Palettes:** Three built-in themes (Snow, Amber, Green) inspired by the colors of classic CRT monitors, with light/dark modes.
- **Logseq Importer:** Seamlessly migrate your Logseq data (Markdown files with embedded metadata) into Phosphor Notes. This importer preserves backlinks, tags, and task statuses, and includes images and other attachments.
- **File Shrink Backups:** Automatic, time-stamped backups of files when saving smaller versions, reducing the risk of data loss (saved if the new content is more than 10% smaller).
- **Performance:** Built on Electron and React with a custom **Node worker** architecture to handle indexing thousands of files without UI lag.
- **Cross-Platform:** Designed for macOS initially, with plans for Windows and Linux support.

### Inspiration & Acknowledgements

This application stands on the shoulders of giants. It draws inspiration from:

- [Logseq](https://logseq.com/) - for pioneering local-first PKM with plain text files.
- [Obsidian](https://obsidian.md/) - for popularizing the Markdown-based knowledge graph.
- [iA Writer](https://ia.net/writer) - for setting the gold standard in distraction-free writing.
- [Roam Research](https://roamresearch.com/) - for introducing bi-directional linking to the masses.
- [Drafts](https://getdrafts.com/) - for empowering quick capture and processing of text.

While Phosphor Notes is a unique project, it owes a debt of gratitude to these trailblazers for shaping the landscape of personal knowledge management and writing tools. Phosphor aims to combine the best elements of these applications into a cohesive, secure, and user-friendly experience.

This project would not be possible without the incredible open-source libraries and tools that power it, including:

- [Electron](https://www.electronjs.org/)
- [React](https://reactjs.org/)
- [Vite](https://vitejs.dev/)
- [CodeMirror](https://codemirror.net/)
- [sodium](https://github.com/jedisct1/libsodium)

## Download & Installation

Download the installer for your platform from the [Releases](https://github.com/adcaudill/phosphor-notes/releases) page:

- **macOS:** `phosphor-notes-<version>-arm64.dmg` (Apple Silicon) or `-x64.dmg` (Intel). Signed and notarized. Requires macOS 13 or later. Or install with [Homebrew](https://brew.sh): `brew install --cask adcaudill/tap/phosphor-notes`
- **Windows:** `phosphor-notes-<version>-setup-x64.exe` or `-setup-arm64.exe`. Not yet code-signed, so SmartScreen will warn about an unrecognized app (choose **More info → Run anyway**); see [#229](https://github.com/adcaudill/phosphor-notes/issues/229).
- **Linux:** `.deb` or `.AppImage`, for x64 or arm64.

### Updates

From version 0.2.0, Phosphor Notes checks GitHub Releases for new versions when it starts and every few hours, and asks before downloading anything; once downloaded, you choose when to restart. You can also check from **Check for Updates…** in the menu, or turn automatic checks off in **Preferences → Updates**. Update checks send no notes, personal data, or per-install identifiers. Version 0.1.0 predates the updater, so update from it by downloading 0.2.0 manually.

### Building installers yourself

You can also build from source (see **Development Setup** below) or package the app yourself:

```bash
npm run build:mac     # dist/*.dmg and *.zip (arm64 + x64); signs with a Developer ID cert if present
npm run build:mac:unsigned  # same, ad-hoc signed - for builds without an Apple certificate
npm run build:win     # dist/*-setup-*.exe (x64 + arm64)
npm run build:linux   # dist/*.AppImage and *.deb (x64 + arm64)
npm run build:unpack  # unpacked app in dist/ for quick testing
```

## Development Setup

Phosphor Notes is built for **macOS** (initially) using modern web technologies. Follow these steps to set up your local development environment. While the current focus is on macOS, contributions for Windows and Linux support are welcome & the application _should_ work cross-platform though testing is limited.

### Prerequisites

You will need **Node.js v22+**. We recommend managing this via Homebrew.

**1. Install Homebrew (if not installed):**

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

```

**2. Install Node.js:**

```bash
brew install node
# Verify version is 22 or higher
node -v

```

**3. Install Git:**

```bash
brew install git

```

### Getting Started

**1. Clone the repository:**

```bash
git clone https://github.com/adcaudill/phosphor-notes.git
cd phosphor-notes

```

**2. Install dependencies:**
We use `npm` for package management. This will install Electron, React, CodeMirror, and the encryption bindings.

```bash
npm install

```

**3. Run the development server:**
This command spins up the Vite renderer server and launches the Electron main process.

```bash
npm run dev

```

The app should launch immediately. You can now edit files in `src/renderer` (UI) or `src/main` (Backend) and see changes live.

## License

This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for details.
