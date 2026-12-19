(() => {
  'use strict';

  const view = document.getElementById('view');
  const context = view.getContext('2d');
  const trend = document.getElementById('trend');
  const heat = document.createElement('canvas');
  const ink = heat.getContext('2d', {willReadFrequently: true});
  const font = ' "Microsoft YaHei", sans-serif';

  function densityMap(points) {
    const width = heat.width = Math.max(16, Math.round(view.width * .28));
    const height = heat.height = Math.max(16, Math.round(view.height * .28));
    const radius = Math.max(6, Math.min(width, height) * .154);
    for (const person of points) {
      const x = person.x * width;
      const y = person.y * height;
      const gradient = ink.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, 'rgba(0,0,0,.30)');
      gradient.addColorStop(.5, 'rgba(0,0,0,.13)');
      gradient.addColorStop(1, 'transparent');
      ink.fillStyle = gradient;
      ink.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    const pixels = ink.getImageData(0, 0, width, height);
    const palette = [[23,94,197], [0,150,195], [10,194,144], [250,223,80], [250,117,41], [211,42,25]];
    for (let i = 0; i < pixels.data.length; i += 4) {
      const alpha = pixels.data[i + 3];
      if (!alpha) continue;
      const position = Math.min(palette.length - 1.001, alpha / 36);
      const start = Math.floor(position);
      for (let k = 0; k < 3; k++) {
        pixels.data[i + k] = palette[start][k] * (1 + start - position) +
          palette[start + 1][k] * (position - start);
      }
      pixels.data[i + 3] = Math.min(160, alpha * 1.38);
    }
    ink.putImageData(pixels, 0, 0);
    context.drawImage(heat, 0, 0, view.width, view.height);
  }

  function outline(points, closed) {
    context.beginPath();
    points.forEach(([x, y], index) => {
      if (index === 0) context.moveTo(x * view.width, y * view.height);
      else context.lineTo(x * view.width, y * view.height);
    });
    if (closed) context.closePath();
  }

  function gateLine(direction, position, unit) {
    const horizontal = ['up', 'down'].includes(direction);
    const start = horizontal ? [0, position * view.height] : [position * view.width, 0];
    const end = horizontal ? [view.width, start[1]] : [start[0], view.height];
    context.save();
    context.beginPath();
    context.moveTo(...start);
    context.lineTo(...end);
    context.strokeStyle = '#142e46bb';
    context.lineWidth = unit * 4;
    context.stroke();
    context.strokeStyle = '#fefce2';
    context.lineWidth = unit * 2.3;
    context.setLineDash([10 * unit, 5 * unit]);
    context.stroke();
    context.setLineDash([]);
    context.translate(horizontal ? .87 * view.width : start[0], horizontal ? start[1] : .37 * view.height);
    context.rotate({right: 0, down: .5, left: 1, up: 1.5}[direction] * Math.PI);
    context.fillStyle = '#163542';
    context.beginPath();
    context.arc(0, 0, 17 * unit, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    for (const [x, y] of [[-8,0],[8,0],[1,-7],[8,0],[1,7]]) context.lineTo(x * unit, y * unit);
    context.stroke();
    context.restore();
  }

  function draw(frame, options) {
    view.width = frame.width;
    view.height = frame.height;
    const unit = Math.max(.25, Math.min(frame.width / 800, frame.height / 440));
    Plaza.drawScene(context, frame);
    const people = Plaza.people(frame);
    const inside = p => Plaza.inside(p, options.zone);
    if (options.zone) {
      context.save();
      outline(options.zone, true);
      context.rect(0, 0, view.width, view.height);
      context.fillStyle = '#031f2e70';
      context.fill('evenodd');
      context.restore();
    }
    if (options.heat) {
      context.save();
      if (options.zone) {
        outline(options.zone, true);
        context.clip();
      }
      densityMap(people.filter(inside));
      context.restore();
    }
    if (options.boxes) {
      for (const person of people) {
        context.lineWidth = unit * 1.6;
        context.strokeStyle = inside(person) ? '#f6ffda' : '#a2b8bf';
        context.strokeRect((person.x - person.w / 2) * frame.width, (person.y - person.h) * frame.height,
          person.w * frame.width, person.h * frame.height);
      }
    }
    if (options.gate) gateLine(options.direction, options.line, unit);
    if (options.zone) {
      outline(options.zone, true);
      context.strokeStyle = '#ecff7e';
      context.lineWidth = 2.4 * unit;
      context.stroke();
    }
    if (options.edit) {
      outline(options.edit, false);
      context.strokeStyle = '#ffdf49';
      context.setLineDash([6 * unit, 4 * unit]);
      context.lineWidth = 3 * unit;
      context.stroke();
      context.setLineDash([]);
      for (const [x, y] of options.edit) {
        context.fillStyle = '#ffed9c';
        context.beginPath();
        context.arc(x * frame.width, y * frame.height, unit * 5, 0, Math.PI * 2);
        context.fill();
      }
    }
    const text = (frame.synthetic ? 'AI 合成示意' : '本机图片') + '  ·  ' + options.camera + '  ' + options.time;
    context.font = 'bold ' + Math.max(8, unit * 13) + 'px' + font;
    const length = context.measureText(text).width;
    context.fillStyle = '#102c37df';
    context.fillRect(12 * unit, 11 * unit, length + 20 * unit, 28 * unit);
    context.fillStyle = '#fff';
    context.fillText(text, 22 * unit, 30 * unit);
  }

  function chart(values, prediction, gap) {
    const ctx = trend.getContext('2d');
    const width = trend.width = Math.round((trend.clientWidth || 700) * 2);
    trend.height = 300;
    const total = gap * (values.length - 1) + (prediction ? 600 : 0);
    const peak = Math.max(5, ...values, ...(prediction || []));
    const scale = Math.ceil(peak / 5) * 5;
    const x = seconds => 75 + (width - 130) * seconds / Math.max(.01, total);
    const y = value => 235 - 190 * value / scale;
    ctx.font = '22px' + font;
    ctx.textAlign = 'right';
    for (const level of [0, .5, 1]) {
      const count = Math.floor(scale * level);
      ctx.fillStyle = '#5b717c';
      ctx.fillText(count, 61, y(count) + 7);
      ctx.fillStyle = '#d5e1e4';
      ctx.fillRect(75, y(count), width - 130, 2);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#465e68';
    ctx.fillText(values.length === 1 ? '当前图片' : '起始', 70, 279);
    const elapsed = (values.length - 1) * gap;
    if (prediction) {
      ctx.textAlign = 'right';
      ctx.fillText('+10 分钟', width - 40, 279);
      ctx.fillStyle = '#ebac5314';
      ctx.fillRect(x(elapsed), 32, x(total) - x(elapsed), 203);
      ctx.beginPath();
      ctx.moveTo(x(elapsed), y(values.at(-1)));
      prediction.forEach((value, index) => ctx.lineTo(x(elapsed + (index + 1) * 60), y(value)));
      ctx.strokeStyle = '#bf731d';
      ctx.setLineDash([12, 9]);
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.beginPath();
    values.forEach((value, i) => ctx.lineTo(x(i * gap), y(value)));
    ctx.strokeStyle = '#00786c';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 5;
    ctx.stroke();
    const currentX = x(elapsed);
    ctx.fillStyle = '#00655c';
    ctx.beginPath();
    ctx.arc(currentX, y(values.at(-1)), 7, 0, Math.PI * 2);
    ctx.fill();
    if (currentX > 200 && (!prediction || currentX < width - 210)) {
      ctx.textAlign = 'center';
      ctx.fillText('当前', currentX, 279);
    }
    ctx.textAlign = 'center';
    const label = values.at(-1) + ' 人';
    const margin = ctx.measureText(label).width / 2 + 10;
    ctx.fillText(label, Math.min(width - margin, Math.max(margin, currentX)), y(values.at(-1)) - 15);
  }
  window.CrowdPlots = {draw, chart};
})();
