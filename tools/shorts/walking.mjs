import { buildBody } from '../../src/anatomy/body.mjs';
import { buildRig } from '../../src/anatomy/rig.mjs';
import { fallSurface, walkingFrames } from '../../src/anatomy/walking.mjs';
import { anatomyLayers } from '../../src/render/layers.mjs';
import { locomotion } from '../../src/motion/locomotion.mjs';
import { recoveryController } from '../../src/motion/recovery.mjs';
import { stance } from '../../src/motion/stance.mjs';
import { walkingView } from '../../src/render/walking.mjs';
import { createStudio, mint, amber } from './studio.mjs';
import { navigationView } from '../../src/render/navigation.mjs';
import { initialBypass, trainedBypass } from '../../src/training/corridor.mjs';

export function navigationStory(recipe) {
  const rig = buildRig(buildBody(recipe.body)), studio = createStudio();
  const stage = new OffscreenCanvas(1080, 1000), view = navigationView(stage, rig);
  const cuts = [
    ['Path blocked', 'The first walker stops.', 'Its route is too narrow.'],
    ['A wider route', 'Same barrier, new foot targets.', 'The walker shifts sideways.'],
    ['Around the edge', 'The muscles drive each step.', 'The floor supplies the grip.'],
    ['Back on track', 'The walker returns to the line', 'and brakes at the goal.'],
  ];
  let previous = -1;
  return time => {
    const index = Math.floor(time / 3), phase = time % 3;
    if (previous < 0 || time < previous || (previous < 3 && index)) {
      view.reset(748, 'walk', 'detour', index ? trainedBypass : initialBypass);
    }
    previous = time;
    Object.assign(view.camera, { yaw: [2.4, 2.92, 3.8, 2.05][index],
      tilt: [.52, .66, 1, .32][index], zoom: [.51, .67, .72, .9][index] });
    const s = view.draw([3.8, 4.8, 7.8, 12.5][index] + phase * [1, 1, 1.1, 1.65][index], 1080, 1000);
    studio.begin();
    studio.context.drawImage(stage, 0, 90, 1080, 910, 0, 446, 1080, 910);
    studio.text(index ? 'Trained' : 'Before training', 86, 416, 40, index ? mint : amber);
    const value = index === 3 ? s.speed.toFixed(2) + ' m/s' : 'Offset  ' + Math.abs(s.offset).toFixed(2) + ' m';
    studio.text(value, 940, 416, 40, mint, 600, 'right');
    const [title, ...lines] = cuts[index];
    return studio.finish(time, '37', title, lines, index ? mint : amber);
  };
}

export function strideStory(recipe) {
  const rig = buildRig(buildBody(recipe.body)), studio = createStudio();
  const stage = new OffscreenCanvas(1080, 1020), view = walkingView(stage, rig);
  const state = stance(rig);
  const cuts = [
    ['Muscle walk', 'The load moves from foot to foot.', 'One stays on the ground.'],
    ['Run in slow motion', 'Watch for zero foot load.', 'Both feet leave the floor.'],
    ['Brake to a stop', 'Shorter steps slow the body.', 'The muscles hold it upright.'],
    ['Remove friction', 'Keep the run command on.', 'Momentum carries the fall.'],
  ];
  let shot, tick;
  return time => {
    const index = Math.floor(time / 3), phase = time % 3;
    const target = Math.round([630, 652, 650, 645][index] + phase * [185, 84, 210, 146][index]);
    if (shot !== index || target < tick) {
      state.reset();
      state.friction = .85;
      state.travelTo(index ? 'run' : 'walk');
      tick = 0;
      shot = index;
    }
    while (tick < target) {
      if (tick === 720 && index === 2) state.travelTo(null);
      if (tick === 720 && index === 3) state.friction = 0;
      state.step();
      tick++;
    }
    studio.begin();
    Object.assign(view.camera, { guides: index < 2, zoom: index === 3 ? .85 : 1,
      tilt: .2, yaw: [1, 1.33, .85, 1.1][index], mode: !index ? 'muscles' : 'skin' });
    view.render(state, 1080, 1020);
    studio.context.drawImage(stage, 0, 348);
    const load = state.support.points.reduce((sum, p) => sum + p.normal, 0);
    const label = index === 3 ? 'Grip ' + state.friction : index === 2 ? state.mode : state.flight ? 'Airborne' : 'Foot load';
    const value = index < 2 ? Math.round(load) + ' N' : Math.abs(state.mass.vz).toFixed(2) + ' m/s';
    studio.text(label, 86, 408, 40, amber);
    studio.text(value, 940, 408, 40, mint, 600, 'right');
    const [title, ...lines] = cuts[index];
    return studio.finish(time, '36', title, lines, mint);
  };
}

