<p align="center"><img src="assets/icon-256.png" width="120" alt="Robo"></p>

<h1 align="center">LumaDock</h1>
<p align="center"><b>A Dynamic Island for Windows with native AI monitoring and desktop companion.</b><br>
Robo monitors Claude Code, ChatGPT, Claude, and Codex, requests one-click permissions, and alerts you when tasks finish.</p>

<p align="center">
  <b>🧪 Public Beta</b> · Windows 10 & 11 · macOS (Apple Silicon & Intel) · Free & Open Source<br>
  <a href="README.tr.md">🇹🇷 Türkçe Dokümantasyon</a>
</p>

<p align="center">
  <img src="docs/screenshots/island-home.png" width="840" alt="LumaDock Dynamic Island Dashboard">
</p>

---

## Interface Preview

<table>
  <tr>
    <td width="50%" align="center">
      <b>Compact Floating Pill & Split Status</b><br><br>
      <img src="docs/screenshots/island-pill.png" alt="Compact Pill and Split Badge">
    </td>
    <td width="50%" align="center">
      <b>All Apps Directory</b><br><br>
      <img src="docs/screenshots/island-apps.png" alt="Apps Directory">
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <b>GitHub Hub, Streaks & Local Git</b><br><br>
      <img src="docs/screenshots/island-github.png" alt="GitHub Hub">
    </td>
    <td width="50%" align="center">
      <b>Encrypted 2FA Vault & QR Scanner</b><br><br>
      <img src="docs/screenshots/island-vault.png" alt="2FA Vault">
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <b>Window Studio, Snip & Project Profiles</b><br><br>
      <img src="docs/screenshots/island-studio.png" alt="Window Studio">
    </td>
    <td width="50%" align="center">
      <b>DevTools (API, Webhook, Cron & Regex Kit)</b><br><br>
      <img src="docs/screenshots/island-devtools.png" alt="DevTools">
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <b>Settings & Live Cyber-Bot Wardrobe</b><br><br>
      <img src="docs/screenshots/settings-wardrobe.png" alt="Settings Wardrobe">
    </td>
    <td width="50%" align="center">
      <b>AI Assistant Connections</b><br><br>
      <img src="docs/screenshots/settings-connections.png" alt="Settings Connections">
    </td>
  </tr>
</table>

---

## Overview

LumaDock brings a responsive, fluid **Dynamic Island** experience to Windows 10 and 11. Powered by native Windows UI Automation and local hooks, LumaDock lets you supervise your local AI coding agents and LLM sessions without stealing focus or requiring complex API configurations.

### Key Highlights

| Feature | Description |
| --- | --- |
| **Live AI Monitoring** | Tracks Claude Code and Codex execution in real time: active file reads, edits, and terminal commands. Island glows with custom status colors (busy, done, error). |
| **Zero-Config Web AI Tracking** | Uses native Windows UI Automation to observe ChatGPT and Claude web/desktop tabs. Traffic-light indicator shows generation state and questions. |
| **One-Click Approvals** | Directly approve or deny sensitive CLI tool actions (e.g. `npm install`, shell executions) straight from the island. |
| **Robo Buddy & Fix-It** | Drag Robo over any window or error message. Robo captures screen context, analyzes issues with your connected AI, and types verified fixes with permission. |
| **Rate Limit Ring** | Visual ring display for Anthropic Claude 5-hour quota and session usage. |
| **Integrated Productivity Apps** | Spotify player + LRC lyrics & device switcher, Pomodoro + multi-timers & ambient noise, smart clipboard (JWT/JSON/TS/Tailwind/QR/OCR), quick notes & To-Do. |
| **GitHub Hub & CI Analyzer** | Live contribution heatmap & streaks (PAT, `gh` CLI, or public profile fallback), review-requested PRs, stargazers, Actions CI logs -> AI relay, and Uptime monitor. |
| **2FA Vault & Dev Toolkit** | Offline encrypted TOTP (with screen QR scan & AES-256-GCM `.lumavault` backup), secrets vault, HTTP tester, webhook catcher, Cron/Regex kit, Ports/Docker/SSH Tunnels & File Locks. |
| **Window Studio, Snip & Audio** | Annotatable Screen Snip (Box, Arrow, Step `1,2,3`, Blur redact, Framed, Pin, OCR/AI), Eyedropper & Ruler, Screen/Mic Recorder, Per-App Audio Mixer & Context Autopilot. |
| **Dedicated Settings App** | Standalone settings suite with live mascot preview, light/dark themes, custom HEX Buddy colors, custom sound packs, and fail-closed auto-updater. |

---

## Quick Start (Pre-built)

### Windows
1. Download **`LumaDock-Setup-1.3.0-beta.1-x64.exe`** (installer) or **`LumaDock-1.3.0-beta.1-win-x64.zip`** (portable) from [Releases](../../releases/latest).
2. Run the installer or extract the archive and launch **`LumaDock.exe`**.
3. *(If SmartScreen appears, click **More info → Run anyway**).*

### macOS
1. Download **`LumaDock-1.3.0-beta.1-mac-arm64.dmg`** (Apple Silicon) or **`LumaDock-1.3.0-beta.1-mac-x64.dmg`** (Intel) from [Releases](../../releases/latest).
2. Drag **`LumaDock`** into **Applications**.
3. *(Since builds are unsigned, on first launch right-click **LumaDock → Open** or allow it in **System Settings → Privacy & Security**).*

### Shortcuts & Control

* **`Ctrl + Alt + T`**: Toggle Dynamic Island expand / collapse.
* **`Ctrl + Alt + Space`**: Quick Command Palette (Apps, SSH hosts, Projects, Math, FX & Swatches).
* **`Ctrl + Alt + 1..8`**: Direct shortcuts (Home, Spotify, AI Monitor, Focus, Clipboard/QR/OCR, Notes, GitHub, Weather).
* **`Ctrl + Alt + S`**: Screen Snip overlay (Annotate, Blur redact, Pin on top, Framed copy, OCR or Ask AI).
* **`Ctrl + Alt + P`**: Pin / Unpin the currently focused window always on top.
* **`Ctrl + Alt + H`**: Toggle Privacy Share Shield.
* **System Tray**: Right-click Robo in the taskbar tray for autostart settings and quick access.
* **`CHECK-WINDOWS.cmd`**: Validates native Windows UI Automation accessibility status for active AI windows.

---

## Development & Building

### Prerequisites

* [Node.js](https://nodejs.org) (v18+ recommended)
* Windows 10 or 11 with PowerShell 5.1+

### Local Setup

```powershell
# Clone the repository
git clone https://github.com/WhoIsMrSentry/LumaDock.git
cd LumaDock

# Install dependencies
npm ci

# Run test suite (58 native and mock integration tests)
npm test

# Launch LumaDock in development mode
npm start
```

### Optional Codex Integration

For optional OpenAI Codex capabilities:
```powershell
npm install @openai/codex --include=optional
```

### Running Verification Tests

```powershell
npm test
```

To test the Windows UI Automation accessibility bridge directly:
```powershell
npm run check:windows
```

---

## Privacy First

LumaDock operates entirely on your local machine:
* No external telemetry or cloud tracking account required.
* Claude Code and terminal agent monitoring operates purely over local loopback IPC/HTTP hooks.
* Browser chat monitoring reads locally via Microsoft Windows UI Automation (`System.Windows.Automation`) without passing browser credentials or session cookies.

---

## License

MIT License. Developed and maintained by [SentryCoderDev](https://github.com/WhoIsMrSentry).
