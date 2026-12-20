import { buildBody } from '../src/anatomy/body.mjs';
import { buildRig } from '../src/anatomy/rig.mjs';
import { somaBinding, somaRig, somaFrame } from '../src/motion/soma.mjs';
import { walkingView } from '../src/render/walking.mjs';
import { boxGeometry } from '../src/render/obstacles.mjs';
import { compose } from '../src/geometry/frame.mjs';

const el = id => document.getElementById(id);
const { body, hz, bodies, rest, axes, boxes, frames, imported, detour, carry, mass, duty, distance, freight, route,
  case: isCase } = JSON.parse(el('data').textContent);
const rig = somaRig(buildRig(buildBody(body))), bind = somaBinding(rig, bodies, rest, axes);
const canvas = el('stage'), { camera, render } = walkingView(canvas, rig);
function triangles(vertices, faces) {
  const mesh = { positions: [], normals: [], indices: [] };
  for (const [a,b,c] of faces) {
    const p = vertices[a], q = vertices[b], r = vertices[c];
    const [u,v,w] = q.map((n,i) => n-p[i]), [x,y,z] = r.map((n,i) => n-p[i]);
    const normal = [w*x-u*z,u*y-v*x,v*z-w*y];
    const length = Math.hypot(...normal);
    if (!length) continue;
    for (const [x,y,z] of [p,q,r]) {
      mesh.positions.push(y,z,x);
      mesh.normals.push(...normal.map(n => n/length));
      mesh.indices.push(mesh.indices.length);
    }
  }
  return mesh;
}
const objects = boxes.map(({ name, half: [x,y,z], pose, moving, door, color: tint, vertices, faces }) => {
  const mesh = vertices ? triangles(vertices,faces) : boxGeometry({ width: 2*y, height: 2*z, depth: 2*x });
  const container = name.startsWith('Container');
  if (container) {
    for (let i=0; i<mesh.colors.length; i+=3) {
      mesh.colors.splice(i, 3, ...(mesh.colors[i] === 255 ? [78,124,134] : [51,86,98]));
    }
  } else if (name !== 'freight' && !name.startsWith('Crate')) delete mesh.colors;
  if (freight) {
    if (name === 'case') tint = [252,139,49];
    if (name === 'leaf') tint = [52,141,147];
    if (name === 'pull') tint = [255,201,87];
    if (name.startsWith('DoorFrame')) tint = [170,191,191];
  }
  const color = name === 'cargo' || moving ? (name === 'beam' ? [240,116,43] : [255,192,60]) :
    ['table','start','finish'].includes(name) ? [111,155,167] :
    name.startsWith('leg') ? [62,93,106] : [46,73,83];
  return { name, mesh, container, color: tint ?? color, x: pose[1], z: pose[0], frame: somaFrame(pose),
    door, local: moving || door ? somaFrame(pose) : null };
});
const cargo = objects.find(o => o.name === 'cargo');
const button = objects.find(o => o.name === 'reset');
const floors = boxes.filter(o => o.name === 'deck' || o.name.startsWith('Floor_'));
// Project the actual deck top below the cast shadows. Painted stripes have no thickness.
function deck(ctx, project, floor) {
  const [x,y,z] = floor.pose, [dx,dy,dz] = floor.half;
  function stripe(a,b,color) {
    ctx.beginPath();
    for (const [u,v] of [[a,x-dx],[b,x-dx],[b,x+dx],[a,x+dx]]) ctx.lineTo(...project(u,z+dz,v));
    ctx.fillStyle = color;
    ctx.fill();
  }
  stripe(y-dy,y+dy,'#263f4a');
  for (let lane=y-dy;lane<y+dy;lane+=.5) stripe(lane,lane+.006,'#304d57');
  for (const side of [-1,1]) stripe(side*1.29,side*1.32,'#cc9855');
}
const scrub = el('scrub');
const handView = carry ? 'Hands · V' : 'Table · V';
const holdLabel = freight ? 'Delay door · H' : duty ? 'Withhold reset · H' : 'Withhold ready · H';
if (carry) {
  el('title').textContent = 'Carry relay · '+Math.round(mass*1000)+' g '+(isCase ? 'case' : 'bar');
  el('angles').hidden = el('align').hidden = false;
  el('drop').hidden = !!frames;
  el('view').textContent = handView;
  if (freight) {
    el('panel').hidden = false;
    el('panel').textContent = 'Door · B';
    el('map').hidden = false;
    el('hold').textContent = holdLabel;
    el('title').textContent = 'Two-hand carry · '+mass+' kg';
  }
  if (duty) {
    el('panel').hidden = false;
    el('hold').textContent = holdLabel;
    el('title').textContent = 'Lab supply · '+Math.round(mass*1000)+' g '+duty;
  }
}
el('source').textContent = (imported ? freight ? 'Lab / Lower corridor' : 'Upper deck' : 'Test floor') +
  (frames ? ' / Replay' : ' / Live');
