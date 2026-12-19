(() => {
  'use strict';
  Desk.mount('01', '大客流风险识别与预警', '按区域统计人数和密度。连续图片可估算双向过线人数与未来 10 分钟趋势。');

  const $ = id => document.getElementById(id);
  const defaults = [60, 90, 120];
  const limits = ['yellow', 'orange', 'red'];
  const levels = [
    ['蓝色', '#246ea3', '密度处于低位，按常规频次观察。'],
    ['黄色', '#98620a', '密度升高，请关注出入口和热点变化。'],
    ['橙色', '#b85413', '区域较拥挤，请核对进出方向和现场通道。'],
    ['红色', '#b53328', '区域密度高，请立即安排人工复核。']
  ];
  const state = {
    frames: [], index: 0, zone: null, edit: null, thresholds: defaults, busy: false,
    source: 'demo', last: null, manualTime: false
  };

  function validLimits(values) {
    return Array.isArray(values) && values.length === 3 && values.every((value, i) =>
      Number.isInteger(value) && value > 0 && value < 10000 && (i === 0 || value > values[i - 1]));
  }

  function storageKey() {
    return 'saig01.v3.' + state.source + '.' + $('camera').value;
  }

  function showLimits() {
    limits.forEach((id, index) => { $(id).value = state.thresholds[index]; });
  }

  function restore() {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(storageKey())); } catch { saved = null; }
    state.zone = Plaza.validZone(saved?.zone) ? saved.zone : null;
    state.thresholds = validLimits(saved?.thresholds) ? saved.thresholds : defaults;
    const area = Number(saved?.area);
    $('area').value = area >= 1 && area <= 1000000 ? area : 100;
    $('line').value = saved?.line || 36;
    $('direction').value = ['right', 'left', 'up', 'down'].includes(saved?.direction) ? saved.direction : 'right';
    showLimits();
    endEdit();
  }

  function persist() {
    try {
      localStorage.setItem(storageKey(), JSON.stringify({
        zone: state.zone, thresholds: state.thresholds,
        area: $('area').validity.valid ? $('area').value : 100, line: $('line').value,
        direction: $('direction').value
      }));
    } catch { Desk.toast('本次设置仅在当前页面有效。'); }
  }

  function endEdit() {
    state.edit = null;
    $('view').classList.remove('drawing');
    $('draw').textContent = state.zone ? '重绘区域' : '绘制区域';
    $('finish').hidden = $('undo').hidden = true;
  }

  function currentTime() {
    const date = new Date();
    date.setMilliseconds(0);
    return date;
  }

  function stamp(date) {
    return new Date(date.getTime() - 60000 * date.getTimezoneOffset()).toISOString().slice(0, 19);
  }

  function drawView() {
    if (!state.last) return;
    CrowdPlots.draw(state.frames[state.index], {
      ...state.last, zone: state.zone, edit: state.edit,
      gate: $('gate').checked, heat: $('heat').checked, boxes: $('boxes').checked
    });
    $('legend').hidden = !$('heat').checked;
    $('zoneHelp').textContent = state.edit
      ? '已选 ' + state.edit.length + ' 点。围绕统计范围依次点选，至少需要 3 个顶点。'
      : (state.zone ? '已按点位保存选区。' : '当前统计全画面。') + '以行人框底边中点为准，请按实际面积调整密度换算。';
    $('review').disabled = $('export').disabled = Boolean(state.edit) || !state.last.valid;
  }

  function update() {
    if (!state.frames.length) return;
    const frame = state.frames[state.index];
    const selectedFrames = state.frames.slice(0, state.index + 1);
    const line = Number($('line').value) / 100;
    const direction = $('direction').value;
    const counts = selectedFrames.map(item =>
      Plaza.people(item).filter(point => Plaza.inside(point, state.zone)).length);
    const count = counts.at(-1);
    const area = $('area').validity.valid ? Number($('area').value) : 0;
    const gap = $('gap').validity.valid ? Number($('gap').value) : 0;
    const start = new Date($('at').value);
    const at = new Date(start.getTime() + state.index * gap * 1000);
    const validTime = $('at').validity.valid && gap > 0 && at.getFullYear() >= 1 && at.getFullYear() <= 9999;
    const time = validTime ? stamp(at) : '待设置时间';
    const flow = Plaza.countFlow(selectedFrames, line, direction, state.zone);
    const future = Plaza.project(counts, gap);
    const density = area ? count * 100 / area : null;
    const level = area ? state.thresholds.filter(t => density >= t).length : -1;
    const [name, color, suggestion] = levels[level] || ['待设置', '#526b76', '请输入有效的区域面积。'];
    state.last = {counts, count, area, density, level: name, time, gap, line, direction,
      camera: $('camera').value, flow, future, valid: validTime && area > 0};
    const camera = $('camera').selectedOptions[0].textContent;
    $('location').textContent = camera + ' · ' + (frame.synthetic ? $('scene').selectedOptions[0].textContent : '本地图片');
    $('origin').textContent = frame.synthetic ? 'AI 合成示意 · 规则演练' : '本地图片 · 模型实测';
    $('count').textContent = count;
    $('total').textContent = '全图 ' + Plaza.people(frame).length + ' 人';
    $('density').textContent = area ? density.toFixed(1) : '—';
    $('scale').textContent = area ? '按 ' + area + ' ㎡ 换算' : '请填写区域面积';
    $('flow').textContent = flow ? flow.entering + ' / ' + flow.leaving : '—';
    $('period').textContent = flow ? '截至本帧 · 匿名过线' : '需连续抓拍图';
    $('prediction').textContent = future ? future.at(-1) + ' 人' : '—';
    $('delta').textContent = future ? '按当前增减速度估计' : gap ? '至少需要 3 张' : '请设置有效间隔';
    $('level').textContent = name;
    $('level').style.color = color;
    $('level').style.backgroundColor = color + '17';
    $('level').closest('section').style.setProperty('--signal', color);
    $('advice').textContent = suggestion;
    $('bands').replaceChildren(...levels.map(([, hue], i) => {
      const band = document.createElement('span');
      band.style.setProperty('--bar', hue);
      band.classList.toggle('selected', i === level);
      return band;
    }));
    $('lineValue').textContent = $('line').value + '%';
    $('counter').textContent = (state.index + 1) + ' / ' + state.frames.length;
    $('elapsed').textContent = frame.synthetic ? '合成序列' : '本张识别 ' + frame.ms + ' ms';
    $('step').max = state.frames.length - 1;
    $('step').value = state.index;
    $('previous').disabled = state.index === 0;
    $('next').disabled = state.index === state.frames.length - 1;
    $('step').disabled = state.frames.length < 2;
    $('summary').textContent = future
      ? '已观察 ' + (state.index * gap).toLocaleString('zh-CN', {maximumFractionDigits: 1}) +
        ' 秒。按最近 ' + Math.min(counts.length, 20) + ' 张的线性趋势外推，样本间隔过大时请人工核对过线数。'
      : '至少需要 3 张同一视角、等间隔的连续图片才能估计趋势。';
    if (!validTime) $('summary').textContent = '请设置有效的首张时间与帧间隔。';
    drawView();
    CrowdPlots.chart(counts, future, gap);
  }

  function example() {
    if (state.busy) return;
    state.source = 'demo';
    state.frames = Plaza.exercise($('scene').value);
    state.index = state.frames.length - 1;
    state.manualTime = false;
    $('gap').value = 30;
    $('at').value = stamp(new Date(currentTime().getTime() - state.index * 30000));
    $('status').hidden = true;
    restore();
    update();
  }

  async function load(files) {
    if (state.busy || !files.length) return;
    if (files.length > 36) return Desk.toast('一次最多导入 36 张连续图片，请分批选择。');
    state.busy = true;
    $('crowd').inert = true;
    $('status').hidden = false;
    files.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', {numeric: true}));
    const batch = [];
    try {
      for (const file of files) {
        $('status').textContent = '正在本机识别第 ' + (batch.length + 1) + ' / ' + files.length + ' 张…';
        batch.push(await Desk.read(file));
      }
      state.source = 'local';
      state.frames = batch;
      state.index = batch.length - 1;
      if (!state.manualTime && $('gap').validity.valid) {
        $('at').value = stamp(new Date(currentTime().getTime() - state.index * Number($('gap').value) * 1000));
      }
      $('status').hidden = true;
      restore();
      update();
    } catch (error) {
      $('status').textContent = '第 ' + (batch.length + 1) + ' 张导入失败，保留上一组结果。' + error.message;
    } finally {
      $('crowd').inert = false;
      state.busy = false;
    }
  }

  $('scene').addEventListener('change', example);
  $('example').addEventListener('click', example);
  $('import').addEventListener('click', () => $('images').click());
  $('images').addEventListener('change', event => {
    const files = Array.from(event.target.files);
    event.target.value = '';
    load(files);
  });
  for (const id of ['heat', 'boxes', 'gate']) $(id).addEventListener('change', drawView);
  $('at').addEventListener('input', () => { state.manualTime = true; });
  for (const id of ['area', 'direction', 'line', 'at', 'gap']) {
    $(id).addEventListener('input', update);
    $(id).addEventListener('change', persist);
  }
  $('camera').addEventListener('change', () => { restore(); update(); });
  $('previous').onclick = () => { state.index = Math.max(0, state.index - 1); update(); };
  $('next').onclick = () => { state.index = Math.min(state.frames.length - 1, state.index + 1); update(); };
  $('step').oninput = event => { state.index = Number(event.target.value); update(); };
  $('draw').onclick = () => {
    if (state.edit) endEdit();
    else {
      state.edit = [];
      $('view').classList.add('drawing');
      $('draw').textContent = '取消绘制';
      $('finish').hidden = $('undo').hidden = false;
    }
    drawView();
  };
  $('view').onclick = event => {
    if (!state.edit) return;
    if (state.edit.length >= 30) return Desk.toast('最多 30 个顶点，请保存或撤销。');
    const rect = event.currentTarget.getBoundingClientRect();
    state.edit.push([(event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height]);
    drawView();
  };
  $('undo').onclick = () => { state.edit.pop(); drawView(); };
  $('finish').onclick = () => {
    if (!Plaza.validZone(state.edit)) return Desk.toast('选区需至少 3 个顶点，有足够面积且边线不能相交。');
    state.zone = state.edit;
    endEdit();
    persist();
    update();
  };
  $('full').onclick = () => { state.zone = null; endEdit(); persist(); update(); };
  $('thresholds').onsubmit = event => {
    event.preventDefault();
    const values = limits.map(id => Number($(id).value));
    if (!validLimits(values)) return Desk.toast('请按黄色、橙色、红色递增设置分界值。');
    state.thresholds = values;
    persist();
    update();
    Desk.toast('已保存当前点位的预警阈值。');
  };
  $('default').onclick = () => { state.thresholds = defaults; showLimits(); persist(); update(); };
  $('review').onclick = () => {
    const data = state.last;
    Desk.link({
      title: '大客流 · ' + data.level + '密度提示',
      detail: $('origin').textContent + '，区域 ' + data.count + ' 人，按 ' + data.area +
        ' ㎡ 换算为 ' + data.density.toFixed(1) + ' 人/百㎡。' + $('advice').textContent,
      camera: data.camera, canvas: $('view'), at: data.time.slice(0, 19)
    });
  };
  $('export').onclick = () => {
    const data = state.last;
    const report = [
      '平安街区 #01 大客流分析 · 仅供人工复核', $('origin').textContent,
      $('location').textContent + '　' + data.time,
      '区域人数 ' + data.count + ' 人　密度 ' + data.density.toFixed(2) + ' 人/百㎡　面积 ' + data.area + ' ㎡',
      data.level + '提示　黄 / 橙 / 红分界值 ' + state.thresholds.join(' / '),
      '选区（归一化顶点） ' + (state.zone ? JSON.stringify(state.zone) : '全画面'),
      $('direction').selectedOptions[0].textContent + '　计数线 ' + $('lineValue').textContent,
      '进入 / 离开 ' + $('flow').textContent + '　' + $('elapsed').textContent,
      '历史人数（每 ' + data.gap + ' 秒） ' + data.counts.join('、'),
      '未来 1 至 10 分钟估计 ' + (data.future ? data.future.join('、') : '样本不足'),
      $('summary').textContent
    ];
    Desk.download('01-客流分析.txt', report.join('\n'));
  };
  new ResizeObserver(() => {
    if (state.last) CrowdPlots.chart(state.last.counts, state.last.future, state.last.gap);
  }).observe($('trend'));
  example();
})();
