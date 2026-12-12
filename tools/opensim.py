import hashlib
import json
import math
import sys
import xml.etree.ElementTree as xml
from collections import Counter
from pathlib import Path


BASE = 'https://raw.githubusercontent.com/opensim-org/opensim-models/d9b05d470b1a481c222372c85b75772faf8f7792/Models/'
SOURCES = {
    'arm26': ('Arm26/arm26.osim', 'e2224d0044eb393b05d64926c3fa1682c451a9adc7f510e5517ef9958d3d41b9', 6, (32, 0, 0)),
    'gait2392': ('Gait2392_Simbody/gait2392_thelen2003muscle.osim',
                 '3af1ca20aa87bc88b0b8cd54f2504331afa2aa03537cc868f1175fa1f50f3c0f', 92, (288, 26, 8)),
}


def numbers(element, field, size=None):
    values = [float(value) for value in element.findtext(field).split()]
    if not values or (size and len(values) != size) or not all(map(math.isfinite, values)):
        raise ValueError(f'Invalid {element.tag}/{field}')
    return values


def curve(element):
    if element.tag == 'Constant':
        return {'type': element.tag, 'value': float(element.findtext('value'))}
    if element.tag == 'LinearFunction':
        return {'type': element.tag, 'coefficients': numbers(element, 'coefficients', 2)}
    if element.tag != 'SimmSpline':
        raise ValueError(f'Unsupported function {element.tag}')
    inputs = numbers(element, 'x')
    if any(first >= second for first, second in zip(inputs, inputs[1:])):
        raise ValueError('Unordered spline knots')
    return {'type': element.tag, 'inputs': inputs, 'outputs': numbers(element, 'y', len(inputs))}


def joint_record(joint):
    frames = {frame.get('name'): {'body': frame.findtext('socket_parent'),
                                 'translationM': numbers(frame, 'translation', 3),
                                 'orientationRad': numbers(frame, 'orientation', 3)}
              for frame in joint.findall('frames/PhysicalOffsetFrame')}
    return {
        'type': joint.tag,
        'parent': frames[joint.findtext('socket_parent_frame')],
        'child': frames[joint.findtext('socket_child_frame')],
        'coordinates': {item.get('name'): {'default': float(item.findtext('default_value')),
                                           'range': numbers(item, 'range', 2)}
                        for item in joint.findall('coordinates/Coordinate')},
        'axes': [{'name': axis.get('name'), 'coordinates': axis.findtext('coordinates').split(),
                  'axis': numbers(axis, 'axis', 3), 'function': curve(axis[-1])}
                 for axis in joint.findall('SpatialTransform/TransformAxis')],
    }


def wrap_record(frame, shape):
    record = {'body': frame, 'type': shape.tag, 'active': shape.findtext('active') == 'true',
              'quadrant': shape.findtext('quadrant'), 'translationM': numbers(shape, 'translation', 3),
              'rotationRad': numbers(shape, 'xyz_body_rotation', 3)}
    if shape.tag == 'WrapCylinder':
        record.update(radiusM=float(shape.findtext('radius')), lengthM=float(shape.findtext('length')))
    elif shape.tag == 'WrapEllipsoid':
        record['dimensionsM'] = numbers(shape, 'dimensions', 3)
    else:
        raise ValueError(f'Unsupported wrap {shape.tag}')
    return record


def point_record(point, bodies, coordinates):
    def coordinate(field):
        key = point.findtext(field)
        if key not in coordinates:
            raise ValueError(f'Unknown path coordinate {key}')
        return key

    body = point.findtext('socket_parent_frame')
    if body not in bodies:
        raise ValueError(f'Unknown path frame {body}')
    record = {'name': point.get('name'), 'type': point.tag, 'body': body}
    if point.tag == 'MovingPathPoint':
        record['locationFunctions'] = {
            axis: {'coordinate': coordinate(f'socket_{axis}_coordinate'),
                   'function': curve(point.find(f'{axis}_location')[0])} for axis in 'xyz'}
    else:
        record['locationM'] = numbers(point, 'location', 3)
        if point.tag == 'ConditionalPathPoint':
            record.update(coordinate=coordinate('socket_coordinate'), rangeRad=numbers(point, 'range', 2))
        elif point.tag != 'PathPoint':
            raise ValueError(f'Unsupported path point {point.tag}')
    return record


