import { articulatedFrames } from '../anatomy/articulation.mjs';
import { navigator } from '../training/navigation.mjs';
import { corridor } from '../training/corridor.mjs';
import { changingGate } from '../training/gates.mjs';
import { walkingView } from './walking.mjs';

// The host uses lane coordinates. Translate its boxes to the simulator's
// starting mass center once per object so the geometry cache stays useful.
export function routeView(canvas, rig) {
  const view = walkingView(canvas, rig), meshes = new WeakMap();
  view.camera.guides = false;
  function render(model, origin, barriers, distance, width, height, density = 1) {
    const boxes = barriers.map(box => {
      if (!meshes.has(box)) meshes.set(box, { ...box, x: box.x + origin[0], z: box.z + origin[2] });
      return meshes.get(box);
    });
    const [x, y, z] = model.com.position;
    const ahead = boxes.length ? Math.max(0, Math.min(view.camera.ahead ?? 0, boxes.at(-1).z - z)) : 0;
    view.render({ mass: { x, y, z: z + ahead }, feet: [], segmentFrames: articulatedFrames(rig, model),
      lane: { x: origin[0], z: origin[2], halfWidth: 1.55, distance },
      control: { field: { boxes } } }, width, height, density);
  }
  return { camera: view.camera, render };
}

// Preserve the 30 Hz host clock even when the display skips frames.
export function navigationView(canvas, rig) {
  const view = routeView(canvas, rig);
  let scene, agent, frame, barrier, origin, distance, manual, barriers, pathEnd;
  const events = [];
  let previousGate, logged;
  function observeGate() {
    if (!scene.boxes) barriers = scene.active ? [barrier] : [];
    const gate = barriers.at(-1);
    if (gate === previousGate) return;
    let type = 'switch';
    if (!gate) type = 'clear';
    else if (!previousGate) type = 'appear';
    else if (barriers.length === 2) type = 'second';
    else if (previousGate.z !== gate.z) type = 'reopen';
    else if (gate.width >= 3.1) type = 'close';
    else if (previousGate.width >= 3.1) type = 'restore';
    events.push({ type, time: agent.result.time });
    previousGate = gate;
    if (gate) pathEnd = gate.z + 3;
  }
  function reset(seed, gait, kind, policy, reference) {
    manual = kind === 'manual';
    scene = manual ? changingGate('switch', 1, gait, Infinity) :
      ['redirect', 'cross', 'close', 'late'].includes(kind) ? changingGate(kind, 1, gait) : corridor(seed, gait, kind);
    agent = navigator(rig.body, scene.world, { ...scene.lane, reference }, policy);
    frame = 0;
    logged = events.length = 0;
    previousGate = undefined;
    origin = agent.state.model.com.position.slice();
    distance = scene.lane.distance;
    barriers = scene.boxes ?? [];
    pathEnd = Infinity;
    if (scene.box) {
      const edge = scene.box.width / 2;
      const width = kind === 'detour' ? 1.55 + edge : scene.box.width;
      barrier = { ...scene.box, width, x: kind === 'detour' ? -scene.side * (width / 2 - edge) : 0 };
    }
    return agent;
  }
  function switchSide() {
    if (!manual || agent.result.status !== 'moving' || !scene.switchSide(agent.result.time)) return false;
    manual = false;
    observeGate();
    return true;
  }
  function draw(time, width, height, density = 1) {
    while (frame < Math.round(30 * time) && agent.result.status === 'moving') {
      scene.tick(agent.result.time);
      observeGate();
      agent.advance(8);
      while (logged < agent.actions.length) events.push(agent.actions[logged++]);
      frame++;
    }
    const { state, result } = agent, { model, travel } = state;
    view.render(model, origin, barriers, distance, width, height, density);
    const last = agent.actions.at(-1)?.type;
    const mode = result.status !== 'moving' ? result.status : travel?.braking ?
      (!travel.active ? 'balancing' : travel.sideStepM ? 'sidestepping' : 'braking') :
      last === 'wait' ? 'waiting' : last === 'bypass' && result.progress < pathEnd ? 'detour' : travel?.gait ?? 'ready';
    return { mode, distance, speed: Math.hypot(model.com.velocity[0], model.com.velocity[2]),
      offset: result.across, progress: result.progress, time: result.time, events,
      canSwitch: manual && barriers.length > 0 && result.status === 'moving' };
  }
  return { camera: view.camera, reset, draw, switchSide };
}