el('hold').hidden = !!frames;
scrub.hidden = !frames;
if (frames) scrub.max = frames.length-1;

let playing = true, dirty = true, reset = true, hold = false, close = false, panel = false, map = false;
let last = performance.now(), pending = 0, version = 0, frame, drop = false, guides = false;
function play(on) {
  playing = on;
  el('play').textContent = on ? 'Pause · P' : frame?.done ? 'Retry · P' : 'Play · P';
}
function cameraHome() {
  Object.assign(camera, { guides: false, zoom: 1, yaw: panel ? 2.4 : carry ? (close ? 2.04 : duty ? 1.66 : 1.49) : 1.77,
    tilt: carry ? (close ? .91 : .38) : close ? .58 : detour ? .67 : .32 });
  if (duty && close) Object.assign(camera, {yaw:.55, tilt:.21});
  if (freight) Object.assign(camera, { yaw: map ? 1.57 : panel ? 2.45 : close ? .58 : 1.25,
    tilt: map ? 1.4 : panel ? .51 : close ? .48 : .44 });
  dirty = true;
}
cameraHome();
el('view').onclick = () => {
  map = false;
  el('map').setAttribute('aria-pressed', false);
  panel = false;
  el('panel').setAttribute('aria-pressed', false);
  close = !close;
  cameraHome();
  el('view').textContent = close ? 'Wide · V' : handView;
};
el('panel').onclick = () => {
  map = false;
  el('map').setAttribute('aria-pressed', false);
  close = false;
  panel = !panel;
  el('panel').setAttribute('aria-pressed', panel);
  el('view').textContent = handView;
  cameraHome();
  if (panel && !freight) camera.tilt = .78;
};
el('map').onclick = () => {
  panel = close = false;
  map = !map;
  el('panel').setAttribute('aria-pressed', false);
  el('map').setAttribute('aria-pressed', map);
  el('view').textContent = handView;
  cameraHome();
};
el('restart').onclick = () => {
  version++;
  drop = false;
  if (carry) {
    hold = false;
    el('hold').setAttribute('aria-pressed', false);
    el('hold').textContent = holdLabel;
  }
  reset = true;
  pending = 0;
  play(true);
};
el('play').onclick = () => frame?.done ? el('restart').click() : play(!playing);
el('hold').onclick = () => {
  hold = !hold;
  el('hold').setAttribute('aria-pressed', hold);
  el('hold').textContent = hold ? (freight ? 'Open door · H' : duty ? 'Allow reset · H' : 'Signal ready · H') : holdLabel;
};
el('layer').onchange = () => { camera.mode = el('layer').value; dirty = true; };
el('drop').onclick = () => { drop = true; el('drop').disabled = true; };
el('align').onclick = () => {
  guides = !guides;
  el('align').setAttribute('aria-pressed', guides);
  dirty = true;
};
scrub.oninput = () => {
  reset = false;
  frame = frames[+scrub.value];
  play(false);
  draw();
};
window.onkeydown = e => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
  const id = { p:'play', v:'view', b:'panel', m:'map', h:'hold', g:'drop', t:'align', 0:'restart' }[e.key.toLowerCase()];
  if (id && !el(id).hidden) { e.preventDefault(); el(id).click(); }
};
canvas.onpointerdown = e => canvas.setPointerCapture(e.pointerId);
canvas.onpointermove = e => {
  if (!canvas.hasPointerCapture(e.pointerId)) return;
  camera.yaw += e.movementX*.009;
  camera.tilt = Math.min(1.48, Math.max(.02, camera.tilt+e.movementY*.009));
  dirty = true;
};
canvas.onwheel = e => {
  e.preventDefault();
  camera.zoom = Math.max(.45, Math.min(2.4, camera.zoom*Math.exp(-e.deltaY*.001)));
  dirty = true;
};
new ResizeObserver(() => dirty = true).observe(canvas);

