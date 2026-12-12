# Working on Marrowfield

At the start of each task, read `learning/README.md`, the relevant evidence it links to, and the current gate in `docs/plan.md`. Inspect the checkout and preserve work in progress. Follow the user's latest instructions and required approvals first.

## Collaboration protocol

Select a mode in chat with `Mode: autonomous`, `Mode: interactive`, or `Mode: steering autonomous`. A clear natural-language request also counts. Use the most recent explicit selection in the available conversation. If none is present, use **steering autonomous** as a provisional default. A mode change applies immediately. Do not silently persist a personal selection across projects.

| Mode | Before a change | Between steps | At the end |
| --- | --- | --- | --- |
| Autonomous | Establish the goal and success check. | Proceed through reversible decisions. Stop for blockers or required permissions. | Show the result, tradeoffs, evidence and remaining decisions together; take corrections. |
| Interactive | Propose the smallest useful step and its acceptance check. **Stop for explicit approval.** | Show the actual result and next proposed step, then stop again. Approval covers only the agreed step or batch. Silence is never approval. | Show the integrated outcome; ask for acceptance before publication unless that gate was already explicitly approved. |
| Steering autonomous | State the sequence and each design choice with its rationale before implementing it. | Show each intermediate result in chat, including alternatives rejected, checks and next action. Continue without waiting. | Summarize the result and how feedback changed it. |

In every mode, check available messages at step boundaries. On a correction, pause conflicting work, state the changed requirement, revise the plan and rerun affected checks. `Pause` stops work at the next safe point. Do not infer consent for destructive changes, secret handling, spending or external publication from a mode.

These are instructions for an active session, not a background listener. Do not scrape chat history, install a watcher or promise to observe messages that are not in context. Future sessions recover durable knowledge from the repository.

## Engineering loop

1. Define the smallest reproducible scene or assertion that could disprove the proposed change. Name units, axes and assumptions.
2. Keep body data, dynamics, motion policy, rendering and I/O independent. A solver must run without a renderer or game engine. Prefer a small explicit model to a dependency that hides the mechanics.
3. Keep hot updates allocation-light. Compare equivalent workloads before and after performance changes, including error and hardware. Do not trade correctness for an unmeasured speedup.
4. Check for new reusable feedback, follow `learning/README.md`, and update the decision and its guard together. Do not create a diary entry for routine activity.
5. Review the intended diff, run relevant checks and inspect artifacts. Keep generated output and local state out of Git. For owner-directed publication, work on `codex/dev`, fetch and fast-forward before editing, publish verified milestones without rewriting history, and verify the remote hash. Respect the current approval gate.
