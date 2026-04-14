# Frontend Design Decisions

Reference document for UI/UX decisions made during development.

---

## Layout

### Desktop (> 768px)
Three-panel horizontal layout:
1. **Left panel** (240px fixed) — workspace and file navigation
2. **Editor** (flex: 1) — active note entries
3. **Agent panel** (300px fixed) — agent assistant (coming soon)

Panels are separated by 1px dividers. All panels are `100vh` with internal scrolling.

### Mobile / Tablet (≤ 768px)
Single-panel view with bottom tab bar navigation. One panel is visible at a time.

Detection: `window.matchMedia('(max-width: 768px)')` in JS (responds to resize). Same breakpoint applies to tablets — tablet and phone get identical mobile layout.

---

## Mobile Navigation

### Bottom Tab Bar
Three tabs, fixed at the bottom of the screen. Height is `56px` + `env(safe-area-inset-bottom)` to account for the iPhone home indicator. Tab buttons are pinned to 56px so labels sit in the upper portion and the safe area below is just background.

| Tab | Icon | Panel |
|-----|------|-------|
| Files | ≡ | Workspace and file tree (LeftPanel) |
| Entries | ▤ | Note entries editor (Editor) |
| Agent | ✦ | Agent assistant (ChatPanel) |

Active tab: dark (`#111827`). Inactive: grey (`#9ca3af`).

Sign out and account settings (change password, delete account) are accessible from the footer of the Files panel — no separate Settings tab.

Swipe gestures were removed — tab bar only. Swipe conflicts with text editing in the Entries panel and adds unpredictable navigation for a three-tab layout.

### Auto-navigation
Selecting a file from the Files panel automatically switches to the Entries panel.

### iOS Safari viewport
`height: 100dvh` with `100vh` fallback. `100dvh` (dynamic viewport height, iOS 15.4+) excludes the browser chrome so the tab bar is never hidden behind Safari's toolbar. Panel widths that were fixed on desktop (`left-panel: 240px`, `chat-panel: 300px`) are overridden to `width: 100%` in `MobileShell.css`.

---

## Entry Editor

### Entry Model
Each entry (`Line`) is a block of text that can contain internal newlines (`\n`). Entries are separated from each other — they are not the same as lines of text within an entry.

### Click-to-focus (Desktop)
Clicking anywhere in the editor body's white space (i.e. `e.target === e.currentTarget`, not directly on an entry) focuses the last entry at the end of its text. Desktop only — skipped on `(max-width: 768px)`. Also skips if the user has text selected to avoid interrupting copy actions.

### Keyboard Shortcuts (Desktop)
- `Enter` — insert a newline within the current entry
- `Shift+Enter` — create a new blank entry above the current one
- `Backspace` at start of entry — merge with the previous entry
- `Arrow Up / Down` — navigate between entries when at the first/last visual line

### New Entry on Mobile (Double-tap Return)
`Shift+Enter` is unavailable on mobile soft keyboards. Instead, double-tapping Return (two taps within 350ms) creates a new entry above the current one. The first tap inserts a `\n` as normal; the second tap detects the double-tap via `lastEnterRef` (stores `{ time, index, insertedAt }`), removes the `\n` from the first tap, and calls `insertEntryAbove`.

