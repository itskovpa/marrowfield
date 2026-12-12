# Marrowfield

A physics-first toolkit for procedural characters and interactive 3D worlds. The first experiment is a human skeleton lifting its forearm. Change the build, apply a load partway through a recorded action, and watch the same joint return to the clip.

**Design rule:** record motion when the outcome is known; spend simulation time where the player can change it. A character has one body definition, not separate animation and physics versions.

## Project map

- [Development plan](docs/plan.md) — the first experiment, anatomy layers, runtime, worlds, and acceptance gates.
- [Working modes](AGENTS.md) — how to request autonomous, interactive, or steering work.
- [Project memory](learning/README.md) — the current principles, why they exist, and what would change them.

This is a game-development project, not a medical model. Body proportions and mechanical properties start as explicit, editable approximations. The plan distinguishes those approximations from anatomy still to be researched and validated.
