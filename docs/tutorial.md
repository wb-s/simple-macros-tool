# Onboarding Tutorial

A 9-step spotlight tour shown to new users immediately after they accept the Terms of Service and Privacy Policy. The tutorial highlights key UI elements, navigates to sample entries, and is dismissed permanently once the user completes or skips it.

---

## Trigger conditions

The tutorial starts when **both** of the following are true at the same time:

1. The user has accepted the ToS/Privacy agreement (`AgreementGate` calls `onAccepted`)
2. The backend returned `tutorial_completed: false` from `GET /settings` and `POST /onboarding/setup` succeeded

These two conditions can resolve in either order. The frontend coordinates them with a ref flag (`tutorialPendingRef`) and a state value (`onboardingData`), so there is no race condition regardless of which resolves first.

---

## New-user detection (backend)

`GET /settings` is the authoritative signal. When no `user_settings` row exists for the user:

- **No workspaces** → account is fresh. Default workspaces ("Meals", "Workouts") and a note for the current month are created, `tutorial_completed = FALSE` is persisted, and `false` is returned.
- **Has workspaces, no entries** → account was partially set up (e.g. created before this system existed, or a prior failed session). Entry count is used as the real signal. Zero entries → `tutorial_completed = FALSE`.
- **Has workspaces and entries** → existing active user. `tutorial_completed = TRUE`.

The settings row is always written on first visit regardless of which branch is taken, so repeated calls return a consistent value even if the component mounts more than once.

> Workspace count alone is not a reliable signal because `GET /settings` itself creates the default workspaces, meaning a second call would always see `ws_count > 0`.

---

## Onboarding setup endpoint

`POST /onboarding/setup` is called once per new user, immediately after `GET /settings` returns `tutorial_completed: false`.

It is idempotent at the note level: if the target note already has any entry, no new entry is inserted and the existing entry's ID is returned. In normal operation the endpoint is called exactly once per user — AppShell mounts once, `loadAll` runs once, and `onboarding_setup` is called once. The note-level guard is a safety net rather than a routine code path.

The frontend sends the user's local date (`new Date().toLocaleDateString('en-CA')`, which returns `YYYY-MM-DD`) in the request body as `client_date`. The backend uses this for both sample entry date headers, falling back to server UTC if absent.

**Meal sample entry:**
```
YYYY-MM-DD
Breakfast: 2 scrambled eggs, toast with butter, black coffee
Lunch: Peanut butter and jelly sandwich
```

**Workout sample entry:**
```
YYYY-MM-DD
Bench press 3x10 @ 135lb
Squat 3x8 @ 185lb
Deadlift 1x5 @ 225lb
```

Both entries are inserted into `entry_raw` and a `pending` row is written to `entry_parsed`. The parse worker picks them up asynchronously — parsing failures do not block the tutorial.

The endpoint returns workspace, note, and entry IDs for both workspaces so the tutorial can navigate directly to each note.

---

## Steps

| # | ID | Target element | Notes |
|---|-----|---------------|-------|
| 1 | `welcome` | — | Full-overlay card, centered |
| 2 | `workspaces` | `[data-tutorial="workspace-list"]` | Card placed to the right of the panel |
| 3 | `notes` | `[data-tutorial="note-list"]` | Card placed below/above spotlight |
| 4 | `meal-entry` | `[data-tutorial="editor"]` | Navigates to Meals note; card centered vertically within editor rect |
| 5 | `workout-entry` | `[data-tutorial="editor"]` | Navigates to Workouts note; card centered vertically within editor rect |
| 6 | `editor-write` | `[data-tutorial="editor"]` | Card centered vertically within editor rect |
| 7 | `editor-create` | `[data-tutorial="editor"]` | Mobile/desktop copy differs (double-tap Enter vs Shift+Enter) |
| 8 | `chat` | `[data-tutorial="chat-panel"]` | Card placed to the left of the panel |
| 9 | `model-selector` | `[data-tutorial="chat-settings-btn"]` | Card placed to the left of the panel; "Done" calls `onComplete` |

Navigation steps (4, 5) call `onSelectFile` then poll for `[data-tutorial="editor"]` to appear (up to 2 s) before measuring the spotlight rect.

---

## Card positioning

`cardStyle()` in `Tutorial.jsx` resolves position in this priority order:

1. **No rect** (welcome step or element not found) → fixed center of viewport
2. **Editor target** → centered vertically within the editor's bounding rect, horizontally centered in the viewport; keeps the card near the entries rather than at the screen edge
3. **`placement: 'left'`** → to the left of the spotlight rect if there is enough horizontal space; falls back to below/above if not
4. **`placement: 'right'`** → to the right of the spotlight rect if there is enough horizontal space; falls back to below/above if not
5. **Default** → below the spotlight if `spaceBelow ≥ cardHeight + 16px` or `spaceBelow ≥ spaceAbove`; otherwise above

All positions are clamped to the viewport with a 12 px margin.

---

## Spotlight overlay

Four fixed `div`s cover the viewport around a transparent "hole":

```
┌──────────────────────────────┐
│          top div             │
├──────┬───────────────────────┤
│ left │   (spotlight hole)    │
│ div  ├───────────────────────┤
│      │      right div        │
├──────┴───────────────────────┤
│         bottom div           │
└──────────────────────────────┘
```

A fifth `div` with `box-shadow: 0 0 0 2px rgba(255,255,255,0.18)` sits on top of the hole to draw a subtle border around the spotlit element. All four overlay divs have `pointer-events: all` to block interaction with the rest of the UI during the tour.

The spotlight rect is recalculated on every step change and on window resize.

---

## Completion and persistence

When the user clicks "Done" (last step) or "Skip":

1. `handleTutorialComplete` calls `api.completeTutorial()` — a fire-and-forget `POST /settings/tutorial-complete`
2. The backend upserts `tutorial_completed = TRUE` in `user_settings`
3. On the next login, `GET /settings` returns `tutorial_completed: true` and the tutorial is never started again

---

## Database

| Table | Column | Type | Default | Notes |
|-------|--------|------|---------|-------|
| `user_settings` | `tutorial_completed` | `BOOLEAN NOT NULL` | `TRUE` | Migration 015. TRUE for all existing users; new accounts get FALSE on first `GET /settings` call. |

`user_settings` has a cascading FK to `auth.users` (migration 016) — deleting an account removes the settings row automatically.

---

## Data-tutorial attributes

| Attribute | Element | Set in |
|-----------|---------|--------|
| `data-tutorial="workspace-list"` | `.workspace-list` div | `LeftPanel.jsx` |
| `data-tutorial="note-list"` | `.file-list` div inside each workspace | `LeftPanel.jsx` |
| `data-tutorial="editor"` | Root `.editor` div | `Editor.jsx` |
| `data-tutorial="chat-panel"` | Root div of chat panel | `ChatPanel.jsx` |
| `data-tutorial="chat-settings-btn"` | Gear icon button | `ChatPanel.jsx` |
