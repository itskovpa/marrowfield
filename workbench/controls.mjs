const paths = {
  reset: 'M3 5v6h6M3.3 11A9 9 0 1 1 5 18',
  folder: 'M3 17V5h6l3 3h8v3M3 19l3-8h16l-3 8z',
  save: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  pin: 'M12 22S4.5 14 4.5 9.5a7.5 7.5 0 1 1 15 0C19.5 14 12 22 12 22zM15 9.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  axis: 'M12 12V2m-3 3 3-3 3 3m-3 7 9 5m-4 1 4-1-1-4M12 12l-9 5m1-4-1 4 4 1',
  ghost: 'M15 12a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M16 5.5Q22 6 22 12t-6 6.5',
  isolate: 'M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4m-8 4v10',
  minus: 'M5 12h14', plus: 'M5 12h14m-7-7v14',
  fit: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  restart: 'M5 5v14m14 0L9 12l10-7z', play: 'M7 4v16l13-8z', pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
  bone: 'M13 7a3 3 0 1 1 6-2 3 3 0 1 1-2 6l-6 6a3 3 0 1 1-6 2 3 3 0 1 1 2-6z',
  wrist: 'M4 5l6-2 1 7-7 1zM14 4l6 1-1 5h-5zM4 14l6-1v7H5zM13 13l7 1-1 6-6 1z',
  finger: 'M5 20l5-6m2-3 4-5m2-2 1-1M3 18l4 4m1-10 4 4m-2-7 4 4m0-9 4 4',
};

export function icon(name) {
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(namespace, 'path');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}

export function makeTree(nav, parts, select) {
  const buttons = new Map();
  const groups = new Map();
  const areas = { head: 'Head & neck', trunk: 'Trunk', arm: 'Arm', hand: 'Hand', leg: 'Leg', foot: 'Foot' };
  for (const [area, title] of Object.entries(areas)) {
    const items = parts.filter(part => part.area === area);
    const details = document.createElement('details');
    const label = document.createElement('summary');
    const count = document.createElement('small');
    count.textContent = items.length;
    label.append(icon(area === 'hand' ? 'wrist' : area === 'foot' ? 'finger' : 'bone'), title, count);
    details.append(label);
    nav.append(details);
    groups.set(area, details);
    let previous;
    for (const { id, name, group } of items) {
      if (group !== previous && group !== title) {
        const heading = document.createElement('h3');
        heading.className = 'group';
        heading.textContent = group;
        details.append(heading);
      }
      previous = group;
      const button = document.createElement('button');
      button.textContent = name;
      button.onclick = () => select(id);
      details.append(button);
      buttons.set(id, button);
    }
  }
  return part => {
    for (const [id, button] of buttons) button.setAttribute('aria-current', id === part.id);
    groups.get(part.area).open = true;
    const button = buttons.get(part.id);
    const box = button.getBoundingClientRect(), panel = nav.getBoundingClientRect();
    if (box.top < panel.top) nav.scrollTop += box.top - panel.top;
    else if (box.bottom > panel.bottom) nav.scrollTop += box.bottom - panel.bottom;
  };
}

export function slider(parent, id, label, unit, step, change) {
  const control = document.createElement('div');
  control.className = 'control';
  const caption = document.createElement('label');
  caption.htmlFor = id;
  caption.textContent = label;
  const box = document.createElement('span');
  box.className = 'number';
  const number = document.createElement('input');
  number.type = 'number';
  number.step = 'any';
  number.setAttribute('aria-label', `${label} (${unit})`);
  box.append(number, unit);
  const range = document.createElement('input');
  range.type = 'range';
  range.id = id;
  range.step = step;
  control.append(caption, box, range);
  parent.append(control);
  let current;
  range.oninput = () => change(range.valueAsNumber);
  number.onchange = () => {
    if (Number.isFinite(number.valueAsNumber)) {
      change(Math.min(+range.max, Math.max(+range.min, number.valueAsNumber)));
    }
    number.value = current;
  };
  number.onkeydown = event => { if (event.key === 'Enter') number.blur(); };
  return (value, min, max) => {
    if (min !== undefined) {
      number.min = range.min = min;
      number.max = range.max = max;
    }
    current = +value.toFixed(2);
    if (document.activeElement !== number) number.value = current;
    range.value = value;
    range.setAttribute('aria-valuetext', `${current} ${unit}`);
    range.style.setProperty('--progress', `${100 * (value - range.min) / (range.max - range.min)}%`);
  };
}