export function stanceStory(recipe) {
  const rig = buildRig(buildBody(recipe.body)), studio = createStudio();
  const stage = new OffscreenCanvas(1080, 1020), view = walkingView(stage, rig);
  const state = stance(rig);
  for (let i = 0; i < 84; i++) state.step();
  const restPressure = state.support.pressure.z;
  const quad = state.muscles.pairs.find(p => p.joint.name === 'left:shin/pitch').units[1];
  const cuts = [
    ['Bend the knees', 'Watch the quadriceps pull', 'as the body lowers.'],
    ['Stay upright', 'A small push shifts pressure', 'toward the toes.'],
    ['Catch the fall', 'Triple the impulse.', 'The arms reach for the floor.'],
    ['Switch off drive', 'Muscle tension fades.', 'The legs give way under gravity.'],
  ];
  let shot, tick;
  return time => {
    const index = Math.floor(time / 3), phase = time % 3;
    const target = Math.round(30 + phase * [216, 112, 137, 147][index]);
    if (shot !== index || target < tick) {
      state.strength = 1;
      state.reset();
      tick = 0;
      shot = index;
    }
    while (tick < target) {
      if (tick === 84) {
        if (!index) state.crouch = true;
        else if (index === 3) state.strength = 0;
        else state.control.disturb('chest', 'push', 0, index === 1 ? 15 : 45);
      }
      if (tick === 370) state.crouch = false;
      state.step();
      tick++;
    }
    studio.begin();
    Object.assign(view.camera, { guides: index === 1, zoom: index === 2 ? .91 : 1,
      tilt: .21, yaw: [1.12, 1.4, 1.2, .8][index], mode: !index ? 'muscles' : 'skin' });
    view.render(state, 1080, 1020);
    studio.context.drawImage(stage, 0, 348);
    studio.text(['Left quadriceps', '15 N·s', '45 N·s', 'Muscle drive'][index], 86, 408, 40, amber);
    const reading = !index ? Math.round(quad.tensionN) + ' N' :
      index === 1 ? 'Pressure shift ' + Math.round(1000 * (state.support.pressure.z - restPressure)) + ' mm' :
      index === 3 ? (state.strength ? 'On' : 'Off') : state.mode;
    studio.text(reading, 940, 408, 40, mint, 600, 'right');
    const [title, ...lines] = cuts[index];
    return studio.finish(time, '35', title, lines, mint);
  };
}

export function hierarchyStory(recipe) {
  const rig = buildRig(buildBody(recipe.body)), studio = createStudio();
  const stage = new OffscreenCanvas(1080, 1020), view = walkingView(stage, rig);
  const state = recoveryController(rig);
  const cuts = [
    ['Break the stride', 'Move one arm mid-run.', 'Watch the torso respond.'],
    ['Look ahead', 'A low hurdle changes', 'the next push-off.'],
    ['Brake early', 'A heavier block ahead.', 'The runner slows to a stop.'],
    ['Too late', 'Turn off the look-ahead.', 'Contact tips the runner over.'],
  ];
  let shot, tick;
  return time => {
    const index = Math.floor(time / 3), phase = time % 3;
    const target = Math.round([448, 288, 157, 265][index] + phase * [94, 68, 155, 140][index]);
    if (shot !== index || target < tick) {
      state.reset();
      state.control.anticipate = index !== 3;
      state.steer(2.7);
      if (index) state.control.field.add(index === 1 ? 'hurdle' : 'block', 3.55);
      shot = index;
      tick = 0;
    }
    while (tick < target) {
      if (!index && tick === 504) state.control.disturb('left:humerus', 'move', .8, .6);
      state.step();
      tick++;
    }
    studio.begin();
    Object.assign(view.camera, { guides: false, zoom: [.98, .87, .77, .77][index],
      tilt: [.18, .16, .28, .28][index], yaw: [.28, 1.15, 1.22, 1.22][index] });
    view.render(state, 1080, 1020);
    studio.context.drawImage(stage, 0, 348);
    const label = ['Left arm', 'Hurdle', 'Look ahead on', 'Look ahead off'][index];
    studio.text(label, 86, 408, 41, amber);
    studio.text(state.mode, 940, 408, 41, mint, 600, 'right');
    const [title, ...lines] = cuts[index];
    return studio.finish(time, '34', title, lines, mint);
  };
}

