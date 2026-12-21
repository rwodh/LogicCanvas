# Manual test checklist: M4 playback

Run `npm run dev` from PowerShell and open the printed address. Use a fresh tab. Each step says
what to do and what you should see. The editor checklist is in `MANUAL-TEST-M2.md`.

## A. Prepare a graph

1. Open the page. **Expect:** the algorithm list contains BFS, DFS and Dijkstra. Playback buttons
   and the seek slider are disabled. The sidebar reports that a source node is required.
2. Use Add node to place three nodes in a triangle. Use Add edge to connect n1–n2, n2–n3 and
   n1–n3. With Select / Move, select n1 and click Set start. Select n3 and click Set end.
   **Expect:** S and E badges appear, and the source and target selectors show the graph markers.
3. Select Dijkstra. **Expect:** both source and target are required, and the pseudocode and stats
   labels change to Dijkstra's. Select a different node in the source selector, then choose
   Graph start again. **Expect:** the graph's start badge stays on n1.

## B. Run and navigate

4. Choose 1 step/s and click Run. **Expect:** playback starts, the current pseudocode line is
   highlighted, node and edge styling changes, distance labels appear, and stats advance.
   The editor tools are hidden while playback is active.
5. Click Pause. **Expect:** the step position stays fixed. Click Step forward and Step back.
   **Expect:** the position changes by one in each direction and the canvas and stats follow.
6. Move the slider to the middle and then to the end. **Expect:** playback remains paused,
   the highlighted line and stats match the position, and the final path is highlighted at the end.
   The result appears in the sidebar and Step forward is disabled.
7. Click Play at the end. **Expect:** playback restarts and stops automatically at the last step.
   Change the speed while playing. **Expect:** the new rate takes effect.
8. Click Reset. **Expect:** the trace remains available at 0 / N, with no algorithm overlays or
   highlighted line. Step back is disabled. Click Step forward to show the first step.
9. Pan and zoom during playback. **Expect:** the view changes without discarding the trace.

## C. Editing and requirements

10. Click Back to edit. **Expect:** the trace and overlays disappear and editing controls return.
    Move a node or change an edge weight. **Expect:** no old playback state remains.
11. Set an edge weight to `-3` and select Dijkstra. **Expect:** the sidebar reports that weights
    must be non-negative. Run does not start playback. Restore a non-negative weight and run again.
12. Select BFS or DFS. Clear the end marker in edit mode, then run with the start marker set.
    **Expect:** traversal completes without a target path and the result reports the visited count.
    Add an isolated node and choose it as the target. **Expect:** the result reports that the
    target is unreachable.
13. During playback, use New or Open and confirm replacement. **Expect:** playback stops, the
    trace disappears, and the replacement graph is editable. Cancel a replacement and verify the
    existing trace remains available.

## D. Presentation and limits

14. Scrub backwards from the final path. **Expect:** path highlighting and the result disappear
    before the final step, and the previous line and stats are restored.
15. Switch the browser or OS between light and dark themes. **Expect:** node rings, edge patterns,
    labels and the highlighted pseudocode line remain distinguishable.
16. If a graph produces more than the recorder's 200,000 stored steps, run it and inspect the
    sidebar. **Expect:** a notice gives stored and total step counts. Playback stops at the end of
    the stored prefix and the result describes the full run.
17. Check the browser console. **Expect:** no errors during the operations above.
