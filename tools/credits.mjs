const models = 'https://github.com/opensim-org/opensim-models/blob/d9b05d470b1a481c222372c85b75772faf8f7792/Models/';
const atlas = [
  'Procedural shaft profiles informed by BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.',
  'https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html https://creativecommons.org/licenses/by/4.0/',
];
const muscle = [
  'Elbow strength and timing adapted to three groups from Arm26 by the OpenSim Development Team (J. Reinbolt, A. Seth, A. Habib, S. Hamner), after Kate Holzbaur.',
  `${models}Arm26/arm26.osim`,
  'Leg strength, length ratios and timing adapted for new routes from Gait2392 by D.G. Thelen, A. Seth, F.C. Anderson, S.L. Delp, J.P. Loan, M.G. Hoy, F.E. Zajac, E.L. Topp and J.M. Rosen.',
  `${models}Gait2392_Simbody/gait2392_thelen2003muscle.osim`,
  'Arm26 and Gait2392: CC BY 3.0 https://creativecommons.org/licenses/by/3.0/',
];

export function modelCredits(body, active = true) {
  const notices = active ? [...atlas, ...muscle] : [...atlas];
  if (body.humerus) notices.push('Humerus proportions adapted from paired landmark ratios in Heath Henninger, 3D models of the human scapula and humerus with defined anatomic landmarks v1.11, https://doi.org/10.5281/zenodo.19077748 CC BY 4.0 https://creativecommons.org/licenses/by/4.0/');
  return notices.join(' ');
}
