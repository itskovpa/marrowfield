# Recorded movement library

Use Node 22+ at the project root. Only `--download` requests network access. The search index and recordings are independent, cached in ignored `out/mocap/`. The runtime needs neither the network nor a muscle solver.

```sh
node tools/motion-search.mjs --download
node tools/motion-search.mjs cartwheel
node tools/mocap.mjs --download
node tools/mocap.mjs walk run reach
```

If Node cannot verify the server certificate but the OS trusts it, use a recent Node with `node --use-system-ca tools/mocap.mjs --download` and the same flag for search. Keep TLS verification enabled.

Search matches a phrase or ID in the [CMU catalog](https://mocap.cs.cmu.edu/search.php?subjectnumber=%25&motion=%25). No query lists the curated entries. Of 2,435 distinct AMC IDs indexed during intake, only these 19 have pinned SHA-256 checks and tested exports. Pass any subset by name to build just those files, e.g. `out/mocap/crawl.glb`.

| Movement | Export names |
| --- | --- |
| Travel | walk, run, right-turn, stairs, crouch, crouch-backward, crawl |
| Daily activity | reach, sit-stand, pickup-carry, wave |
| Athletics | jump, hop, balance, exercise, dribble, soccer |
| Dance and acrobatics | pirouette, cartwheel |

## What survives transfer

`src/io/acclaim.mjs` accepts the selected CMU full-frame, degree-based ASF/AMC convention, not every Acclaim variant. Apply each bone's ordered rotations in its ASF basis and compose through the hierarchy. Convert [CMU units](https://mocap.cs.cmu.edu/faqs.php) to metres (0.056444 per unit). `src/motion/retarget.mjs` maps world rotations onto the body's own segment lengths, recenters horizontal travel and scales the hip trajectory by leg length. The target uses +Y up, +Z forward. Keep both sides distinct. The GLBs retain travel and original duration; they are not seamless loops. The original 120 Hz samples are baked at 60 Hz plus the final key if necessary. Check rates before adding clips: some catalog entries use 60 Hz.

Run `node tools/acclaim-check.mjs` offline for an analytic two-link test. The export command checks both upper arms, forearms, thighs and shins against source directions at **every source frame** (peak below 0.01°). It separately decodes every exported key and checks the skin against the retargeted mesh (worst below 1 mm). Both comparisons use the same source parser. Neither measures agreement with independent marker observations.

Across the 19 takes, hip-relative wrist RMS differences range from 36.5 to 93.5 mm and ankle RMS differences from 8.7 to 83.0 mm, without normalizing body size. Different proportions, fixed shoulder anchors and simplified spine motion affect endpoint paths. Feet and hands are not locked to surfaces. Props, stairs, individual finger articulation, self-collision and tissue forces are not reconstructed. Use [the comparison shorts](shorts.md#motion-capture) to inspect motion, not to infer contact.

## Source

[CMU Graphics Lab](https://mocap.cs.cmu.edu/) permits inclusion in commercial products but prohibits direct resale of motion data, including converted data. Do not commit raw recordings or generated exports. The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.
