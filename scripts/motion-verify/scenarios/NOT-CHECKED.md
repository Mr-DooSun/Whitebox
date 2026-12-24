# Rows these scenarios do not check, and why

Read by `report.js` for the "not checked" lines. One row per reason.

| Rows | Reason |
|---|---|
| SIDE-16, SIDE-17, DLG-07, DLG-08 | Background-work and monitor badges need the app to link a background job of a running AI to its terminal. The fake CLI has no such jobs, and repro-check lists process linking as unreliable in a test window |
| SIDE-19, DLG-03 | Needs terminals unused for 3 days; a fresh test profile has none and its clock is not changed |
| SIDE-22, SET-08, SET-09, SET-10 | Update states: the test app runs with the updater off, and this job must not touch update code or the live channel |
| SIDE-24, WS-09, WS-13, WS-16, WS-17, WS-21, WS-23, SET-14, TRASH-03, CHAT-27, CHAT-28, CHAT-29, RES-01, REC-01, OLD-01 | "still" rows without a state change that can be driven here; covered only by the general "nothing replays while idle" checks |
| WS-11, WS-12 | A failed or slow terminal connection cannot be forced in the real app without breaking its terminal host for the whole run |
| WS-14 | Footer text: covered only by the redraw checks, no check of its own |
| DLG-11 | Drawn by the system, outside the page |
| DRAG-01 | Dragging a project needs a long press; not scripted yet |
| SET-04, CHAT-02, CHAT-03, CHAT-19 | Existing component motion marked "done" before this work; seen in screenshots only |
| SET-12, CHAT-25 | Copy feedback: pressing "복사" would overwrite the owner's clipboard |
| CHAT-05, CHAT-10, CHAT-13, CHAT-24 | Empty/failed log, tool detail loading, background-work card, button saving state: not scripted |
| POP-11 | Needs a popup page that fails to load |
| TRAY-09 | Language and theme are applied before the popover opens; only the dark run and the light run are compared by screenshot |
| DET-01, DET-02, DET-06 | Native window motion and the tear-off picture need a real pointer drag past the window edge on a visible window |
| DET-03, DET-08 | Terminal gone / reconnecting in a pulled-out window: not scripted yet |
| PHONE-06, PHONE-07, PHONE-08, PHONE-09, PHONE-15, PHONE-16, PHONE-17, PHONE-18 | Offline notice, new session, other computers, install and notification buttons, question box, upload: not scripted yet, or need Tailscale / HTTPS / a real phone |
| PHONE-21 | On-screen keyboard and finger scrolling exist only on a real phone |
| all rows | Windows, a real phone browser (Safari), the real menu-bar icon, system notifications and window focus are outside this harness: the test windows are invisible and unfocusable on macOS |
| SIDE-18 (empty again), WS-18, PHONE-04, PHONE-05, PHONE-20, TRAY-04, POP-06, CHAT-07, TRASH-06 | Not scripted: state text or colour changes that need states the fake CLI does not produce here |
| WS-15 | An error banner needs a failing operation; none can be caused safely in the real app |
