# Manual test checklist: M2 editor and renderer

Run `npm run dev` (from PowerShell) and open the printed address. Use a fresh tab. Each step
says what to do and what you should see. Tool keys: `1` Select/Move, `2` Add node, `3` Add edge,
`4` Delete. Keys are ignored while a text field has focus.

## A. First look

1. Open the page. **Expect:** header with New / Open… / Save, a graph name "Untitled", an
   Undirected/Directed switch (Undirected selected); a left panel with four tools (Select / Move
   highlighted) and "Nothing selected."; a large canvas with the text "Empty graph. Press 2…";
   a status bar reading "Select / Move: …" and "0 nodes, 0 edges · zoom 100%".
2. Zoom the browser (Ctrl +, then Ctrl −) and, if you can, drag the window to a second screen.
   **Expect:** the canvas always fills its area and the text stays sharp, never blurry.
3. Switch the OS or browser to dark mode. **Expect:** canvas and panels switch to dark colours.

## B. Add node and Select / Move

4. Press `2` (or click Add node). **Expect:** the tool button is highlighted and the status bar
   shows the Add node hint.
5. Click four different empty spots. **Expect:** a circle with a label n1, n2, n3, n4 under each;
   the newest has a blue ring and is shown in the Selected panel ("Node n4 at (x, y)"); the
   status shows "4 nodes, 0 edges".
6. Press `1`. Click node n2. **Expect:** n2 gets the blue ring; the Selected panel shows n2.
7. Drag n2 to a new place. **Expect:** it follows the pointer smoothly; its coordinates in the
   panel update; a tiny click without moving does not move it.
8. Click empty space. **Expect:** the selection clears ("Nothing selected.").

## C. Pan and zoom

9. Scroll the mouse wheel over a node. **Expect:** the picture zooms around the pointer (the node
   stays under the cursor); the status shows the zoom percentage. It stops at 10% and 800%.
10. Drag empty space with the Select tool. **Expect:** the whole picture pans.
11. Hold Space and drag, or drag with the middle mouse button. **Expect:** it pans, in any tool,
    even when you start on a node (the node must not move).
12. Zoom out to about 30%. **Expect:** node labels disappear below 40%; nodes and edges keep their
    size on screen. Zoom back in and they return.

## D. Add edge

13. Press `3`. Click n1. **Expect:** n1 gets a dashed ring; a dashed line follows the pointer.
14. Click n3. **Expect:** a solid line n1–n3 with a number on it (the rounded distance between the
    nodes in world units; at 100% zoom it equals the pixel distance); the edge is selected, drawn
    thicker in blue, and the panel shows "Edge e1: n1 — n3" with the weight.
15. Press `3`, click n1, then click n1 again. **Expect:** the pending edge is cancelled; no loop
    appears; nothing is added.
16. Click n1, then click empty space. **Expect:** pending edge cancelled. Click n1, press Esc:
    cancelled as well.
17. Draw n1–n3 a second time (click n1, then n3). **Expect:** two parallel lines with a visible gap,
    each with its own weight; they do not overlap. Do the same with n3 first, then n1: the new
    edge fans out beside the others and the three lines stay separated.

## E. Select an edge, edit weight and label

18. Press `1`. Click one of the two parallel lines. **Expect:** only that line is highlighted. Click
    the other: the highlight switches. Each line can be picked separately.
19. Select an edge. In the Weight box type `12.5` and press Enter. **Expect:** the number on the
    canvas changes to 12.5.
20. Type `abc`, press Enter. **Expect:** the status bar shows the red error "Weight must be a
    finite number." and the box goes back to the old value. Try an empty box too. Then try `0`
    and `-3`: both are accepted.
21. Press Esc inside the weight box. **Expect:** the box reverts and loses focus.
22. Select a node. Change Label to `Gate` and press Enter. **Expect:** the name under the node
    changes. Clear the label completely: the node shows its id (e.g. n1) again.

## F. Start and end

23. Select n1 and press `S` (or the "Set start" button). **Expect:** a green square badge "S" on
    n1; the button now reads "Clear start".
24. Select n3 and press `E`. **Expect:** a red round badge "E" on n3.
25. Select n3 and press `S`. **Expect:** the S badge moves to n3 (n3 now shows both badges side by
    side, S to the right, E to the left). Press `S` again on n3: the S badge disappears.

