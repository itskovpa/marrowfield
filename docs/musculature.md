# Muscle paths from jaw to toes

Run `node tools/workbench.mjs` and open `out/muscles.html`. Orbit the lift at 3 s to compare the pectoral fan, serratus, trapezius and latissimus. Switch to the hand study and scrub through a fist. Follow the long finger tendons from the forearm across the wrist. The red and ivory colors distinguish muscle from tendon, not a measured activation signal.

## Coverage

The [axial](../src/anatomy/axial-muscles.mjs) and [limb](../src/anatomy/limb-muscles.mjs) recipes add 414 paths across both sides. The 109 distinct labels include heads and groups. Wide muscles use several adjacent strips, and different regions can reuse a label. These are **not** 414 independent muscles. Some paths add shape to groups already represented by the [48 force-producing units](tissue.md).

| Region | Paths, both sides | Examples |
| --- | ---: | --- |
| Head | 12 | Masseter, temporalis, pterygoids |
| Neck | 28 | Sternocleidomastoid, scalenes, hyoid muscles |
| Chest | 88 | Pectorals, serratus anterior, intercostals |
| Back | 44 | Trapezius, rhomboids, latissimus, multifidus |
| Abdomen | 28 | Rectus abdominis, obliques, transversus |
| Shoulder | 20 | Deltoid, rotator cuff, teres major |
| Arm | 12 | Biceps short head, triceps heads, brachioradialis |
| Forearm | 48 | Pronators, supinator, wrist, finger and thumb tendons |
| Hand | 36 | Interossei, lumbricals, thumb and little finger groups |
| Hip | 32 | Gluteals, psoas major, deep rotators |
| Thigh | 26 | Adductors, sartorius, quadriceps and hamstring paths |
| Lower leg | 22 | Soleus, fibularis, long toe flexors and extensors |
| Foot | 18 | Abductor hallucis, short toe flexors and extensors, dorsal interossei |

## Reuse and limits

Use [buildMusculature(rig)](../src/anatomy/musculature.mjs) once per body. Both ends are projected to local bone triangles. Intermediate guides follow their owner's frame. `measurePath(path, frames)` updates the path's center buffers, length in metres and thickness ratio in place. Use separate path sets for independently posed bodies. No renderer is required.

Shortening increases belly radius by a factor of `sqrt(restM / lengthM)`, bounded to 0.82–1.22. This is a shape approximation, not exact volume preservation or an estimate of neural drive. The [cover fit](tissue.md#rest-fit) binds nearby guides to the same continuous surface. During dynamic takes the change in support passes through the connective and dermal sheets; kinematic playback adds it directly to the regional offsets. No extra joint torque is applied. The animated GLBs bake the outer result, not the diagnostic tubes.

Guide locations and widths are authored estimates, not measured footprints. Bone anchors also stand in for some soft insertions. There is no general obstacle wrapping or contact between these paths. Facial expression, eye movement, diaphragm and pelvic floor are not modeled here. Deep spine, rib, hand and foot coverage remains partial.

## Checks

`node tools/musculature.mjs` checks mirrored rest shapes, triangle attachments, path emission and signed responses to making a fist, opening the jaw, leaning and turning the head. It also applies only the left pectoral response from a reach to a fixed skeleton and checks that chest skin moves.

`node tools/musculature.mjs --full` checks rest and all 361 keys each for the lift, supported kick, target kick, hand study and stride. On the default body all 92,322,140 posed path vertices were inside the main skin shell. This does not test triangle interiors, intermediate times, arbitrary edits, mutual overlap or the separate motion capture library.
