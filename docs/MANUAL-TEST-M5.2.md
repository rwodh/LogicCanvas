# Manual test checklist: M5.2b React UI

Run `npm.cmd run dev` and open the local Vite URL. Automated tests cover pure logic in Node; they do
not render React or a real canvas. The checks below require a browser and are not covered by the
automated suite. Keep the checks in `MANUAL-TEST-M2.md`, `MANUAL-TEST-M4.md`, and
`MANUAL-TEST-M5.1.md` in scope as well.

## Review regression checks (items 1–11)

1. Change the graph name, selected node label, and selected edge weight, then press Escape in each
   field. **Expect:** the field reverts and the stored graph value remains unchanged.
2. Click a tool button and press 1–4, S/E with a selected node, Delete, Backspace, and Escape.
   **Expect:** editor shortcuts still work while a button has focus. On a focused playback button,
   Space activates that button once.
3. Open a graph with start and end markers. **Expect:** empty Source and Target options read
   `Graph start · X` and `Graph end · X`. Without markers they read `Choose a node` and `No target`
   for optional targets. Unset numeric, choice and seed controls show their module default.
4. At widths 320, 390, 767, 768, 870, 900, 975, 1023 and 1024 px, inspect every top-bar control.
   **Expect:** Help, Fit, theme, direction and file actions remain reachable. Below 768 px, find
   Undirected/Directed inside the drawer.
5. Below 1024 px, collapse the left panel and then both panels. **Expect:** the right playback tab
   stays at the right edge and the canvas uses the space between panels; no large blank column
   appears.
6. Open each confirmation and report dialog. **Expect:** each dialog is centered in the viewport,
   its current text and buttons remain, and file text is shown literally.
7. Select a node and start an unfinished edge, then Run a valid algorithm. **Expect:** playback
   starts with the selection, pending edge and cursor cleared.
8. During playback, open the mobile drawer. **Expect:** graph name and tool dock are disabled. The
   playback hint keeps the neutral muted style, including after an earlier success or error.
9. Run BFS and inspect the legend. **Expect:** Visited is present and solid blue visited nodes are
   distinguishable from dashed blue tentative nodes.
10. Set the browser viewport to 900×650, import `tests/fixtures/v1/school.map` with its `.nodes` file, and
    Run. Repeat with Fit and with Open. **Expect:** no node is covered by the legend or scrubber.
11. Open the mobile drawer at 320 and 390 px. **Expect:** Close does not cover Save or any drawer
    control.

## F. Playback scrubber details

17. Check the speed menu. **Expect:** `1 step/s`, then `2 steps/s` through `32 steps/s`, with 4
    selected initially.
18. At desktop width with the right panel open, **expect:** the canvas has a floating slider and
    step counter only; Reset, step, play/pause and speed controls stay in the right panel. Collapse
    the right panel. **Expect:** the floating scrubber contains the full playback controls.

## A. Startup, navigation, and theme

1. Open `/` in a fresh tab. **Expect:** React UI loads with an empty graph, Select / Move active,
   playback at `0 / 0`, and a usable canvas. Enter an unknown path. **Expect:** it redirects to `/`.
2. Change System / Light / Dark, reload, and change the operating system theme while System is
   selected. **Expect:** page and canvas follow the selected mode and System follows the OS. With
   local storage blocked, **expect:** the app still loads and the theme selector works.
3. Inspect network requests. **Expect:** Geist and Geist Mono are served by this app; no external
   font request is needed.

## B. Editing, status, and dialogs

4. Use the dock and keys 1–4 for Select / Move, Add node, Add edge, and Delete. **Expect:** each tool
   works and the status bar shows its current hint. Trigger a successful file operation and a graph
   editing error. **Expect:** success text is styled as success and errors use the error color.
5. Select a node and edit its label; select an edge and edit its weight. Commit with Enter and blur,
   then repeat with Escape. **Expect:** edits commit only on Enter or blur; Escape restores the old
   value. Set and clear start/end markers and check their square S and round E badges.
6. Rename the graph on desktop and in the mobile drawer. **Expect:** Enter or blur commits the name;
   Escape reverts it. Use New, Open, Import v1, Save, direction conversion and their confirmation or
   report dialogs. **Expect:** wording and button actions match the previous app, and text such as
   `<b>label</b>` is displayed literally.
7. Press Help. **Expect:** mouse and keyboard controls are listed. Press Fit with a graph partly
   outside the canvas. **Expect:** all nodes fit in view.

## C. Algorithms, trace, and playback

8. Inspect the algorithm selector. **Expect:** BFS, DFS and Dijkstra come from the registry. Check
   each module's parameter controls, including optional `No target`. Try Run with missing required
   parameters. **Expect:** problems appear under Run and the graph does not enter playback.
9. Run each algorithm. **Expect:** stats and pseudocode match the selected module; instrumented
   time, result and truncation text appear when applicable. Frontier order matches queue, stack or
   priority queue, including outdated Dijkstra entries. The log and frontier limits and limit text
   match the trace view model.
10. Immediately after Run, **expect:** the slider is at index -1 and reads `0 / N`. Check speeds
    0.5, 1, 2, 4, 8, 16, 32, with 4 selected by default. Use play, pause, reset, both step buttons,
    and the slider. Back to edit must restore the pre-run pan and zoom.
11. With playback active, press Space, Left, and Right on the canvas. **Expect:** play/pause and
    stepping work. Focus a playback button and press Space. **Expect:** its native activation runs
    once. Inputs and selects retain their typing, selection, and keyboard behavior.

## D. Canvas, viewport, and responsive layout

12. Compare canvas state colors and shapes in both themes. **Expect:** settled is orange, tentative
    is blue, current uses foreground, and final path is green. Existing dash styles, stroke widths,
    rings, and S/E badge shapes remain. Tree edges are orange only when both endpoints are settled;
    otherwise they are blue. Weight chips are rounded and the grid is visible behind the drawing.
    Confirm the legend describes every visible state style.
13. Open or import a graph, and run a graph after panning it away. At 1366×650, **expect:** the
    whole graph is visible and clear of the scrubber and legend. With an OSM-attributed graph,
    **expect:** the credit remains visible at the canvas bottom right and the scrubber never covers
    it.
14. Resize both side panels and collapse/reopen them. Below 1024 px, **expect:** playback buttons,
    speed and Reset are in the scrubber, and frontier/log are in the left panel. Below 768 px,
    **expect:** the left panel opens as a drawer and contains New, Open, Import v1, Save and graph
    name. Check 320 px, 390 px, 768 px, 1023 px, 1024 px, and 1366 px widths; no feature should be
    unreachable or covered.
15. Check the status hint while editing and the playback hint while playing. Verify the tool dock,
    theme control, help, zoom, dialogs, editor fields and playback controls at each width.

## E. Lifecycle

16. Navigate away from `/` and back, and reload repeatedly. **Expect:** no duplicate keyboard
    actions, stale canvas observers, or console errors. Allow fonts to finish loading. **Expect:**
    canvas text redraws with Geist.
