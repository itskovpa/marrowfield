import { buildSkin } from '../../src/anatomy/skin.mjs';
import { poseRig } from '../../src/anatomy/pose.mjs';
import { compose, identity, rotate } from '../../src/geometry/frame.mjs';
import { createRaster } from '../../src/render/raster.mjs';
import { radians, stride } from '../../examples/pose.mjs';
import { createStudio, ease, mint } from './studio.mjs';

function stance(turn = 0) {
  const arm = { turn: 62 * radians, bend: 9 * radians, reach: -6 * radians, spread: 3 * radians };
  return { look: turn * radians, left: arm, right: arm };
}

function sheet(rig, skin) {
  const canvas = document.createElement('canvas');
  canvas.width = 1536;
  canvas.height = 1080;
  const context = canvas.getContext('2d');
  const backdrop = context.createRadialGradient(765, 545, 105, 765, 545, 930);
  backdrop.addColorStop(0, '#385251');
  backdrop.addColorStop(0.7, '#22383a');
  backdrop.addColorStop(1, '#132528');
  context.fillStyle = backdrop;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const layer = new OffscreenCanvas(1024, 2160);
  const raster = createRaster(layer);
  context.imageSmoothingQuality = 'high';
  for (const [index, yaw] of [15, -24, 152].entries()) {
    const detail = index === 1;
    const across = index * 512;
    if (!detail) {
      context.save();
      context.translate(across + 256, 1015);
      context.scale(1, 0.19);
      const shadow = context.createRadialGradient(0, 0, 0, 0, 0, 205);
      shadow.addColorStop(0, '#071012cf');
      shadow.addColorStop(1, '#07101200');
      context.fillStyle = shadow;
      context.fillRect(-210, -210, 420, 420);
      context.restore();
    }
    const camera = compose(rotate([1, 0, 0], detail ? 0 : 4 * radians), rotate([0, 1, 0], yaw * radians));
    camera[7] = detail ? -1.566 : -0.886;
    raster.begin(layer.width, layer.height);
    raster.draw(skin.deform(poseRig(rig, stance(detail ? 5 : -8))), camera, detail ? 3600 : 1070);
    raster.finish();
    if (detail) {
      const image = layer.getContext('2d');
      const fade = image.createRadialGradient(512, 820, 390, 512, 820, 735);
      fade.addColorStop(0, 'black');
      fade.addColorStop(1, 'transparent');
      image.save();
      image.beginPath();
      image.rect(0, 940, layer.width, layer.height - 940);
      image.clip();
      image.globalCompositeOperation = 'destination-in';
      image.fillStyle = fade;
      image.fillRect(0, 0, layer.width, layer.height);
      image.restore();
    }
    context.drawImage(layer, across, 0, 512, 1080);
  }
  return canvas;
}

export function skinStory(rig, still) {
  const skin = buildSkin(rig);
  if (still) return () => sheet(rig, skin);
  const studio = createStudio();
  return time => {
    studio.begin();
    const pose = time < 3 ? stance() : time < 6 ? stance(30 * Math.cos((time - 3) * Math.PI / 3)) : stride(time - 6);
    const frames = poseRig(rig, pose);
    if (time < 3) {
      const wipe = 310 + 1080 * ease(time, 0.4, 2.45);
      for (const [start, end, showSkin] of [[wipe, 1390, false], [310, wipe, true]]) {
        if (start === end) continue;
        const view = studio.view([0, 0.886, 0], 455, -24 + 16 * time, 0, 3);
        studio.context.save();
        studio.context.beginPath();
        studio.context.rect(0, start, 1080, end - start);
        studio.context.clip();
        if (showSkin) view.draw(skin.deform(frames), identity);
        else for (const part of rig.parts) view.draw(part, frames[part.frame]);
        view.paint();
        studio.context.restore();
      }
      if (wipe > 395 && wipe < 1300) {
        studio.context.fillStyle = mint;
        studio.context.fillRect(310, wipe - 2, 460, 4);
      }
      return studio.finish(time, '05', 'From bones to skin', [`${rig.parts.length} bones underneath.`, 'One pose for both layers.']);
    }
    const view = time < 6 ? studio.view([0, 1.57, 0], 1720, 6 - 4 * (time - 3)) :
      time < 9 ? studio.view([0.025, 1.28, 0], 755, 60 - 9 * (time - 6)) :
      studio.view([0, 0.888, 0], 450, 66 - 90 * ease(time, 9, 12), 0, 4);
    view.draw(skin.deform(frames), identity);
    view.paint();
    if (time < 6) return studio.finish(time, '05', 'Turn the head', ['The neck blends between', 'the chest and skull.'], mint);
    if (time < 9) return studio.finish(time, '05', 'Follow the joints', ['Skin bends with the rig.', 'No muscle simulation yet.']);
    return studio.finish(time, '05', 'Test the stride', ['Same walking cycle.', 'Now with the skin on.'], mint);
  };
}
