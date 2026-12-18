# Project memory

This is the small, current set of rules to load before work. Evidence lives in [decisions.md](decisions.md). IDs are stable; a later entry can narrow or replace an earlier one without erasing its reasoning.

| ID | Apply when | Current rule | Guard |
| --- | --- | --- | --- |
| [L001](decisions.md#l001) | Adding a new system | Expose the mechanism and units. Keep the model usable without the editor. | Run a scene headlessly. |
| [L002](decisions.md#l002) | Assigning fidelity | Prefer captured movement. Check joint signal in local frames and label inferred detail. Include the whole support chain and test what happens when grip is removed. | Check [walking and stopping](../docs/walking.md#checks-and-boundaries), [running and loss of grip](../tools/running.mjs), [takeoff and inversion](../docs/walking.md#jumps-and-acrobatics), [falls and get-ups](../docs/walking.md#floor-practice), [active stance](../docs/balance.md#checks-and-boundaries), [limb paths](../docs/mocap.md), [hands](../docs/hands.md#checks), [handoff](../docs/target.md#regional-handoff), [surface error](../docs/target.md#replay-checks) and [export](../docs/animation.md#check-the-result). |
| [L003](decisions.md#l003) | Adding an ability | Change a physical input with explicit scope, duration and limits. | Replay the same scene outside each scope and compare with baseline. |
| [L004](decisions.md#l004) | Working with the owner | Honor the chosen review cadence and incorporate corrections before the next dependent change. | Use the [mode table](../AGENTS.md#collaboration-protocol). |
| [L005](decisions.md#l005) | Changing solver cadence or stiffness | Compare time steps on the same scene, including low inertia and high stiffness. | `node tools/lift-check.mjs` for [convergence and handoffs](../docs/study.md#reuse-and-reproduce), then [sweep passive releases](../docs/workbench.md#mechanics-and-checks). |
| [L006](decisions.md#l006) | Considering external data or code | Adapt compatible parameters; separate model estimates from measurements. Review rights per file. | [Reference intake](../docs/references.md#before-a-reference-can-ship), [calibration](../docs/references.md#opensim-muscle-parameters) and rebuild without inputs. |
| [L007](decisions.md#l007) | Refining joint surfaces | Test transformed meshes and named attachment regions, not just silhouettes or aligned pivots. | `node tools/proximity.mjs`, `node tools/humerus.mjs`, bilateral [crossing probes](../docs/workbench.md#checking-for-intersections) and [whole-arm fit checks](../docs/references.md#whole-arm-registration). |
| [L008](decisions.md#l008) | Making a visible development change | Preserve the before state and make a short, annotated vertical clip at the milestone. Keep media local for review. | [Clip workflow](../docs/shorts.md#next-milestone): check claims, muted playback and encoded files. |
| [L009](decisions.md#l009) | Expanding a rig | Separate shared shape IDs from side-specific pose and selection IDs. Validate the composed skeleton, not only individual limbs. | `node tools/body.mjs --sweep` and a mirrored edit round trip. |
| [L010](decisions.md#l010) | Binding a visible surface | Fit one continuous skin after assembly. Check connectivity, enclosure, tissue response and visible joins separately in motion and at rest. | `node tools/character.mjs --sweep`, `node tools/enclosure.mjs --full`, [rest fit](../docs/tissue.md#rest-fit), [hand checks](../docs/hands.md#checks) and [multi-view poses](../docs/workbench.md#skin-preview). |
| [L011](decisions.md#l011) | Interpreting a downstream milestone | Build through its prerequisites in order. Never substitute the appearance of the endpoint for the mechanisms underneath. | Trace an input to the final output and interrupt each coupling. Check [regional muscle coverage](../docs/musculature.md#checks) separately from force production. Report missing links explicitly. |

## Updating the memory

1. Read the relevant rule **before** choosing an approach. Ask whether the correction applies to one asset, one game, or the toolkit. Keep one-off preferences local.
2. Distill a reusable correction or measurement into an entry using the [template](template.md). Use `owner direction`, `experiment` or `hypothesis` to distinguish evidence from inference. A proposal is not an approved preference.
3. Amend an existing rule if its scope and meaning are unchanged; add evidence instead of duplicates. For a reversal, add a new ID, cross-link `supersedes` and `replaced by`, and remove the obsolete rule from the active table. Resolve ambiguous conflicts with the owner.
4. Turn the lesson into a guard: a reproducible check, engine invariant, benchmark scene or explicit review step. Link it here. Revisit the guard on the next related task. At milestones, merge duplicates and prune stale hypotheses from the active table.

**Public repository:** publish only project-safe abstractions. Never store transcripts, personal details, account data, private assets, credentials, local paths or private conversation links. If a lesson cannot be safely generalized, leave it out and ask before sharing it.
