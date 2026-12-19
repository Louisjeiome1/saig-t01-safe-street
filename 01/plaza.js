(() => {
  'use strict';

  // The generator only draws the exercise. All counting, including the exercise,
  // uses the same anonymous boxes and region logic as an uploaded sequence.
  const width = 1280;
  const height = 660;
  const sceneSize = {quiet: [3, 6], busy: [7, 10], show: [9, 12], queue: [11, 13]};
  const coats = ['#326f84', '#e2aa50', '#6b596e', '#307962', '#ae604d', '#e9e4d3', '#40546a'];
  const floor = document.createElement('canvas');
  floor.width = width;
  floor.height = height;

  function oval(ctx, x, y, rx, ry, color, angle = 0) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
    ctx.fill();
  }

  function paintPlaza() {
    const ctx = floor.getContext('2d');
    const light = ctx.createLinearGradient(0, 0, width, height);
    light.addColorStop(0, '#cfdbd7');
    light.addColorStop(1, '#a3b6b4');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#758f902e';
    for (let row = 0; row < 22; row++) {
      for (let col = -1; col < 21; col++) {
        ctx.strokeRect(col * 64 + row % 2 * 32, row * 32, 64, 32);
      }
    }
    for (const y of [68, 583]) {
      ctx.fillStyle = '#819b98';
      ctx.fillRect(0, y, width, 7);
      ctx.fillStyle = '#f6e2b7';
      ctx.fillRect(0, y + 10, width, 4);
    }
    for (let x = 48; x < width; x += 63) {
      ctx.fillStyle = '#e7eee7aa';
      ctx.fillRect(x, 333, 26, 5);
    }
    for (const y of [16, 640]) {
      for (let x = 36; x < width; x += 158) {
        ctx.fillStyle = '#385452';
        ctx.fillRect(x + 50, y - 16, 73, 30);
        ctx.fillStyle = '#94734b';
        for (let i = 0; i < 4; i++) ctx.fillRect(x + 48, y - 16 + 7 * i, 74, 5);
        oval(ctx, x + 17, y + 15, 48, 28, '#19323230', .4);
        oval(ctx, x, y, 42, 42, '#355f52');
        for (let i = 0; i < 11; i++) {
          const angle = i * 2.4;
          oval(ctx, x + 27 * Math.cos(angle), y + 24 * Math.sin(angle), 18, 19,
            ['#507657', '#5d8762', '#396f54', '#769260'][i % 4]);
        }
        oval(ctx, x - 5, y - 9, 24, 22, '#6d9569');
      }
    }
    for (const x of [10, 1230]) {
      ctx.fillStyle = '#f8fcf346';
      for (let i = 0; i < 10; i++) ctx.fillRect(x, 102 + 48 * i, 38, 28);
    }
  }

  function exercise(key) {
    const [rows, columns] = sceneSize[key];
    const frames = [];
    for (let tick = 0; tick <= 12; tick++) {
      const objects = [];
      for (let row = 0; row < rows; row++) {
        const sign = row % 3 === 0 ? -1 : 1;
        const phase = .018 * Math.sin(row * 6.1);
        const spread = key === 'queue' ? .64 : .92;
        for (let col = 0; col < columns; col++) {
          const stagger = Math.sin((col + 1) * 17 + row * 2.2);
          const gap = (row * 13 + col * 7) % 19;
          if (gap >= 15 && tick < (gap - 14) * 3) continue;
          const x = .5 + (col / (columns - 1) - .5) * spread + phase +
            (tick - 9) * sign * .009 + stagger * .009;
          const y = .20 + row / (rows - 1) * .65 + .013 * Math.cos(col * 4.7 + row * 2);
          if (x < .012 || x > .988) continue;
          objects.push({type: 'person', x: x - .012, y: y - .064, w: .024, h: .064,
            coat: coats[(row * 3 + col * 5) % coats.length], sign});
        }
      }
      frames.push({synthetic: true, width, height, objects});
    }
    return frames;
  }

  function drawScene(ctx, frame) {
    if (!frame.synthetic) {
      ctx.drawImage(frame.image, 0, 0, frame.width, frame.height);
      return;
    }
    ctx.drawImage(floor, 0, 0);
    for (const item of frame.objects) {
      const x = (item.x + item.w / 2) * width;
      const y = (item.y + item.h) * height;
      oval(ctx, x + 7, y + 2, 17, 6, '#14303545', .32);
      oval(ctx, x - 5, y - 8, 4, 10, '#243a43', .12);
      oval(ctx, x + 5, y - 8, 4, 10, '#253843', -.12);
      oval(ctx, x, y - 21, 14, 13, '#344f5b');
      oval(ctx, x, y - 23, 14, 12, item.coat);
      oval(ctx, x + item.sign * 2, y - 32, 8, 8, '#dbb791');
      oval(ctx, x, y - 35, 8, 7, '#2c3333');
    }
  }

  function inside(point, polygon) {
    if (!polygon) return true;
    let hit = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const [ax, ay] = polygon[i];
      const [bx, by] = polygon[j];
      const cross = (point.x - ax) * (by - ay) - (point.y - ay) * (bx - ax);
      if (Math.abs(cross) < 1e-10 &&
          point.x >= Math.min(ax, bx) - 1e-10 && point.x <= Math.max(ax, bx) + 1e-10 &&
          point.y >= Math.min(ay, by) - 1e-10 && point.y <= Math.max(ay, by) + 1e-10) return true;
      if ((ay > point.y) !== (by > point.y) &&
          point.x < (bx - ax) * (point.y - ay) / (by - ay) + ax) hit = !hit;
    }
    return hit;
  }

  function validZone(points) {
    if (!Array.isArray(points) || points.length < 3 || points.length > 30) return false;
    if (!points.every(p => Array.isArray(p) && p.length === 2 &&
        p.every(v => Number.isFinite(v) && v >= 0 && v <= 1))) return false;
    const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    let area = 0;
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < .002) return false;
      area += a[0] * b[1] - b[0] * a[1];
      for (let j = i + 2; j < points.length; j++) {
        if (i === 0 && j === points.length - 1) continue;
        const c = points[j];
        const d = points[(j + 1) % points.length];
        // Disjoint collinear edges are valid in a concave selection.
        if ([0, 1].some(axis => Math.max(a[axis], b[axis]) < Math.min(c[axis], d[axis]) ||
            Math.max(c[axis], d[axis]) < Math.min(a[axis], b[axis]))) continue;
        if (turn(a, b, c) * turn(a, b, d) <= 0 && turn(c, d, a) * turn(c, d, b) <= 0) return false;
      }
    }
    return Math.abs(area) >= .002;
  }

  function people(frame) {
    return frame.objects.filter(item => item.type === 'person').map(item => ({
      x: item.x + item.w / 2, y: item.y + item.h, w: item.w, h: item.h
    }));
  }

  // One-to-one local motion links. A change in total count alone is never a crossing.
  function countFlow(frames, line, direction, region) {
    if (frames.length < 2) return null;
    const horizontal = ['down', 'up'].includes(direction);
    const side = horizontal ? 'y' : 'x';
    const sign = ['right', 'down'].includes(direction) ? 1 : -1;
    let entering = 0;
    let leaving = 0;
    let previous = people(frames[0]);
    // A foot point touching the line must move beyond it before a crossing is counted.
    const offLine = point => Math.abs(point[side] - line) > .002;
    for (const point of previous) point.lastSide = offLine(point) ? point[side] : null;
    for (const frame of frames.slice(1)) {
      const current = people(frame);
      for (const point of current) point.lastSide = offLine(point) ? point[side] : null;
      const pairs = [];
      previous.forEach((a, i) => {
        current.forEach((b, j) => {
          const distance = Math.hypot(a.x - b.x, a.y - b.y);
          const ratio = Math.min(a.h, b.h) / Math.max(a.h, b.h);
          if (ratio > .55 && distance <= Math.min(.24, Math.max(.035, .85 * Math.max(a.h, b.h)))) {
            pairs.push({i, j, cost: distance + .04 * (1 - ratio)});
          }
        });
      });
      pairs.sort((a, b) => a.cost - b.cost);
      const usedPrevious = new Set();
      const usedCurrent = new Set();
      for (const {i, j} of pairs) {
        if (usedPrevious.has(i) || usedCurrent.has(j)) continue;
        usedPrevious.add(i);
        usedCurrent.add(j);
        const a = previous[i];
        const b = current[j];
        if (b.lastSide === null) {
          b.lastSide = a.lastSide;
          continue;
        }
        if (a.lastSide === null || (a.lastSide < line) === (b.lastSide < line)) continue;
        const factor = offLine(a) ? (line - a[side]) / (b[side] - a[side]) : 0;
        const cross = {x: a.x + factor * (b.x - a.x), y: a.y + factor * (b.y - a.y)};
        cross[side] = line;
        if (!inside(cross, region)) continue;
        if (sign * (b[side] - a[side]) > 0) entering++;
        else leaving++;
      }
      previous = current;
    }
    return {entering, leaving};
  }

  function project(values, gap) {
    if (values.length < 3 || !gap) return null;
    const data = values.slice(-20);
    const meanIndex = (data.length - 1) / 2;
    let numerator = 0;
    let denominator = 0;
    data.forEach((n, index) => {
      numerator += (index - meanIndex) * n;
      denominator += (index - meanIndex) ** 2;
    });
    const perMinute = numerator / denominator * 60 / gap;
    return Array.from({length: 10}, (_, m) => Math.max(0, Math.round(data.at(-1) + perMinute * (m + 1))));
  }

  paintPlaza();
  window.Plaza = Object.freeze({exercise, drawScene, inside, validZone, people, countFlow, project});
})();
