# Manual test checklist: M5.1 trace panels and instrumented time

Run `npm.cmd run dev` from PowerShell and open the local address printed by Vite. Start in a fresh
tab. The editor and playback checks from `MANUAL-TEST-M2.md` and `MANUAL-TEST-M4.md` still apply.

## A. Panels and frontier order

1. Before Run, confirm the Frontier and Step log panels are hidden. Run BFS on a graph with at least
   three reachable nodes. **Expect:** the panels appear below playback; the frontier shows the next
   queue item first, and node labels appear (the id is used when a label is blank).
2. Run DFS on the same graph. **Expect:** the newest stack item is first, matching the next node
   DFS will inspect or finish.
3. Run Dijkstra on a graph where a node is first reached with a higher cost and later improved
   before its old entry is popped. **Expect:** frontier entries sort by key, then insertion order;
   each key is shown, and the higher-key entry for that node is marked outdated while the lower key
   is waiting.
4. Give a node a label containing markup-like text such as `<b>Admin</b>`. **Expect:** it appears
   literally in the panel and does not render as markup.

## B. Log and seeking

5. Step forward and back, then drag the seek slider to several earlier and later steps.
   **Expect:** only log entries through the selected step appear, and the latest visible line is
   highlighted. The log panel scrolls internally to that line without scrolling the page.
6. On Dijkstra, inspect a successful relaxation. **Expect:** the line explains both distances,
   edge weight, comparison and resulting distance, for example `4 + 3 = 7 < ∞`.
7. Seek backward from a long run. **Expect:** later log lines disappear and do not return until the
   playhead reaches their step again.

## C. Limits, layout and timing

8. Run a trace with more than 30 log lines and more than 12 frontier items. **Expect:** the log
   shows the newest 30 lines, the frontier shows the 12 entries that will come out next, and each
   panel states the limit and total count.
9. Check the Stats section. **Expect:** `Instrumented time` shows the median of five discarded runs;
   values below 0.1 ms appear as `< 0.1 ms`, and a timing failure appears as `Unavailable` while
   playback remains usable.
10. Before Run, pan and zoom so the graph is partly outside the canvas. Run at `1366×650`.
    **Expect:** the full graph fits in the resized canvas. Click Back to edit. **Expect:** the prior
    pan and zoom view is restored.
11. Repeat at `390×740`. **Expect:** panels stack, their area can scroll, the panel height stays
    bounded, and the canvas keeps most of the available height with the whole graph visible.
12. Switch between light and dark system themes. **Expect:** both panels remain readable and the
    latest log line and outdated entries remain distinguishable.
13. Click Back to edit. **Expect:** both panels disappear and the editor layout returns.

14. Check the browser console during these operations. **Expect:** no errors.