def muscle_record(muscle, bodies, coordinates, wraps):
    if muscle.tag != 'Thelen2003Muscle':
        raise ValueError(f'Unsupported actuator {muscle.tag}')
    points = [point_record(point, bodies, coordinates) for point in muscle.find('GeometryPath/PathPointSet/objects')]
    routing = [{'object': item.findtext('wrap_object'), 'method': item.findtext('method'),
                'range': numbers(item, 'range', 2)} for item in muscle.findall('.//PathWrap')]
    if len(points) < 2 or any(item['object'] not in wraps for item in routing):
        raise ValueError(f'Incomplete path: {muscle.get("name")}')
    parameters = {key: float(muscle.findtext(field)) for key, field in [
        ('maxIsometricN', 'max_isometric_force'), ('optimalFiberM', 'optimal_fiber_length'),
        ('tendonSlackM', 'tendon_slack_length'), ('activationS', 'activation_time_constant'),
        ('deactivationS', 'deactivation_time_constant')]}
    if min(parameters.values()) <= 0:
        raise ValueError(f'Nonpositive muscle parameter: {muscle.get("name")}')
    return {**parameters, 'pennationRad': float(muscle.findtext('pennation_angle_at_optimal')),
            'points': points, 'wraps': routing}


def extract(folder, source, digest, count, point_counts):
    raw = (folder / Path(source).name).read_bytes()
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError(f'Unreviewed source: {source}. Check revision and original bytes.')
    document = xml.fromstring(raw)
    model = document.find('Model')
    if (document.get('Version'), model.findtext('length_units'), model.findtext('force_units')) != ('40000', 'meters', 'N'):
        raise ValueError('Unexpected OpenSim format or units')
    bodies, wraps = {}, {}
    for body in model.findall('BodySet/objects/Body'):
        frame = '/bodyset/' + body.get('name')
        bodies[frame] = {'massKg': float(body.findtext('mass')), 'centerM': numbers(body, 'mass_center', 3),
                         'inertiaKgM2': numbers(body, 'inertia', 6)}
        for shape in body.findall('WrapObjectSet/objects/*'):
            wraps[shape.get('name')] = wrap_record(frame, shape)
    joints = {item.get('name'): joint_record(item) for item in model.find('JointSet/objects')}
    coordinates = {f'/jointset/{name}/{key}' for name, joint in joints.items() for key in joint['coordinates']}
    muscles = {item.get('name'): muscle_record(item, bodies, coordinates, wraps) for item in model.find('ForceSet/objects')}
    kinds = Counter(point['type'] for muscle in muscles.values() for point in muscle['points'])
    if len(muscles) != count or (kinds['PathPoint'], kinds['ConditionalPathPoint'], kinds['MovingPathPoint']) != point_counts:
        raise ValueError(f'Incomplete muscle inventory for {source}')
    return {'model': model.get('name'), 'source': BASE + source, 'sha256': digest,
            'credits': model.findtext('credits'), 'publications': model.findtext('publications'),
            'license': 'https://creativecommons.org/licenses/by/3.0/',
            'changes': 'Marrowfield numeric selection in source-local frames; no meshes or solver.',
            'bodies': bodies, 'joints': joints, 'wraps': wraps, 'muscles': muscles}


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit('Usage: python tools/opensim.py <folder containing both pinned .osim files>')
    directory = Path(sys.argv[1])
    models = {key: extract(directory, *spec) for key, spec in SOURCES.items()}
    output = directory / 'anatomy.json'
    output.write_text(json.dumps(models, indent=2, allow_nan=False, ensure_ascii=False) + '\n', encoding='utf-8')
    for name, data in models.items():
        points = sum(len(unit['points']) for unit in data['muscles'].values())
        print(f'{name}: {len(data["muscles"])} muscles, {points} path points, {len(data["wraps"])} wrap surfaces')
    print(output)
