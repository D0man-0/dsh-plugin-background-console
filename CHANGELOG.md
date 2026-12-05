# Changelog

All notable changes to this plugin are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 1.0.0 - 2026-12-05

### Added

- A terminal control in the chat header: its menu lists the chat's background
  jobs with status, duration, and retained output size.
- One floating window per background job, streaming that job's full output and
  following the tail; drag, resize, maximize, and close per window.
- A _Finished (N)_ disclosure folds settled jobs so live work stays on top.
- Per-chat layouts: switching the main view swaps the visible windows, and the
  layout, geometry, and maximized state are stored locally and restored after a
  reload or an app restart. Restored windows whose job no longer exists close
  themselves.
- Keyboard and pointer behaviour for the menu: Escape and outside click close
  it, scrolling inside the list and transcript auto-scroll do not.
- English, Russian, and Chinese copy.

