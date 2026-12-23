# Manual test checklist: M5 import v1

Run `npm run dev` and open the local address printed by Vite. The sample pairs are in
`public/samples/`. Start in a fresh tab, then create or load a graph for replacement checks.

1. **Button and pair.** Confirm **Import v1** is next to **Open…**. Pick `home.map` and
   `home.nodes` together. Use Ctrl or Command in the file picker to select both. Check that the
   graph is fitted to the canvas and the name is `home`.
2. **Map only.** Import `test.map` alone. Expect the missing-coordinates warning and a circle
   layout after confirming. The warning identifies the absent .nodes file.
3. **Mismatched names.** Select `home.map` and `school.nodes`. Expect a filename warning. Cancel
   once, then repeat and confirm if you want to check the selected pair is used.
4. **Cancelled picker.** Start playback, pause at a step, and open then cancel the picker.
   The graph, trace and step remain available. Repeat while playing and check playback continues.
5. **Invalid selection.** With a graph and paused trace, select only a `.nodes` file, then
   try two `.map` files. Expect a selection error and the same graph and trace after dismissal.
6. **Failed import.** Create a temporary `.map` containing `a b 1` on line 1 and `c d nope`
   on line 2. Import it. Expect an error naming the file and line 2. The existing graph and
   playback remain available.
7. **Declined replacement.** With a graph and paused trace, select a valid pair and cancel the
   confirmation. Check the graph and trace remain unchanged. Repeat and confirm. Playback should
   stop, the new graph should fit the canvas, and editing should be available.
8. **Diagnostics.** Import `school.map` with `school.nodes`. Check the warning for the zero
   weight and parallel edge includes the map filename and line. Import the same files again to
   check that the picker accepts a repeated selection.