## G. Delete

26. Press `4`. Click an edge. **Expect:** that edge disappears at once.
27. Click a node that has edges. **Expect:** the node and every edge touching it disappear. If it was
    the start or end, its badge is gone too and does not come back when you add a new node.
28. Press `1`, select an edge, press Delete (then Backspace on another one). **Expect:** each is
    removed. With a node selected and the cursor in the Label box, Backspace edits the text and does
    not delete the node.
29. With the Delete tool, drag empty space. **Expect:** it pans instead of deleting anything.

## H. Directed and undirected

30. Build three nodes with two edges, one of them doubled (parallel). Note the weights.
31. Click "Directed". **Expect:** a dialog explains that each edge becomes two directed edges.
    Click Cancel: the switch jumps back to Undirected and nothing changes.
32. Click "Directed" again and Convert. **Expect:** every edge now has an arrowhead; each pair
    between two nodes shows two lines (one each way) with the same weight, kept apart; the status
    shows the doubled edge count. Click an arrowed edge: the panel shows "n1 → n3".
33. Change one weight of a reverse pair, then add one extra edge between two nodes (pointing one
    way only). Click "Undirected". **Expect:** a dialog asks first. After Convert a second dialog
    lists warnings: one for the pair with different weights, one for the edge without a reverse.
    Arrowheads disappear. Equal-weight pairs were merged into one line.
34. With an empty graph (no edges), click Directed. **Expect:** it switches at once, no dialog.

## I. Save

35. Rename the graph to `my:map*?` and press Enter. Click Save. **Expect:** a file downloads called
    `my_map__.json`, and the status shows "Saved my_map__.json". Rename it to `???` and Save:
    the file is called `graph.json`. Rename to `CON` and Save: `CON_.json`.
36. Open the saved file in a text editor. **Expect:** readable JSON with `"format":
    "map-navigator-graph"`, your nodes, edges, `start`/`end` if set. Saving twice without changes
    gives identical files.

## J. Open

37. Click New. With nodes present **Expect:** a confirm dialog "New graph?"; Cancel keeps everything,
    New clears to an empty "Untitled" graph.
38. Click Open… and choose the file saved in step 35 (while the canvas is empty). **Expect:** it loads
    with no question, the whole graph is centred and fits in view, the status shows "Opened …",
    and the name box shows the saved name. Start/end badges and weights are back.
39. Make a change (add a node), then Open… the same file again. **Expect:** a confirm dialog warns that
    the current graph will be replaced; Cancel keeps your change, Open replaces it. Afterwards
    zoom/pan so the graph is off screen, Open again and confirm: the view re-fits to the graph.
40. Create a broken file: copy a saved file and change `"weight": 5` to `"weight": "x"`, and also
    change one edge's `"to"` to `"nope"`. Open it. **Expect:** a dialog "Could not open …" listing
    every problem with its location (e.g. `edges[0].weight`, `edges[1].to`). Your current graph is
    unchanged.
41. Open a file that is not JSON (e.g. a .txt with "hello"). **Expect:** an error dialog "Not valid
    JSON…"; nothing is loaded. Open a JSON file with other content (`{}`): the error says
    `"format" must be "map-navigator-graph"`.
42. Open a file with an unknown extra field (add `"foo": 1` at the top level). **Expect:** it loads
    after a dialog listing the warning `foo: Unknown field "foo" was dropped.`

## K. Self-loops and parallel edges from a file

43. Copy a saved file and add an edge `{"id":"eL","from":"n1","to":"n1","weight":4}` (use a real
    node id), then Open it. **Expect:** no crash; a small ring appears beside n1 with its weight;
    clicking the ring selects that edge; Delete removes it. Add a second loop on the same node: the
    two rings sit in different places. In a directed graph the loop has no arrowhead (known limit).
44. Open a file with two edges between the same pair (e.g. two `B`–`C` edges as in v1's school.map
    when converted later). **Expect:** two separate parallel lines that can be picked individually.

## L. After all of the above

45. Reload the page. **Expect:** it starts with an empty graph (nothing is saved automatically, by
    design in M2). No errors in the browser console during any step above.
