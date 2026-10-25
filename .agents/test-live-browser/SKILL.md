---
name: test-live-browser
description: Test and debug a running web app at the user's URL using real browser interactions, original application data, screenshots, and targeted runtime inspection. Use for direct feature testing, visual bugs, selection bugs, and browser performance issues.
---

# Live Browser Testing

Reproduce the issue at the user's URL with their original application data, fix the cause, and verify the behavior with evidence. This workflow applies to web features beyond CAD viewers.

## Prepare and choose tools

- Read the applicable repository `AGENTS.md`. If `.codegraph/` exists, use CodeGraph before searching or reading code to locate the relevant implementation.
- Record the exact URL, file or record, version, reproduction steps, expected behavior, and actual behavior. Use information already provided; ask only when missing details prevent testing the correct case.
- Use an available browser tool and read its API documentation before interacting. If no suitable browser tool is available, use Playwright with an installed browser or the repository's Playwright configuration.
- Open the supplied URL, preserving its hostname, query parameters, and file/version. Verify the loaded data's name in the UI; successfully opening a page does not prove the correct data was loaded.
- Use an authorized login session. Do not copy a personal Chrome profile, search its contents for tokens, or write passwords/tokens into skills, source files, test fixtures, logs, or traces.
- When a separate browser is needed, use a temporary profile and a dedicated port. Record the session identity so cleanup closes only the browser you created.

## Reproduce before fixing

1. Perform real UI actions as appropriate: click, type, drag, scroll, press keys, open panels, or switch layers. For picking/selection bugs, use actual browser mouse input; invoking runtime selection functions is supplementary verification.
2. Capture the failing state and a comparison state, such as selected/unselected, panel open/closed, before/after editing, or the failing object beside a working neighbor.
3. Inspect relevant console errors, page errors, and failed requests. Redact account details and sensitive data before saving evidence.
4. Inspect only runtime fields needed to distinguish causes: ID, type, layer, bounds, element counts, visibility/selection state, or phase timings. Do not serialize entire components, scenes, metadata trees, or cyclic graphs.
5. Turn the reported issue into observable acceptance criteria. For example: clicking text highlights only its strokes; lines and arrowheads remain visible; deselection restores the original color; no shapes appear beyond the source data.

If reproduction fails, record the steps attempted and the observed state. Reading code alone does not justify claiming a fix.

## Fix and verify

- Trace the interaction through state, data, and rendering. Preserve original IDs, entities, and layers when investigating grouping or selection.
- Fix the observed cause. Do not hide objects or filter shapes to conceal a problem without proving they are artifacts.
- For data or geometry bugs, regression fixtures should preserve the relevant topology, indices, draw ranges, transforms, and attributes from the real case. Small synthetic fixtures supplement direct testing.
- Run relevant tests according to repository instructions. Do not change unrelated tests to conceal existing failures; preserve complete failure output and verify the baseline when needed to distinguish regressions.
- Reopen or freshly reload the page after changes, and confirm the file/version. Do not rely solely on HMR or state retained from an earlier run.
- Repeat the original failing interaction, then check comparison states and neighboring features. For responsive UI, use supported repository viewports; if unspecified, start with widths of 1600, 1024, and 500 px, recording height and device scale as well.
- Capture and **inspect screenshots** of affected states. Passing tests with screenshots that violate acceptance criteria still require a fix and another run of the same checks.
- Test edits must be reversible and restored afterward. Saving, exporting, uploading, publishing, or writing to external services must fall within the user's authorized scope.

## Additional guidance

For slow loading, zooming, rendering, large selections, WebGL/CAD, or blocked browser access to the backend, read [references/performance-and-large-data.md](references/performance-and-large-data.md).

## Evidence and cleanup

Save evidence in a temporary artifact directory or the repository's test artifact location, following project conventions. Name files by scenario, state, and viewport; exclude secrets from filenames.

Record enough information to repeat each scenario:

```text
URL / file / version:
Browser / viewport / device scale:
Data and cache conditions:
Interaction steps:
Expected behavior:
Before / after observations:
Tests and screenshot evidence:
Limitations or unverified behavior:
```

Close only the browsers, workers, and temporary servers you created. Do not stop all Chrome processes or the user's services. Restore temporary state and edits.

Report concisely in the user's language: the verified cause, changes, URLs/scenarios tested, results, and evidence paths. Clearly distinguish successful live verification, passing automated tests, and unverified behavior. Do not claim completion while important criteria remain broken or untested.

