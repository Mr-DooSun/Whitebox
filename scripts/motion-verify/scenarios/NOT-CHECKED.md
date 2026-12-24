# Rows these scenarios do not check, and why

Read by `report.js` for the "not checked" lines. One row per reason.

| Rows | Reason |
|---|---|
| SIDE-08 | Removing or dissolving a group and member colours: not scripted yet; the group menu itself is checked (SIDE-11) |
| SIDE-10 | Group name field: not scripted yet |
| SIDE-16, SIDE-17, DLG-07, DLG-08 | Background-work and monitor badges need the app to link a background job of a running AI to its terminal. The fake CLI has no such jobs, and repro-check lists process linking as unreliable in a test window |
| SIDE-19, DLG-03 | Needs terminals unused for 3 days; a fresh test profile has none and its clock is not changed |
| SIDE-22, SET-08, SET-09, SET-10 | Update states: the test app runs with the updater off, and this job must not touch update code or the live channel |
| SIDE-24, WS-09, WS-13, WS-16, WS-17, WS-21, WS-23, SET-14, TRASH-03, CHAT-27, CHAT-28, CHAT-29, RES-01, REC-01, OLD-01 | "still" rows without a state change that can be driven here; covered only by the general "nothing replays while idle" checks |
| WS-02 | "패널 생성 중…" is on screen only while a panel is being created in an empty project; the scenario does not hold creation open (no hook for that in the real app) |
| WS-11, WS-12 | A failed or slow terminal connection cannot be forced in the real app without breaking its terminal host for the whole run |
| WS-14 | Footer text: covered only by the redraw checks, no check of its own |
| DLG-11 | Drawn by the system, outside the page |
| DRAG-01 | Dragging a project needs a long press; not scripted yet |
| SET-04, CHAT-02, CHAT-03, CHAT-19 | Existing component motion marked "done" before this work; seen in screenshots only |
| SET-12, SET-13, TRASH-06 | Copy feedback and `<details>` content: not scripted yet (SET-11 checks that the opened "SSH" part stays open) |
| CHAT-05, CHAT-10, CHAT-13, CHAT-21, CHAT-24, CHAT-25 | Empty/failed log, tool detail loading, background-work card, file drag-over, button saving state, copy mark: not scripted yet |
| CHAT-17 | Choice picked on a question card: the card is shown and removed (CHAT-16) but no option is pressed |
| POP-11 | Needs a popup page that fails to load |
| TRAY-09 | Language and theme are applied before the popover opens; only the dark run and the light run are compared by screenshot |
| TRAY-07 (nothing running) | The popover only exists while something runs; the dot is recorded while one terminal runs, the "nothing running" look is not reached |
| DET-01, DET-02, DET-06 | Native window motion and the tear-off picture need a real pointer drag past the window edge on a visible window |
| DET-03, DET-08 | Terminal gone / reconnecting in a pulled-out window: not scripted yet |
| PHONE-06, PHONE-07, PHONE-08, PHONE-09, PHONE-15, PHONE-16, PHONE-17, PHONE-18 | Offline notice, new session, other computers, install and notification buttons, question box, upload: not scripted yet, or need Tailscale / HTTPS / a real phone |
| PHONE-21 | On-screen keyboard and finger scrolling exist only on a real phone |
| all rows | Windows, a real phone browser (Safari), the real menu-bar icon, system notifications and window focus are outside this harness: the test windows are invisible and unfocusable on macOS |
