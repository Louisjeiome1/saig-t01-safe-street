(() => {
  'use strict';

  // 几何记录只给出合成物件的类别、位置。绘制完成后回读像素得到颜色。
  window.makeStreetFrame = function (camera, at, actors) {
    const image = document.createElement('canvas');
    image.width = 640;
    image.height = 360;
    const ctx = image.getContext('2d', {willReadFrequently: true});
    const boxes = [];
    const ink = '#253944';
    const block = (x, y, w, h, color, radius = 0) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, radius);
      ctx.fill();
    };
    function box(type, x, y, w, h) {
      boxes.push({type, x, y, w, h});
    }
    const variant = Number(camera[1]);
    const hour = Number(at.slice(11, 13));
    const night = hour < 6 || hour >= 19;
    const sky = ctx.createLinearGradient(0, 0, 0, 190);
    sky.addColorStop(0, night ? '#19334c' : '#abd9eb');
    sky.addColorStop(1, night ? '#70859e' : '#fff3dc');
    block(0, 0, 640, 360, sky);

    // 不同点位采用不同的街景，框选与检索只使用前景目标。
    const windows = night ? ['#668493', '#f4c888', '#445a6a'] : ['#cce0df', '#8fb6c2', '#c9d9dc'];
    for (let i = -1; i < 6; i++) {
      const x = i * 132 + variant * 17;
      const y = 14 + (i + 2) * variant * 23 % 70;
      const wall = night ? '#375165' : ['#c6d3d0', '#b0c8c8', '#e6d7c6'][(i + variant) % 3];
      block(x, y, 124, 185, wall);
      block(x + 99, y, 25, 185, '#233d5633');
      block(x + 13, y - 6, 49, 6, wall);
      for (let row = y + 11; row < 140; row += 25) {
        for (let col = 0; col < 5; col++) {
          block(x + 8 + col * 22, row, 13, 13, windows[(col + row) % 3], 1);
        }
      }
      block(x, 145, 124, 49, night ? '#263d50' : '#608596');
      for (let j = 5; j < 110; j += 40) {
        block(x + j, 150, 32, 34, night ? '#dba469' : '#b6dcde');
      }
      block(x - 3, 137, 130, 12, i % 2 ? '#ae6b50' : '#426d71', 3);
    }
    const paving = ctx.createLinearGradient(0, 185, 0, 360);
    paving.addColorStop(0, night ? '#82949e' : '#cad6cf');
    paving.addColorStop(1, night ? '#526678' : '#98afb6');
    block(0, 187, 640, 173, paving);
    block(0, 195, 640, 5, '#ffffff88');
    ctx.strokeStyle = '#19334426';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const y of [217, 248, 299]) {
      ctx.moveTo(0, y);
      ctx.lineTo(640, y);
    }
    for (let x = -50; x < 700; x += 76) {
      ctx.moveTo(x, 187);
      ctx.lineTo(320 + (x - 320) * 1.68, 330);
    }
    ctx.stroke();

    if (variant === 4) {
      block(0, 154, 640, 52, '#51849a');
      for (let x = 0; x < 650; x += 42) block(x, 155, 6, 54, ink);
      block(0, 151, 640, 8, ink);
    }
    if (variant === 1) {
      block(0, 68, 640, 11, '#344f5d');
      for (const x of [85, 550]) block(x, 72, 13, 143, '#536c73');
    }
    const trees = variant === 2 ? [20, 90, 272, 352, 560, 628] : [36, 586];
    for (const x of trees) {
      block(x, 99, 11, 113, '#44595b');
      block(x - 37, 55, 85, 107, night ? '#254955' : '#548471', 42);
      block(x - 36, 55, 62, 90, night ? '#365e61' : '#74a687', 31);
      block(x - 47, 191, 104, 30, night ? '#456161' : '#719878', 14);
      block(x - 46, 205, 102, 20, '#abb9b4', 4);
    }
    if (variant === 3) {
      block(247, 178, 146, 35, '#8bb8c7', 18);
      block(260, 177, 120, 8, '#dfebeb', 4);
      for (const x of [298, 320, 342]) {
        const y = x === 320 ? 116 : 139;
        block(x - 3, y, 6, 180 - y, '#d6edef', 3);
      }
    } else {
      block(317, 61, 6, 150, '#203847');
      block(303, 53, 34, 14, '#fff0b8', 6);
      if (night) {
        const halo = ctx.createRadialGradient(320, 58, 5, 320, 58, 63);
        halo.addColorStop(0, '#ffe29eab');
        halo.addColorStop(1, '#ffe29e00');
        block(252, 0, 136, 130, halo);
      }
    }
    actors.forEach(([upper, lower, item, color], i) => {
      const x = (i ? 445 : 152) + (Number(at.slice(14,16)) * 7 % 53) - 18;
      block(x - 62, 302, 148, 13, '#3449573b', 7);
      block(x - 21, 79, 42, 46, ink, 20);
      for (const offset of [-27, 5]) {
        block(x + offset, 208, 22, 97, lower, 6);
        block(x + offset - 1, 298, 28, 11, ink, 4);
      }
      block(x - 43, 126, 86, 86, upper, 20);
      block(x - 42, 196, 84, 14, '#122c4238', 5);
      block(x - 29, 135, 58, 88, upper, 5);
      for (const offset of [-31, 28]) block(x + offset, 145, 3, 69, '#152d3845');
      block(x - 38, 206, 10, 13, ink, 5);
      block(x + 28, 206, 10, 13, ink, 5);
      block(x - 11, 122, 22, 8, ink, 4);
      box('person', x - 43, 79, 86, 230);
      if (item === 'backpack') {
        block(x - 23, 130, 24, 16, color, 7);
        block(x - 39, 134, 57, 71, color, 15);
        block(x - 33, 177, 45, 21, '#ffffff33', 6);
        block(x - 25, 144, 28, 4, '#ffffff99', 2);
        box(item, x - 39, 134, 57, 71);
      } else if (item === 'suitcase' || item === 'handbag') {
        const h = item === 'suitcase' ? 83 : 49;
        block(x + 51, 195, 27, 55, ink, 6);
        block(x + 55, 200, 19, 40, '#aebfc0');
        if (item === 'suitcase') {
          for (const dx of [42, 77]) block(x + dx, 296, 10, 13, ink, 5);
        }
        block(x + 34, 217, 61, h, color, 9);
        for (const dx of [42, 54, 73, 84]) block(x + dx, 226, 3, h - 18, '#ffffff59', 2);
        box(item, x + 34, 217, 61, h);
      } else if (item === 'umbrella') {
        block(x + 34, 57, 5, 148, ink);
        block(x - 65, 26, 194, 66, color, [70,70,4,4]);
        box(item, x - 65, 26, 194, 66);
      } else if (item === 'motorcycle') {
        for (const dx of [-84, 43]) {
          block(x + dx, 257, 55, 55, ink, 28);
          block(x + dx + 10, 267, 35, 35, '#aebfc0', 18);
        }
        block(x - 82, 230, 105, 12, ink, 5);
        block(x + 64, 189, 8, 96, ink);
        block(x + 45, 186, 38, 8, ink);
        block(x - 83, 240, 161, 38, color, 16);
        block(x + 43, 203, 37, 71, color, 10);
        box(item, x - 84, 186, 182, 126);
      }
    });
    block(12, 11, 146, 33, '#112e38db', 6);
    ctx.font = 'bold 19px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText('AI 合成示意', 27, 35);
    block(0, 324, 640, 36, '#173440d9');
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(camera + '   ' + at.replace('T', ' '), 17, 349);

    function pixel(x, y) {
      return '#' + Array.from(ctx.getImageData(x, y, 1, 1).data.slice(0,3),
        channel => channel.toString(16).padStart(2, '0')).join('');
    }
    const objects = boxes.map(({type, x, y, w, h}) => {
      const bounds = {type, x: x / 640, y: y / 360, w: w / 640, h: h / 360};
      if (type === 'person') {
        return {...bounds, top: pixel(x + 66, y + 77), bottom: pixel(x + 25, y + 149)};
      }
      return {...bounds, color: pixel(x + w / 2, y + h / 2)};
    });
    return {image, objects, camera, at, demo: true};
  };
})();
