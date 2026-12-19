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

  Desk.mount('05', '异常聚集', '按图片序列统计人数变化，提示人数突增和长时间围聚，并按区域与时段白名单过滤。');

  var WL_KEY = 'saig05.whitelist.v2';
  var PARAM_KEY = 'saig05.params.v2';
  var SURGE_WINDOW_MINUTES = 10;
  var DEMO_SIZE = 960;
  var DEMO_HEIGHT = 540;
  var PERSON_COLOR = [232, 150, 60];
  var PERSON_LABEL = 'AI 合成示意 · 像素人数统计';

  var canvas = document.getElementById('frame');
  var context = canvas.getContext('2d');
  var curveCanvas = document.getElementById('curve');
  var curveContext = curveCanvas.getContext('2d');
  var elements = {};
  ['demoSelect', 'btnDemo', 'fileInput', 'btnFiles', 'sourceLabel', 'interval', 'surgeThreshold',
    'lingerCount', 'lingerMinutes', 'startTime', 'btnPlay', 'btnNext', 'btnReset', 'drawType', 'btnDraw',
    'btnResetRegion', 'regionLabel', 'statCount', 'statDelta', 'surgeWindow', 'statStay', 'statState',
    'whitelist', 'wlType', 'wlStart', 'wlEnd', 'btnAddWl', 'alertList', 'statConfirmed', 'statIgnored',
    'camera', 'btnLink', 'drawHint'].forEach(function (id) {
    elements[id] = document.getElementById(id);
  });

  var state = {
    source: 'demo',
    frames: [],
    index: 0,
    interval: 1,
    surgeThreshold: 10,
    lingerCount: 12,
    lingerMinutes: 5,
    startTime: '09:00',
    region: null,
    whitelist: [],
    history: [],
    alerts: [],
    playing: false,
    timer: null,
    drawMode: null,
    drag: null,
    current: null
  };

  /* ---------- 纯规则函数 ---------- */

  function pointInRect(x, y, rect) {
    return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
  }

  function timeToMinutes(text) {
    var parts = String(text || '').split(':');
    var hours = parseInt(parts[0], 10);
    var minutes = parseInt(parts[1], 10);
    if (!isFinite(hours) || !isFinite(minutes)) return null;
    return hours * 60 + minutes;
  }

  function minutesToTime(total) {
    var value = ((total % 1440) + 1440) % 1440;
    return pad(Math.floor(value / 60)) + ':' + pad(value % 60);
  }

  function pad(value) {
    return value < 10 ? '0' + value : '' + value;
  }

  // 判断本地分钟数是否落在时段内，start > end 表示跨日时段。
  function inTimeWindow(minute, start, end) {
    if (start === end) return true;
    return start < end
      ? minute >= start && minute < end
      : minute >= start || minute < end;
  }

  function countPeople(people, region, whitelistAreas) {
    var filtered = people.filter(function (point) {
      if (region && !pointInRect(point.x, point.y, region)) return false;
      return !whitelistAreas.some(function (area) {
        return pointInRect(point.x, point.y, area);
      });
    });
    return filtered.length;
  }

  function judgeHistory(history, surgeThreshold, lingerCount, lingerMinutes, interval) {
    var current = history[history.length - 1];
    var windowBack = Math.round(SURGE_WINDOW_MINUTES / interval);
    var baseline = history.length > windowBack ? history[history.length - 1 - windowBack] : null;
    var delta = baseline ? current.count - baseline.count : 0;
    var stayMinutes = 0;
    for (var i = history.length - 1; i >= 0; i--) {
      if (history[i].count >= lingerCount) stayMinutes += interval;
      else break;
    }
    var surge = baseline !== null && delta >= surgeThreshold;
    var linger = stayMinutes >= lingerMinutes;
    return { delta: delta, stayMinutes: stayMinutes, surge: surge, linger: linger, baselineReady: baseline !== null };
  }

  /* ---------- 合成图与像素人数统计 ---------- */

  function demoPoint(x, y) {
    return { x: x / DEMO_SIZE, y: y / DEMO_HEIGHT };
  }

  function crowd(count, centerX, centerY, spreadX, spreadY) {
    var list = [];
    for (var i = 0; i < count; i++) {
      var angle = (Math.PI * 2 * i) / count;
      var factor = 0.5 + (i % 4) * 0.17;
      list.push(demoPoint(
        centerX + Math.cos(angle) * spreadX * factor,
        centerY + Math.sin(angle) * spreadY * factor
      ));
    }
    return list;
  }

  var demoScenes = {
    normal: {
      name: '正常通行',
      frames: 3600,
      intervalSeconds: 1,
      people: function (index) {
        var list = [];
        for (var i = 0; i < 8; i++) {
          list.push(demoPoint(80 + ((i * 110 + index * 14) % 860), 300 + (i % 3) * 60));
        }
        return list;
      }
    },
    surge: {
      name: '人数突增',
      frames: 16,
      people: function (index) {
        var list = [];
        for (var i = 0; i < 5; i++) list.push(demoPoint(80 + i * 90 + index * 6, 300));
        var extra = Math.max(0, (index - 4) * 2);
        return list.concat(crowd(extra, 600, 300, 120, 80));
      }
    },
    linger: {
      name: '长时间围聚',
      frames: 16,
      people: function () {
        return crowd(16, 480, 290, 130, 90);
      }
    },
    queue: {
      name: '排队区',
      frames: 16,
      demoWhitelist: [{ type: 'area', x: 0.12, y: 0.6, w: 0.34, h: 0.28 }],
      people: function (index) {
        var list = [];
        for (var i = 0; i < 16; i++) {
          list.push(demoPoint(140 + (i % 8) * 30 + index * 2, 360 + Math.floor(i / 8) * 40));
        }
        return list.concat(crowd(6, 700, 300, 100, 60));
      }
    },
    show: {
      name: '表演时段',
      frames: 16,
      demoTimeWhitelist: { type: 'time', start: '09:00', end: '10:00' },
      people: function () {
        return crowd(18, 480, 290, 140, 95);
      }
    }
  };

  function drawDemoBackground(ctx) {
    ctx.fillStyle = '#e7edf1';
    ctx.fillRect(0, 0, DEMO_SIZE, DEMO_HEIGHT);
    ctx.fillStyle = '#d3dde4';
    ctx.fillRect(0, 0, DEMO_SIZE, 130);
    ctx.fillStyle = '#c3d0d8';
    for (var i = 0; i < 7; i++) ctx.fillRect(40 + i * 140, 36, 90, 94);
    ctx.fillStyle = '#aebbc4';
    ctx.fillRect(0, 130, DEMO_SIZE, 120);
    ctx.fillStyle = '#eef3f4';
    ctx.fillRect(0, 250, DEMO_SIZE, 290);
    ctx.strokeStyle = '#c8d4da';
    ctx.lineWidth = 2;
    ctx.setLineDash([16, 16]);
    ctx.beginPath();
    ctx.moveTo(0, 410);
    ctx.lineTo(DEMO_SIZE, 410);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(19,46,59,0.78)';
    ctx.fillRect(10, DEMO_HEIGHT - 30, 230, 20);
    ctx.fillStyle = '#ffffff';
    ctx.font = '12px "Microsoft YaHei", sans-serif';
    ctx.fillText(PERSON_LABEL, 18, DEMO_HEIGHT - 16);
  }

  function renderDemoFrame(index, scene) {
    var frameCanvas = document.createElement('canvas');
    frameCanvas.width = DEMO_SIZE;
    frameCanvas.height = DEMO_HEIGHT;
    var ctx = frameCanvas.getContext('2d');
    drawDemoBackground(ctx);
    ctx.fillStyle = 'rgb(' + PERSON_COLOR[0] + ',' + PERSON_COLOR[1] + ',' + PERSON_COLOR[2] + ')';
    scene.people(index).forEach(function (point) {
      var x = point.x * DEMO_SIZE;
      var y = point.y * DEMO_HEIGHT;
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, Math.PI * 2);
      ctx.fill();
    });
    return frameCanvas;
  }

  // 像素规则：按合成图人物色块做连通域计数，不读取场景名称。
  function detectDemoFrame(frameCanvas) {
    var width = frameCanvas.width;
    var height = frameCanvas.height;
    var data = frameCanvas.getContext('2d').getImageData(0, 0, width, height).data;
    var step = 2;
    var gridWidth = Math.floor(width / step);
    var gridHeight = Math.floor(height / step);
    var cells = new Uint8Array(gridWidth * gridHeight);
    for (var gy = 0; gy < gridHeight; gy++) {
      for (var gx = 0; gx < gridWidth; gx++) {
        var offset = ((gy * step) * width + (gx * step)) * 4;
        var red = data[offset];
        var green = data[offset + 1];
        var blue = data[offset + 2];
        if (Math.abs(red - PERSON_COLOR[0]) < 30 && Math.abs(green - PERSON_COLOR[1]) < 30 && Math.abs(blue - PERSON_COLOR[2]) < 30) {
          cells[gy * gridWidth + gx] = 1;
        }
      }
    }
    var stack = new Int32Array(gridWidth * gridHeight);
    var visited = new Uint8Array(gridWidth * gridHeight);
    var objects = [];
    for (var start = 0; start < cells.length; start++) {
      if (!cells[start] || visited[start]) continue;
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
          if (cells[next] && !visited[next]) {
            visited[next] = 1;
            stack[top++] = next;
          }
        }
      }
      if (area < 8) continue;
      objects.push({
        type: 'person',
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
    state.history = [];
    state.alerts = [];
    state.eventFired = {};
    renderAlerts();
  }

  function loadDemo(id) {
    var scene = demoScenes[id];
    if (!scene) return;
    stopPlay();
    state.source = 'demo';
    state.frames = [];
    state.demoScene = scene;
    state.frameCount = scene.frames;
    state.frameCache = {};
    state.interval = 1;
    if (scene.intervalMinutes) {
      state.interval = scene.intervalMinutes;
    }
    if (scene.intervalSeconds) {
      state.interval = scene.intervalSeconds / 60;
    }
    elements.interval.value = state.interval;
    applyDemoWhitelist(scene);
    elements.sourceLabel.textContent = '合成示意 · 块规则人数统计';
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
      height: DEMO_HEIGHT,
      objects: objects,
      ms: performance.now() - started
    };
    cache[index] = frame;
    return frame;
  }

  function applyDemoWhitelist(scene) {
    var added = false;
    if (scene.demoWhitelist && !state.whitelist.some(function (item) { return item.type === 'area' && item.demo; })) {
      state.whitelist = state.whitelist.concat(scene.demoWhitelist.map(function (item) {
        return { type: item.type, x: item.x, y: item.y, w: item.w, h: item.h, demo: true };
      }));
      added = true;
    }
    if (scene.demoTimeWhitelist && !state.whitelist.some(function (item) { return item.type === 'time' && item.demo; })) {
      state.whitelist = state.whitelist.concat([{
        type: 'time',
        start: scene.demoTimeWhitelist.start,
        end: scene.demoTimeWhitelist.end,
        demo: true
      }]);
      added = true;
    }
    if (added) saveWhitelist();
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
    // Demo-only exemptions never suppress rules on user-imported images.
    state.whitelist = state.whitelist.filter(function (item) { return !item.demo; });
    saveWhitelist();

    var chain = Promise.resolve();
    list.forEach(function (file) {
      chain = chain.then(function () {
        return Desk.read(file).then(function (result) {
          var objects = result.objects.filter(function (object) { return object.type === 'person'; }).map(function (object) {
            return {
              type: 'person',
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
    var people = frame.objects.map(function (object) {
      return {
        x: object.x + object.w / 2,
        y: object.y + object.h,
        box: object
      };
    });
    var whitelistAreas = state.whitelist.filter(function (item) { return item.type === 'area'; });
    var filtered = people.filter(function (point) {
      if (state.region && !pointInRect(point.x, point.y, state.region)) return false;
      return !whitelistAreas.some(function (area) { return pointInRect(point.x, point.y, area); });
    });
    var currentMinute = (timeToMinutes(state.startTime) + index * state.interval) % 1440;
    var timeActive = state.whitelist.some(function (item) {
      return item.type === 'time' && inTimeWindow(currentMinute, timeToMinutes(item.start), timeToMinutes(item.end));
    });
    var sample = {
      index: index,
      minute: currentMinute,
      count: filtered.length,
      timeActive: timeActive
    };
    state.history = state.history.filter(function (item) { return item.index < index; });
    state.history.push(sample);
    state.current = sample;
    var verdict = judgeHistory(state.history, state.surgeThreshold, state.lingerCount, state.lingerMinutes, state.interval);
    state.verdict = verdict;

    if (!timeActive) {
      if (verdict.surge) {
        pushAlert(
          'surge-' + index,
          '人数突增',
          '当前 ' + sample.count + ' 人，' + SURGE_WINDOW_MINUTES + ' 分钟内增加 ' + verdict.delta + ' 人，请人工复核。'
        );
      }
      if (verdict.linger) {
        pushAlert(
          'linger-' + index,
          '人群长时间围聚',
          '当前 ' + sample.count + ' 人，已持续 ' + verdict.stayMinutes + ' 分钟，请人工复核。'
        );
      }
    }
    state.lastMs = state.source === 'demo' ? performance.now() - started : frame.ms;
    renderStats();
    renderCurve();
  }

  function pushAlert(key, title, detail) {
    if (state.alerts.some(function (alert) { return alert.key === key; })) return;
    var kindKey = title === '人数突增' ? 'surge' : 'linger';
    if (state.eventFired && state.eventFired[kindKey]) return;
    state.alerts.unshift({
      key: key,
      title: title,
      detail: detail,
      frame: state.current ? state.current.index : state.index,
      time: minutesToTime(state.current ? state.current.minute : timeToMinutes(state.startTime)),
      camera: elements.camera.value,
      count: state.current ? state.current.count : 0,
      status: 'pending'
    });
    if (!state.eventFired) state.eventFired = {};
    state.eventFired[kindKey] = true;
    renderAlerts();
  }

  /* ---------- 渲染 ---------- */

  var displayCanvas = document.createElement('canvas');
  var displayContext = displayCanvas.getContext('2d');

  // 展示层：街道背景加检测框位置的人物造型。检测画布仍是纯色圆点连通域，两层共用同一坐标。
  function drawDisplay(frame) {
    displayCanvas.width = frame.width;
    displayCanvas.height = frame.height;
    displayContext.clearRect(0, 0, frame.width, frame.height);
    if (state.source === 'demo') {
      Street.backdrop(displayContext, '05', 'AI 合成示意 · 块规则人数统计');
      frame.objects.forEach(function (object) {
        Street.walker(displayContext, (object.x + object.w / 2) * frame.width, (object.y + object.h) * frame.height,
          'rgb(' + PERSON_COLOR.join(',') + ')');
      });
    } else {
      displayContext.drawImage(frame.image, 0, 0, frame.width, frame.height);
    }
    return displayCanvas;
  }

  function showFrame(index) {
    var total = state.source === 'demo' ? state.frameCount : state.frames.length;
    if (!total) return;
    state.index = Math.max(0, Math.min(index, total - 1));
    var frame = state.source === 'demo' ? demoFrameAt(state.index) : state.frames[state.index];
    analyze(frame, state.index);
    canvas.width = frame.width;
    canvas.height = frame.height;
    context.drawImage(drawDisplay(frame), 0, 0);
    drawOverlay();
    elements.sourceLabel.textContent = state.source === 'demo'
      ? '合成示意 · 像素规则人数统计'
      : '本地图片 · 本机模型实测';
    renderStats();
  }

  function drawOverlay() {
    state.whitelist.filter(function (item) { return item.type === 'area'; }).forEach(function (area) {
      var x = area.x * canvas.width;
      var y = area.y * canvas.height;
      context.fillStyle = 'rgba(0,108,101,0.13)';
      context.fillRect(x, y, area.w * canvas.width, area.h * canvas.height);
      context.strokeStyle = '#006c65';
      context.lineWidth = 2;
      context.strokeRect(x, y, area.w * canvas.width, area.h * canvas.height);
      context.fillStyle = '#006c65';
      context.font = '13px "Microsoft YaHei", sans-serif';
      context.fillText('白名单区域', x + 6, y + 16);
    });
    if (state.region) {
      var rx = state.region.x * canvas.width;
      var ry = state.region.y * canvas.height;
      context.strokeStyle = '#2f5fd0';
      context.lineWidth = 2;
      context.strokeRect(rx, ry, state.region.w * canvas.width, state.region.h * canvas.height);
      context.fillStyle = '#2f5fd0';
      context.font = '13px "Microsoft YaHei", sans-serif';
      context.fillText('关注区域', rx + 6, ry + 16);
    }
  }

  function renderStats() {
    if (!state.current) return;
    var verdict = state.verdict || {};
    var timeActive = state.current.timeActive;
    elements.statCount.textContent = state.current.count;
    elements.statDelta.textContent = (verdict.delta || 0) >= 0 ? '+' + (verdict.delta || 0) : String(verdict.delta || 0);
    elements.statStay.textContent = verdict.stayMinutes || 0;
    elements.surgeWindow.textContent = SURGE_WINDOW_MINUTES;
    var label;
    var style;
    if (timeActive) {
      label = '时段白名单生效';
      style = 't05-normal';
    } else if (verdict.surge) {
      label = '人数突增';
      style = 't05-warn';
    } else if (verdict.linger) {
      label = '长时间围聚';
      style = 't05-warn';
    } else {
      label = '正常';
      style = 't05-normal';
    }
    elements.statState.textContent = label;
    elements.statState.className = style;
  }

  function renderCurve() {
    var width = curveCanvas.width;
    var height = curveCanvas.height;
    curveContext.clearRect(0, 0, width, height);
    var history = state.history;
    var padding = 42;
    var plotWidth = width - padding - 16;
    var plotHeight = height - 46;
    var maxCount = Math.max(10, state.surgeThreshold, state.lingerCount);
    history.forEach(function (sample) { if (sample.count > maxCount) maxCount = sample.count; });
    maxCount = Math.ceil(maxCount * 1.15);
    var alertsByFrame = {};
    state.alerts.forEach(function (alert) { alertsByFrame[alert.frame] = true; });

    curveContext.strokeStyle = '#e3e8ec';
    curveContext.lineWidth = 1;
    for (var i = 0; i <= 4; i++) {
      var gridY = 12 + (plotHeight * i) / 4;
      curveContext.beginPath();
      curveContext.moveTo(padding, gridY);
      curveContext.lineTo(padding + plotWidth, gridY);
      curveContext.stroke();
      curveContext.fillStyle = '#7b8a94';
      curveContext.font = '11px "Microsoft YaHei", sans-serif';
      curveContext.fillText(String(Math.round(maxCount - (maxCount * i) / 4)), 6, gridY + 4);
    }

    function toX(sampleIndex) {
      var total = state.source === 'demo' ? state.frameCount : state.frames.length;
      return padding + (plotWidth * sampleIndex) / Math.max(1, total - 1);
    }

    function toY(count) {
      return 12 + plotHeight - (plotHeight * count) / maxCount;
    }

    curveContext.strokeStyle = '#006c65';
    curveContext.lineWidth = 2;
    curveContext.beginPath();
    history.forEach(function (sample, position) {
      var x = toX(sample.index);
      var y = toY(sample.count);
      if (position === 0) curveContext.moveTo(x, y);
      else curveContext.lineTo(x, y);
    });
    curveContext.stroke();

    history.forEach(function (sample) {
      var x = toX(sample.index);
      var y = toY(sample.count);
      curveContext.beginPath();
      curveContext.arc(x, y, 3.5, 0, Math.PI * 2);
      curveContext.fillStyle = sample.timeActive ? '#9ab0b8' : '#006c65';
      curveContext.fill();
      if (alertsByFrame[sample.index]) {
        curveContext.strokeStyle = '#ac421c';
        curveContext.lineWidth = 2;
        curveContext.stroke();
      }
      if (sample.index === state.history[state.history.length - 1].index) {
        curveContext.fillStyle = '#132e3b';
        curveContext.font = '12px "Microsoft YaHei", sans-serif';
        curveContext.fillText(String(sample.count), x + 5, y - 6);
      }
    });

    curveContext.fillStyle = '#526b76';
    curveContext.font = '11px "Microsoft YaHei", sans-serif';
    history.forEach(function (sample, position) {
      if (position % 3 !== 0 && position !== history.length - 1) return;
      var x = toX(sample.index);
      curveContext.fillText(minutesToTime(sample.minute), x - 16, height - 8);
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
      title.className = 't05-alert-title';
      title.textContent = alert.title;
      var detail = document.createElement('div');
      detail.className = 't05-alert-detail';
      detail.textContent = alert.time + ' · ' + alert.detail;
      var actions = document.createElement('div');
      actions.className = 't05-alert-actions';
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
      status.className = 't05-alert-status';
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
    var alertTitle = alert.title;
    var alertDetail = alert.time + ' ' + alert.detail + ' 点位 ' + alert.camera + '。';
    var alertCamera = alert.camera;
    var alertFrame = alert.frame;
    var total = state.source === 'demo' ? state.frameCount : state.frames.length;
    if (alertFrame === null || alertFrame === undefined || alertFrame >= total) return;
    stopPlay();
    resetAnalysis();
    state.index = alertFrame;
    replay();
    showFrame(alertFrame);
    Desk.link({
      title: alertTitle,
      detail: alertDetail.slice(0, 180),
      camera: alertCamera,
      canvas: canvas,
      at: localNow()
    });
  }

  function renderWhitelist() {
    var list = elements.whitelist;
    list.textContent = '';
    if (!state.whitelist.length) {
      var empty = document.createElement('li');
      empty.className = 'empty';
      empty.textContent = '暂无白名单';
      list.appendChild(empty);
      return;
    }
    state.whitelist.forEach(function (item, index) {
      var entry = document.createElement('li');
      var row = document.createElement('div');
      row.className = 't05-wl-item';
      var label = document.createElement('span');
      label.textContent = describeWhitelistItem(item);
      var remove = document.createElement('button');
      remove.textContent = '删除';
      remove.addEventListener('click', function () {
        state.whitelist.splice(index, 1);
        saveWhitelist();
        replay();
      });
      row.appendChild(label);
      row.appendChild(remove);
      entry.appendChild(row);
      list.appendChild(entry);
    });
  }

  function describeWhitelistItem(item) {
    if (item.type === 'area') {
      return '区域 (' + Math.round(item.x * 100) + '%,' + Math.round(item.y * 100) + '%)';
    }
    return '时段 ' + item.start + '-' + item.end;
  }

  /* ---------- 白名单持久化 ---------- */

  function saveWhitelist() {
    localStorage.setItem(WL_KEY, JSON.stringify(state.whitelist));
    renderWhitelist();
  }

  function loadSaved() {
    try {
      state.whitelist = JSON.parse(localStorage.getItem(WL_KEY) || '[]');
      var params = JSON.parse(localStorage.getItem(PARAM_KEY) || '{}');
      if (params.interval) state.interval = params.interval;
      if (params.surgeThreshold) state.surgeThreshold = params.surgeThreshold;
      if (params.lingerCount) state.lingerCount = params.lingerCount;
      if (params.lingerMinutes) state.lingerMinutes = params.lingerMinutes;
      if (params.startTime) state.startTime = params.startTime;
    } catch (error) {
      state.whitelist = [];
    }
    elements.interval.value = state.interval;
    elements.surgeThreshold.value = state.surgeThreshold;
    elements.lingerCount.value = state.lingerCount;
    elements.lingerMinutes.value = state.lingerMinutes;
    elements.startTime.value = state.startTime;
    renderWhitelist();
  }

  function saveParams() {
    localStorage.setItem(PARAM_KEY, JSON.stringify({
      interval: state.interval,
      surgeThreshold: state.surgeThreshold,
      lingerCount: state.lingerCount,
      lingerMinutes: state.lingerMinutes,
      startTime: state.startTime
    }));
  }

  /* ---------- 重放与区域 ---------- */

  function replay() {
    var index = state.index;
    state.history = [];
    state.alerts = [];
    state.eventFired = {};
    renderAlerts();
    for (var i = 0; i <= index; i++) {
      var frame = state.source === 'demo' ? demoFrameAt(i) : state.frames[i];
      if (frame) analyze(frame, i);
    }
  }

  function framePoint(event) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / rect.width,
      y: (event.clientY - rect.top) / rect.height
    };
  }

  function redraw() {
    var frame = state.source === 'demo' ? demoFrameAt(state.index) : state.frames[state.index];
    if (!frame) return;
    canvas.width = frame.width;
    context.drawImage(drawDisplay(frame), 0, 0);
    drawOverlay();
    if (state.drag) {
      context.strokeStyle = '#ac421c';
      context.setLineDash([6, 4]);
      context.strokeRect(
        Math.min(state.drag.start.x, state.drag.end.x) * canvas.width,
        Math.min(state.drag.start.y, state.drag.end.y) * canvas.height,
        Math.abs(state.drag.end.x - state.drag.start.x) * canvas.width,
        Math.abs(state.drag.end.y - state.drag.start.y) * canvas.height
      );
      context.setLineDash([]);
    }
  }

  function finishDraw() {
    if (!state.drag) return;
    var drag = state.drag;
    state.drag = null;
    var width = Math.abs(drag.end.x - drag.start.x);
    var height = Math.abs(drag.end.y - drag.start.y);
    if (width < 0.03 || height < 0.03) {
      Desk.toast('区域太小，请重新框选。');
    } else if (drag.mode === 'region') {
      state.region = {
        x: Math.min(drag.start.x, drag.end.x),
        y: Math.min(drag.start.y, drag.end.y),
        w: width,
        h: height
      };
      elements.regionLabel.textContent = '当前统计：关注区域';
      replay();
    } else {
      state.whitelist.push({
        type: 'area',
        x: Math.min(drag.start.x, drag.end.x),
        y: Math.min(drag.start.y, drag.end.y),
        w: width,
        h: height
      });
      saveWhitelist();
      replay();
    }
    showFrame(state.index);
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

  function togglePlay() {
    if (state.playing) {
      stopPlay();
      return;
    }
    var total = state.source === 'demo' ? state.frameCount : state.frames.length;
    if (!total) return;
    state.playing = true;
    elements.btnPlay.textContent = '暂停';
    state.timer = setInterval(step, Math.max(150, state.interval * 400));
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
    ['interval', 'surgeThreshold', 'lingerCount', 'lingerMinutes'].forEach(function (id) {
      elements[id].addEventListener('change', function () {
        var value = parseFloat(elements[id].value);
        if (!(value > 0)) {
          Desk.toast('请输入大于 0 的数值。');
          return;
        }
        state[id] = value;
        saveParams();
        replay();
        renderCurve();
      });
    });
    elements.startTime.addEventListener('change', function () {
      if (!elements.startTime.value) return;
      state.startTime = elements.startTime.value;
      saveParams();
      replay();
    });
    elements.btnPlay.addEventListener('click', togglePlay);
    elements.btnNext.addEventListener('click', step);
    elements.btnReset.addEventListener('click', function () {
      stopPlay();
      state.index = 0;
      state.history = [];
      state.alerts = [];
      state.eventFired = {};
      resetAnalysis();
      showFrame(0);
    });
    elements.btnResetRegion.addEventListener('click', function () {
      state.region = null;
      elements.regionLabel.textContent = '当前统计：全区';
      replay();
    });

    elements.btnDraw.addEventListener('click', function () {
      state.drawMode = state.drawMode ? null : elements.drawType.value;
      elements.btnDraw.textContent = state.drawMode ? '取消框选' : '开始框选';
      elements.btnDraw.classList.toggle('active', !!state.drawMode);
      elements.drawHint.hidden = !state.drawMode;
    });
    elements.drawType.addEventListener('change', function () {
      if (state.drawMode) state.drawMode = elements.drawType.value;
    });
    canvas.addEventListener('mousedown', function (event) {
      if (!state.drawMode) return;
      event.preventDefault();
      state.drag = { mode: state.drawMode, start: framePoint(event), end: framePoint(event) };
      redraw();
    });
    canvas.addEventListener('mousemove', function (event) {
      if (!state.drag) return;
      state.drag.end = framePoint(event);
      redraw();
    });
    window.addEventListener('mouseup', finishDraw);
    canvas.addEventListener('touchstart', function (event) {
      if (!state.drawMode) return;
      event.preventDefault();
      state.drag = { mode: state.drawMode, start: framePoint(event.touches[0]), end: framePoint(event.touches[0]) };
    });
    canvas.addEventListener('touchmove', function (event) {
      if (!state.drag) return;
      event.preventDefault();
      state.drag.end = framePoint(event.touches[0]);
      redraw();
    });
    window.addEventListener('touchend', finishDraw);

    elements.btnAddWl.addEventListener('click', function () {
      var type = elements.wlType.value;
      if (type === 'time') {
        var start = timeToMinutes(elements.wlStart.value);
        var end = timeToMinutes(elements.wlEnd.value);
        if (start === null || end === null) {
          Desk.toast('请填写完整的起止时间。');
          return;
        }
        state.whitelist.push({ type: 'time', start: elements.wlStart.value, end: elements.wlEnd.value });
      } else {
        var region = state.region;
        if (!region) {
          Desk.toast('请先用“关注区域”框选范围，再添加区域白名单。');
          return;
        }
        state.whitelist.push({ type: 'area', x: region.x, y: region.y, w: region.w, h: region.h });
      }
      saveWhitelist();
      replay();
    });

    elements.btnLink.addEventListener('click', function () {
      var pending = state.alerts.filter(function (alert) { return alert.status === 'pending'; });
      var detail = '区域内 ' + (state.current ? state.current.count : 0) + ' 人，' +
        (state.verdict && state.verdict.delta ? '较基线 +' + state.verdict.delta + ' 人，' : '') +
        '待复核提示 ' + pending.length + ' 条。';
      Desk.link({
        title: '异常聚集提示',
        detail: detail.slice(0, 180),
        camera: elements.camera.value,
        canvas: canvas,
        at: localNow()
      });
    });

    var query = new URLSearchParams(window.location.search);
    var demo = query.get('demo') && demoScenes[query.get('demo')] ? query.get('demo') : 'normal';
    elements.demoSelect.value = demo;
    loadDemo(demo);
    var steps = parseInt(query.get('steps') || '0', 10);
    for (var i = 0; i < steps; i++) step();
  }

  function localNow() {
    var now = new Date();
    now.setMilliseconds(0);
    return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) +
      'T' + pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds());
  }

  window.__t05 = {
    pointInRect: pointInRect,
    inTimeWindow: inTimeWindow,
    countPeople: countPeople,
    judgeHistory: judgeHistory,
    detectDemoFrame: detectDemoFrame,
    runDemoRange: function (fromIndex, toIndex) {
      resetAnalysis();
      for (var i = fromIndex; i <= toIndex; i++) {
        analyze(demoFrameAt(i), i);
      }
      state.index = toIndex;
      renderStats();
      renderCurve();
      renderAlerts();
      return { index: state.index, alertCount: state.alerts.length };
    },
    state: state
  };

  setup();
})();