A floating `+ New entry` toolbar above the keyboard was attempted but removed — `position: fixed` positioning via `visualViewport` is unreliable on iOS Safari (toolbar appears at wrong position on real devices despite working correctly in desktop Chrome's mobile emulator).

---

## Paste Handling

Paste is intercepted on all entries (`onPaste` handler, `e.preventDefault()`). Plain text is read from the clipboard and normalized before insertion:
- `\r\n` → `\n`
- `\r` → `\n`

**Why:** Browsers paste HTML by default into `contentEditable` elements. When copying from apps like macOS Notes, the HTML contains `<p>` or `<div>` tags with CSS margins, creating visual blank lines between each pasted line. By intercepting paste and inserting plain text via React state, the DOM stays as a plain text node and `white-space: pre-wrap` renders newlines correctly.

If text is selected when pasting, the selection is replaced. `getSelectionOffsets(el)` returns both `start` and `end` character offsets of the current selection; pasted content replaces `text.slice(start, end)`. Cursor is restored after paste via `pendingFocus`.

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

## Workspace Delete Confirmation

Deleting a workspace requires an inline confirmation to prevent accidental taps (especially on mobile where the × button is close to the + new file button). Tapping × replaces the action buttons with `Delete?  [Cancel]  [Delete]` inline in the workspace row. Mouse-leaving the row also dismisses the confirmation. No modal or overlay — state is local to `WorkspaceItem`.

---

## Sharing
Per-note toggle (public / private). When public, a `share_token` UUID is generated and a read-only public URL is available. When made private, the share token is rotated server-side so previously shared links become invalid immediately.

Share controls (toggle + copy link button) live in the Editor header, visible only when a note is open.

### Public page footer
Shared note pages show a `by ©undergroundstudios.io` footer link pointing to `VITE_FRONTEND_URL` (falls back to `/`).

---

## Loading States

Both auth-initialization and post-login workspace fetch render `null` (blank screen) rather than a "Loading…" text. The same applies to the public shared note page while the note is being fetched. Blank is preferred over visible text to avoid a flash of unstyled content on load.

---

## Auth

### Email / Password
Supabase email/password auth with email verification via Brevo SMTP.

Password requirements (enforced client-side on registration):
- Minimum 8 characters
- At least one uppercase letter
- At least one lowercase letter
- At least one number
- At least one special character

A live checklist appears below the password field as the user types, showing each rule as unmet (`·`) or met (`✓`). Submission is blocked until all rules pass. Login is unaffected — no rules applied to the login form.

### GitHub OAuth
Users can sign in / register with GitHub via `supabase.auth.signInWithOAuth({ provider: 'github' })`. Supabase handles the token exchange — GitHub redirects to the Supabase callback URL, Supabase processes the token and redirects to `VITE_FRONTEND_URL`, where `onAuthStateChange` in `AuthContext` picks up the session automatically. No extra callback handling needed in the frontend.

The "Continue with GitHub" button appears on both the login and register views, below the email/password form separated by an "or" divider.

### Password Reset (logged out)

"Reset your password" link appears on the login page below the "Don't have an account? Register" line. Clicking it switches to a reset mode that shows an email-only form. Submitting calls `supabase.auth.resetPasswordForEmail(email, { redirectTo: '<frontend>/reset-password' })`, which sends a reset email via Brevo. On success a confirmation screen is shown: "Check your email — we sent a reset link to {email}."

The `/reset-password` route is handled without a router — `App.jsx` checks `window.location.pathname` before any auth logic and renders `ResetPasswordPage` if matched. When the user lands on that page, Supabase detects the recovery token in the URL hash and fires `onAuthStateChange` with event `PASSWORD_RECOVERY`. `AuthContext` sets `recoveryMode: true` on that event. `ResetPasswordPage` shows a "Verifying…" state until `recoveryMode` is true, then presents a new-password form with the same strength rules as registration. On success, `supabase.auth.updateUser({ password })` is called, then the user is redirected to `/`.

### Change Password (logged in)

Available from the account menu in the left panel footer (see **User Account Menu** below). Uses `supabase.auth.updateUser({ password: newPassword })` directly — no email step required since the user is already authenticated. Does not require the current password (Supabase SDK limitation). Same password strength rules as registration are enforced client-side before the call is made.

### Dev bypass
If `VITE_SUPABASE_URL` is not set (Supabase client is null) and `VITE_DEV_BYPASS_AUTH=true`, the frontend sets a fake user and skips auth entirely. The API backend matches with `DEV_DEFAULT_USER_ID` fallback when `ENV=dev` and no Bearer token is present.

---

## User Account Menu

The left panel footer shows the user's email address and a "Sign out" button. Clicking the email opens a popup menu above the footer with three options:

- **Export data** — triggers `GET /export`, receives a JSON blob, and downloads it as `macros-export-YYYY-MM-DD.json` via a programmatically clicked `<a>` element. Button shows "Exporting…" during the request; inline error appears on failure. No navigation away from the app.
- **Change password** — inline form with password strength rules, Save/Cancel buttons. Calls `supabase.auth.updateUser({ password })` on submit. Shows "Password updated." on success.
- **Delete account** — inline confirmation: "Delete account and all data? [Cancel] [Delete]"

Clicking outside the menu closes it and resets all sub-states. The "Sign out" button remains in the footer and is not part of the menu.

## User Account Deletion

### In-app delete flow
"Delete account" is accessible from the account menu (see above). Confirming calls `DELETE /account` on the API, which uses the Supabase service role key to delete the user from `auth.users` server-side. The frontend then signs out immediately to clear the JWT from memory and localStorage (the token remains technically valid until expiry, so local sign-out is required).

### API endpoint security
- `user_id` is derived exclusively from the verified JWT (`get_current_user` dependency) — never from the request body, preventing IDOR
- The Supabase service role key never leaves the backend (server env var only)
- Rate limited to 5 requests/minute per user
- In dev mode (no service role key configured), the endpoint logs and returns 204 without calling Supabase

### Data cascade
All user data is removed automatically via cascading foreign keys (migration `007_user_cascade_delete.sql`):

```
auth.users DELETE → workspaces DELETE CASCADE → notes DELETE CASCADE → entry_raw DELETE CASCADE
```

Before this migration, `workspaces.user_id` and `notes.user_id` were plain UUID columns with no FK to `auth.users`. Deleting an auth user left all their data orphaned — publicly shared note URLs remained accessible indefinitely.

The migration also cleans up any orphaned rows from previously deleted accounts before adding the constraints.

---

## Agent Panel (Chat Assistant)

### Provider Selection
Users select the active provider (Claude / ChatGPT) via a segmented toggle in the settings drawer. The selection is persisted in `localStorage` and shown as a faint badge in the panel header.

### Key Source Selection
Per provider, users choose between **App provided** (uses the app's server-side API key, no key required from the user) and **Own key** (uses the user's own saved key). Selection is persisted in `localStorage` alongside the provider preference.

When "App provided" is selected the own-key section collapses entirely. When "Own key" is selected, only the active provider's key input/hint is shown — not both providers at once.

`hasKey` is always true when "App provided" is active. When "Own key" is active, `hasKey` checks whether a key is saved for the active provider. The chat input is disabled only when `hasKey` is false.

### AI Key Management
The own-key input is only shown when the user selects "Own key" for the active provider. Once saved, the input is replaced by the `sk-...xxxx` hint and a Remove button. The backend enforces one key per provider via upsert (`ON CONFLICT (user_id, provider) DO UPDATE`), so saving a new key for a provider overwrites the old one.

### Chat History Persistence
Messages are saved to the `chat_messages` table server-side during the stream — user message on request arrival, tool call events as they fire, assistant message on stream completion. History is loaded via `GET /ai/messages` on mount and survives page reloads.

"Clear conversation" calls `POST /ai/messages/clear` which sets `chat_cleared_at = NOW()` on the user's `user_settings` row. Rows are never deleted — the data is retained for usage analysis. The history endpoint filters to messages created after `chat_cleared_at`. The button is only shown in the settings drawer when messages exist.

### Click-to-focus (Desktop)
Clicking anywhere in the chat body focuses the chat input. Desktop only — skipped on `(max-width: 768px)` to avoid triggering the mobile soft keyboard. Also skips if the user has text selected, so copy-pasting from assistant responses is not interrupted.

---

## Legal Agreements (ToS + Privacy Policy)

### Agreement Gate
On every login, `AgreementGate` (`src/auth/AgreementGate.jsx`) calls `GET /agreements/status`. If `accepted: false` is returned, a full-screen overlay modal is rendered on top of the app. The modal cannot be dismissed — users must click "I agree — continue" to proceed. On accept, `POST /agreements/accept` is called and the gate unmounts.

The gate fails open on network error — a failed status check does not block the user.

### Re-acceptance on Policy Updates
Bumping `TOS_VERSION` or `PRIVACY_VERSION` in `noteentries-api/app/core/config.py` (date strings, e.g. `"2026-09-01"`) causes every existing user to see the gate modal on their next login. The backend compares the stored version on the user's `user_agreements` row against the live config values — any mismatch → `accepted: false`.

### Registration Checkbox
The register form in `AuthPage.jsx` includes a required agreement checkbox with links to `/terms` and `/privacy`. Submission is blocked if unchecked (both client-side state check and error message).

### Static Legal Pages
`/terms` and `/privacy` are publicly accessible — no auth required. They are handled as early returns in `App.jsx` before any auth check (same pattern as `/reset-password`). Both pages use `position: fixed; inset: 0; overflow-y: auto` to escape the global `overflow: hidden` on `#root`.

### Footer Links
"Terms of Service" and "Privacy Policy" links appear at the bottom of the account popup menu (email click → menu), separated from the account actions by a thin divider.

---

## New User Provisioning
When a user registers for the first time, two default workspaces are created automatically:
- **Meals** — with one empty note named for the current month and year (e.g. "March 2026")
- **Workouts** — same

Implemented as a Postgres trigger on `auth.users` INSERT (migration `006_users.sql`). Runs server-side at account creation — no application logic involved.

Bulk-imported users are excluded by setting `raw_app_meta_data: {"skip_provisioning": true}` on the imported user record. The trigger checks for this flag and skips provisioning if present. Imported workspace/note data is never overwritten.
