import { articulatedFrames } from '../anatomy/articulation.mjs';
import { navigator } from '../training/navigation.mjs';
import { corridor } from '../training/corridor.mjs';
import { walkingView } from './walking.mjs';

// Preserve the host clock while scrubbing forward, even at low display rates.
export function navigationView(canvas, rig) {
  const view = walkingView(canvas, rig);
  view.camera.guides = false;
  let scene, agent, frame, barrier, origin, distance;
  function reset(seed, gait, kind, policy) {
    scene = corridor(seed, gait, kind);
    agent = navigator(rig.body, scene.world, scene.lane, policy);
    frame = 0;
    origin = agent.state.model.com.position.slice();
    distance = scene.lane.distance;
    const edge = scene.box.width / 2;
    const width = kind === 'detour' ? 1.55 + edge : scene.box.width;
    barrier = { ...scene.box, z: scene.box.z + origin[2], width,
      x: kind === 'detour' ? -scene.side * (width / 2 - edge) : 0 };
    return agent;
  }
  function draw(time, width, height, density = 1) {
    while (frame < Math.round(30 * time) && agent.result.status === 'moving') {
      scene.tick(agent.result.time);
      agent.advance(8);
      frame++;
    }
    const { state, result } = agent, { model } = state;
    const [x, y, z] = model.com.position;
    const ahead = scene.active ? Math.max(0, Math.min(view.camera.ahead ?? 0, barrier.z - z)) : 0;
    view.render({ mass: { x, y, z: z + ahead }, feet: [], segmentFrames: articulatedFrames(rig, model),
      control: { field: { boxes: scene.active ? [barrier] : [] } } }, width, height, density);
    const last = agent.actions.at(-1)?.type;
    const mode = result.status !== 'moving' ? result.status : state.travel?.braking ?
      (state.travel.active ? 'braking' : 'balancing') : last === 'wait' ? 'waiting' :
      last === 'bypass' && result.progress < scene.box.z + 3 ? 'detour' : state.travel?.gait ?? 'ready';
    return { mode, distance, speed: Math.hypot(model.com.velocity[0], model.com.velocity[2]),
      offset: x - origin[0], progress: result.progress, time: result.time };
  }
  return { camera: view.camera, reset, draw };
}
