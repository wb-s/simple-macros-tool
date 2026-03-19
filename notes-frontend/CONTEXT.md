# Notes App Proto-3 — Session Context

## Project Location
`/Users/williamshields/notes-app-1-1/proto-3`

## What This Is
A React + Vite prototype for a sales call notes app with a three-pane layout.
**UI prototype only** — no backend, no auth. Uses localStorage for persistence.

## How to Run
```bash
cd /Users/williamshields/notes-app-1-1/proto-3
npm run dev
# Opens at http://localhost:5173
```

## Layout
```
+------------------+---------------------------+------------------+
|  Left Panel      |  Editor (center)          |  Right Panel     |
|  240px           |  flex: 1                  |  300px           |
|                  |                           |                  |
|  WORKSPACES  +   |  Note 1          1 entry  |  AI ASSISTANT    |
|  ▾ My Workspace  |  ─────────────────────── |  (placeholder)   |
|    ◦ Note 1      |  ▼ Entry text here...     |                  |
|                  |  ▶ Collapsed entry...     |                  |
|                  |  ▼ Another entry          |                  |
+------------------+---------------------------+------------------+
```

## Features Implemented

### Left Panel
- Workspaces list with expand/collapse toggle (▾/▸)
- Create workspace via `+` button in panel header
- Create file via `+` button on hovered workspace row
- Delete workspace or file via `×` button on hover
- Rename workspace: double-click the name → inline input
- Rename panel title ("WORKSPACES"): single-click the label → inline input
- Active file highlighted in blue; persists across refreshes

### Editor
- **Line-by-line entry**: Enter always creates a fresh blank entry below the current one — content to the right of the cursor stays in the current entry unchanged
- **Backspace at start** merges the current entry up into the previous one, cursor placed at the join point
- **Text wrapping**: entries wrap automatically at the container boundary, no horizontal scroll ever. Fix: `contenteditable` is wrapped in a plain `div.line-text-wrapper` (owns `flex: 1; min-width: 0; overflow: hidden`) while the editable itself uses `width: 100%`. This bypasses the browser quirk where `contenteditable` ignores `min-width: 0` on a flex item.
- **Collapse/expand**: each entry has a ▼/▶ toggle. Clicking it only affects that entry. Collapsed entries show a single truncated line with ellipsis.
- **Arrow key navigation**: ArrowUp/Down moves between entries at the visual edge of a wrapped block
- **Editable file title**: single-click the filename in the editor header to rename inline; syncs with the sidebar in both directions
- Entry count shown in header ("N entries")

### Multi-entry Selection (partial — known limitation)
- Drag selection can be initiated from the left gutter / toggle area (not from within entry text)
- Selected entries highlighted in light blue
- Right-click selected entries → context menu → "Copy N entries" to clipboard
- **Known browser limitation**: `contenteditable` elements each form an independent editing host. The browser's text-selection model takes ownership of mouse drags that start inside them, so `mouseenter`-based multi-entry selection is unreliable when initiating from within the text. Option A (dedicated drag handles) and Option B (select mode toggle) are both identified solutions — not yet implemented.

### Right Panel
- AI assistant placeholder (input disabled, "Coming soon" badge)
- Wired up and ready for backend connection

### Persistence
- All state stored in `localStorage` under key `notes-app-proto3-v2`
- Includes: workspaces, files, lines (text + collapsed state), active workspace/file IDs, panel title
- App opens with a default "My Workspace → Note 1" on first load

## File Structure
```
proto-3/
├── index.html
├── package.json
├── vite.config.js
└── src/
    ├── main.jsx
    ├── index.css
    ├── App.jsx                      # state, workspace/file CRUD, localStorage
    ├── App.css
    └── components/
        ├── InlineEdit.jsx           # shared single/double-click inline rename
        ├── InlineEdit.css
        ├── LeftPanel.jsx            # workspace tree, file list
        ├── LeftPanel.css
        ├── Editor.jsx               # line editor, drag selection, context menu
        ├── Editor.css
        ├── Line.jsx                 # forwardRef contenteditable with collapse
        ├── ChatPanel.jsx            # AI chat placeholder
        └── ChatPanel.css
```

## Data Model
```js
// localStorage key: 'notes-app-proto3-v2'
{
  panelTitle: string,              // editable "WORKSPACES" label
  activeWorkspaceId: string | null,
  activeFileId: string | null,
  workspaces: [
    {
      id: string,
      name: string,
      expanded: boolean,
      files: [
        {
          id: string,
          name: string,
          lines: [
            { id: string, text: string, collapsed: boolean }
          ]
        }
      ]
    }
  ]
}
```

## Key Implementation Details

### Cursor management (Editor.jsx)
- `pendingFocus` ref: set before `setLines(...)`, consumed in `useLayoutEffect` after DOM update
- `getCursorOffset(el)` — builds a pre-cursor Range and calls `.toString().length` for accurate offset across any node type
- `offset: Infinity` used as a sentinel meaning "end of text" (ArrowUp navigating to previous entry)
- `skipNextSave` ref: prevents re-saving to localStorage on the initial load of a file

### DOM sync (Line.jsx)
- `useLayoutEffect` checks `el.textContent !== line.text` before writing — no-op when user is typing (DOM already matches state), fires only on external changes (merge/split)
- `forwardRef` exposes the contenteditable element to Editor's `lineRefs` array

### Text wrapping fix
- **Problem**: browsers treat `contenteditable` as an intrinsic-width editing host, ignoring `min-width: 0` on a flex item
- **Fix**: `div.line-text-wrapper` owns `flex: 1; min-width: 0; overflow: hidden`; the `contenteditable` inside uses `width: 100%; white-space: pre-wrap; word-break: break-word`

### InlineEdit component
- `trigger="click"` for prominent titles (editor filename, panel title)
- `trigger="dblclick"` for list items where a single click performs another action (workspace toggle, file open)
- Syncs `draft` from `value` prop via `useEffect` for bidirectional rename (sidebar ↔ editor header)

### Multi-entry drag selection
- `isDragging` is a `useRef` (not state) — prevents re-renders on every mousemove
- Drag start requires mousedown on `.line-row` background (not contenteditable, not button)
- `mouseenter` on each row extends the selection range during drag
- Global `window mouseup` listener ends drag regardless of where mouse is released
- **Root cause of limitation**: when drag starts on or near a contenteditable, the browser's editing model captures subsequent mouse events, making `mouseenter` on other rows unreliable

## Bigger Picture (Where This Is Headed)

### Vision

### Planned Stack
| Layer | Technology |
|---|---|
| Frontend | React + Vite → possibly Next.js |
| Backend API | FastAPI (Python) |
| Auth | Supabase Auth |
| Primary DB | Supabase / PostgreSQL |
| Flexible storage | PostgreSQL JSONB columns |
| Cache | Redis |
| Deployment | Railway |

### Planned Architecture
```
Frontend (React)
    ↓ REST / WebSocket
FastAPI
    ├── Auth (Supabase Auth)
    ├── Workspace / file CRUD
    ├── Raw text ingestion
    └── Schema inference service
            ↓
    PostgreSQL (Supabase)
        ├── raw_text       -- original input, always preserved
        ├── inferred JSONB -- inferred structured fields
        ├── schema_id      -- groups similar entries
        └── confidence     -- inference certainty score
    Redis (sessions, inference cache)
```

## Next Steps
- [ ] Connect right panel AI chat to an LLM (Claude API)
- [ ] Connect to FastAPI backend for persistence (replace localStorage)
- [ ] Add Supabase auth
- [ ] Workspace / file management API