export function feedbackStory(recipe) {
  const rig = buildRig(buildBody(recipe.body)), studio = createStudio();
  const stage = new OffscreenCanvas(1080, 1020), view = walkingView(stage, rig);
  const state = recoveryController(rig);
  const cuts = [
    ['Hand speed', 'Watch the hand accelerate', 'as the arm swings forward.'],
    ['Foot speed', 'The foot slows at contact', 'while the body moves ahead.'],
    ['Side push', 'Too late to stop the drift.', 'The runner loses balance.'],
    ['Same push', 'Let the body drift sideways.', 'Adjust the next step.'],
  ];
  let shot, tick;
  return time => {
    const index = Math.floor(time / 3), phase = time % 3;
    const target = Math.round([520, 670, 491, 491][index] + phase * [94, 58, 120, 120][index]);
    if (shot !== index || target < tick) {
      state.reset();
      state.adaptive = index !== 2;
      state.steer(index === 1 ? 5 : 2.7);
      shot = index;
      tick = 0;
    }
    while (tick < target) {
      if (index >= 2 && tick === 558) state.push(20, 0);
      state.step();
      tick++;
    }
    studio.begin();
    const part = ['left:hand', 'left:foot'][index];
    Object.assign(view.camera, { part, guides: false, tilt: index >= 2 ? .38 : .18,
      yaw: [1.12, 1.4, .45, .45][index] });
    view.render(state, 1080, 1020);
    studio.context.drawImage(stage, 0, 348);
    const speed = Math.hypot(state.mass.vx, state.mass.vz).toFixed(2) + ' m/s';
    const tracked = state.momentum.parts.find(p => p.name === part);
    const label = tracked ? 'Body  ' + speed : index === 3 ? 'Feedback on' : 'Feedback off';
    const value = tracked ? Math.hypot(...tracked.velocity).toFixed(2) + ' m/s' :
      tick > 558 ? 'Push  20 N·s' : 'Before push';
    studio.text(label, 86, 408, 41, amber);
    studio.text(value, 940, 408, 41, mint, 600, 'right');
    const [title, ...lines] = cuts[index];
    return studio.finish(time, '33', title, lines, mint);
  };
}

export function iceStory(recipe) {
  const rig = buildRig(buildBody(recipe.body)), studio = createStudio();
  const stage = new OffscreenCanvas(1080, 1020), view = walkingView(stage, rig);
  const state = recoveryController(rig);
  Object.assign(view.camera, { guides: false, tilt: .21, yaw: 1.16 });
  const cuts = [
    ['With grip', 'Run, jump and keep going.', 'The foot brakes, then pushes.'],
    ['Grip lost', 'Keep running. Try to jump.', 'The next foot slips.'],
    ['Already in flight', 'Grip disappears in midair.', 'The landing turns into a slide.'],
  ];
  let shot, tick;
  return time => {
    const index = Math.floor(time / 4), target = Math.round((time % 4) * .75 * 240);
    if (shot !== index || target < tick) {
      state.reset();
      state.friction = .85;
      state.steer(2.7);
      shot = index;
      tick = 0;
    }
    while (tick < target) {
      if (tick === 240) {
        if (index === 1) state.friction = 0;
        state.jump();
      }
      if (index === 2 && state.running?.jumping && state.running.airborne) state.friction = 0;
      state.step();
      tick++;
    }
    studio.begin();
    view.render(state, 1080, 1020);
    studio.context.drawImage(stage, 0, 348);
    const color = state.friction ? mint : amber;
    studio.text('Friction  ' + state.friction.toFixed(2), 86, 408, 41, color);
    studio.text(Math.hypot(state.mass.vx, state.mass.vz).toFixed(2) + ' m/s', 940, 408, 41, color, 600, 'right');
    const [title, ...lines] = cuts[index];
    return studio.finish(time, '32', title, lines, color);
  };
}