function posture(ctx, project) {
  const point = ([x,y,z]) => project(y,z,x);
  ctx.save();
  for (const [i,person] of frame.people.entries()) {
    const [hip, neck, head] = ['Hips','Neck1','Head'].map(name => person.pose[bodies.indexOf(name)]);
    const [x,y,z] = hip;
    ctx.beginPath();
    ctx.setLineDash([5,4]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffffce';
    ctx.moveTo(...point(hip));
    ctx.lineTo(...point([x,y,z+.84]));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.strokeStyle = i ? '#ffbd5b' : '#77fadb';
    ctx.lineWidth = 3;
    for (const joint of [hip,neck,head]) ctx.lineTo(...point(joint));
    ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.font = 'bold 15px system-ui';
    const [u,v] = point([x,y,z+.84]);
    ctx.fillText(i ? 'B' : 'A',u+5,v);
  }
  ctx.restore();
}

function draw() {
  const actors = frame.people.map(person => bind(person));
  const state = actors[0];
  state.cast = actors.map(a => a.segmentFrames);
  const root = somaFrame(frame.prop);
  if (carry) {
    for (const o of objects) if (o.local) o.frame = compose(o.door ? somaFrame(frame.door) : root,o.local);
  } else cargo.frame = root;
  let project;
  state.drawGround = (ctx, fn) => {
    project = fn;
    for (const floor of floors) deck(ctx,fn,floor);
    if (!map) return;
    ctx.save();
    ctx.beginPath();
    for (const [x,y] of route) ctx.lineTo(...fn(y,.01,x));
    ctx.lineWidth = 3;
    ctx.setLineDash([6,5]);
    ctx.strokeStyle = '#92e5cc';
    ctx.stroke();
    ctx.restore();
  };
  // Cut away tall foreground containers only in the viewer.
  const visible = objects.filter(o => !floors.some(f => f.name === o.name) &&
    !(freight && !map && cutaway(o)) &&
    (!o.container || o.x*Math.sin(camera.yaw)-o.z*Math.cos(camera.yaw) > 0));
  function cutaway(o) {
    if (close) return o.door || (!o.local && !/^(leg|start|finish)/.test(o.name));
    if (o.name.startsWith('Wall_y')) return o.x*Math.sin(camera.yaw) < 0;
    if (!panel && (o.name === 'Wall_x0_3' || o.name === 'DoorFrame_0_2' || o.name === 'lintel')) return true;
    if (/^(Wall_x0_|DoorFrame_0_|jamb)/.test(o.name)) return o.x*Math.sin(camera.yaw) < 0;
    return false;
  }
  state.control = { field: { boxes: visible } };
  state.fit = close ? [[[0,1.02,0],.42]] : actors.flatMap(({ mass: {x,z} }) =>
    [[[x,.13,z],.41],[[x,1.7,z],.45]]);
  if (carry) {
    const [x,y,z] = frame.prop;
    state.fit = close ? [[[y,z,x],.34]] : actors.flatMap(({ mass: {x,z} }) =>
      [[[x,.05,z],.41],[[x,1.8,z],.52]]);
    if (!close) state.fit.push([[y,z,x],.24]);
    if (freight) {
      const carrier = actors[0].mass;
      if (map) state.fit = route.map(([x,y]) => [[y,.3,x],1.6]);
      else if (panel) state.fit = [[[.6,1,-.3],1.36],[[2.1,1,-.5],1.2]];
      else if (close) state.fit = [[[y,z-.05,x],.45]];
      else {
        state.fit = [[[carrier.x,.05,carrier.z],.45],[[carrier.x,1.8,carrier.z],.58],[[y,z,x],.4]];
        const w = Math.max(0, Math.min(1,(1.6-x)/2));
        if (w) state.fit.push([[y+(actors[1].mass.x-y)*w,1,x+(actors[1].mass.z-x)*w],1.25*w]);
      }
    }
    if (duty) {
      button.frame = somaFrame([...frame.switch,1,0,0,0]);
      button.color = frame.powered ? [87,244,171] : [255,98,54];
      const [u,v,w] = frame.switch;
      if (panel) state.fit = [[[v,w,u],.32]];
      else if (close) state.fit = [[[y,z+.035,x],.205]];
      else state.fit.push([[v,w,u],.32]);
    }
  }
  if (detour && !close) {
    const weight = Math.max(0, Math.min(1, (actors[1].mass.z-.65)/.8));
    state.fit.push([[-.25*weight,.4,2*weight],.63*weight]);
  }
  render(state, canvas.clientWidth, canvas.clientHeight, Math.min(devicePixelRatio,1.25));
  el('time').textContent = frame.time.toFixed(2)+' s';
  el('status').textContent = freight && panel && !frame.done && !frame.hold && frame.status !== 'Grip lost' ?
    (frame.slide >= 1.90 ? 'Door clear' : 'Opening door') : duty && panel ? (frame.powered ? 'Power restored' :
    frame.progress ? 'Holding reset' : 'Breaker offline') : frame.status;
  if (carry) {
    if (guides && !close && !panel) posture(canvas.getContext('2d'), project);
    frame.posture.forEach(([height,lean,tilt,offset],i) => {
      const cells = el('angles').rows[i+1].cells;
      cells[1].textContent = lean.toFixed(1)+'°';
      cells[2].textContent = tilt.toFixed(1)+'°';
      cells[3].textContent = Math.round(offset*1000)+' mm';
      cells[4].textContent = Math.round(height*100)+' cm';
    });
    el('travel').textContent = 'Height '+(frame.prop[2]*100).toFixed(1)+' cm';
    el('impulses').textContent = 'Lift  A '+frame.force[0].toFixed(2)+' N  /  B '+frame.force[1].toFixed(2)+' N';
    if (freight) {
      el('impulses').textContent = 'R '+frame.force[0].toFixed(1)+' N   L '+frame.force[1].toFixed(1)+' N';
      el('travel').textContent = 'Door '+Math.min(100,Math.round(frame.slide/2.01*100))+'% · '+
        Math.max(0,route.at(-1)[0]-frame.prop[0]).toFixed(1)+' m to stand';
    }
    if (duty) {
      el('impulses').textContent = frame.powered ? 'B · Power restored' :
        'B · Reset '+(frame.progress*3).toFixed(2)+' / 3 s';
      el('travel').textContent = frame.stocked ? 'A · Stocked' :
        'A · '+distance.toFixed(2)+' m route · '+frame.force[0].toFixed(2)+' N lift';
    }
    el('drop').disabled = drop || frame.done;
    el('hold').disabled = frame.done || !frame.canHold;
    dirty = false;
    return;
  }
  el('travel').textContent = 'Parcel '+(100*frame.prop[0]).toFixed(1)+' cm';
  el('impulses').textContent = 'A / B  '+frame.impulse.map(n => n.toFixed(2)).join(' / ')+' N·s';
  el('hold').disabled = frame.done || ['Sending','Returning'].includes(frame.status);
  dirty = false;
}

async function tick(now) {
  if (playing) pending = Math.min(2, pending+(now-last)*hz*Number(el('speed').value)/1000);
  last = now;
  if (reset || playing && pending >= 1) {
    const current = version;
    if (frames) {
      scrub.value = reset ? 0 : Math.min(frames.length-1, +scrub.value+Math.floor(pending));
      frame = frames[+scrub.value];
    } else {
      const next = await window.somaStep(reset ? { reset: true, hold } : { hold, drop });
      if (current !== version) return requestAnimationFrame(tick);
      frame = next;
    }
    pending = reset ? 0 : pending-(frames ? Math.floor(pending) : 1);
    reset = false;
    if (frame.done) play(false);
    dirty = true;
  }
  if (dirty && frame) draw();
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
