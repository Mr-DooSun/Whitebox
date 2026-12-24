# Rows these scenarios do not check, and why

Read by `report.js` for the "not checked" lines. One row per reason.

| Rows | Reason |
|---|---|
| all rows | Windows, a real phone browser (Safari), the real menu-bar icon, system notifications and window focus are outside this harness: the test windows are invisible and unfocusable on macOS |
| SIDE-24 | Names and counts only change with a real rename or with new terminals; the shell title is not followed by the app, so no safe trigger was found. Not scripted |
| WS-09 | Same: no trigger for a title or token change was found (an OSC title from the shell is not taken) |
| WS-16 | On screen too briefly by its own description; no stand-in keeps it there |
| WS-17 | No surface (lead: may stay not checked) |
| WS-21 | Needs a phone viewer of a terminal; the pushed event shape was not worked out |
| WS-23 | Startup and resize are native window behaviour; startup shots exist but no motion check |
| DLG-11 | Drawn by the system |
| CHAT-29 | No surface (lead: may stay not checked) |
| TRAY-09 | Applied before the popover opens; needs a language or theme change of the whole app while the popover is closed. Not scripted |
| DET-01 | Native window motion |
| DET-02 | Tear-off is a native drag between windows |
| DET-06 | Native window drag |
| PHONE-21 | On-screen keyboard and finger scrolling need a real phone |
| REC-01 | No surface (lead: may stay not checked) |
| OLD-01 | No surface (lead: may stay not checked) |
