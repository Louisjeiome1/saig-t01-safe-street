(() => {
  'use strict';

  const width = 1200;
  const height = 680;
  const horizon = 210;
  const backgrounds = new Map();
  const ink = '#183c40';

  function shape(ctx, color, path) {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(path));
  }

  function line(ctx, color, thickness, path) {
    ctx.strokeStyle = color;
    ctx.lineWidth = thickness;
    ctx.stroke(new Path2D(path));
  }

  function box(ctx, color, x, y, w, h) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }

  function oval(ctx, color, x, y, rx, ry = rx, angle = 0) {
    const path = new Path2D();
    path.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill(path);
  }

  function gradient(ctx, x, y, endX, endY, start, end) {
    const paint = ctx.createLinearGradient(x, y, endX, endY);
    paint.addColorStop(0, start);
    paint.addColorStop(1, end);
    return paint;
  }

  function skyline(ctx) {
    box(ctx, gradient(ctx, 0, 0, 0, 280, '#99d1cf', '#fff2d4'), 0, 0, width, 295);
    shape(ctx, '#fff9e5c9', 'M110 81 Q120 65 150 68 Q180 31 227 61 Q259 58 268 76 L344 81Z');
    shape(ctx, '#ffffef9c', 'M294 108 Q320 91 342 98 Q375 66 434 107Z');
    for (const [x, y, w] of [[70, 112, 103], [169, 148, 68], [224, 165, 58], [282, 130, 91], [369, 94, 70]]) {
      box(ctx, '#a2bcb2', x + 8, y - 10, w * 0.43, 14);
      box(ctx, '#d5dbc6', x, y, w, 275 - y);
      box(ctx, '#aac4ba', x + w * 0.7, y, w * 0.3, 275 - y);
      box(ctx, '#f7ecd3', x - 1, y, w + 2, 4);
      for (let row = y + 15; row < 260; row += 23) {
        for (let column = x + 7; column + 6 < x + w * 0.7; column += 16) {
          box(ctx, '#8caeaa', column, row, 8, 13);
        }
      }
    }
    for (let i = 0; i < 8; i++) {
      const x = 25 + 47 * i;
      const top = 221 + Math.sin(i * 2.3) * 13;
      box(ctx, '#627f71', x - 3, top, 6, 285 - top);
      oval(ctx, '#639c86', x, top, 39, 36);
      oval(ctx, '#93b88a', x - 13, top - 11, 30, 26);
      oval(ctx, '#b5cb8b', x - 6, top - 24, 23, 14);
    }
    box(ctx, '#9baea3', 0, 266, 380, 26);
    shape(ctx, '#fff3cf', 'M0 279 L360 272 L366 274 L0 283Z');
    line(ctx, '#547976', 2.5, 'M237 96 q7 -3 12 3 q3 -8 11 -9 M268 79 q6 -2 9 2 q4 -5 10 -6');
  }

  function pavement(ctx) {
    box(ctx, gradient(ctx, 0, 288, 0, 680, '#d7d7bb', '#f7e5c7'), 0, 288, width, 392);
    const edges = [288, 302, 322, 349, 389, 449, 542, 680];
    const project = (column, y) => 405 + column * (y - horizon) * 0.61;
    for (let row = 1; row < edges.length; row++) {
      const top = edges[row - 1];
      const bottom = edges[row];
      for (let col = -10; col < 18; col++) {
        const i = col + (row % 2) / 2;
        const x = project(i, top);
        const end = project(i, bottom);
        const shade = Math.sin(col * 31 + row * 14) > 0 ? '#fffcdf24' : '#917c5f0b';
        shape(ctx, shade, `M${x} ${top} L${project(i + 1, top)} ${top} L${project(i + 1, bottom)} ${bottom} L${end} ${bottom}Z`);
        line(ctx, '#8b917f52', 1.5, `M${x} ${top} L${end} ${bottom}`);
      }
      box(ctx, '#9e998655', 0, top, width, 1.6);
      box(ctx, '#fffbea77', 0, top + 1.6, width, 1.5);
    }
    shape(ctx, '#426a671e', 'M0 288 H1200 V363 L923 413 L328 316 H0Z');
    shape(ctx, '#4d74742b', 'M1200 418 L1200 680 H668 L970 576 L930 564Z');
    shape(ctx, '#3e726824', 'M0 364 L454 472 L389 495 L435 510 L0 642Z');
    for (let i = 1; i <= 48; i++) {
      const x = (i * 83) % 389;
      const y = 525 + 62 * Math.sin(i * 3.6) + x * 0.25;
      oval(ctx, '#3e726815', x, y, 12 + i * 0.88, 6 + i * 0.23, -0.2);
    }
    oval(ctx, '#82968a', 1060, 554, 86, 33);
    oval(ctx, '#ddd7bc', 1060, 551, 83, 31);
    oval(ctx, '#94a79a', 1060, 551, 75, 26);
    for (let i = -3; i <= 3; i++) {
      const half = Math.sqrt(16 - i * i) * 14;
      line(ctx, '#657f78', 4, `M${1060 - half} ${551 + i * 6} h${2 * half}`);
    }
    for (const [x, y, angle] of [[78, 483, 1], [98, 474, -0.5], [292, 553, 0.6],
      [403, 402, -0.4], [934, 463, -0.4], [911, 634, 0.4], [1120, 620, -0.7]]) {
      oval(ctx, '#586f5a40', x + 3, y + 4, 10, 3);
      oval(ctx, angle > 0 ? '#b77f46' : '#8a994e', x, y, 10, 4, angle);
    }
  }

  // 两面墙共享转角和地平线，窗框、墙裙和遮阳篷随墙面收窄。
  function facade(ctx, left, right, near, far, storefront, teal) {
    function y(x, base) {
      const scale = near + (far - near) * (x - left) / (right - left);
      return horizon + (base - horizon) * scale;
    }
    function panel(color, x1, x2, top, bottom) {
      shape(ctx, color, `M${x1} ${y(x1, top)} L${x2} ${y(x2, top)} L${x2} ${y(x2, bottom)} L${x1} ${y(x1, bottom)}Z`);
    }
    panel(storefront ? '#f5dfb9' : '#d3cfb5', left, right, -330, 356);
    panel('#657e71', left, right, 326, 356);
    panel('#a3a991', left, right, 322, 334);
    panel('#fff0ce', left, right, 320, 324);
    for (let i = 0; i < 6; i++) {
      panel('#97795e38', left, right, 128 + 32 * i, 130 + 32 * i);
    }
    const bays = storefront ? [794, 919, 1096, 1284] : [365, 411, 473, 551, 649, 764];
    for (let i = 1; i < bays.length; i++) {
      const span = bays[i] - bays[i - 1];
      const a = bays[i - 1] + span * 0.11;
      const b = bays[i] - span * 0.11;
      const mid = (a + b) / 2;
      const trim = span * 0.04;
      for (const [top, bottom] of [[-109, 55], [135, 303]]) {
        const door = storefront && i === 1 && top > 0;
        const sill = door ? 346 : bottom;
        const glass = gradient(ctx, mid, y(mid, top), mid, y(mid, sill), '#2e5957', '#79a69a');
        panel('#fff0ce', a - trim, b + trim, top - 6, sill + 7);
        panel('#275753', a, b, top, sill);
        panel(glass, a + trim, b - trim, top + 8, sill - 9);
        panel('#153e423d', a, b, top, top + 30);
        shape(ctx, '#cce8ce35', `M${a + trim} ${y(a, top + 77)} L${b - trim} ${y(b, top + 30)}
          V${y(b, top + 79)} L${a + trim} ${y(a, top + 126)}Z`);
        panel('#214e4b', mid - trim * 0.4, mid + trim * 0.4, top, sill);
        panel('#214e4b', a, b, top + 46, top + 51);
        panel('#ad9b7d', a - trim, b + trim, sill + 7, sill + 12);
        if (door) {
          panel('#21514f', a, b, 282, 346);
          panel('#d5aa66', b - 16, b - 12, 222, 261);
        } else if (storefront && top > 0) {
          line(ctx, ink, 2, `M${mid - 29} 162 V215`);
          oval(ctx, '#f9ca7a', mid - 29, 222, 8);
          shape(ctx, '#ffe8ae', `M${mid - 48} 222 q19 -32 38 0Z`);
        }
      }
    }
    panel('#a19680', left, right, 80, 100);
    panel('#bdb395', left, right, 76, 89);
    panel('#fff0cd', left, right, 68, 78);
    if (!storefront) return;

    panel('#76563546', left + 9, right, 112, 188);
    for (let x = left + 18, i = 0; x < right; x += 36, i++) {
      const shade = teal ? '#257a73' : '#c75e40';
      const edge = teal ? '#175851' : '#9f4534';
      const low = y(x, 145);
      const high = y(x + 36, 145);
      shape(ctx, i % 2 ? '#fff0cb' : shade, `M${x} ${y(x, 98)} L${x + 37} ${y(x + 37, 98)}
        L${x + 14} ${high} L${x - 23} ${low}Z`);
      shape(ctx, i % 2 ? '#eed9ad' : edge, `M${x - 23} ${low - 1} L${x + 14} ${high - 1}
        v11 q-18 15 -37 0Z`);
    }
  }

  function streetLamp(ctx) {
    oval(ctx, '#34585340', 317, 323, 38, 6);
    shape(ctx, '#345654', 'M281 322 L284 291 H289 L292 154 H299 L302 291 H307 L310 322Z');
    box(ctx, '#224848', 278, 315, 35, 8);
    box(ctx, '#c19c65', 285, 287, 21, 5);
    shape(ctx, '#fff2be', 'M275 118 H316 L308 157 H284Z');
    line(ctx, '#234e4c', 5, 'M275 118 H316 L308 157 H284Z M295 119 V156');
    shape(ctx, '#285654', 'M267 119 L295 93 L324 119Z M278 157 H313 L306 166 H285Z');
    oval(ctx, '#285654', 295, 94, 5);
  }

  function tree(ctx) {
    shape(ctx, '#524f3e', 'M24 370 Q56 294 49 215 L6 146 L-3 91 L20 90 L24 134 L56 169 L49 52 H81 L79 203 L135 140 L144 72 L162 83 L154 158 L88 245 Q77 327 113 370Z');
    shape(ctx, '#957655', 'M58 358 Q72 312 65 234 L136 154 L79 236 Q75 302 95 358Z');
    line(ctx, '#7c694d', 11, 'M73 236 Q156 211 187 122 M141 192 L187 173 L217 137');
    const clusters = [
      [-14, 144, 64], [56, 83, 89], [145, 108, 68], [209, 75, 65], [271, 23, 57],
      [335, -20, 61], [159, 12, 76], [67, -15, 72], [-35, 47, 87]
    ];
    for (const [x, y, r] of clusters) {
      oval(ctx, '#225d50', x, y, r, r * 0.8);
      oval(ctx, '#35785b', x + r * 0.26, y - r * 0.24, r * 0.9, r * 0.75);
      oval(ctx, '#65985e', x + r * 0.55, y - r * 0.45, r * 0.68, r * 0.52);
      for (let i = 0; i < 15; i++) {
        const px = x + r * (0.45 + Math.cos(i * 2.7) * 0.73);
        const py = y + r * (0.75 * Math.sin(i * 3.8) - 0.2);
        oval(ctx, i % 3 ? '#a6c8659e' : '#184e4388', px, py, 8, 3.8, i * 1.2);
      }
    }
  }

  function bench(ctx) {
    ctx.save();
    ctx.transform(1, 0.08, 0, 1, 45, 278);
    shape(ctx, '#36574e44', 'M-12 122 L260 122 L328 145 H13Z');
    for (const x of [21, 229]) {
      line(ctx, '#214b4b', 12, `M${x} 9 l13 73 l-14 39 M${x + 13} 82 l24 14 l2 33`);
      line(ctx, '#355d55', 8, `M${x + 24} 68 l14 -6 l20 3 v28`);
    }
    for (let i = 0; i < 3; i++) {
      const x = i * 3;
      const y = i * 22;
      box(ctx, '#754b33', x, y + 3, 254, 18);
      box(ctx, '#c78250', x, y, 254, 16);
      box(ctx, '#f0b675', x, y, 254, 2);
      for (const bolt of [20, 229]) oval(ctx, '#744d35', x + bolt, y + 8, 2.5);
    }
    shape(ctx, '#845234', 'M10 75 H265 L295 92 V104 H36 L10 86Z');
    shape(ctx, '#e1a060', 'M10 75 H265 L295 92 H36Z');
    line(ctx, '#885940', 2, 'M21 81 H274 M29 87 H284');
    ctx.restore();
  }

  function planter(ctx, x, y, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    oval(ctx, '#294e4545', 12, 1, 98, 12);
    for (let i = -5; i <= 5; i++) {
      ctx.save();
      ctx.translate(i * 8, -70);
      ctx.rotate(i * 0.26);
      const length = 106 + 24 * Math.sin(i * 8);
      const green = ['#2d6a50', '#84a651', '#1d5a49', '#58925f'][(i + 5) % 4];
      shape(ctx, green, `M0 0 Q-41 -57 0 ${-length} Q36 -69 0 0`);
      line(ctx, '#d6e29166', 2, `M0 0 L0 ${-length * 0.82}`);
      ctx.restore();
    }
    shape(ctx, '#ac573f', 'M-79 -77 H79 L63 -2 Q0 7 -64 -2Z');
    shape(ctx, '#d78054', 'M-24 -77 H79 L63 -2 Q26 2 -12 1Z');
    box(ctx, '#934632', -76, -73, 152, 8);
    box(ctx, '#e3986a', -85, -87, 170, 16);
    ctx.restore();
  }

  function bicycle(ctx) {
    oval(ctx, '#36574e35', 1010, 389, 135, 10);
    for (const x of [938, 1086]) {
      oval(ctx, '#264e4d', x, 338, 52);
      oval(ctx, '#ebe0bf', x, 338, 46);
      oval(ctx, '#b6b99e', x, 338, 43);
      for (let i = 0; i < 10; i++) {
        const angle = i * Math.PI / 5;
        line(ctx, '#f6ead1', 1.5, `M${x} 338 l${42 * Math.cos(angle)} ${42 * Math.sin(angle)}`);
      }
    }
    line(ctx, '#953f29', 8, 'M938 338 L987 277 L1006 343 L938 338 M1006 343 L1061 271 L987 277 M1086 338 L1052 248');
    line(ctx, '#21474b', 6, 'M1052 248 L1060 231 H1085 M987 277 L982 259');
    line(ctx, '#e5844e', 4, 'M987 274 L1060 268 M1006 340 L1059 271');
    line(ctx, '#563e30', 11, 'M964 258 H997');
    oval(ctx, '#234b49', 1006, 343, 13);
    line(ctx, ink, 4, 'M1006 343 L1019 357 H1031');
    shape(ctx, '#c18a52', 'M1071 242 H1126 L1117 277 H1077Z');
    line(ctx, '#f3c78d', 3, 'M1074 250 H1122 M1076 261 H1119 M1078 271 H1117');
  }

  function street(variant) {
    if (backgrounds.has(variant)) return backgrounds.get(variant);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const reverse = variant === '04';
    if (reverse) ctx.setTransform(-1, 0, 0, 1, width, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    skyline(ctx);
    pavement(ctx);
    facade(ctx, 352, 774, 0.47, 1, false, reverse);
    facade(ctx, 774, 1285, 1, 0.74, true, reverse);
    streetLamp(ctx);
    tree(ctx);
    bench(ctx);
    planter(ctx, 14, 436, 0.87);
    planter(ctx, 743, 365, 0.54);
    if (reverse) bicycle(ctx);
    planter(ctx, 1184, 443, reverse ? 0.82 : 1.25);
    ctx.resetTransform();
    backgrounds.set(variant, canvas);
    return canvas;
  }

  const jackets = [
    { light: '#f49663', main: '#dd6745', dark: '#ae442e' },
    { light: '#5ec2ab', main: '#268e7e', dark: '#11665d' },
    { light: '#f4c66d', main: '#d99938', dark: '#a46929' }
  ];

  function midpoint(a, b) {
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function figure(person, index) {
    if (person?.type !== 'person' || !person.pose) return null;
    const points = {};
    for (const [name, joint] of Object.entries(person.pose)) {
      if (Number.isFinite(joint?.[0]) && Number.isFinite(joint[1])) {
        points[name] = { x: joint[0] * width, y: joint[1] * height };
      }
    }
    if (!points.leftShoulder || !points.rightShoulder || !points.leftHip || !points.rightHip) return null;

    const shoulder = midpoint(points.leftShoulder, points.rightShoulder);
    const hip = midpoint(points.leftHip, points.rightHip);
    const length = distance(shoulder, hip);
    if (length < 1) return null;
    const span = distance(points.leftShoulder, points.rightShoulder);
    const size = Math.min(1.12, Math.max(0.52, 0.72 * span / 84 + 0.28 * length / 164));
    const angle = Math.atan2(hip.y - shoulder.y, hip.x - shoulder.x) - Math.PI / 2;
    const jacket = jackets[index % jackets.length];
    return { points, shoulder, hip, length, size, angle, jacket };
  }

  function shadow(ctx, { points, shoulder, hip, size, angle }) {
    const feet = [points.leftAnkle, points.rightAnkle].filter(Boolean);
    const bottom = Math.min(675, Math.max(hip.y, ...feet.map(foot => foot.y)) + 22 * size);
    if (Math.abs(Math.sin(angle)) > 0.76) {
      const xs = [shoulder.x, hip.x, ...feet.map(foot => foot.x)];
      const left = Math.min(...xs);
      const right = Math.max(...xs);
      oval(ctx, '#304c4740', (left + right) / 2, bottom - 17, (right - left) / 2 + 75 * size, 39 * size, angle + Math.PI / 2);
    } else {
      oval(ctx, '#304c4729', hip.x + 48 * size, bottom, 184 * size, 24 * size);
    }
    for (const foot of feet) {
      oval(ctx, '#253e393b', foot.x + 17 * size, foot.y + 21 * size, 53 * size, 10 * size);
    }
  }

  // 沿两端关节建立局部坐标，四肢从近端到远端略收窄。
  function limb(ctx, start, end, radius, tip, color, cuff = false) {
    if (!start || !end) return;
    const length = distance(start, end);
    ctx.save();
    ctx.translate(start.x, start.y);
    ctx.rotate(Math.atan2(end.y - start.y, end.x - start.x));
    const path = new Path2D();
    path.arc(0, 0, radius, Math.PI / 2, 1.5 * Math.PI);
    path.arc(length, 0, tip, -Math.PI / 2, Math.PI / 2);
    path.closePath();
    ctx.fillStyle = color;
    ctx.fill(path);
    ctx.clip(path);
    shape(ctx, '#143b3c24', `M${-radius} ${radius * 0.55} L${length + tip} ${tip * 0.55} V${radius} H${-radius}Z`);
    if (cuff) box(ctx, '#f9e1bb', length - tip * 1.2, -radius, tip * 0.48, radius * 2);
    ctx.restore();
  }

  function leg(ctx, { points, size, angle }, side) {
    const hip = points[side + 'Hip'];
    const knee = points[side + 'Knee'];
    const ankle = points[side + 'Ankle'];
    const pants = side === 'left' ? '#243f4d' : '#345761';
    limb(ctx, hip, knee, 32 * size, 26 * size, pants);
    limb(ctx, knee, ankle, 26 * size, 19 * size, pants);
    if (!ankle) return;
    ctx.save();
    ctx.translate(ankle.x, ankle.y);
    ctx.rotate(angle);
    ctx.scale(side === 'left' ? -size : size, size);
    shape(ctx, '#102f36', 'M-19 -3 Q-17 -10 15 -7 L27 1 Q52 4 51 18 H-21Z');
    shape(ctx, '#fff0d2', 'M-21 16 H51 Q54 24 44 24 H-16 Q-22 24 -21 16');
    ctx.restore();
  }

  function arm(ctx, { points, size, jacket }, side) {
    const shoulder = points[side + 'Shoulder'];
    const elbow = points[side + 'Elbow'];
    const wrist = points[side + 'Wrist'];
    if (elbow && wrist) {
      const angle = Math.atan2(wrist.y - elbow.y, wrist.x - elbow.x);
      oval(ctx, ink, wrist.x + Math.cos(angle) * size * 14, wrist.y + Math.sin(angle) * size * 14,
        size * 22, size * 15, angle);
    }
    limb(ctx, shoulder, elbow, 27 * size, 22 * size, jacket.main);
    limb(ctx, elbow, wrist, 22 * size, 16 * size, jacket.main, true);
  }

  function torso(ctx, { shoulder, length, angle, size, jacket }) {
    // 局部纵轴从双肩中点指向双髋中点，头部放在反向延长线上。
    ctx.save();
    ctx.translate(shoulder.x, shoulder.y);
    ctx.rotate(angle);
    ctx.scale(size, size);
    const hem = length / size;
    oval(ctx, '#213e48', 0, hem - 5, 63, 39);
    const fabric = gradient(ctx, -68, 0, 68, 0, jacket.light, jacket.main);
    shape(ctx, jacket.dark, `M-60 0 H60 L64 ${hem + 10} Q0 ${hem + 24} -64 ${hem + 10}Z`);
    shape(ctx, fabric, `M-68 12 Q-70 -20 -39 -25 Q0 -34 39 -25 Q70 -20 68 12
      Q56 ${hem / 2} 65 ${hem} Q0 ${hem + 13} -65 ${hem} Q-56 ${hem / 2} -68 12Z`);
    shape(ctx, '#fff8dc42', `M-62 10 Q-64 -18 -35 -21 L-22 -19 Q-55 -10 -53 22 L-50 ${hem * 0.65}Z`);
    shape(ctx, '#28383729', `M55 42 L65 ${hem} L8 ${hem + 6} Q54 ${hem * 0.8} 55 42`);
    oval(ctx, jacket.dark, 0, -20, 32, 17);
    oval(ctx, '#ffe3b7', 0, -24, 27, 14);
    box(ctx, ink, -17, -65, 34, 48);
    oval(ctx, ink, 0, -18, 17, 6);
    oval(ctx, '#ffe8c3', 0, -73, 41);
    oval(ctx, gradient(ctx, -29, -107, 31, -41, '#36575c', '#102e37'), 0, -73, 38);
    ctx.restore();
  }

  function mark(ctx) {
    const badge = new Path2D();
    badge.roundRect(22, 20, 172, 44, 8);
    ctx.fillStyle = '#102f39ed';
    ctx.fill(badge);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fffdfa';
    ctx.font = 'bold 23px "Microsoft YaHei", sans-serif';
    ctx.fillText('AI 合成示意', 108, 43);
  }

  function paint(ctx, objects, variant) {
    ctx.save();
    try {
      ctx.setTransform(ctx.canvas.width / width, 0, 0, ctx.canvas.height / height, 0, 0);
      ctx.drawImage(street(variant), 0, 0);
      const people = (objects || []).map(figure).filter(Boolean);
      for (const person of people) shadow(ctx, person);
      for (const person of people) {
        leg(ctx, person, 'left');
        leg(ctx, person, 'right');
        arm(ctx, person, 'left');
        arm(ctx, person, 'right');
        torso(ctx, person);
      }
      mark(ctx);
    } finally {
      ctx.restore();
    }
  }

  window.PoseScene = Object.freeze({ paint });
})();
