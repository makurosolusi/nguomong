# UI direction

Owner order (2026-12-06): UI, UX, detailing and flow at industry standard. The interface should be
attractive, interactive, intuitive and imaginative. This file is the brief for every UI task (P1-09, P2-07, P2-08).

## Concept: "the voice is visible"

The product turns text into a voice, so the UI should make the voice visible.

- **Live waveform / spectrum ribbon.** While audio streams, a smooth canvas waveform draws itself chunk by chunk from left to right.
  - A playhead glides across the waveform, and already-played audio is tinted.
  - Clicking the waveform seeks.
  - Idle state: a calm "breathing" line, not an empty box.
- **Word highlight (karaoke).** The sentence currently playing is highlighted in the text, mapped from chunk boundaries. Users see which part is speaking.
- **Voice cards, not a dropdown.** Each of the 10 voices (F1–F5, M1–M5) gets a card:
  - a generated gradient "voice orb" and a friendly name (e.g. F1 "Aurora");
  - hover → a 2-second preview plays (cached), and the orb pulses with the audio level.
- **Latency made tangible.** A small "timeline" under each run shows queue wait → first audio (TTFA) → done, with numbers and an RTF badge. It turns speed into something felt.
- **History rail.** The last 20 generations are kept in IndexedDB (text snippet, voice, settings, audio blob). Users can replay, download, compare two takes side by side, or "use these settings" again.

## Layout (playground)

- **Desktop:** two panes.
  - Left: the composer. A large text area with a char counter (4096) and quick sample prompts (id/en). Below it, the voice cards.
  - Right: the player and output. Waveform, transport, metrics timeline, format/download, and a code tab (curl / Python / JS) that stays in sync with the current settings and has a copy button.
- **Mobile:** single column, with a sticky bottom bar holding the big Generate button and play/pause.
- **Advanced settings** (lang, speed, steps, seed, normalize, format, stream) sit in a collapsible "Fine-tune" panel. Each setting has a tooltip that explains its effect in one line, e.g. "Steps: higher = smoother, slower".

## Interaction details

- `Ctrl/⌘ + Enter` generates; `Space` plays or pauses when focus is not in the text area; `Esc` stops.
- The Generate button turns into "Stop" while streaming, which cancels server work. It is never a double-submit.
- **Errors** are friendly and actionable: queue full → "Server busy, retrying in Ns" with auto-retry; model not ready → asset download progress with ETA.
- **First-run empty state:** a one-line welcome, three sample prompts and an animated orb. No blank screen.
- **Asset download screen** (model not ready): a progress bar per file group, speed, ETA and retry. It reads as an "engine warming up" moment, not an error.

## Visual system

- shadcn/ui + Tailwind v4 tokens.
  - Neutral base with one vivid accent gradient: violet → cyan. It is also used in the waveform and voice orbs.
  - Dark mode is the default, with light and system available and no flash.
- Typography: Inter / system UI for text, a monospace for code and metrics. Generous spacing, 12–16 px radius, subtle glass surfaces on the player only.
- **Motion:** 150–250 ms ease-out. The waveform runs at 60 fps on canvas. Everything respects `prefers-reduced-motion`, which turns animation into static states.
- **Accessibility:**
  - WCAG AA contrast and visible focus rings.
  - Every control is keyboard reachable.
  - The waveform has an ARIA slider role for seeking.
  - Live regions announce "Generating…", "Playing", and errors.
- **i18n:** every string goes through react-i18next, with `en` as the default and `id` alongside. Numbers and durations are formatted by locale.

## Quality bar

- Lighthouse ≥ 90 for accessibility and best practices on the playground.
- Isolated-profile browser QA (global Rule 1) at 390 px and 1440 px. Screenshots go into the task report.