export function runningStory(recipe, traction) {
  const rig = buildRig(buildBody(recipe.body)), studio = createStudio();
  const stage = new OffscreenCanvas(1080, 1020), view = walkingView(stage, rig);
  const state = recoveryController(rig);
  Object.assign(view.camera, { guides: false, tilt: .13, zoom: 1.09 });
  const cuts = traction ? [
    [0, 0, .66, 1.29, 'Front flip', 'The feet grip the floor', 'at takeoff and landing.'],
    [4, 0, .58, 1.29, 'No grip', 'Same attempt on a slick floor.', 'The feet slip before lift-off.'],
    [8, 0, .79, 1.29, 'Slippery landing', 'Remove grip during flight.', 'The feet can’t brake on landing.'],
  ] : [
    [0, 0, 1, .95, 'Running start', 'The legs take turns pushing.', 'Both feet leave the ground.'],
    [3, 1.9, .68, 1.38, 'Running jump', 'One longer push lifts the body.', 'The next stride carries on.'],
    [6, 2.42, .25, 1.51, 'In flight', 'Forward speed holds steady', 'for 0.45 seconds in the air.'],
    [9, 3.14, .72, .68, 'Back in stride', 'The leading knee bends', 'as the foot takes the load.'],
  ];
  let last, tick;
  return time => {
    const cut = cuts.findLast(([start]) => time >= start);
    const [start, offset, rate, yaw, title, first, second] = cut;
    const target = Math.round((offset + (time - start) * rate) * 240);
    if (last !== cut || target < tick) {
      state.reset();
      state.friction = traction && start === 4 ? 0 : .85;
      if (traction) state.practice('frontFlip');
      else state.steer(2.7);
      tick = 0;
      last = cut;
    }
    while (tick < target) {
      if (!traction && start && tick === 560) state.jump();
      if (traction && start === 8 && state.aerial?.support === 'Airborne') state.friction = 0;
      state.step();
      tick++;
    }
    studio.begin();
    view.camera.yaw = yaw;
    view.render(state, 1080, 1020);
    studio.context.drawImage(stage, 0, 348);
    const accent = traction ? amber : mint;
    const speed = Math.hypot(state.mass.vx, state.mass.vz).toFixed(2);
    studio.text(traction ? 'Friction  ' + state.friction.toFixed(2) : speed + ' m/s', 86, 408, 41, accent);
    studio.text(rate === 1 ? 'Real time' : 'Slow motion', 940, 408, 38, accent, 600, 'right');
    return studio.finish(time, traction ? '31' : '30', title, [first, second], accent);
  };
}

