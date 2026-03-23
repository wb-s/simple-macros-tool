# Frontend Design Decisions

Reference document for UI/UX decisions made during development.

---

## Layout

### Desktop (> 768px)
Three-panel horizontal layout:
1. **Left panel** (240px fixed) — workspace and file navigation
2. **Editor** (flex: 1) — active note entries
3. **Chat panel** (300px fixed) — AI assistant (coming soon)

Panels are separated by 1px dividers. All panels are `100vh` with internal scrolling.

### Mobile / Tablet (≤ 768px)
Single-panel view with bottom tab bar navigation. One panel is visible at a time.

Detection: `window.matchMedia('(max-width: 768px)')` in JS (responds to resize). Same breakpoint applies to tablets — tablet and phone get identical mobile layout.

---

## Mobile Navigation

### Bottom Tab Bar
Four tabs, fixed at the bottom of the screen (56px height):

| Tab | Icon | Panel |
|-----|------|-------|
| Files | ≡ | Workspace and file tree (LeftPanel) |
| Entries | ▤ | Note entries editor (Editor) |
| AI | ✦ | AI assistant (ChatPanel) |
| Settings | ⚙ | Sign out, account info (SettingsPanel) |

Active tab: dark (`#111827`). Inactive: grey (`#9ca3af`).

### Swipe Gestures
Swipe left/right on the content area to cycle through panels in tab order (Files → Entries → AI → Settings).

Rules:
- Minimum 80px horizontal movement to trigger
- Horizontal movement must exceed vertical movement (avoids conflict with scroll)
- Swipe is ignored when touch starts on an interactive element (`contenteditable`, `input`, `textarea`, `button`) — critical for text editing in the Entries panel

### Auto-navigation
Selecting a file from the Files panel automatically switches to the Entries panel.

---

## Settings Panel (Mobile)
Accessible via the Settings tab. Contains:
- User email (read-only)
- Sign out button

Share toggle and copy link remain in the Editor header since they are per-note contextual actions, not global settings.

Note: the Files panel (LeftPanel) also has a sign out button in its footer — this is intentional, not a duplicate to remove. Both are accessible paths.

---

## Entry Editor

### Entry Model
Each entry (`Line`) is a block of text that can contain internal newlines (`\n`). Entries are separated from each other — they are not the same as lines of text within an entry.

### Keyboard Shortcuts (Desktop)
- `Enter` — insert a newline within the current entry
- `Shift+Enter` — create a new blank entry above the current one
- `Backspace` at start of entry — merge with the previous entry
- `Arrow Up / Down` — navigate between entries when at the first/last visual line

### New Entry on Mobile (Keyboard Toolbar)
`Shift+Enter` is unavailable on mobile soft keyboards. When an entry is focused and the soft keyboard is open, a toolbar appears just above the keyboard with a `+ New entry` button.

Implementation: `visualViewport` API tracks keyboard height (`window.innerHeight - visualViewport.height`). Toolbar is `position: fixed` and repositions reactively. Shown only when `keyboardOffset > 50px` (keyboard is open). Works on iOS Safari and Android Chrome.

The toolbar button uses `onPointerDown: preventDefault` to prevent the focused entry from losing focus when the button is tapped.

---

## Paste Handling

Paste is intercepted on all entries (`onPaste` handler, `e.preventDefault()`). Plain text is read from the clipboard and normalized before insertion:
- `\r\n` → `\n`
- `\r` → `\n`

**Why:** Browsers paste HTML by default into `contentEditable` elements. When copying from apps like macOS Notes, the HTML contains `<p>` or `<div>` tags with CSS margins, creating visual blank lines between each pasted line. By intercepting paste and inserting plain text via React state, the DOM stays as a plain text node and `white-space: pre-wrap` renders newlines correctly.

Pasted text is inserted at the cursor position, replacing any selection. Cursor is restored after the paste via `pendingFocus`.

---

## Collapse / Expand
Each entry has a toggle button (▼ open, ▶ collapsed). When collapsed, the entry text is truncated to a single line with `text-overflow: ellipsis`. The full text is preserved in state and in the database — collapse state is persisted per entry.

---

## Validation
Two-tier:
1. **Local (500ms debounce)** — checks entry length only, zero network cost
2. **Server (3500ms debounce)** — full validation via `POST /validation/validate`, returns structured errors per entry

Invalid entries are shown with a red wavy underline. Errors are displayed as a tooltip on the entry.

---

## Sharing
Per-note toggle (public / private). When public, a `share_token` UUID is generated and a read-only public URL is available. When made private, the share token is rotated server-side so previously shared links become invalid immediately.

Share controls (toggle + copy link button) live in the Editor header, visible only when a note is open.

---

## Auth
Supabase email/password auth with email verification via Brevo SMTP.

Dev bypass: if `VITE_SUPABASE_URL` is not set (Supabase client is null) and `VITE_DEV_BYPASS_AUTH=true`, the frontend sets a fake user and skips auth entirely. The API backend matches with `DEV_DEFAULT_USER_ID` fallback when `ENV=dev` and no Bearer token is present.

---

## New User Provisioning
When a user registers for the first time, two default workspaces are created automatically:
- **Meals** — with one empty note named for the current month and year (e.g. "March 2026")
- **Workouts** — same

Implemented as a Postgres trigger on `auth.users` INSERT (migration `006_users.sql`). Runs server-side at account creation — no application logic involved.

Bulk-imported users are excluded by setting `raw_app_meta_data: {"skip_provisioning": true}` on the imported user record. The trigger checks for this flag and skips provisioning if present. Imported workspace/note data is never overwritten.
