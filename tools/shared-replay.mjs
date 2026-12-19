import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { trafficScene } from '../src/training/traffic-scenes.mjs';
import { sharedTrial } from '../src/training/shared.mjs';
import { sharedReplay } from '../src/training/shared-replay.mjs';
import { worldFrames } from '../src/render/shared.mjs';
import { replayPose } from '../src/render/junction.mjs';

const body = buildBody(JSON.parse(await readFile('examples/lift.json')).body);
const rig = buildRig(body);
for (const hz of [240, 480]) {
  for (const kind of ['crossing', 'reopen', 'exchange', 'blind']) {
    const blind = kind === 'blind';
    const make = () => trafficScene({ kind: blind ? 'crossing' : kind });
    const scene = make();
    const options = { hz, decide: blind ? () => null : undefined };
    const trial = sharedTrial(body, scene, scene.routes, options);
    const record = sharedReplay(body, make(), options);
    assert.throws(() => record.advance(0), RangeError);
    const last = record.advance(1000);
    assert.equal(last.status, blind ? 'overlap' : 'stopped');
    assert.equal(record.advance(), last);
    assert.equal(record.frames.length, Math.ceil(last.tick * 30 / hz) + 1);
    // Compare in hindsight, so aliasing a live pose or obstacle will fail.
    for (const [j, frame] of record.frames.entries()) {
      if (j) trial.advance(hz / 30);
      const { result } = trial;
      for (const key of ['tick', 'time', 'status', 'failure', 'separation']) assert.deepEqual(frame[key], result[key]);
      assert.deepEqual(frame.boxes, scene.boxes ?? []);
      if (trial.field) {
        assert.deepEqual(frame.prop.position, trial.field.prop.position);
        assert.deepEqual(frame.prop.velocity, trial.field.prop.velocity);
        assert.deepEqual(frame.prop.rotation, trial.field.prop.rotation);
      }
      assert.equal(frame.logSize, trial.events.length + (trial.touches?.length ?? 0) +
        trial.actors.reduce((n, a) => n + a.actions.length, 0));
      for (const [i, a] of trial.actors.entries()) {
        const sample = frame.people[i];
        assert.equal(sample.x, a.result.x);
        assert.equal(sample.z, a.result.z);
        assert.equal(sample.heldBy, a.heldBy);
        assert.equal(sample.arrival, a.arrival);
        if (j % 17 === 0 || frame === last) {
          assert.deepEqual(replayPose(rig, record.cast[i], sample), worldFrames(rig, a));
        }
      }
    }
    console.log(hz, kind, record.frames.length, 'frames, terminal tick', last.tick, last.status);
  }
}