export function acrobaticsStory(recipe, flips) {
  const rig = buildRig(buildBody(recipe.body)), studio = createStudio();
  const canvas = new OffscreenCanvas(1080, 1020), view = walkingView(canvas, rig);
  const state = recoveryController(rig);
  view.camera.guides = false;
  view.camera.tilt = .13;
  view.camera.zoom = 1.16;
  const cuts = flips ? [
    [0, 'handstand', 1, 1.14, 'Handstand', 'The legs split on the way up.', 'Both palms stay planted.'],
    [5, 'frontFlip', .69, 1.36, 'Front somersault', 'The knees pull in.', 'The body turns faster.'],
    [8.5, 'backFlip', .71, 1.38, 'Back somersault', 'The body opens before landing.', 'The knees bend on contact.'],
  ] : [
    [0, 'jump', .66, 1.14, 'Two-foot jump', 'The arms swing back.', 'Both feet push off together.'],
    [4, 'hopLeft', .55, -.64, 'Left foot', 'Weight shifts over one foot.', 'The free knee lifts.'],
    [8, 'hopRight', .55, .72, 'Right foot', 'The other leg takes the load.', 'Watch the ankle roll down.'],
  ];
  let last, tick;
  return time => {
    const cut = cuts.findLast(([start]) => time >= start);
    const [start, name, rate, yaw, title, first, second] = cut;
    const target = 1 + Math.round((time - start) * rate * 240);
    if (cut !== last || target < tick) {
      state.reset();
      state.practice(name);
      tick = 0;
      last = cut;
    }
    while (tick < target) { state.step(); tick++; }
    studio.begin();
    view.camera.yaw = yaw + (name === 'handstand' ? -.75 * Math.sin(Math.PI * time / 5) ** 2 : 0);
    view.render(state, 1080, 1020);
    studio.context.drawImage(canvas, 0, 348);
    studio.text(rate === 1 ? 'Real time' : 'Slow motion', 86, 408, 41, flips ? amber : mint);
    return studio.finish(time, flips ? '29' : '28', title, [first, second], flips ? amber : mint);
  };
}

export function recoveryStory(recipe) {
  const rig = buildRig(buildBody(recipe.body)), studio = createStudio();
  const canvas = new OffscreenCanvas(1080, 960), view = walkingView(canvas, rig, recipe.cycle);
  const state = recoveryController(rig, recipe.cycle, recipe.clips);
  view.camera.guides = false;
  let last = -1, tick = 0;
  return time => {
    const fall = time < 7, target = Math.round((fall ? time : time - 7) * 240);
    if (last !== fall || target < tick) {
      state.reset();
      state.autoRise = true;
      if (fall) state.push(0, 70);
      else state.practice('kneel');
      last = fall;
      tick = 0;
    }
    while (tick < target) {
      if (!fall && tick >= 560 && state.getUpReady()) state.practice('rise');
      state.step();
      tick++;
    }
    studio.begin();
    view.camera.yaw = fall ? 1.12 : 0.94;
    view.camera.tilt = 0.22;
    view.camera.zoom = fall ? 1.03 : 1.16;
    view.render(state, 1080, 960);
    studio.context.drawImage(canvas, 0, 385);
    const [title, ...lines] = time < 2 ? ['Brace for impact', 'A push tips the body forward.', 'Arms reach out. Knees bend.'] :
      fall ? ['From the floor', 'The body lands face down.', 'A recorded push-up follows.'] :
      ['Half kneel', 'One foot stays in place', 'as the other knee lowers.'];
    return studio.finish(time, '27', title, lines, fall ? amber : mint);
  };
}

