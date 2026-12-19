(function () {
  'use strict';

  if (!window.Desk) {
    window.Desk = {
      mount: function () {},
      toast: function (message) { console.warn(message); },
      download: function () {},
      read: function () { return Promise.reject(new Error('本地识别组件未加载，请通过启动脚本打开本页。')); },
      link: function () { console.warn('复核组件未加载'); },
      list: function () { return []; }
    };
  }

  Desk.mount('02', '车流与穿行', '识别三类目标并统计穿线车流，按连续图片测算速度，提示车辆进入步行区或禁行区。');

  var MOTOR_TYPES = ['car', 'bus', 'truck', 'motorcycle', 'train'];
  var CLASS_LABEL = { motor: '机动车', nonmotor: '非机动车', person: '行人' };
  var CLASS_COLOR = { motor: '#2f5fd0', nonmotor: '#0f9d8a', person: '#e8963c' };
  var ZONE_LABEL = { forbidden: '禁行区', walk: '步行区' };
  var ZONE_KEY = 'saig02.zones.v2';
  var LINE_KEY = 'saig02.line.v2';
  var PARAM_KEY = 'saig02.params.v2';

  var canvas = document.getElementById('frame');
  var context = canvas.getContext('2d');
  var elements = {};
  ['demoSelect', 'btnDemo', 'fileInput', 'btnFiles', 'sourceLabel', 'interval', 'pxPerMeter', 'fastThreshold',
    'nearMeters', 'btnPlay', 'btnPrev', 'btnNext', 'btnReset', 'drawType', 'btnDraw', 'btnSaveZones',
    'btnClearZones', 'zoneStatus', 'frameLabel', 'statMotor', 'statNonmotor', 'statPerson', 'statFlow',
    'flowRate', 'flowPositive', 'flowNegative', 'statMs', 'statSource', 'trackList', 'alertList', 'statConfirmed', 'statIgnored', 'camera',
    'btnLink', 'drawHint'].forEach(function (id) {
    elements[id] = document.getElementById(id);
  });

  var state = {
    source: 'demo',
    frames: [],
    index: 0,
    interval: 0.2,
    pxPerMeter: 20,
    fastThreshold: 3,
    nearMeters: 1.5,
    tracks: [],
    nextTrackId: 1,
    detections: [],
    analysisIndex: -1,
    counts: { motor: 0, nonmotor: 0, person: 0 },
    flow: { positive: 0, negative: 0 },
    alerts: [],
    zones: [],
    demoZones: [],
    line: null,
    playing: false,
    timer: null,
    drawMode: null,
    drag: null,
    lastMs: 0
  };

  /* ---------- 纯规则函数 ---------- */

  function classifyType(type) {
    if (MOTOR_TYPES.indexOf(type) >= 0) return 'motor';
    if (type === 'bicycle') return 'nonmotor';
    if (type === 'person') return 'person';
    return null;
  }

  function pointInRect(x, y, rect) {
    return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
  }

  function orientation(a, b, c) {
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  }

  function onSegment(a, b, c) {
    return Math.min(a.x, b.x) <= c.x && c.x <= Math.max(a.x, b.x) &&
      Math.min(a.y, b.y) <= c.y && c.y <= Math.max(a.y, b.y);
  }

  function segmentsCross(p, q, a, b) {
    var d1 = orientation(a, b, p);
    var d2 = orientation(a, b, q);
    var d3 = orientation(p, q, a);
    var d4 = orientation(p, q, b);
    if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
    if (d1 === 0 && onSegment(a, b, p)) return true;
    if (d2 === 0 && onSegment(a, b, q)) return true;
    if (d3 === 0 && onSegment(p, q, a)) return true;
    if (d4 === 0 && onSegment(p, q, b)) return true;
    return false;
  }

  function crossingDirection(from, to) {
    return Math.abs(to.x - from.x) >= Math.abs(to.y - from.y)
      ? (to.x >= from.x ? 'positive' : 'negative')
      : (to.y >= from.y ? 'positive' : 'negative');
  }

  // 按落地点就近匹配，类别一致才可复用轨迹；轨迹用于测速、穿线和区域去重。
  function trackStep(tracks, detections, maxDistance, nextId) {
    var used = detections.map(function () { return false; });
    var kept = [];
    tracks.forEach(function (track) {
      var best = -1;
      var bestDistance = Infinity;
      detections.forEach(function (detection, index) {
        if (used[index] || detection.cls !== track.cls) return;
        var dx = detection.fx - track.fx;
        var dy = detection.fy - track.fy;
        var distance = Math.sqrt(dx * dx + dy * dy);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = index;
        }
      });
      if (best >= 0 && bestDistance <= maxDistance) {
        used[best] = true;
        var detection = detections[best];
        if (track.frames >= 1) {
          track.prevFx = track.fx;
          track.prevFy = track.fy;
        }
        track.fx = detection.fx;
        track.fy = detection.fy;
        track.box = detection;
        track.frames += 1;
        track.missed = 0;
        detection.trackId = track.id;
        kept.push(track);
      } else {
        track.missed += 1;
        if (track.missed <= 2) kept.push(track);
      }
    });
    detections.forEach(function (detection, index) {
      if (used[index]) return;
      var track = {
        id: nextId++,
        cls: detection.cls,
        ruleClass: detection.cls,
        type: detection.type,
        fx: detection.fx,
        fy: detection.fy,
        prevFx: detection.fx,
        prevFy: detection.fy,
        box: detection,
        frames: 1,
        missed: 0,
        speed: null,
        zoneHits: {},
        crossed: {},
        fast: false
      };
      detection.trackId = track.id;
      kept.push(track);
    });
    return { tracks: kept, nextId: nextId };
  }

  function speedMetersPerSecond(track, frameWidth, frameHeight, pxPerMeter, interval) {
    if (track.frames < 2 || !pxPerMeter || !interval) return null;
    var dx = (track.fx - track.prevFx) * frameWidth;
    var dy = (track.fy - track.prevFy) * frameHeight;
    return Math.sqrt(dx * dx + dy * dy) / pxPerMeter / interval;
  }

  /* ---------- 合成图与像素规则检测 ---------- */

  var DEMO_COLORS = {
    person: [232, 150, 60],
    bicycle: [15, 157, 138],
    motorcycle: [138, 95, 208],
    car: [47, 95, 208]
  };
  var DEMO_SIZE = 960;

  function demoActor(type, x, y, vx, vy) {
    return { type: type, x: x, y: y, vx: vx, vy: vy };
  }

  function crowd(count, startX, startY, gapX) {
    var list = [];
    for (var i = 0; i < count; i++) {
      list.push(demoActor('person', startX + i * gapX, startY + (i % 2) * 45, 0, i % 2 ? 1.2 : -1.2));
    }
    return list;
  }

  var demoScenes = {
    calm: {
      name: '行人慢行',
      line: { x1: 0.5, y1: 0.2, x2: 0.5, y2: 0.9 },
      actors: function () {
        return crowd(9, 80, 400, 100).concat([demoActor('bicycle', 1020, 500, -8, 0)]);
      }
    },
    mixed: {
      name: '混合通行',
      line: { x1: 0.5, y1: 0.2, x2: 0.5, y2: 0.9 },
      actors: function () {
        return crowd(8, 80, 400, 110).concat([
          demoActor('car', 180, 210, 34, 0),
          demoActor('car', 760, 300, -30, 0),
          demoActor('motorcycle', 1000, 270, -26, 0),
          demoActor('bicycle', 360, 470, -8, 0),
          demoActor('bicycle', 1040, 470, -22, 0),
          demoActor('motorcycle', 60, 250, 26, 0)
        ]);
      }
    },
    zone: {
      name: '车辆进入禁行区',
      demoZones: [{ type: 'forbidden', x: 0.35, y: 0.5, w: 0.27, h: 0.28 }],
      actors: function () {
        return crowd(6, 100, 470, 140).concat([
          demoActor('car', 120, 330, 34, 0),
          demoActor('bicycle', 1000, 520, -8, 0)
        ]);
      }
    },
    fast: {
      name: '两轮车高速穿行',
      actors: function () {
        var list = [];
        for (var i = 0; i < 12; i++) {
          list.push(demoActor('person', 60 + i * 66, 455 + (i % 2) * 50, 0, i % 2 ? 1.2 : -1.2));
        }
        list.push(demoActor('bicycle', -140, 445, 24, 0));
        return list;
      }
    },
    hour: {
      name: '正常通行一小时',
      frames: 3600,
      interval: 1,
      line: { x1: 0.5, y1: 0.2, x2: 0.5, y2: 0.9 },
      demoZones: [{ type: 'forbidden', x: 0.15, y: 0.72, w: 0.3, h: 0.23 }],
      actors: function () {
        return crowd(10, 60, 400, 88).concat([
          demoActor('car', 80, 250, 8, 0),
          demoActor('car', 520, 210, -7, 0),
          demoActor('motorcycle', 300, 270, 6, 0),
          demoActor('bicycle', 760, 230, -5, 0)
        ]);
      },
      wrap: true
    },
    recall: {
      name: '禁行进入召回演练',
      demoZones: [{ type: 'forbidden', x: 0.25, y: 0.3, w: 0.5, h: 0.32 }],
      actors: function () {
        return crowd(6, 90, 470, 150).concat([
          demoActor('car', 60, 230, 30, 0),
          demoActor('car', 1000, 210, -28, 0),
          demoActor('motorcycle', -200, 270, 26, 0)
        ]);
      }
    }
  };

  function drawDemoBackground(ctx) {
    ctx.fillStyle = '#e7edf1';
    ctx.fillRect(0, 0, DEMO_SIZE, 540);
    ctx.fillStyle = '#d3dde4';
    ctx.fillRect(0, 0, DEMO_SIZE, 150);
    ctx.fillStyle = '#c3d0d8';
    for (var i = 0; i < 7; i++) ctx.fillRect(40 + i * 140, 40, 90, 110);
    ctx.fillStyle = '#aebbc4';
    ctx.fillRect(0, 150, DEMO_SIZE, 130);
    ctx.fillStyle = '#eef3f4';
    ctx.fillRect(0, 280, DEMO_SIZE, 260);
    ctx.strokeStyle = '#c8d4da';
    ctx.lineWidth = 2;
    ctx.setLineDash([16, 16]);
    ctx.beginPath();
    ctx.moveTo(0, 410);
    ctx.lineTo(DEMO_SIZE, 410);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(19,46,59,0.78)';
    ctx.fillRect(10, 510, 208, 20);
    ctx.fillStyle = '#ffffff';
    ctx.font = '12px "Microsoft YaHei", sans-serif';
    ctx.fillText('AI 合成示意 · 像素规则演算', 18, 524);
  }

  function drawDemoActor(ctx, actor, x, y) {
    var color = DEMO_COLORS[actor.type];
    ctx.fillStyle = 'rgb(' + color[0] + ',' + color[1] + ',' + color[2] + ')';
    if (actor.type === 'person') {
      ctx.fillRect(x - 7, y - 18, 14, 36);
      ctx.beginPath();
      ctx.arc(x, y - 26, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(x - 7, y - 20, 14, 8);
      return;
    }
    var width = actor.type === 'car' ? 76 : 44;
    var height = actor.type === 'car' ? 34 : 22;
    ctx.fillRect(x - width / 2, y - height, width, height);
    if (actor.type === 'car') ctx.fillRect(x - width / 2 + 12, y - height - 12, width - 24, 14);
    ctx.fillStyle = '#55606a';
    var wheelRadius = actor.type === 'car' ? 7 : 5;
    ctx.beginPath();
    ctx.arc(x - width / 2 + 12, y - 3, wheelRadius, 0, Math.PI * 2);
    ctx.arc(x + width / 2 - 12, y - 3, wheelRadius, 0, Math.PI * 2);
    ctx.fill();
  }

  function renderDemoFrame(index, scene) {
    var frameCanvas = document.createElement('canvas');
    frameCanvas.width = DEMO_SIZE;
    frameCanvas.height = 540;
    var ctx = frameCanvas.getContext('2d');
    drawDemoBackground(ctx);
    scene.actors().forEach(function (actor) {
      var x = actor.x + actor.vx * index;
      var y = actor.y + actor.vy * index;
      if (actor.type === 'person') {
        if (y < 300) y = 540 - (300 - y);
        if (y > 540) y = 300 + (y - 540);
      }
      if (scene.wrap) {
        var margin = 120;
        var span = DEMO_SIZE + margin * 2;
        x = ((x + margin) % span + span) % span - margin;
      }
      drawDemoActor(ctx, actor, x, y);
    });
    return frameCanvas;
  }

  // 像素规则：按合成图调色板分割色块，再做连通域合并得到目标框，不读取场景名称。
  function detectDemoFrame(frameCanvas) {
    var width = frameCanvas.width;
    var height = frameCanvas.height;
    var data = frameCanvas.getContext('2d').getImageData(0, 0, width, height).data;
    var step = 2;
    var gridWidth = Math.floor(width / step);
    var gridHeight = Math.floor(height / step);
    var palette = ['person', 'bicycle', 'motorcycle', 'car'].map(function (type) {
      return { type: type, color: DEMO_COLORS[type] };
    });
    var cells = new Uint8Array(gridWidth * gridHeight);
    for (var gy = 0; gy < gridHeight; gy++) {
      for (var gx = 0; gx < gridWidth; gx++) {
        var offset = ((gy * step) * width + (gx * step)) * 4;
        var red = data[offset];
        var green = data[offset + 1];
        var blue = data[offset + 2];
        for (var p = 0; p < palette.length; p++) {
          var color = palette[p].color;
          if (Math.abs(red - color[0]) < 26 && Math.abs(green - color[1]) < 26 && Math.abs(blue - color[2]) < 26) {
            cells[gy * gridWidth + gx] = p + 1;
            break;
          }
        }
      }
    }
    var stack = new Int32Array(gridWidth * gridHeight);
    var visited = new Uint8Array(gridWidth * gridHeight);
    var objects = [];
    for (var start = 0; start < cells.length; start++) {
      if (!cells[start] || visited[start]) continue;
      var typeIndex = cells[start];
      var minX = gridWidth;
      var minY = gridHeight;
      var maxX = 0;
      var maxY = 0;
      var area = 0;
      var top = 0;
      stack[top++] = start;
      visited[start] = 1;
      while (top > 0) {
        var cell = stack[--top];
        var cx = cell % gridWidth;
        var cy = (cell - cx) / gridWidth;
        area += 1;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        var neighbours = [cell - 1, cell + 1, cell - gridWidth, cell + gridWidth];
        for (var n = 0; n < 4; n++) {
          var next = neighbours[n];
          if (next < 0 || next >= cells.length) continue;
          if (n === 0 && cx === 0) continue;
          if (n === 1 && cx === gridWidth - 1) continue;
          if (cells[next] === typeIndex && !visited[next]) {
            visited[next] = 1;
            stack[top++] = next;
          }
        }
      }
      if (area < 12) continue;
      objects.push({
        type: palette[typeIndex - 1].type,
        x: (minX * step) / width,
        y: (minY * step) / height,
        w: ((maxX - minX + 1) * step) / width,
        h: ((maxY - minY + 1) * step) / height,
        score: 1
      });
    }
    return objects;
  }

  /* ---------- 序列装载 ---------- */

  function resetAnalysis() {
    state.tracks = [];
    state.nextTrackId = 1;
    state.detections = [];
    state.counts = { motor: 0, nonmotor: 0, person: 0 };
    state.flow = { positive: 0, negative: 0 };
    state.alerts = [];
    state.analysisIndex = -1;
    renderStats();
    renderAlerts();
  }

  function loadDemo(id) {
    var scene = demoScenes[id];
    if (!scene) return;
    stopPlay();
    state.source = 'demo';
    state.frames = [];
    var frameCount = scene.frames || 30;
    state.interval = scene.interval || 0.2;
    elements.interval.value = state.interval;
    state.demoScene = scene;
    state.frameCount = frameCount;
    state.frameCache = {};
    elements.sourceLabel.textContent = '合成示意 · 像素规则演算';
    applyDemoZones(scene);
    resetAnalysis();
    showFrame(0);
  }

  function demoFrameAt(index) {
    var cache = state.frameCache;
    if (cache[index]) return cache[index];
    var frameCanvas = renderDemoFrame(index, state.demoScene);
    var started = performance.now();
    var objects = detectDemoFrame(frameCanvas);
    var frame = {
      image: null,
      width: DEMO_SIZE,
      height: 540,
      objects: objects,
      ms: performance.now() - started
    };
    cache[index] = frame;
    return frame;
  }

  function applyDemoZones(scene) {
    state.zones = state.zones.filter(function (zone) { return !zone.demo; });
    state.demoZones = !state.zones.length ? (scene.demoZones || []).map(function (zone, index) {
        return {
          id: 'demo-' + scene.name + '-' + index,
          demo: true,
          type: zone.type,
          x: zone.x,
          y: zone.y,
          w: zone.w,
          h: zone.h,
          name: ZONE_LABEL[zone.type]
        };
    }) : [];
    // A demo line must not become a user-authored rule for imported images.
    if (state.line && state.line.demo) {
      state.line = null;
      saveLine();
    }
    if (!state.line && scene.line) {
      state.line = {
        demo: true,
        x1: scene.line.x1,
        y1: scene.line.y1,
        x2: scene.line.x2,
        y2: scene.line.y2,
        name: '穿线'
      };
      saveLine();
    }
    saveZones();
  }

  function loadImageSequence(files) {
    var list = Array.prototype.slice.call(files);
    if (!list.length) return;
    if (list.length > 20) {
      Desk.toast('一次最多处理 20 张图片，已只取前 20 张。');
      list = list.slice(0, 20);
    }
    list.sort(function (a, b) {
      return a.name.localeCompare(b.name, 'zh-CN', { numeric: true });
    });
    stopPlay();
    elements.btnFiles.disabled = true;
    elements.sourceLabel.textContent = '本地图片 · 模型识别中';
    state.frames = [];
    state.source = 'image';
    state.zones = state.zones.filter(function (zone) { return !zone.demo; });
    state.demoZones = [];
    state.line = null;
    saveZones();
    saveLine();

    var chain = Promise.resolve();
    list.forEach(function (file) {
      chain = chain.then(function () {
        return Desk.read(file).then(function (result) {
          var objects = result.objects.map(function (object) {
            return {
              type: object.type,
              x: object.x,
              y: object.y,
              w: object.w,
              h: object.h,
              score: object.score
            };
          });
          state.frames.push({
            image: result.image,
            width: result.width,
            height: result.height,
            objects: objects,
            ms: result.ms
          });
        });
      });
    });
    chain.then(function () {
      elements.btnFiles.disabled = false;
      if (!state.frames.length) {
        Desk.toast('没有可用图片。');
        return;
      }
      elements.sourceLabel.textContent = '本地图片 · 本机模型实测';
      resetAnalysis();
      showFrame(0);
    }).catch(function (error) {
      elements.btnFiles.disabled = false;
      elements.sourceLabel.textContent = '导入失败';
      Desk.toast(error && error.message ? error.message : '图片读取失败。');
    });
  }

  /* ---------- 单帧分析 ---------- */

  function analyze(frame, index) {
    var started = performance.now();
    var detections = frame.objects.map(function (object) {
      var cls = classifyType(object.type);
      return {
        type: object.type,
        cls: cls,
        x: object.x,
        y: object.y,
        w: object.w,
        h: object.h,
        score: object.score,
        fx: object.x + object.w / 2,
        fy: object.y + object.h,
        trackId: null
      };
    }).filter(function (detection) { return detection.cls; });

    if (index <= state.analysisIndex) {
      state.tracks = [];
      state.nextTrackId = 1;
      state.flow = { positive: 0, negative: 0 };
      state.alerts = [];
      state.analysisIndex = -1;
    }
    var step = trackStep(state.tracks, detections, 0.2, state.nextTrackId);
    state.tracks = step.tracks;
    state.nextTrackId = step.nextId;
    state.detections = detections;
    state.counts = countClasses(state.detections, state.tracks);
    state.analysisIndex = index;

    applyTrackRules(frame, index);
    state.lastMs = state.source === 'image' ? frame.ms : performance.now() - started;
    renderStats();
  }

  function applyTrackRules(frame, index) {
    state.tracks.forEach(function (track) {
      if (track.frames < 2) return;
      track.speed = speedMetersPerSecond(track, frame.width, frame.height, state.pxPerMeter, state.interval);

      var isVehicle = track.ruleClass !== 'person';

      state.zones.concat(state.demoZones).forEach(function (zone) {
        if (track.zoneHits[zone.id]) return;
        if (!pointInRect(track.fx, track.fy, zone)) return;
        if (!isVehicle) return;
        track.zoneHits[zone.id] = true;
        pushAlert(
          'zone-' + track.id + '-' + zone.id,
          CLASS_LABEL[track.ruleClass] + '进入' + ZONE_LABEL[zone.type],
          '位置(' + Math.round(track.fx * frame.width) + ',' + Math.round(track.fy * frame.height) + ')，第 ' + (index + 1) + ' 帧，请人工复核。',
          { frame: index, point: { x: track.fx, y: track.fy }, zoneId: zone.id, camera: elements.camera.value }
        );
      });

      if (!isVehicle) return;

      if (state.line) {
        var from = { x: track.prevFx, y: track.prevFy };
        var to = { x: track.fx, y: track.fy };
        var lineFrom = { x: state.line.x1, y: state.line.y1 };
        var lineTo = { x: state.line.x2, y: state.line.y2 };
        var crossedLine = segmentsCross(from, to, lineFrom, lineTo) ||
          (state.line.x1 === state.line.x2 && state.line.y1 !== state.line.y2 &&
            from.x !== to.x &&
            (from.x - state.line.x1) * (to.x - state.line.x1) < 0 &&
            Math.min(from.y, to.y) <= Math.max(lineFrom.y, lineTo.y) && Math.max(from.y, to.y) >= Math.min(lineFrom.y, lineTo.y));
        if (crossedLine) {
          var direction = crossingDirection(from, to);
          if (!track.crossed[direction]) {
            track.crossed[direction] = true;
            state.flow[direction] += 1;
          }
        }
      }

      if (track.ruleClass === 'nonmotor' && !track.fast && track.speed >= state.fastThreshold) {
        var nearPerson = state.tracks.some(function (other) {
          if (other.cls !== 'person') return false;
          var dx = (other.fx - track.fx) * frame.width;
          var dy = (other.fy - track.fy) * frame.height;
          return Math.sqrt(dx * dx + dy * dy) / state.pxPerMeter <= state.nearMeters;
        });
        if (nearPerson) {
          track.fast = true;
          pushAlert(
            'fast-' + track.id,
            '非机动车高速穿行人群',
            '测算速度 ' + track.speed.toFixed(1) + ' 米/秒，靠近行人 ' + state.nearMeters.toFixed(1) + ' 米内，请人工复核。',
            { frame: index, point: { x: track.fx, y: track.fy }, camera: elements.camera.value }
          );
        }
      }
    });
  }

  function countClasses(detections, tracks) {
    var counts = { motor: 0, nonmotor: 0, person: 0 };
    var trackById = {};
    tracks.forEach(function (track) { trackById[track.id] = track; });
    detections.forEach(function (detection) {
      var track = detection.trackId ? trackById[detection.trackId] : null;
      counts[track ? track.cls : detection.cls] += 1;
    });
    return counts;
  }

  function pushAlert(key, title, detail, evidence) {
    if (state.alerts.some(function (alert) { return alert.key === key; })) return;
    state.alerts.unshift({
      key: key,
      title: title,
      detail: detail,
      frame: evidence ? evidence.frame : state.index,
      point: evidence ? evidence.point : null,
      camera: evidence && evidence.camera ? evidence.camera : elements.camera.value,
      time: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
      status: 'pending'
    });
    renderAlerts();
  }

  /* ---------- 渲染 ---------- */

  var displayCanvas = document.createElement('canvas');
  var displayContext = displayCanvas.getContext('2d');

  function currentFrame() {
    if (state.source === 'demo') return demoFrameAt(state.index);
    return state.frames[state.index] || null;
  }

  // 展示层：街道背景加检测框位置的造型。检测画布仍是纯色块连通域，两层共用同一坐标。
  function drawDisplay(frame, index) {
    var width = frame.width;
    var height = frame.height;
    displayCanvas.width = width;
    displayCanvas.height = height;
    displayContext.clearRect(0, 0, width, height);
    if (state.source === 'demo') {
      Street.backdrop(displayContext, '02', 'AI 合成示意 · 像素规则演算');
      var actorAt = {};
      sceneActorsAt(index).forEach(function (actor) {
        actorAt[actor.key] = actor;
      });
      state.detections.forEach(function (detection) {
        var actor = actorAt[detection.key];
        if (!actor) return;
        Street.actor(displayContext, actor.type === 'car' ? 'car' : (actor.type === 'person' ? 'person' : 'motorcycle'),
          (detection.x + detection.w / 2) * width, (detection.y + detection.h) * height, CLASS_COLOR[detection.cls]);
      });
    } else {
      displayContext.drawImage(frame.image, 0, 0, width, height);
    }
    return displayCanvas;
  }

  function sceneActorsAt(index) {
    var list = [];
    state.demoScene.actors().forEach(function (actor) {
      var x = actor.x + actor.vx * index;
      var y = actor.y + actor.vy * index;
      if (actor.type === 'person') {
        if (y < 300) y = 540 - (300 - y);
        if (y > 540) y = 300 + (y - 540);
      }
      if (state.demoScene.wrap) {
        var margin = 120;
        var span = DEMO_SIZE + margin * 2;
        x = ((x + margin) % span + span) % span - margin;
      }
      list.push({ key: Math.round(x) + ',' + Math.round(y), type: actor.type, x: x, y: y });
    });
    return list;
  }

  function showFrame(index) {
    var total = state.source === 'demo' ? state.frameCount : state.frames.length;
    if (!total) return;
    state.index = Math.max(0, Math.min(index, total - 1));
    var frame = currentFrame();
    analyze(frame, state.index);
    canvas.width = frame.width;
    canvas.height = frame.height;
    context.drawImage(drawDisplay(frame, state.index), 0, 0);
    drawZones();
    drawLine();
    drawDetections();
    elements.frameLabel.textContent =
      '第 ' + (state.index + 1) + ' / ' + total + ' 帧 · 相对时间 ' +
      (state.index * state.interval).toFixed(1) + ' 秒 · ' + (state.source === 'demo' ? '规则耗时 ' : '模型耗时 ') +
      state.lastMs.toFixed(0) + ' ms';
    renderStats();
  }

  function drawZones() {
    state.zones.concat(state.demoZones).forEach(function (zone) {
      var x = zone.x * canvas.width;
      var y = zone.y * canvas.height;
      var w = zone.w * canvas.width;
      var h = zone.h * canvas.height;
      var forbidden = zone.type === 'forbidden';
      context.fillStyle = forbidden ? 'rgba(172,66,28,0.18)' : 'rgba(0,108,101,0.14)';
      context.fillRect(x, y, w, h);
      context.strokeStyle = forbidden ? '#ac421c' : '#006c65';
      context.lineWidth = 2;
      context.strokeRect(x, y, w, h);
      context.fillStyle = forbidden ? '#ac421c' : '#006c65';
      context.font = '13px "Microsoft YaHei", sans-serif';
      context.fillText(zone.name || ZONE_LABEL[zone.type], x + 6, y + 16);
    });
  }

  function drawLine() {
    if (!state.line) return;
    context.strokeStyle = '#6b4fb3';
    context.lineWidth = 2;
    context.setLineDash([8, 6]);
    context.beginPath();
    context.moveTo(state.line.x1 * canvas.width, state.line.y1 * canvas.height);
    context.lineTo(state.line.x2 * canvas.width, state.line.y2 * canvas.height);
    context.stroke();
    context.setLineDash([]);
    context.fillStyle = '#6b4fb3';
    context.font = '13px "Microsoft YaHei", sans-serif';
    context.fillText(state.line.name || '穿线', state.line.x1 * canvas.width + 6, state.line.y1 * canvas.height + 16);
  }

  function drawDetections() {
    state.detections.forEach(function (detection) {
      var cls = detection.cls;
      var x = detection.x * canvas.width;
      var y = detection.y * canvas.height;
      var w = detection.w * canvas.width;
      var h = detection.h * canvas.height;
      context.strokeStyle = CLASS_COLOR[cls];
      context.lineWidth = 2;
      context.strokeRect(x, y, w, h);
      context.fillStyle = CLASS_COLOR[cls];
      context.font = '12px "Microsoft YaHei", sans-serif';
      context.fillText(CLASS_LABEL[cls], x, Math.max(12, y - 4));
    });
  }

  function renderStats() {
    elements.statMotor.textContent = state.counts.motor;
    elements.statNonmotor.textContent = state.counts.nonmotor;
    elements.statPerson.textContent = state.counts.person;
    elements.statFlow.textContent = state.flow.positive + state.flow.negative;
    elements.flowPositive.textContent = state.flow.positive;
    elements.flowNegative.textContent = state.flow.negative;
    var seconds = Math.max(state.index, 1) * state.interval;
    elements.flowRate.textContent = '约 ' + ((state.flow.positive + state.flow.negative) / seconds * 60).toFixed(1) + ' 次/分钟';
    elements.statMs.textContent = state.lastMs.toFixed(0) + ' ms';
    elements.statSource.textContent = state.source === 'demo' ? '合成示意（像素规则）' : '本地图片（本机模型）';

    var list = elements.trackList;
    list.textContent = '';
    var vehicles = state.tracks.filter(function (track) {
      return track.cls !== 'person' && !track.missed;
    });
    if (!vehicles.length) {
      var empty = document.createElement('p');
      empty.className = 'muted t02-note';
      empty.textContent = '暂无车辆轨迹';
      list.appendChild(empty);
    }
    vehicles.slice(0, 6).forEach(function (track) {
      var row = document.createElement('div');
      row.className = 't02-track-row';
      var name = document.createElement('span');
      name.className = 't02-track-name';
      var text = '目标 #' + track.id + ' · ' + CLASS_LABEL[track.cls];
      if (track.speed !== null) text += ' · ' + track.speed.toFixed(1) + ' 米/秒';
      name.textContent = text;
      var select = document.createElement('select');
      ['motor', 'nonmotor', 'person'].forEach(function (cls) {
        var option = document.createElement('option');
        option.value = cls;
        option.textContent = CLASS_LABEL[cls];
        option.selected = cls === track.cls;
        select.appendChild(option);
      });
      select.addEventListener('change', function () {
        track.cls = select.value;
        state.counts = countClasses(state.detections, state.tracks);
        renderStats();
        drawDetections();
      });
      row.appendChild(name);
      row.appendChild(select);
      list.appendChild(row);
    });
  }

  function renderAlerts() {
    var list = elements.alertList;
    list.textContent = '';
    if (!state.alerts.length) {
      var empty = document.createElement('li');
      empty.className = 'empty';
      empty.textContent = '暂无提示';
      list.appendChild(empty);
    }
    var confirmed = 0;
    var ignored = 0;
    state.alerts.forEach(function (alert) {
      if (alert.status === 'confirmed') confirmed += 1;
      if (alert.status === 'ignored') ignored += 1;
      var item = document.createElement('li');
      var title = document.createElement('div');
      title.className = 't02-alert-title';
      title.textContent = alert.title;
      var detail = document.createElement('div');
      detail.className = 't02-alert-detail';
      detail.textContent = alert.detail;
      var actions = document.createElement('div');
      actions.className = 't02-alert-actions';
      var confirm = document.createElement('button');
      confirm.textContent = '确认';
      confirm.addEventListener('click', function () {
        alert.status = 'confirmed';
        renderAlerts();
      });
      var send = document.createElement('button');
      send.textContent = '送交 #10';
      send.addEventListener('click', function () {
        sendAlert(alert);
      });
      var ignore = document.createElement('button');
      ignore.textContent = '忽略';
      ignore.addEventListener('click', function () {
        alert.status = 'ignored';
        renderAlerts();
      });
      var status = document.createElement('span');
      status.className = 't02-alert-status';
      status.textContent = alert.status === 'confirmed' ? '已确认' : (alert.status === 'ignored' ? '已忽略' : '');
      actions.appendChild(confirm);
      actions.appendChild(send);
      actions.appendChild(ignore);
      actions.appendChild(status);
      item.appendChild(title);
      item.appendChild(detail);
      item.appendChild(actions);
      list.appendChild(item);
    });
    elements.statConfirmed.textContent = confirmed;
    elements.statIgnored.textContent = ignored;
  }

  function sendAlert(alert) {
    var frameIndex = alert.frame;
    var alertTitle = alert.title;
    var alertDetail = alert.detail;
    var alertCamera = alert.camera;
    var total = state.source === 'demo' ? state.frameCount : state.frames.length;
    if (frameIndex === null || frameIndex === undefined || frameIndex >= total) return;
    stopPlay();
    resetAnalysis();
    replayTo(frameIndex);
    var detail = alertDetail + ' 点位 ' + alertCamera + '。';
    Desk.link({
      title: alertTitle,
      detail: detail.slice(0, 180),
      camera: alertCamera,
      canvas: canvas,
      at: localNow()
    });
  }

  /* ---------- 区域与穿线持久化 ---------- */

  function saveZones() {
    localStorage.setItem(ZONE_KEY, JSON.stringify(state.zones));
    elements.zoneStatus.textContent = '已保存到本机 · 区域 ' + state.zones.length + ' 个';
  }

  function saveLine() {
    localStorage.setItem(LINE_KEY, JSON.stringify(state.line));
  }

  function loadSaved() {
    try {
      state.zones = JSON.parse(localStorage.getItem(ZONE_KEY) || '[]');
      state.line = JSON.parse(localStorage.getItem(LINE_KEY) || 'null');
      var params = JSON.parse(localStorage.getItem(PARAM_KEY) || '{}');
      if (params.interval) state.interval = params.interval;
      if (params.pxPerMeter) state.pxPerMeter = params.pxPerMeter;
      if (params.fastThreshold) state.fastThreshold = params.fastThreshold;
      if (params.nearMeters) state.nearMeters = params.nearMeters;
    } catch (error) {
      state.zones = [];
      state.demoZones = [];
      state.line = null;
    }
    elements.interval.value = state.interval;
    elements.pxPerMeter.value = state.pxPerMeter;
    elements.fastThreshold.value = state.fastThreshold;
    elements.nearMeters.value = state.nearMeters;
    elements.zoneStatus.textContent = '区域保存在本机浏览器';
  }

  function saveParams() {
    localStorage.setItem(PARAM_KEY, JSON.stringify({
      interval: state.interval,
      pxPerMeter: state.pxPerMeter,
      fastThreshold: state.fastThreshold,
      nearMeters: state.nearMeters
    }));
  }

  /* ---------- 绘制交互 ---------- */

  function canvasPoint(event) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / rect.width,
      y: (event.clientY - rect.top) / rect.height
    };
  }

  function redraw() {
    var frame = currentFrame();
    if (!frame) return;
    canvas.width = frame.width;
    context.drawImage(drawDisplay(frame, state.index), 0, 0);
    drawZones();
    drawLine();
    drawDetections();
    if (state.drag) {
      context.strokeStyle = '#ac421c';
      context.setLineDash([6, 4]);
      if (state.drag.mode === 'line') {
        context.beginPath();
        context.moveTo(state.drag.start.x * canvas.width, state.drag.start.y * canvas.height);
        context.lineTo(state.drag.end.x * canvas.width, state.drag.end.y * canvas.height);
        context.stroke();
      } else {
        context.strokeRect(
          Math.min(state.drag.start.x, state.drag.end.x) * canvas.width,
          Math.min(state.drag.start.y, state.drag.end.y) * canvas.height,
          Math.abs(state.drag.end.x - state.drag.start.x) * canvas.width,
          Math.abs(state.drag.end.y - state.drag.start.y) * canvas.height
        );
      }
      context.setLineDash([]);
    }
  }

  /* ---------- 播放与步骤 ---------- */

  function stopPlay() {
    state.playing = false;
    if (state.timer) {
      clearInterval(state.timer);
      state.timer = null;
    }
    elements.btnPlay.textContent = '播放';
  }

  function step() {
    var total = state.source === 'demo' ? state.frameCount : state.frames.length;
    if (!total) return;
    if (state.index >= total - 1) {
      stopPlay();
      return;
    }
    showFrame(state.index + 1);
  }

  function back() {
    var total = state.source === 'demo' ? state.frameCount : state.frames.length;
    if (!total || state.index === 0) return;
    stopPlay();
    replayTo(state.index - 1);
  }

  function replayTo(index) {
    resetAnalysis();
    for (var i = 0; i <= index; i++) {
      showFrame(i);
    }
  }

  function togglePlay() {
    if (state.playing) {
      stopPlay();
      return;
    }
    if (!state.frames.length) return;
    state.playing = true;
    elements.btnPlay.textContent = '暂停';
    state.timer = setInterval(step, Math.max(120, state.interval * 1000));
  }

  /* ---------- 事件绑定 ---------- */

  function setup() {
    loadSaved();
    elements.btnDemo.addEventListener('click', function () {
      loadDemo(elements.demoSelect.value);
    });
    elements.fileInput.addEventListener('change', function (event) {
      loadImageSequence(event.target.files);
      event.target.value = '';
    });
    elements.btnFiles.addEventListener('click', function () {
      elements.fileInput.click();
    });
    ['interval', 'pxPerMeter', 'fastThreshold', 'nearMeters'].forEach(function (id) {
      elements[id].addEventListener('change', function () {
        var value = parseFloat(elements[id].value);
        if (!(value > 0)) {
          Desk.toast('请输入大于 0 的数值。');
          return;
        }
        state[id] = value;
        saveParams();
          if (state.frames.length) {
            resetAnalysis();
            replayTo(state.index);
          }
      });
    });
    elements.btnPlay.addEventListener('click', togglePlay);
    elements.btnNext.addEventListener('click', step);
    elements.btnPrev.addEventListener('click', back);
    elements.btnReset.addEventListener('click', function () {
      stopPlay();
      resetAnalysis();
      showFrame(0);
    });

    elements.btnDraw.addEventListener('click', function () {
      state.drawMode = state.drawMode ? null : elements.drawType.value;
      elements.btnDraw.textContent = state.drawMode ? '取消绘制' : '开始绘制';
      elements.btnDraw.classList.toggle('active', !!state.drawMode);
      elements.drawHint.hidden = !state.drawMode;
    });
    elements.drawType.addEventListener('change', function () {
      if (state.drawMode) state.drawMode = elements.drawType.value;
    });

    elements.btnSaveZones.addEventListener('click', function () {
      saveZones();
      saveLine();
      Desk.toast('区域与穿线已保存到本机浏览器。');
    });
    elements.btnClearZones.addEventListener('click', function () {
      state.zones = [];
      state.line = null;
      saveZones();
      saveLine();
      resetAnalysis();
      replayTo(state.index);
      showFrame(state.index);
    });

    canvas.addEventListener('mousedown', function (event) {
      if (!state.drawMode) return;
      event.preventDefault();
      state.drag = { mode: state.drawMode, start: canvasPoint(event), end: canvasPoint(event) };
      redraw();
    });
    canvas.addEventListener('mousemove', function (event) {
      if (!state.drag) return;
      state.drag.end = canvasPoint(event);
      redraw();
    });
    window.addEventListener('mouseup', finishDraw);
    canvas.addEventListener('touchstart', function (event) {
      if (!state.drawMode) return;
      event.preventDefault();
      state.drag = { mode: state.drawMode, start: canvasPoint(event.touches[0]), end: canvasPoint(event.touches[0]) };
    });
    canvas.addEventListener('touchmove', function (event) {
      if (!state.drag) return;
      event.preventDefault();
      state.drag.end = canvasPoint(event.touches[0]);
      redraw();
    });
    window.addEventListener('touchend', finishDraw);

    elements.btnLink.addEventListener('click', function () {
      var pending = state.alerts.filter(function (alert) { return alert.status === 'pending'; });
      var detail = '本帧机动车 ' + state.counts.motor + '、非机动车 ' + state.counts.nonmotor +
        '、行人 ' + state.counts.person + '，穿线 ' + (state.flow.positive + state.flow.negative) +
        ' 次，待复核提示 ' + pending.length + ' 条。';
      if (Desk.link({
        title: '车流与穿行提示',
        detail: detail.slice(0, 180),
        camera: elements.camera.value,
        canvas: canvas,
        at: localNow()
      })) Desk.toast('已送交 #10 人工复核。');
    });

    var query = new URLSearchParams(window.location.search);
    var demo = query.get('demo') && demoScenes[query.get('demo')] ? query.get('demo') : 'mixed';
    elements.demoSelect.value = demo;
    loadDemo(demo);
    var steps = parseInt(query.get('steps') || '0', 10);
    for (var i = 0; i < steps; i++) step();
  }

  function localNow() {
    var now = new Date();
    var pad = function (value) { return value < 10 ? '0' + value : '' + value; };
    return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) +
      'T' + pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds());
  }

  function finishDraw() {
    if (!state.drag) return;
    var drag = state.drag;
    state.drag = null;
    if (drag.mode === 'line') {
      var distance = Math.sqrt(Math.pow(drag.end.x - drag.start.x, 2) + Math.pow(drag.end.y - drag.start.y, 2));
      if (distance < 0.05) {
        Desk.toast('穿线太短，请重新拖拽。');
      } else {
        state.line = {
          x1: drag.start.x,
          y1: drag.start.y,
          x2: drag.end.x,
          y2: drag.end.y,
          name: '穿线'
        };
        saveLine();
      }
    } else {
      var width = Math.abs(drag.end.x - drag.start.x);
      var height = Math.abs(drag.end.y - drag.start.y);
      if (width < 0.03 || height < 0.03) {
        Desk.toast('区域太小，请重新拖拽。');
      } else {
        state.zones.push({
          id: 'z' + Date.now() + Math.random().toString(36).slice(2, 6),
          type: drag.mode,
          x: Math.min(drag.start.x, drag.end.x),
          y: Math.min(drag.start.y, drag.end.y),
          w: width,
          h: height,
          name: ZONE_LABEL[drag.mode]
        });
        saveZones();
      }
    }
    resetAnalysis();
      replayTo(state.index);
  }

  window.__t02 = {
    classifyType: classifyType,
    pointInRect: pointInRect,
    segmentsCross: segmentsCross,
    trackStep: trackStep,
    speedMetersPerSecond: speedMetersPerSecond,
    detectDemoFrame: detectDemoFrame,
    runDemoRange: function (fromIndex, toIndex) {
      for (var i = fromIndex; i <= toIndex; i++) {
        analyze(demoFrameAt(i), i);
      }
      showFrame(toIndex);
      return { index: state.index, flow: state.flow, alertCount: state.alerts.length };
    },
    state: state
  };

  setup();
})();
