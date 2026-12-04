# Compact graphs without giving up crossings or dragging

Review of Anchor Modeler 1.0.5, 2026-12-03, at `d8760f5`. The layout work described as unmerged in [the plan](./PLAN.md) is in this revision. The measurements below used the committed modeler, not the StarRocks working tree.

**Follow-up:** [Implementation and paired results](#implementation-and-paired-results) compares the changes with 1.0.7. The scaling experiment in the original review is not the algorithm used in the modeler.

**Recommendation:** Keep the balanced force layout for untangling. Recover space *after* untangling, where it is possible to tell whether a move actually helps. Fit disconnected groups together first; within a group, move the geometry only as far as the symbols, names and role bubbles allow. Do not run that optimizer under the pointer. For responsiveness, fix frame scheduling and avoid unnecessary SVG updates before choosing a new renderer.

## What changed, and why not just turn down the repulsion?

These are the seeded results recorded in the [stronger-springs change](https://github.com/Roenbaeck/anchor/commit/a9ac385) and the [balanced-partitions change](https://github.com/Roenbaeck/anchor/commit/381315a). Each triplet is **old simplified layout / 1.0.4 / 1.0.5**. Perimeter is relative to the old layout on the *same* model, not an area measurement.

| Model | Starts | Mean crossings | Relative perimeter | Median steps to stop |
|---|---:|---:|---:|---:|
| [Theatre](./example.xml) | 30 | 1.37 / 0.00 / 0.00 | 100 / 101 / 122% | 545 / 733 / 671 |
| [Roastery](./examples/roastery.xml) | 30 | 1.43 / 0.33 / 0.47 | 100 / 100 / 120% | 546 / 1220 / 613 |
| 96-construct model (three theatre copies) | 15 | 6.33 / 0.07 / 0.93 | 100 / 140 / 158% | 1375 / 1960 / 1904 |

The increase in footprint is real. So is the reason for the change: after adding 30 attributes to one anchor and then one more, worst centroid drift fell from **3827 to 40 model pixels** across the recorded starts. Reverting the force or adding a pull toward the screen center is a poor trade: the first risks bringing drift back; the second can disguise it and fight a user's placement.

Three details of the current algorithm matter:

- **It starts with useful information.** [Placement](./app/Placement.js#L69) respects supplied coordinates, can reuse previous ones, puts related entities in connection order, ties near their participants, and new attributes on an owner ring. On a fresh model the entity circle's radius grows with the *total* number of entities. An [attribute added interactively](./app/Model.js#L887) instead starts two normal distances from its owner at a rotating angle. Neither chooses a gap using actual label sizes.
- **A role is a particle, not just a line.** The [solver](./modules/LayoutEngine.js#L297) moves visible constructs **and** one charged particle per role (default charge 4 versus 1 for constructs). The particle is attracted to both endpoints, straightened, and repels other particles. This helps untangle edges indirectly; there is no crossing count or label-clearance constraint in the force. [RoleView](./app/view/RoleView.js#L91) uses the **particle position as the quadratic control point**. The [bubble and role name](./app/Role.js#L104) sit on the curve at `(start + 2 * control + end) / 4`. Measuring endpoint chords, or treating the control as a point on the curve, scores the wrong drawing.
- **The size knob changes the physics.** With default normal distance `D = 30`, the [grid cells](./modules/LayoutEngine.js#L202) are `15D = 450` units wide. The solver calculates individual repulsions *within* a cell; two nearby particles across a boundary get the aggregate treatment instead. Between cells, the push is proportional to the other cell's charge and the receiving particle's charge, scaled by 0.25. Cell size is now stable, damping is 8%, and the speed limit starts at `D` and cools after 1500 steps. Reducing `D` changes spring strength (`1/D^3`), the grid and the speed limit together. It does not scale text, glyphs or hit targets.

Every remote group pushes, including unrelated groups with no spring between them. At a hub, the pull from incident roles is divided by degree, while adding a leaf also adds a charge-4 role. **Balance is essential; the particular far-force strength is not an invariant.** As a cheap comparison, sweep just the existing long-range multiplier (e.g. 0.25, 0.20, 0.15), keeping the balanced formula, fixed cell size, damping and starts identical. Do not select a new default on size alone: make it beat 1.0.5 on labelled footprint without losing crossings, crowded-hub settling or drift. This sweep is proposed, not measured here.

## How much space is actually recoverable?

I loaded each bundled XML through the [normal placement path](./app/Actions.js#L439) at 1280 x 800, with default settings and names visible. Neither file supplied positions or pins. I stepped the current solver to equilibrium (360 steps for theatre, 401 for roastery), drew it, and replayed the settled geometry in memory. These are **one ordinary start per file**, not new estimates of the historical random-start averages.

For an unpinned group, try scaling all endpoint **and control** coordinates by positive horizontal and vertical factors. This cannot create or remove a crossing between curve centerlines: applying the same affine transform to the three points transforms the entire quadratic. But the glyphs and text must stay full size. In both examples **a blanket 10% shrink in each direction introduced five new box overlaps and two new curve/box contacts**. Zoom-to-fit or uniformly smaller symbols would conceal this problem, not solve it.

| Model | Original visible bounds | Accepted trial | Area saved | Foreign box overlaps | Foreign curve/box contacts | Interior curve crossings |
|---|---:|---:|---:|---:|---:|---:|
| Theatre | 707 x 1195 | 707 x 1165 | 2.5% | 13 to 6 | 12 to 9 | 1 to 1 |
| Roastery | 1003 x 729 | 937 x 711 | 8.9% | 10 to 6 | 6 to 5 | 1 to 1 |

**What was tested:** Try each axis from 100% down to 85% in 2.5-point steps. Keep text size; try the existing label position and its horizontal/vertical reflections about its construct or bubble. Try widest labels first, up to three passes, preferring no *new* conflicting pairs, then fewer conflicts, then the original side. Keep the smallest footprint with no new pair. Theatre accepted factors `(1, .975)`; roastery `(.925, .975)`; each moved six label boxes. Bounds include paths, glyphs, role bubbles and text, not the viewport or key-route overlay.

Box tests used browser-measured, axis-aligned rectangles of different constructs; curve/box tests used quadratic centerlines against rectangles other than the role's own and its endpoints'. Interior crossings were checked by subdividing the curves at both 0.1 and 0.025 model-unit tolerance, excluding endpoint touches. These are geometry probes, not a usability test: thick strokes, touch clearance, crossing angles and key routes still need checking. **The tighter theatre case is the useful result:** one crowded neighborhood can limit a whole-graph squeeze, even when there is whitespace elsewhere.

## Why large graphs update slowly

I timed the committed page in Chromium 150 on Windows, at 1280 x 800. The test was a connected chain of 8, 32 or 80 anchors, each with four leaf attributes, with a binary tie between consecutive anchors. Initial positions were an eight-column serpentine grid, spacing 220, leaves at radius 55, ties at the midpoints. Names were on; there were no key routes. The model was fitted once; the miniature used its normal 50-frame interval. One layout step and one draw ran per animation frame. Each row pools two loads, discarding the first 25 frames of each and sampling the next 100. File loading and post-load checks were outside the timing.

| Visible particles (roles included) | Layout call, ms p50 / p95 | Draw call, ms p50 / p95 | Frame interval, ms p50 / p95 | Intervals over 25 ms |
|---|---:|---:|---:|---:|
| 93 (46 roles) | 1.0 / 1.4 | 0.8 / 1.2 | 17.6 / 18.3 | 0 / 200 |
| 381 (190 roles) | 4.0 / 7.0 | 3.0 / 4.6 | 17.9 / 36.0 | 48 / 200 |
| 957 (478 roles) | 9.0 / 16.6 | 6.0 / 9.9 | 35.5 / 70.3 | 166 / 200 |
| Same 957, skip drawing | 4.7 / 10.9 | omitted | 17.7 / 18.2 | 0 / 200 |

The last row is a diagnostic, not a usable renderer. The draw call measures JavaScript and any synchronous browser work, **not** all later style, paint and compositing. Frame interval includes scheduling, is not input latency, and percentiles of the columns are not additive. This is one machine and topology, not a backend-switch threshold. It does show why a faster force kernel **alone** is not the first fix. Conversely, even instantaneous painting would leave 1904 steps at one per 60 Hz frame taking about 32 seconds to settle.

- **Solver cost:** For `N` visible particles, `P` occupied cells and cell occupancies `k`, a step costs on the order of `N + roles + P^2 + sum(k^2)`. The [cell-pair and within-cell loops](./modules/LayoutEngine.js#L334) visit both directions. One crowded cell is quadratic; a very spread-out model with nearly one particle per cell is also quadratic. Compacting can actually make the first cost *worse*. Stopped and fixed particles still participate. The X and Y force helpers recompute the same distance, and positions are updated in place, so changing iteration order is not numerically neutral.
- **Drawing cost:** The [draw loop](./app/DrawingEngine.js#L428) scans all components, redraws every visible role even when unchanged, and calls [name placement](./app/view/ComponentView.js#L82) for visible components when names are on. Name placement scans neighboring edges. [Key routes](./app/DrawingEngine.js#L408) rebuild and sort their stop lists on a draw; miniature refreshes traverse a second SVG and read its bounds. The 957-particle model had 4473 SVG elements across the two views. Model-visible does not mean on screen.
- **A scheduling issue worth fixing independently:** [Start](./app/DrawingEngine.js#L89) remembers the first frame ID, but the [next-frame request](./app/DrawingEngine.js#L140) does not replace it. With an in-memory frame queue I ran callback 1, paused, and resumed before callback 2 fired: callbacks **2 and 3** were then pending. This can start two loops. Keep one current request, clear it on entry, and invalidate stale callbacks on stop/restart. Separately, [adding a component](./app/Model.js#L244) scans neighbors and refreshes the whole list; batch those refreshes on bulk import if loading, rather than dragging, is slow.

## Recommended implementation order

### 1. Make dragging cheap without changing the saved layout

Fix the frame ownership issue first. On mouse, pen or touch, accept the latest pointer position as authoritative and show the construct, incident curves and bubbles by the next frame. Coalesce moves; do not queue solver steps for every pointer event. [Mouse dragging](./app/EventHandler.js#L193) and [touch dragging](./app/Gestures.js#L101) currently fix the construct and call `start(true)`, which reheats the whole model. Keep the pin after release. Let the user drag *through* a crossing or into a crowded spot; the quality rules constrain the **optimizer**, never the pointer.

Update SVG by changed geometry, not by `moving` alone. Moving an endpoint dirties the path, bubble, role name, and names whose side depends on that edge. Text edits, selection, explode, theme and route edits have their own invalidations. Cache route order until it changes. Pan a settled graph by its viewBox; update the miniature's viewport separately from its contents, skip hidden miniature work, and flush the final positions at rest. Cull drawing by padded *curve and label bounds*, not merely by endpoints; do not remove offscreen particles from the physics.

For a drag or small edit, wake the incident roles, one or two graph hops and nearby spatial cells. Keep the outer boundary at its previous positions **without changing any user pin flags**; expand only if a displaced neighbor or a conflicting curve reaches it. Seed from the current drawing, not from scratch. On release, relax the patch on a time budget; pan/zoom while paused must remain redraw-only. Play/Randomize can still request global layout.

### 2. Compact the result, not the viewport

Run this on a fresh layout or an explicit **Compact** action, not silently on opening an already arranged model or after every drag. Keep the current drawing as the fallback; cancel on new input.

1. **Pack separate connected components.** Lay them out independently, then translate free groups into empty space using their padded bounds, including curves and labels. Keep pinned groups as obstacles; treat a visible key route spanning two groups as a connection for this pass. Translating an intact group preserves its internal drawing; non-overlapping padded bounds prevent crossings between groups. This removes whitespace for which there is no connecting edge to pull the groups back together.
2. **Within a connected component, try the guarded scale and label choices above.** With one pin, scale about that pin; with multiple pins, skip a whole-component transform unless it fixes every pin exactly. Reject new occlusions, illegible short edges or overly acute crossing angles. Keep label choices stable across frames. Never count fewer visible labels, implosion, smaller fonts or a different zoom as compaction.
3. **When one crowded spot blocks the scale, work locally.** Keep anchors, nexuses, ties, shared knots and non-leaf attributes as the connected core. For a pendant attribute, try the largest free angular gap around its owner, closer radial positions, or swapping two *visual* slots. Preserve model/role/key ordering. For a crossing in the core, try a small tie or control-point move. Score only the changed curves and their spatial neighbors: first fewer proper crossings, then fewer obstructions, then smaller labelled bounds/shorter edges, then less movement from the user's arrangement. Keep the best feasible candidate, including doing nothing. Use bounded idle batches, not an all-edge-pairs test every frame.

There is a limit to one ring. Even ignoring labels, 100 glyph centers spaced only 24 units apart on a circle need radius `24 / (2 sin(pi/100))`, about **382**. For a crowded anchor, try staggered sectors or rings that leave corridors for ties; check that an outer spoke does not cut through an inner glyph. Keep [implosion](./about.html) available as a user choice. For a large *new* model, lay out the connected core first, then place the leaves into free sectors and refine; do not apply that reseeding to saved or dragged positions.

**Prevent snap-back.** A compact candidate is of little value if the unmodified force immediately expands it again. Commit an accepted arrangement at rest, clear residual velocities, and use it as the reference for local relaxation. If a global run follows, apply the same guarded finish. [XML saves construct coordinates and fixation](./app/Component.js#L129); role controls start again at the midpoint on reconstruction. Verify the drawing after save/reload and undo/redo, not just before saving. Prefer deterministic reconstruction of controls and labels before considering new XML fields. Record an explicit Compact as one undoable change, never one snapshot per trial or worker update.

### 3. Scale the expensive part the measurements identify

| If profiling still shows... | Next experiment | What not to lose |
|---|---|---|
| High force cost in crowded or sparse cells | Compute `dx`, `dy` and squared distance once per interaction; reuse cell storage. Then compare the grid with a quadtree: exact nearby pairs even across cell boundaries, approximate distant cells under an opening-angle threshold. [Barnes-Hut in D3](https://d3js.org/d3-force/many-body) is a useful reference for typical `N log N` cost. | Preserve charge balance: a one-sided tree approximation is not automatically equal-and-opposite. Test mutual cell interactions, centroid drift and crowded hubs. The current [zero-distance helper](./modules/LayoutEngine.js#L227) nudges an input coordinate; use a deterministic separation vector that cannot move a pinned node. Compare changed integration order on identical starts. |
| Solver work blocks input despite bounded local steps | Move the numeric solver to a **JavaScript Web Worker**. Send topology once and later send edits/pins; exchange indexed position buffers, not component objects or SVG. Use [transferable buffers](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects), one outstanding frame, and a model/interaction revision so late results cannot undo a drag, pause or undo. | Main thread owns input, XML, undo and the latest pinned coordinates. Batch steps within a time budget; keep cooling in solver steps, not rendered frames. Keep the simpler path for small models. |
| Numeric kernels still dominate in the worker | Compare typed-array JS with a **WASM** version of the same forces or curve-intersection kernel. Cross the JS/WASM boundary once per batch; measure transfer, startup and end-to-end frame time. A [multilevel layout such as `sfdp`](https://graphviz.org/docs/layouts/sfdp/) is a separate comparison for initial placement. | [WASM](https://developer.mozilla.org/en-US/docs/WebAssembly/Guides/Concepts) is not a renderer and does not remove SVG writes. A batch layout that gives a good first picture need not be the drag solver. Ship neither unless it beats the simpler path on the corpus. |
| Paint/DOM remains the bottleneck after dirty drawing | Try **Canvas 2D for the miniature or bulk edge strokes first**. Keep SVG for interactive bubbles, selected shapes and text. Consider [OffscreenCanvas](https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas) for worker drawing, or WebGL for batched curves only if that layer is still too slow. | Preserve hit testing at zoom/touch sizes, keyboard/outline access, theme colors and crisp text. [SVG, PNG and documentation export](./app/Actions.js#L118) depend on a complete SVG; generate it on demand from the same world geometry, including culled objects. Keep an SVG fallback. |

## How to decide whether to ship

Use paired starts and identical settings against 1.0.5. Keep theatre, roastery, the historical 96-construct case, the connected 957-particle chain, disconnected islands, parallel roles, shared knots, long names/key routes, and the 30-plus-one and 100-attribute hubs. Include saved positions, mixed pins, and a real large model if available. The [existing browser regressions](https://github.com/Roenbaeck/sisula/blob/c58af19166fd360dded8a6af541099b823c0219b/examples/anchor/tools/ui-tests.js#L1244) already cover force settings, stopping, cooling, drift and pause; extend those rather than replacing them with screenshots.

| Decision | Proposed gate (targets, not measured promises) |
|---|---|
| Is it genuinely smaller and still readable? | At the **same font, visibility and zoom**, record labelled width, height, area, perimeter and scale needed to fit the usable viewport. Aim for at least 10% median area reduction on the mixed large-model set; count unchanged fallbacks. For every accepted compact move: no additional interior curve crossings or new forbidden overlaps. Count crossings away from common endpoints even for parallel roles; track edge-through-glyphs, labels, bubbles and key overlays separately. Report crossing-free fraction and p95/worst, not just mean. |
| Can the user still place things freely? | Pins move zero world units unless dragged. Measure p95 displacement outside the edited neighborhood. Exercise drag during a pending solve, release, pause/pan/zoom, explode, save/reload, undo/redo and export. No stale frame, snap-back, extra undo entry or loss of the user's chosen position. |
| Is it faster where it matters? | Replay the same pointer trace on a reference 60 Hz desktop and a touch device. On the roughly 1000-particle case, target p95 frame interval at most 20 ms on desktop and p95 input-to-visible-update at most 33 ms; measure presentation as well as JS. Record layout, draw, browser paint, allocation, time to useful layout and time to rest separately. Retain the crowded-hub drift test and distinguish natural equilibrium from stopping by cooling. |

The first useful release need not change renderer or file format: one reliable frame loop, local redraw/relaxation, and a Compact action that can decline a harmful move. Use the same measurements to decide whether the next investment belongs in placement, the force solver, or painting.

## Implementation and paired results

2026-12-04, compared with Anchor Modeler 1.0.7 (`9b5ca5c`). **Keep the existing untangler.** Reducing the long-range multiplier from 0.25 to 0.20 or 0.15 often made the examples smaller, but added crossings on some identical starts. The multiplier, springs, damping, cooling, font and glyph sizes have not been retuned.

### What Compact does

- After a completely new layout or Randomize settles, the [finishing pass](./app/CompactLayout.js) tries shortening long free ends. For a quadratic from owner `A` through control `C` to leaf `B`, it keeps the part from `A` to `t`, trying `t = .55, .70, .85`. Both the new endpoint and the new control come from subdividing the original curve. The new centerline is a **subset** of the old one; unlike moving the endpoint toward its owner in a straight line, it cannot add a crossing.
- Before accepting, it checks the displaced symbols, names and role bubbles against padded boxes, subdivided curves and displayed key routes. It preserves name sides, avoids routing the incoming curve through the relocated names, and leaves room between a leaf and its owner. Pins and key stops are not trimmed. Finally it closes **empty horizontal and vertical bands**, translating whole groups, including their controls and hidden constructs. It does not rotate a group, squeeze a font or change the zoom. Groups whose projections interlock may have no usable band.
- **Layout > Compact layout** applies the same checks to the current drawing, leaves it paused, and is undoable. An unsuccessful attempt creates no undo step. There is no automatic packing of a saved or partly positioned model. Planning is incremental (approximately 4 ms between yields, not a hard frame-time limit); input discards the plan before positions are committed.
- Saving only construct centers did not reproduce the curves on reopening. The model now stores nonzero role-control offsets from chord midpoints to the same two decimal places as construct positions. These are optional `bend`, `ownerBend` or `knotBend` attributes inside existing XML `layout` elements, not schema or key semantics. Files without bends still open with midpoint controls. The compact drawing, its pins and its bends survive save/load and undo/redo.

### How much smaller?

At 1280 x 800 with names on, we measured the bounding area of the actual SVG glyphs, role bubbles, names and quadratic paths in world coordinates, not the viewport. For each bundled file we compared ordinary placement and five identical random starts (LCG seeds 1-5, positions in the viewport) with the baseline. All 12 had the same area and crossing count as baseline **before** the finishing pass.

| Model | Ordinary area, before / after | Ordinary saving | Range over all six starts |
|---|---:|---:|---:|
| [Theatre](./example.xml) | 844,423 / 822,211 | 2.63% | 0.85-5.47% |
| [Roastery](./examples/roastery.xml) | 731,089 / 681,728 | 6.75% | 4.64-8.63% |

**Median saving: 5.32%; all 12 got smaller.** Eight of the 12 were crossing-free both before and after; the other four had one crossing each. There were no new crossing pairs, foreign box overlaps or foreign curve/box contacts. Reopening kept the crossing count on all 12. On the two ordinary automatic layouts it also kept the measured contact and overlap counts, with maximum coordinate error below 0.01 world units and only the initial history entry.

| Larger case (visible particles include roles) | Particles | Labelled area saved | Interior crossings, before / after |
|---|---:|---:|---:|
| One anchor with 100 attributes, settled | 201 | 0.00% | 3 / 3 |
| Connected chain of 80 anchors with four attributes each, settled | 957 | 1.78% | 14 / 14 |
| Three independent copies of theatre, settled | 234 | 77.57% | 3 / 3 |
| Eight separated eight-anchor chains, explicitly compacted with one pin | 744 | 89.46% | 0 / 0 |

The four-case median is **39.68%**, but most of that benefit comes from **disconnected** groups. This is not a 40% claim for a large connected model. The same three new-pair checks were zero in all four cases, and the island pin did not move. The checks used 64 segments per drawn quadratic for proper interior crossings and foreign curve/box contacts; box pairs used browser-measured rectangles. These measurements do not certify every possible model. The no-new-centerline-crossing property comes from trimming and translating, not from sampling.

### How much faster?

Dragging with mouse, pen or touch now relaxes the incident neighborhood and nearby geometry. Particles outside it still exert forces but are not integrated or temporarily pinned. The [drawing loop](./app/DrawingEngine.js) owns one animation request, suppresses unchanged SVG writes and reuses key-stop order. Play and Randomize remain global. Interaction still uses the original SVG, as do the miniature and SVG/PNG exports.

We replayed the same 121-position touch-handler trace on a visible, top-level **headless Edge 158** page on Windows at 1280 x 800. The model was the 957-particle chain above (eight-column serpentine grid, spacing 220, leaves at radius 55), fitted once with names on. The pointer moved anchor 36 on a sinusoidal trace; the global comparison ran the same model without dragging. Each result pools 100 measured frame intervals from each of two fresh loads, after 20 warm-up frames, alternating baseline and working versions.

| Metric (ms) | 1.0.7 p50 / p95 | New p50 / p95 |
|---|---:|---:|
| Drag: frame interval | 66.6 / 116.7 | **16.7 / 33.8** |
| Drag: solver call | 15.1 / 30.6 | 1.4 / 4.1 |
| Drag: draw call | 9.1 / 12.9 | 1.7 / 4.2 |
| Drag: input handler to matching SVG transform | 61.4 / 108.3 | **19.1 / 38.3** |
| Global run: solver call | 14.6 / 25.1 | 9.4 / 20.0 |
| Global run: frame interval | 50.1 / 83.6 | **50.0 / 83.4** |

The unpinned far-end anchor moved **887 world units** during the baseline drag and **zero** with local relaxation. The new median drag interval fits a 60 Hz frame; the **20 ms p95 frame target was not met**, nor was the 33 ms input target even at the SVG-write stage. That last metric is not hardware input-to-screen latency. Global frame intervals barely changed despite cheaper force calculations. These are synthetic desktop measurements, not physical touch-device timings.

The complete browser suite passed: **76 tests and 163 golden observations**, including the crowded-hub guard, frame cancellation, local dragging, saved/partial placement, name clearance, undo/redo and exports. To repeat the regressions from a sibling Sisula checkout on Windows: `.\examples\anchor\tools\ui-check.ps1 -Anchor ..\anchor`. A worker, WASM, a quadtree, more aggressive connected-core compaction and a different renderer are **not** part of this change. For the next performance experiment, profile paint during a full global run rather than assuming a faster numeric kernel will fix it.
