(() => {
  'use strict';

  // Both exercises count coloured components, so neutral scenery stays outside their palettes.
  const cache = new Map();
  function scene(traffic) {
    const surface = document.createElement('canvas');
    surface.width = 960;
    surface.height = 540;
    const ctx = surface.getContext('2d');
    function block(color, x, y, width, height) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, width, height);
    }
    function oval(color, x, y, rx, ry) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    function pavement(y) {
      block('#deded3', 0, y, 960, 540 - y);
      for (let row = 0; y + row * 26 < 540; row++) {
        const top = y + row * 26;
        block('#cad0c9', 0, top, 960, 1);
        for (let x = (row % 2) * 29; x < 960; x += 58) {
          block('#cbd2cc', x, top, 1, 26);
          if ((row * 17 + x) % 11 < 3) block('#d9dbd1', x + 1, top + 1, 57, 25);
        }
      }
    }
    function tree(x, y, scale) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      oval('#14282936', 8, 2, 38, 10);
      block('#705747', -5, -46, 10, 48);
      block('#8b7158', -5, -46, 4, 45);
      oval('#365d53', 8, -41, 32, 29);
      oval('#45715c', -14, -44, 24, 27);
      oval('#598868', 4, -60, 28, 24);
      oval('#80a878', -9, -60, 20, 17);
      oval('#91b78a', -20, -66, 9, 9);
      oval('#679566', 17, -51, 18, 15);
      ctx.restore();
    }
    function storefront(index, x, width) {
      const tones = ['#bb7863','#91a99e','#d4b697','#b47664','#84999c'];
      const awnings = ['#516f69','#a65647','#3b6664','#556379','#905044'];
      block(tones[index], x, 0, width, 112);
      for (let col = 0; col < width - 42; col += 47) {
        block('#e4dac5', x + col + 19, 0, 34, 30);
        block('#3c555b', x + col + 22, 0, 28, 26);
        block('#617578', x + col + 24, 1, 11, 19);
        block('#acae9e', x + col + 35, 0, 2, 25);
        block('#f0e2cc', x + col + 16, 26, 40, 5);
      }
      block('#394d52', x + 10, 47, width - 20, 62);
      for (let col = 0; col < width - 44; col += 31) {
        block('#638286', x + 14 + col, 60, 27, 38);
        block('#a4b7ad', x + 14 + col, 60, 27, 8);
        block('#e3d4b4', x + 18 + col, 84, 14, 2);
        block('#948676', x + 13 + col, 98, 30, 6);
      }
      block('#1f303645', x + 4, 48, width - 8, 14);
      block(awnings[index], x + 3, 35, width - 6, 19);
      for (let col = 6; col < width - 15; col += 23) {
        block('#ffffff4a', x + col, 35, 11, 13);
      }
      block('#243d4550', x + 4, 54, width - 8, 4);
      block('#47554f', x, 108, width, 4);
      block('#20333930', x + width - 5, 0, 5, 112);
    }
    function bench(x, y) {
      block('#273c4333', x + 4, y + 6, 75, 19);
      block('#3c4d52', x + 6, y, 6, 21);
      block('#3c4d52', x + 60, y, 6, 21);
      for (let i = 0; i < 3; i++) {
        block('#995f4b', x, y + i * 6, 72, 5);
        block('#bc8863', x, y + i * 6, 72, 2);
      }
    }
    pavement(108);
    for (let i = 0; i < 5; i++) storefront(i, i * 192, 192);
    block('#142a3033', 0, 112, 960, 9);
    if (traffic) {
      block('#829398', 0, 150, 960, 168);
      block('#76898f', 0, 150, 960, 7);
      block('#63787d', 0, 316, 960, 4);
      for (let x = 0; x < 960; x += 62) block('#e4e8df', x, 231, 35, 3);
      for (let y = 158; y < 309; y += 19) block('#c4d0cd', 821, y, 66, 10);
      block('#ede1aa', 0, 160, 960, 2);
      block('#ede1aa', 0, 306, 960, 2);
      for (let x = 2; x < 960; x += 24) block('#c7aa7e', x, 352, 20, 6);
      for (const x of [27, 228, 573, 762, 939]) tree(x, 137, .94);
      for (const x of [103, 439, 619]) bench(x, 117);
    } else {
      block('#b8c3b9', 0, 165, 960, 4);
      block('#b8c3b9', 0, 476, 960, 4);
      block('#c5cabc', 89, 165, 5, 310);
      block('#c5cabc', 866, 165, 5, 310);
      for (const x of [45, 232, 390, 570, 730, 918]) tree(x, 153, 1.18);
      for (const x of [106, 455, 802]) bench(x, 129);
      for (const x of [27, 934]) {
        block('#7b9281', x - 15, 184, 30, 262);
        for (let y = 216; y < 455; y += 76) tree(x, y + 16, .82);
      }
      for (const x of [166, 347, 617, 798]) tree(x, 549, .79);
    }
    return surface;
  }

  function backdrop(ctx, variant, label) {
    if (!cache.has(variant)) cache.set(variant, scene(variant === '02'));
    ctx.drawImage(cache.get(variant), 0, 0);
    ctx.save();
    ctx.font = 'bold 15px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#102f38ed';
    ctx.fillRect(14, 14, ctx.measureText(label).width + 28, 34);
    ctx.fillStyle = '#fff';
    ctx.fillText(label, 28, 37);
    ctx.restore();
  }

  function actor(ctx, type, x, y, color) {
    function dot(fill, px, py, radius) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(x + px, y + py, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    function box(fill, px, py, width, height) {
      ctx.fillStyle = fill;
      ctx.fillRect(x + px, y + py, width, height);
    }
    const ink = '#253e47';
    ctx.save();
    ctx.translate(0, 0);
    if (type === 'person') {
      box(ink, -7, 3, 6, 14);
      box(ink, 1, 3, 6, 14);
      box('#f3c5a4', -10, -12, 20, 18);
      box(color, -7, -17, 14, 23);
      dot(color, 0, -15, 8);
      dot('#d5a482', 0, -24, 7);
      dot(ink, 0, -28, 7);
    } else if (type === 'car') {
      box('#192e3a44', -36, -22, 76, 24);
      box(color, -38, -32, 76, 27);
      box(color, -25, -45, 50, 16);
      box('#c6e2e4', -21, -42, 19, 11);
      box('#c6e2e4', 2, -42, 19, 11);
      box('#f8e6ae', 32, -24, 6, 6);
      box('#f2c8a6', -38, -24, 5, 6);
      for (const px of [-23, 23]) {
        dot(ink, px, -6, 8);
        dot('#a9bec3', px, -6, 4);
      }
    } else {
      for (const px of [-15, 15]) {
        dot(ink, px, -7, 9);
        dot('#b7c9c9', px, -7, 6);
      }
      box(color, -16, -16, 33, 9);
      box(color, -16, -22, 15, 11);
      box(color, 10, -28, 6, 19);
      box(ink, 5, -29, 12, 3);
      box(ink, -18, -24, 17, 4);
      if (type === 'motorcycle') box(color, -7, -22, 19, 10);
    }
    ctx.restore();
  }

  function walker(ctx, x, y, color) {
    ctx.save();
    ctx.fillStyle = '#20354336';
    ctx.beginPath();
    ctx.ellipse(x + 3, y + 11, 11, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3e525d';
    ctx.fillRect(x - 6, y + 4, 5, 9);
    ctx.fillRect(x + 1, y + 4, 5, 9);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, 9, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#364b53';
    ctx.beginPath();
    ctx.arc(x, y - 7, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  window.Street = Object.freeze({backdrop, actor, walker});
})();
