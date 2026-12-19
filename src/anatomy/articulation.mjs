import { compose, identity, transform } from '../geometry/frame.mjs';
import { articulatedTree } from '../physics/articulated.mjs';
import { segmentLayout } from '../physics/segments.mjs';
import { poseCarpus, poseDigits } from './digits.mjs';
import { handShape } from '../motion/gesture.mjs';

const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
const mirror = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const translated = ([x, y, z]) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];

// One inertia per segment of the lab's mass model. Joint limits (rad),
// peak group torques (N m) and moment arms (m) are nominal design values.
export function articulatedBody(body) {
  const { scale: s, hip, knee, ankle, shoulder, elbow, forearmM } = body;
  const layout = segmentLayout(body), links = [], byName = {}, probes = [], feet = [];
  function link(name, parent, pivot, bind = identity) {
    const data = layout.find(p => p.name === name);
    const child = { name, parent, pivot, bind, kg: data.fraction * 72.2 * s ** 3,
      center: transform(bind, data.center), spread: data.spread, joints: [] };
    links.push(child);
    byName[name] = child;
    return child;
  }
  function axis(link, key, localAxis, rest, min, max, peak, arm, damping, positive, negative) {
    link.joints.push({ key, localAxis, pivot: link.pivot, rest, min, max, name: link.name + '/' + key,
      peak: peak * s ** 3, arm: arm * s, damping: damping * s ** 4, positive, negative });
  }
  function probe(link, local, radius, side) {
    probes.push({ link, local, radius: radius * s, side });
  }
  const pelvis = link('pelvis', null, [0, hip[1], 0]);
  const chest = link('chest', pelvis, [0, 1.097 * s, -.008 * s]);
  axis(chest, 'pitch', X, .035, -.46, .95, 220, .055, 19, 'Abdominals', 'Spinal extensors');
  axis(chest, 'roll', Z, 0, -.55, .55, 165, .06, 16, 'Right obliques', 'Left obliques');
  axis(chest, 'yaw', Y, 0, -.65, .65, 110, .05, 8, 'Left rotators', 'Right rotators');
  const head = link('head', chest, [0, 1.529 * s, -.016 * s]);
  axis(head, 'pitch', X, -.035, -.75, .85, 32, .03, 1.65, 'Neck flexors', 'Neck extensors');
  axis(head, 'roll', Z, 0, -.55, .55, 25, .026, 1.4, 'Right scalene', 'Left scalene');
  axis(head, 'yaw', Y, 0, -1.2, 1.2, 18, .023, .65, 'Left rotators', 'Right rotators');
  probe(pelvis, pelvis.center, .136);
  probe(chest, chest.center, .145);
  probe(head, head.center, .119);
  for (const [i, side] of ['left:', 'right:'].entries()) {
    const sign = i ? -1 : 1, reflect = i ? mirror : identity;
    const site = xyz => transform(reflect, xyz), outward = [0, 0, sign];
    const thigh = link(side + 'thigh', pelvis, site(hip), reflect);
    axis(thigh, 'pitch', X, -.13, -2.25, .56, 240, .048, 12, 'Gluteus maximus', 'Iliopsoas');
    axis(thigh, 'roll', outward, 0, -.42, .95, 180, .052, 11, 'Gluteus medius', 'Adductors');
    axis(thigh, 'yaw', [0, sign, 0], 0, -.65, .72, 80, .032, 4, 'External rotators', 'Internal rotators');
    const shin = link(side + 'shin', thigh, site(knee), reflect);
    axis(shin, 'pitch', X, .26, -.025, 2.45, 205, .043, 9, 'Hamstrings', 'Quadriceps');
    const foot = link(side + 'foot', shin, site(ankle), reflect);
    axis(foot, 'pitch', X, -.13, -.67, .82, 155, .046, 7, 'Plantar flexors', 'Tibialis anterior');
    axis(foot, 'roll', outward, 0, -.42, .38, 65, .028, 3, 'Invertors', 'Evertors');
    feet.push(foot);
    for (const x of [-.042, .042]) for (const z of [-.061, .157]) {
      probe(foot, site([ankle[0] + x * s, 0, z * body.footM / .25]), 0, i);
    }
    probe(foot, site([ankle[0], .04 * s, .174 * s]), .031);
    probe(thigh, thigh.center, .082);
    probe(shin, site(knee), .068);
    probe(shin, shin.center, .065);
    const bind = compose(reflect, translated(elbow));
    const arm = link(side + 'humerus', chest, site(shoulder), bind);
    axis(arm, 'roll', outward, .052, -.24, 2.65, 85, .035, 3.2, 'Middle deltoid', 'Latissimus');
    axis(arm, 'pitch', X, .08, -2.8, .83, 95, .04, 3.4, 'Posterior deltoid', 'Anterior deltoid');
    axis(arm, 'yaw', [0, sign, 0], 0, -1.2, 1.2, 47, .024, 1.2, 'External rotators', 'Internal rotators');
    const forearm = link(side + 'ulna', arm, site(elbow), bind);
    axis(forearm, 'pitch', X, -.29, -2.52, .015, 66, .033, 1.65, 'Triceps', 'Elbow flexors');
    axis(forearm, 'turn', [0, -sign, 0], 1.12, -.35, 2.9, 15, .014, .22, 'Pronators', 'Supinators');
    const hand = link(side + 'hand', forearm, transform(bind, [0, -forearmM, 0]), bind);
    axis(hand, 'pitch', X, .045, -1.1, 1.1, 14, .016, .26, 'Wrist extensors', 'Wrist flexors');
    axis(hand, 'roll', outward, 0, -.42, .55, 11, .012, .21, 'Radial deviators', 'Ulnar deviators');
    probe(chest, site(shoulder), .079);
    probe(arm, arm.center, .062);
    probe(forearm, site(elbow), .051);
    probe(forearm, forearm.center, .047);
    probe(hand, hand.center, .046);
    probe(hand, transform(bind, [0, -forearmM - .144 * s, 0]), .028);
  }
  const tree = articulatedTree(links, probes);
  const height = tree.q[1] - probes.find(p => p.side === 0).position[1];
  function reset() {
    tree.reset();
    tree.q[1] = height;
    tree.locate();
  }
  reset();
  return { ...tree, reset, byName, feet, body };
}

// Render exactly the solved rigid segments. The smaller bones inherit
// their parent's motion, with relaxed digits and interpolated carpal poses.
export function articulatedFrames(rig, model) {
  const frames = {};
  for (const link of model.links) frames[link.name] = compose(link.frame, link.bind);
  frames.jaw = frames.neck = frames.head;
  for (let i = 1; i <= 5; i++) frames['L' + i] = i <= 3 ? frames.chest : frames.pelvis;
  for (let i = 1; i <= 7; i++) frames['C' + i] = i <= 4 ? frames.head : frames.chest;
  for (const prefix of ['left:', 'right:']) {
    for (const name of ['head', 'chest', 'pelvis']) frames[prefix + name] = compose(frames[name], prefix === 'left:' ? identity : mirror);
    frames[prefix + 'girdle'] = frames[prefix + 'chest'];
    frames[prefix + 'hinge'] = frames[prefix + 'humerus'];
    frames[prefix + 'radius'] = frames[prefix + 'ulna'];
    frames[prefix + 'patella'] = frames[prefix + 'thigh'];
    poseCarpus(frames, prefix, [0, -rig.body.forearmM, 0]);
    poseDigits(rig.digits, frames, prefix, handShape(.24));
  }
  return frames;
}