export function gaitStory(recipe, before, contact = false) {
  const studio = createStudio(), rig = buildRig(buildBody(recipe.body)), draw = anatomyLayers(rig);
  const state = locomotion(rig.body), after = [];
  state.steer(1);
  while (state.steps < 4 && state.time < 5) state.step();
  for (let frame = 0; frame < 90; frame++) {
    after.push({ mass: { ...state.mass }, frames: walkingFrames(rig, state, recipe.cycle) });
    for (let tick = 0; tick < 8; tick++) state.step();
  }
  const shots = contact ? [
    ['Heel strike', 'A small jolt at every step', 'travelled up to the head.', 74, 0.85, 445],
    ['Toe-off', 'The ankle keeps rotating', 'as the foot leaves the floor.', 65, 0.46, 535],
    ['Softer steps', 'The knees start to bend', 'before the heel lands.', 74, 0.64, 535],
    ['Steadier stride', 'Same walking command.', 'Watch the head and shoulders.', 20, 1.18, 580],
  ] : [
    ['Stride timing', 'Both aim for 1 metre per second.', 'Watch the feet change pace.', 75, 0.85, 450],
    ['Foot placement', 'The feet land closer together.', 'Watch the heel roll down.', 12, 0.43, 620],
    ['Arm swing', 'Watch the wrists pass the hips', 'as the opposite leg swings.', 62, 1.16, 620],
    ['Head and torso', 'The pelvis tilts as weight shifts.', 'The neck steadies the head.', 4, 1.25, 602],
  ];
  return time => {
    const shot = Math.floor(time / 3), index = Math.floor(time * 30 + 0.001) % 90;
    const [title, first, second, yaw, height, scale] = shots[shot];
    studio.begin();
    const view = studio.view([0, height, 0], scale, yaw, 0, shot === 1 ? 12 : 0);
    for (const [i, sample] of [before[index], after[index]].entries()) {
      const { x, z } = sample.mass;
      const side = (i ? 245 : -245) / scale;
      const shift = [Math.cos(yaw * Math.PI / 180) * side - x, 0, Math.sin(yaw * Math.PI / 180) * side - z];
      draw((mesh, frame, color) => view.draw(mesh, frame, color, shift), sample.frames, index, 'skin');
    }
    view.paint();
    if (shot === 1 || (contact && shot === 2)) {
      studio.context.fillStyle = '#122425';
      for (const x of [295, 785]) studio.context.fillRect(x - 100, 383, 200, 66);
    }
    studio.text('Before', 295, 430, 42, amber, 600, 'center');
    studio.text('Updated', 785, 430, 42, mint, 600, 'center');
    return studio.finish(time, contact ? '26' : '25', title, [first, second], mint);
  };
}

export function walkingStory(recipe) {
  const studio = createStudio(), rig = buildRig(buildBody(recipe.body));
  const stage = new OffscreenCanvas(1080, 960), view = walkingView(stage, rig, recipe.cycle);
  const state = locomotion(rig.body, 240, fallSurface(rig, recipe.cycle));
  const titles = [
    ['First steps', 'Each foot stays planted', 'until the heel lifts.'],
    ['Weight shift', 'Watch the ground forces', 'pass from foot to foot.'],
    ['Turning', 'The next step changes', 'where the body goes.'],
    ['Side push', 'A sideways push to the chest.', 'One step catches the fall.'],
  ];
  let last = -1, tick = 0;
  return time => {
    const shot = Math.floor(time / 3), phase = time % 3;
    const target = Math.round((phase + (shot === 3 ? 0 : 0.86)) * 240);
    if (shot !== last || target < tick) {
      state.reset();
      if (shot < 3) state.steer(shot === 2 ? 0.83 : 1, shot === 2 ? 0.72 : 0);
      last = shot;
      tick = 0;
    }
    while (tick < target) {
      if (shot === 3 && tick === 170) state.push(32, 0);
      state.step();
      tick++;
    }
    studio.begin();
    view.camera.yaw = [1.32 - 0.21 * phase, -0.18 + 0.1 * phase, -0.85, 0.18][shot];
    view.camera.tilt = [0.18, 0.37, 0.8, 0.23][shot];
    view.camera.guides = shot !== 0;
    view.camera.zoom = shot === 2 ? 1.04 : 1.12;
    view.render(state, 1080, 960);
    studio.context.drawImage(stage, 0, 385);
    if (shot === 1) {
      const load = [0, 0];
      for (const point of state.support.points) load[point.side] += point.normal;
      for (const [index, color] of [mint, amber].entries()) {
        const column = index ? 92 : 946;
        const length = load[index] * 0.52;
        studio.context.fillStyle = '#354849';
        studio.context.fillRect(column, 615, 38, 510);
        studio.context.fillStyle = color;
        studio.context.fillRect(column, 1125 - length, 38, length);
        studio.text(index ? 'Right' : 'Left', column + 19, 1185, 37, color, 600, 'center');
      }
    }
    if (shot === 3 && tick >= 170 && tick < 380) studio.text('32 N·s', 90, 534, 48, amber);
    const [title, ...lines] = titles[shot];
    return studio.finish(time, '24', title, lines, shot % 2 ? mint : amber);
  };
}
