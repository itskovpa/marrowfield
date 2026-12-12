# Evidence and decisions

## L001

**Owner direction · 2026-12-12 · toolkit.** Reuse the same building blocks across games. Isolate mechanical laws and data from applications. Explicit procedural recipes make the result inspectable; a renderer may be replaced without changing what the body does. Guard: generate motion with no display. Revisit the implementation language, not the boundary, if profiling identifies a bottleneck.

## L002

**Owner direction · 2026-12-12 · animation.** Most frames need convincing playback, not a full solve. Share a pose representation and initialize the active joint from clip position and velocity. Guard: compare the entry and exit seams; the untouched skeleton must not move because a forearm became dynamic. Revisit the simulated region when a contact transfers momentum beyond it.

## L003

**Owner direction · 2026-12-12 · gameplay.** Abilities should have mechanical consequences. A change to gravity, traction or muscle capacity must specify the affected actor, place and time, and stop applying outside them. Guard: check all three boundaries and verify the original parameters survive. Revisit composition rules when overlapping effects become necessary.

## L004

**Owner direction · 2026-12-12 · collaboration.** Different tasks need different levels of review. A mode determines when to show work and wait, not whether feedback matters. Guard: an interactive step has a stated approval boundary; steering steps have a visible choice and result. The initial default is provisional, not an owner preference.
