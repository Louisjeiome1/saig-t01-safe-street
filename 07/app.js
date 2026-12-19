(() => {
  'use strict';
  Desk.mount('07', '跨点位外观检索', '从衣着或物件找相似图，按时间核对候选轨迹。外观相似不能确认身份，须人工复核。');


  const $ = id => document.getElementById(id);
  const places = {C1: '西门', C2: '林荫路', C3: '中央广场', C4: '东桥'};
  const kinds = {
    person: '衣着', backpack: '双肩包', handbag: '手提包', suitcase: '行李箱',
    umbrella: '雨伞', bicycle: '自行车', motorcycle: '摩托 / 电动车',
    car: '小汽车', bus: '公交车', truck: '货车'
  };
  const carry = ['backpack', 'handbag', 'suitcase', 'umbrella'];
  const palette = {
    红: '#ce4241', 橙: '#ef812e', 黄: '#efbf37', 绿: '#388959', 青: '#1da5a3',
    蓝: '#346fc2', 紫: '#804eb4', 粉: '#ef92bb', 棕: '#885438', 米: '#e6d4ae',
    黑: '#232735', 灰: '#929ca6', 白: '#f4f4ee'
  };
  const pad = n => String(n).padStart(2, '0');
  const formatTime = date => String(date.getFullYear()).padStart(4,'0') + '-' + pad(date.getMonth() + 1) + '-' +
    pad(date.getDate()) + 'T' + pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds());
  const stamp = frame => frame.camera + ' ' + places[frame.camera] + ' · ' + frame.at.replace('T', ' ');
  const source = frame => frame.demo ? '合成图 · 规则演练' : '本地图片 · ' + frame.ms + ' ms';
  const local = [];
  let isDemo = true;
  const library = () => isDemo ? samples : local;

  function colorName(value) {
    if (!/^#[a-f\d]{6}$/i.test(value)) return '';
    const [r, g, b] = value.slice(1).match(/../g).map(pair => parseInt(pair, 16));
    const high = Math.max(r,g,b);
    const delta = high - Math.min(r,g,b);
    if (high < 62 || (high < 83 && delta < 24)) return '黑';
    if (delta < Math.max(20, high * 0.13)) return high > 212 ? '白' : '灰';
    let sector = (r - g) / delta + 4;
    if (high === r) sector = (g - b) / delta;
    else if (high === g) sector = (b - r) / delta + 2;
    const hue = (sector * 60 + 360) % 360;
    if (hue >= 315 || hue < 13) return high > 195 && g > 107 && b > 110 ? '粉' : '红';
    if (hue < 51 && high < 163) return '棕';
    if (hue < 55 && delta < 86 && high > 175) return '米';
    if (hue < 40) return '橙';
    if (hue < 72) return '黄';
    if (hue < 166) return '绿';
    if (hue < 194) return '青';
    return hue < 258 ? '蓝' : '紫';
  }

  // Convert sRGB to CIELAB so small lighting changes can be compared continuously.
  function lab(value) {
    if (!/^#[a-f\d]{6}$/i.test(value || '')) return null;
    const [r, g, b] = value.slice(1).match(/../g).map(pair => {
      const channel = parseInt(pair, 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    const curve = value => value > 0.008856 ? Math.cbrt(value) : 7.787 * value + 16 / 116;
    const x = curve((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
    const y = curve(0.2126 * r + 0.7152 * g + 0.0722 * b);
    const z = curve((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }

  function colorMatch(wanted, actual, wantedTone = '', actualTone = '') {
    if (!wanted && wantedTone && actualTone) return wantedTone === actualTone ? 1 : 0;
    const a = lab(wanted);
    const b = lab(actual);
    if (!a || !b) return wantedTone && wantedTone === actualTone ? 0.85 : 0;
    const distance = Math.hypot(...a.map((channel, i) => channel - b[i]));
    if (distance < 0.01) return 1;
    const closeness = Math.exp(-distance / 25);
    return colorName(wanted) === colorName(actual)
      ? 0.75 + 0.25 * closeness
      : 0.75 * closeness;
  }

  function featureColor(object, lower = false) {
    return lower ? object.secondary || palette[object.lower] : object.primary || palette[object.tone];
  }

  // Link each item to the nearest plausible person without assigning one item twice.
  function indexFrame(frame) {
    const objects = frame.objects.filter(o => Object.hasOwn(kinds, o.type) && o.w > 0 && o.h > 0)
      .map(({x, y, w, h, type, top, bottom, color, score}) => ({
        x, y, w, h, type, tone: colorName(type === 'person' ? top : color),
        lower: type === 'person' ? colorName(bottom) : '',
        primary: type === 'person' ? top : color, secondary: bottom,
        strength: Number.isFinite(score) ? score : 1, owner: null
      }));
    const people = objects.filter(o => o.type === 'person');
    for (const item of objects.filter(o => carry.includes(o.type))) {
      const candidates = people.filter(p => {
        const dx = Math.abs(item.x + item.w / 2 - p.x - p.w / 2);
        const dy = (item.y + item.h / 2 - p.y) / p.h;
        if (item.type === 'umbrella') return dx < p.w && dy > -0.45 && dy < 0.4;
        const reach = item.type === 'backpack' ? 0.78 : 1.25;
        return dx < p.w * reach && dy > 0.1 && dy < 1.1;
      });
      if (candidates.length) {
        function distance(person) {
          const dx = item.x + item.w / 2 - person.x - person.w / 2;
          const dy = (item.y + item.h / 2 - person.y) / person.h;
          return Math.hypot(dx / person.w, dy) - (item.type === 'backpack' && dx < 0 ? .1 : 0);
        }
        candidates.sort((a, b) => distance(a) - distance(b) || b.strength - a.strength);
        item.owner = candidates[0];
      }
    }
    return {...frame, objects};
  }

  const attached = (frame, person) => frame.objects.filter(o => o.owner === person);
  const label = o => o.type === 'person'
    ? [o.tone && o.tone + '上衣', o.lower && o.lower + '下装'].filter(Boolean).join(' / ') || '衣着颜色待核'
    : o.tone + kinds[o.type];
  const describe = (frame, object) => [object, ...attached(frame, object)].map(label).join(' · ');

  function paint(canvas, frame, focus, width, all = false) {
    const {image} = frame;
    canvas.width = Math.max(1, Math.min(width, image.width, Math.round(width * image.width / image.height)));
    canvas.height = Math.max(1, Math.round(canvas.width * image.height / image.width));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    function outline(o, color) {
      const rect = [o.x * canvas.width, o.y * canvas.height, o.w * canvas.width, o.h * canvas.height];
      ctx.lineWidth = Math.max(3, canvas.width / 125);
      ctx.strokeStyle = '#122b36';
      ctx.strokeRect(...rect);
      ctx.lineWidth *= 0.6;
      ctx.strokeStyle = color;
      ctx.strokeRect(...rect);
    }
    if (all) frame.objects.forEach(o => outline(o, '#fff'));
    if (focus) {
      attached(frame, focus).forEach(o => outline(o, '#68ffe5'));
      outline(focus, '#ffd451');
    }
  }

  function send(frame, object) {
    const canvas = document.createElement('canvas');
    paint(canvas, frame, object, 1200);
    return Desk.link({
      title: '相似外观候选 · ' + kinds[object.type],
      detail: (source(frame) + '，' + describe(frame, object) + '。外观线索待人工复核。').slice(0,180),
      camera: frame.camera, at: frame.at, canvas
    });
  }

  function sources() {
    for (const [mode, active] of [['demo', isDemo], ['local', !isDemo]]) {
      $(mode).classList.toggle('active', active);
      $(mode).setAttribute('aria-pressed', active);
    }
    $('inventory').textContent = (isDemo ? '合成示例' : '本地实测') + ' ' + library().length +
      ' 张　' + Object.keys(places).map(id => id + ' × ' + library().filter(f => f.camera === id).length).join('　');
  }

  function busy(value) {
    document.querySelector('main.desk').inert = value;
    document.querySelector('main.desk').setAttribute('aria-busy', value);
  }

  async function read(file) {
    const {image, objects, ms} = await Desk.read(file);
    return indexFrame({image, objects, ms: Math.round(ms)});
  }

  function setupImport(onSwitch, onClear) {
    for (const [id, name] of Object.entries(places)) {
      $('point').add(new Option(id + ' · ' + name, id));
    }
    $('start').value = formatTime(new Date());
    $('import').onclick = () => {
      $('batch').hidden = !$('batch').hidden;
      if (!$('batch').hidden) $('point').focus();
    };
    for (const id of ['demo','local']) {
      $(id).onclick = () => {
        $('status').textContent = '';
        onSwitch(id === 'demo');
      };
    }
    $('clear').onclick = () => {
      local.length = 0;
      $('files').value = '';
      $('status').textContent = '已清空本页导入。已送交的记录由 #10 管理。';
      onClear();
    };
    $('batch').onsubmit = async event => {
      event.preventDefault();
      const files = Array.from($('files').files).sort((a,b) => a.name.localeCompare(b.name,'zh-CN',{numeric:true}));
      if (files.length > 24 || files.length + local.length > 48) {
        $('status').textContent = '每批最多 24 张，图库剩余容量 ' + (48 - local.length) + ' 张。';
        return;
      }
      const camera = $('point').value;
      const start = new Date($('start').value).getTime();
      const step = Number($('interval').value) * 1000;
      if (!Number.isFinite(start) || new Date(start + files.length * step).getFullYear() > 9999) {
        $('status').textContent = '请检查起始日期和时间间隔。';
        return;
      }
      busy(true);
      const added = [];
      const failures = [];
      try {
        for (const [i, file] of files.entries()) {
          $('status').textContent = '本机分析中 ' + (i + 1) + ' / ' + files.length;
          try {
            const at = formatTime(new Date(start + step * i));
            added.push({...await read(file), camera, at});
          } catch (error) {
            failures.push('第 ' + (i + 1) + ' 张：' + error.message);
          }
        }
        if (added.length) {
          local.push(...added);
          $('start').value = formatTime(new Date(start + files.length * step));
          onSwitch(false, added[0]);
          $('files').value = '';
        }
        const empty = added.filter(frame => !frame.objects.length).length;
        $('status').textContent = camera + ' 新增 ' + added.length + ' 张，未检出目标 ' + empty + ' 张。' +
          (failures.length ? '失败 ' + failures.length + ' 张。' + failures[0] : '');
      } finally {
        busy(false);
      }
    };
  }

  const samples = [];
  const outfits = [
    ['红','黑','backpack','黑'], ['蓝','灰','suitcase','灰'],
    ['绿','白','handbag','黄'], ['黄','蓝','motorcycle','蓝'],
    ['灰','黑','umbrella','红'], ['红','白','backpack','蓝']
  ];
  const pairs = [[0,1],[3,4],[2,5],[3,0],[1,2],[5,4],[1,4],[0,3],[2,5],[5,3],[2,1],[4,0]];
  pairs.forEach((pair, i) => {
    const at = formatTime(new Date(2026, 11, 18, 23, 30 + i * 5));
    const actors = pair.map(index => {
      const [top, bottom, type, color] = outfits[index];
      return [palette[top], palette[bottom], type, palette[color]];
    });
    samples.push(indexFrame(makeStreetFrame('C' + (1 + Math.floor(i / 3)), at, actors)));
  });

  let query, target, selected, drawing = false, anchor;
  let hits = [];
  const photo = $('photo');
  const points = {C1: [17,68], C2: [38,28], C3: [61,68], C4: [82,28]};
  const pins = {};
  const number = object => query.objects.indexOf(object) + 1;

  function match(frame, object) {
    if (object.type !== target.type) return 0;
    if (target.type !== 'person') {
      if (!target.tone) return 1;
      return colorMatch(featureColor(target), featureColor(object), target.tone, object.tone);
    }
    const wanted = attached(query, target);
    const found = attached(frame, object);
    let possible = 0, matched = 0;
    if (target.tone) {
      possible += 3;
      matched += 3 * colorMatch(
        featureColor(target), featureColor(object), target.tone, object.tone
      );
    }
    if (target.lower) {
      possible += 2;
      matched += 2 * colorMatch(
        featureColor(target, true), featureColor(object, true), target.lower, object.lower
      );
    }
    for (const item of wanted) {
      possible += 2;
      const candidates = found.filter(o => item.type === o.type);
      const best = candidates.map(o => ({
        object: o,
        score: item.tone
          ? colorMatch(featureColor(item), featureColor(o), item.tone, o.tone)
          : 1
      })).sort((a, b) => b.score - a.score || b.object.strength - a.object.strength)[0];
      if (!best) return 0;
      if (best) {
        found.splice(found.indexOf(best.object), 1);
        matched += 2 * best.score;
      }
    }
    return possible ? matched / possible : 0;
  }

  function search() {
    const start = performance.now();
    hits = [];
    if (target) {
      for (const frame of library()) {
        const best = frame.objects.map(object => ({frame, object, score: match(frame, object)}))
          .sort((a,b) => b.score - a.score || b.object.strength - a.object.strength)[0];
        if (best?.score >= 0.7) hits.push(best);
      }
    }
    // Rank by appearance first so weak matches cannot crowd strong candidates
    // out of the top five. The displayed route remains chronological.
    hits.sort((a,b) => b.score - a.score || a.frame.at.localeCompare(b.frame.at));
    hits = hits.slice(0, 5).sort((a,b) => a.frame.at.localeCompare(b.frame.at));
    const duration = performance.now() - start;
    const elapsed = duration < 0.1 ? '< 0.1' : duration.toFixed(1);
    $('stats').textContent = hits.length + ' 张 · ' + new Set(hits.map(h => h.frame.camera)).size +
      ' 个点位 · 索引检索 ' + elapsed + ' ms';
    $('timeline').replaceChildren();
    hits.forEach(({frame, object, score}, index) => {
      const button = document.createElement('button');
      const thumb = document.createElement('canvas');
      paint(thumb, frame, object, 220);
      const text = document.createElement('span');
      text.textContent = (index + 1) + '　' + frame.camera + ' ' + places[frame.camera] + '\n' +
        frame.at.replace('T',' ') + '\n' + (score === 1 ? '所选特征相符' : '部分特征相似');
      button.append(thumb, text);
      button.onclick = () => selectHit(index);
      $('timeline').append(button);
    });
    if (!hits.length) $('timeline').textContent = !query ? '请先导入图片。' :
      !target ? '未检出目标，可手动画框并指定外观。' : '暂无相似图，请核对目标颜色和类型。';
    selectHit(0);
    gallery();
  }

  function map() {
    const ctx = $('streets').getContext('2d');
    ctx.fillStyle = '#f9fcfa';
    ctx.fillRect(0, 0, 800, 520);
    const blocks = [
      [0, 0, 116, 333], [156, 0, 128, 125], [156, 165, 128, 168],
      [324, 0, 144, 125], [324, 165, 144, 168], [508, 0, 128, 125],
      [508, 165, 128, 168], [676, 0, 130, 333], [0, 374, 284, 150],
      [324, 374, 312, 150], [676, 374, 130, 150]
    ];
    for (const [x, y, w, h] of blocks) {
      const park = x === 324 || x === 0;
      ctx.fillStyle = park ? '#d5e9dc' : '#e0e9ec';
      ctx.fillRect(x, y, w, h);
      for (let row = y + 14; row < y + h - 32; row += 57) {
        if (park) {
          for (let col = x + 20; col < x + w - 8; col += 40) {
            ctx.fillStyle = '#b4d7c3';
            ctx.beginPath();
            ctx.arc(col, row + 15, 13, 0, 2 * Math.PI);
            ctx.fill();
          }
        } else {
          ctx.fillStyle = '#c6d5db';
          ctx.fillRect(x + 16, row, w - 32, 34);
          ctx.fillStyle = '#d0dde2';
          ctx.fillRect(x + 16, row, w - 32, 27);
        }
      }
    }
    ctx.fillStyle = '#a1d5e7';
    ctx.fillRect(720, 0, 56, 520);
    ctx.fillStyle = '#f9fcfa';
    for (const y of [125, 333]) ctx.fillRect(664, y, 136, 40);
    ctx.fillStyle = '#eaf3f2';
    ctx.fillRect(0, 437, 800, 83);
    ctx.fillStyle = '#307179';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('虚拟街区', 24, 486);
    ctx.fillText('↑ 北', 690, 486);
    ctx.setLineDash([13, 8]);
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#00766a';
    ctx.beginPath();
    for (const {frame} of hits) {
      const [x,y] = points[frame.camera];
      ctx.lineTo(x * 8, y * 5.2);
    }
    ctx.stroke();
    // 不同点位间绘制方向；原地连续帧由时间线和点位按钮切换。
    for (let i = 1; i < hits.length; i++) {
      const [x1,y1] = points[hits[i-1].frame.camera];
      const [x2,y2] = points[hits[i].frame.camera];
      if (x1 === x2 && y1 === y2) continue;
      ctx.save();
      ctx.translate((x1+x2)*4, (y1+y2)*2.6);
      ctx.rotate(Math.atan2((y2-y1)*5.2,(x2-x1)*8));
      ctx.fillStyle = '#006c65';
      ctx.beginPath();
      ctx.moveTo(17,0);
      ctx.lineTo(-12,15);
      ctx.lineTo(-12,-15);
      ctx.fill();
      ctx.restore();
    }
    for (const [id, button] of Object.entries(pins)) {
      const indices = hits.flatMap((hit,i) => hit.frame.camera === id ? [i] : []);
      button.disabled = !indices.length;
      button.classList.toggle('current', hits[selected]?.frame.camera === id);
      button.textContent = id + ' ' + places[id] + '\n' +
        (indices.includes(selected) ? '第 ' + (selected + 1) + ' 张' :
          indices.length ? '第 ' + (indices[0] + 1) + (indices.length > 1 ? ' 张起' : ' 张') : '无候选');
      button.onclick = () => {
        const next = indices[(indices.indexOf(selected) + 1) % indices.length];
        selectHit(next);
        $('timeline').children[next].scrollIntoView({block:'nearest'});
      };
    }
  }

  function selectHit(index) {
    selected = index;
    map();
    Array.from($('timeline').children).forEach((button,i) => {
      button.classList.toggle('active', i === index);
      button.setAttribute('aria-pressed', i === index);
    });
    const hit = hits[index];
    $('evidence').hidden = !hit;
    if (!hit) {
      $('preview').width = 1;
      $('caption').textContent = '';
      return;
    }
    const {frame,object} = hit;
    paint($('preview'), frame, object, 680);
    $('caption').textContent = stamp(frame) + '\n' + describe(frame,object) + ' · ' + source(frame);
  }

  function gallery() {
    $('library').replaceChildren();
    for (const frame of library()) {
      if ($('filter').value && $('filter').value !== frame.camera) continue;
      const button = document.createElement('button');
      const thumb = document.createElement('canvas');
      paint(thumb, frame, hits.find(h => h.frame === frame)?.object, 300);
      button.append(thumb, stamp(frame), document.createElement('br'), source(frame));
      button.classList.toggle('active', frame === query);
      button.onclick = () => choose(frame);
      $('library').append(button);
    }
    if (!$('library').children.length) $('library').textContent = '该范围暂无图片。';
  }

  function fields() {
    const person = $('kind').value === 'person';
    $('lower').hidden = !person;
    $('ownerField').hidden = !carry.includes($('kind').value);
    $('tone').textContent = person ? '上衣' : '物件颜色';
    $('items').textContent = person ? '关联物件　' +
      (attached(query,target).map(o => number(o) + ' ' + label(o)).join('、') || '暂无') : '';
  }

  function choose(frame, object = frame?.objects[0]) {
    query = frame;
    target = object;
    drawing = false;
    anchor = null;
    $('draw').textContent = '手动画框';
    $('draw').disabled = !frame;
    photo.classList.remove('drawing');
    photo.hidden = !frame;
    $('origin').textContent = frame ? source(frame) + (frame.at ? ' · ' + stamp(frame) : ' · 独立查询图') : '请导入图片或另选查询图。';
    $('editor').hidden = !target;
    $('target').replaceChildren();
    $('owner').replaceChildren(new Option('独立物件', ''));
    if (query) {
      paint(photo, query, target, 900, true);
      query.objects.forEach(o => {
        const name = number(o) + ' · ' + label(o);
        $('target').add(new Option(name, number(o)));
        if (o.type === 'person' && o !== target) $('owner').add(new Option(name, number(o)));
      });
    } else photo.width = 1;
    $('target').disabled = !target;
    if (target) {
      $('target').value = number(target);
      $('kind').value = target.type;
      $('color').value = target.tone;
      $('bottom').value = target.lower;
      $('owner').value = target.owner ? number(target.owner) : '';
      fields();
    }
    search();
  }

  $('editor').onsubmit = event => {
    event.preventDefault();
    target.type = $('kind').value;
    target.tone = $('color').value;
    target.lower = target.type === 'person' ? $('bottom').value : '';
    target.primary = target.tone ? palette[target.tone] : '';
    target.secondary = target.lower ? palette[target.lower] : '';
    target.owner = carry.includes(target.type) ? query.objects[Number($('owner').value) - 1] || null : null;
    if (target.type !== 'person') attached(query,target).forEach(o => o.owner = null);
    choose(query,target);
  };
  $('target').onchange = () => choose(query, query.objects[Number($('target').value) - 1]);
  $('kind').onchange = fields;
  $('filter').onchange = gallery;
  $('use').onclick = () => choose(hits[selected].frame, hits[selected].object);
  $('review').onclick = () => send(hits[selected].frame, hits[selected].object);
  $('choose').onclick = () => $('single').click();
  $('single').onchange = async () => {
    const file = $('single').files[0];
    if (!file) return;
    busy(true);
    $('status').textContent = '分析查询图…';
    try {
      const frame = await read(file);
      choose(frame);
      $('status').textContent = '独立查询图仅用于比对，当前检索' + (isDemo ? '合成图库。' : '本地图库。');
    } catch (error) {
      $('status').textContent = error.message;
    } finally {
      $('single').value = '';
      busy(false);
    }
  };

  function position(event) {
    const bounds = photo.getBoundingClientRect();
    const clip = v => Math.max(0, Math.min(1,v));
    return {x: clip((event.clientX - bounds.left) / bounds.width), y: clip((event.clientY - bounds.top) / bounds.height)};
  }
  function region(event) {
    const {x,y} = position(event);
    return {x: Math.min(x,anchor.x), y: Math.min(y,anchor.y), w: Math.abs(x-anchor.x), h: Math.abs(y-anchor.y)};
  }
  $('draw').onclick = () => {
    drawing = !drawing;
    photo.classList.toggle('drawing',drawing);
    $('draw').textContent = drawing ? '拖动框选 · 取消' : '手动画框';
  };
  photo.onpointerdown = event => {
    if (!event.isPrimary) return;
    anchor = position(event);
    photo.setPointerCapture(event.pointerId);
  };
  photo.onpointermove = event => {
    if (drawing && anchor && event.isPrimary) paint(photo, query, region(event), 900, true);
  };
  photo.onpointercancel = () => {
    anchor = null;
    paint(photo,query,target,900,true);
  };
  photo.onpointerup = event => {
    if (!anchor || !event.isPrimary) return;
    const rect = region(event);
    anchor = null;
    if (drawing) {
      if (rect.w < 0.02 || rect.h < 0.02) return choose(query,target);
      const object = {...rect, type:'person', tone:'', lower:'', owner:null, manual:true};
      query.objects = query.objects.filter(item => !item.manual);
      query.objects.push(object);
      choose(query,object);
      $('status').textContent = '已添加手动画框。当前未指定颜色时只按类别和关联物件检索；需要上衣/下装颜色请在下拉框中选择。';
    } else {
      const {x,y} = position(event);
      const object = query.objects.filter(o => x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h)
        .sort((a,b) => a.w*a.h - b.w*b.h)[0];
      if (object) choose(query, object);
    }
  };

  for (const [id, [x,y]] of Object.entries(points)) {
    $('filter').add(new Option(id + ' ' + places[id], id));
    const button = document.createElement('button');
    button.style.left = x + '%';
    button.style.top = y + '%';
    $('map').append(button);
    pins[id] = button;
  }
  for (const [type, name] of Object.entries(kinds)) $('kind').add(new Option(name,type));
  for (const select of [$('color'),$('bottom')]) {
    select.add(new Option('不限',''));
    for (const name of Object.keys(palette)) select.add(new Option(name + '色', name));
  }
  function switchLibrary(demo, first) {
    isDemo = demo;
    sources();
    $('filter').value = '';
    choose(query && !query.at ? query : first || library()[0]);
  }
  setupImport(switchLibrary, () => {
    query = null;
    switchLibrary(true);
  });
  switchLibrary(true);
})();
