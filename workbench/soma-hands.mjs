import { compose, rotate, transform } from '../src/geometry/frame.mjs';
import { anatomyLayers } from '../src/render/layers.mjs';
import { createRaster } from '../src/render/raster.mjs';

export function handControls(el, rig, live, redraw) {
  const curls = [Array(5).fill(.24), Array(5).fill(.24)];
  const canvas = el('palm'), raster = createRaster(canvas);
  const names = ['Thumb','Index','Middle','Ring','Little'];
  const parts = ['left','right'].map(side => rig.parts.filter(p => p.side === side && p.area === 'hand'));
  let side = 0, yaw = -.3, pitch = -.18, drawLayers;
  const title = () => side ? 'Right' : 'Left';
  el('handInput').hidden = !live;
  const sliders = names.map((name,i) => {
    const label = document.createElement('label');
    const slider = document.createElement('input'), output = document.createElement('output');
    Object.assign(slider, { type: 'range', min: 0, max: 100, step: 1 });
    label.append((i+1)+' · '+name, slider, output);
    el('curls').append(label);
    slider.oninput = () => {
      curls[side][i] = +slider.value/100;
      el('axis').value = title()+':'+name.toLowerCase()+'Mcp';
      refresh();
    };
    return { slider, output };
  });
  function refresh() {
    el('handSide').textContent = title()+' · H';
    el('handLabel').textContent = title()+' hand';
    sliders.forEach(({slider,output},i) => {
      slider.value = Math.round(100*curls[side][i]);
      output.value = slider.value+'%';
    });
    redraw();
  }
  el('handSide').onclick = () => {
    side = 1-side;
    el('axis').value = el('axis').value.replace(/^(Left|Right):/, title()+':');
    refresh();
  };
  el('handZoom').onclick = () => {
    el('detail').hidden = !el('detail').hidden;
    el('handZoom').setAttribute('aria-pressed', !el('detail').hidden);
    redraw();
  };
  canvas.onpointerdown = e => canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove = e => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    yaw += e.movementX*.015;
    pitch += e.movementY*.015;
    redraw();
  };
  el('grip').onclick = () => { curls[side].fill(1); refresh(); };
  el('openHand').onclick = () => { curls[side].fill(0); refresh(); };
  function key(k) {
    if (k === 'h' || k === 'v') el(k === 'h' ? 'handSide' : 'handZoom').click();
    else if (!live || el('handInput').disabled) return false;
    else if (k === 'g' || k === 'o') el(k === 'g' ? 'grip' : 'openHand').click();
    else if (/^[1-5]$/.test(k)) {
      const { slider } = sliders[+k-1];
      slider.value = +slider.value >= 50 ? 0 : 100;
      slider.oninput();
    } else return false;
    return true;
  }
  function draw(frames, mode, enabled) {
    el('handInput').disabled = !enabled;
    if (el('detail').hidden) return;
    drawLayers ??= anatomyLayers(rig);
    const width = Math.max(1, Math.round(canvas.clientWidth*Math.min(devicePixelRatio,1.5)));
    const h = frames[title().toLowerCase()+':hand'];
    const center = transform(h, [0,-rig.body.forearmM-.078,.024]);
    // Stabilize the inspection camera in the solved wrist frame.
    const view = [h[0],h[4],h[8],0, h[1],h[5],h[9],0, h[2],h[6],h[10],0];
    transform(view, center).forEach((value,i) => view[4*i+3] = -value);
    if (side) for (let k=0;k<4;k++) view[k] *= -1;
    const camera = compose(rotate([1,0,0],pitch),compose(rotate([0,1,0],yaw),view));
    raster.begin(width,width);
    drawLayers((mesh,frame,color) => raster.draw(mesh,compose(camera,frame),width/.24,color,1),
      frames,0,mode,parts[side]);
    raster.finish();
  }
  function reset() {
    for (const hand of curls) hand.fill(.24);
    refresh();
  }
  return { curls, draw, reset, key };
}
