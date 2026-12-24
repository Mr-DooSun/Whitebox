# motion-verify

Independent check of the motion work (docs/MOTION.md) in the real app. A
developer tool; not packaged.

```
node scripts/motion-verify/run-checks.js <checkout> <out>      # the five release checks, one log per command
node scripts/motion-verify/run.js <checkout> <out> [--variants dark,light,dark-reduced] [--only a,b] [--jobs 3]
node scripts/motion-verify/run.js <checkout> <out> --only perf --variants dark --jobs 1   # timing, alone
node scripts/motion-verify/report.js <out> [--base <base out>] [--out report.md]
node scripts/motion-verify/explore.js <checkout> <scratch.js>  # one app, one scratch function
```

`<checkout>` needs `npm ci` and `node node_modules/electron/install.js`.

How it works: `lib/harness.js` launches the checkout's own `main.js` through
`lib/launcher-main.js`, the same way `scripts/repro-check` does (fresh profile,
fake HOME, `WHITEBOX_TEST_INSTANCE=1`, invisible unfocusable click-through
windows, no notifications, no Dock icon), and drives it over the DevTools
protocol: real pointer and key events, Korean composition, emulated
`prefers-reduced-motion`. A probe in each page records every CSS transition,
CSS animation and script animation that starts, frame times, and opacity and
place of chosen elements, without knowing how the motion was built.

- Chat is played by `fixtures/fake-claude.js`: a process the app detects as
  `claude`, with the session and log files the CLI writes. No AI, no account.
- The popup is opened through the app's own hook server; the tray popover by a
  click on a menu-bar icon object that draws nothing; the phone page is served
  on loopback and opened in a phone-sized page; a pulled-out window by the
  app's own `popOut`.
- Checks are `state` (ends right), `calm` (no replay, reduced motion, sizes
  settle once) and `motion` (the described motion was seen, 100-260 ms).
  On the base commit `motion` checks fail by definition.

Limits: macOS only; invisible windows; no Windows, no real phone browser, no
real menu-bar icon, notifications or window focus; the fake CLI is not a real
AI. Rows not covered are listed with reasons in `scenarios/NOT-CHECKED.md`.

## Fixture scenarios (`scenarios/fx-*.js`)

Rows the real app cannot be put into safely are driven in the real pages with
stand-in answers. `lib/fixture.js` asks the launcher to hold back, replace,
fail or change the answer of one main-process channel, or to push an event to a
page; `lib/phone-standin.js` serves the real phone page files from a stand-in
computer on loopback. A scenario with `fixture: true` is reported as
`pass (fixture)`, apart from a pass in the real app. Update rows only receive a
pushed `app:update-state`; the update channels and `clipboard:write` are
answered by stand-ins. The launcher also rejects every request of the test app
that is not to loopback, so its startup update check asks no server.
