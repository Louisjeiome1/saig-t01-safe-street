(() => {
  'use strict';
  Desk.mount('10', '统一预警看板与人工复核', '从 #01–#09 手工送交提示，核对截图后记录处理结果。');

  const byId = id => document.getElementById(id);
  const states = {
    pending: '待复核', confirmed: '已确认', false: '误报', resolved: '已处置', unreadable: '记录异常'
  };
  const allowed = {
    pending: ['confirmed', 'false'], confirmed: ['resolved', 'false'],
    false: [], resolved: [], unreadable: []
  };
  const cameras = {
    C1: ['西门', 17, 68], C2: ['林荫路', 38, 28],
    C3: ['中央广场', 61, 68], C4: ['东桥', 82, 28]
  };
  const examples = [
    ['C1', '西门人流分布', '人员'],
    ['C2', '过街通道车辆', '车辆'],
    ['C3', '中央广场低位姿态', '人员'],
    ['C4', '东桥近距离动作', '人员'],
    ['C2', '花坛旁人群分布', '人员'],
    ['C1', '长条物品局部', '物品'],
    ['C3', '行李箱轨迹末帧', '行李箱'],
    ['C4', '大件包裹位置', '包裹'],
    ['C4', '检索结果 · 黄色雨伞', '雨伞']
  ];
  const sources = { all: '全部', sent: '手工送交', demo: '规则演练' };
  const origin = byId('origin');
  const statusFilter = byId('status-filter');
  const operator = byId('operator');
  const note = byId('note');
  const confirmBox = byId('confirm10');
  const photo = byId('photo10');
  const prefix = 't01.review10.v1.';
  const pad = number => String(number).padStart(2, '0');
  const element = (tag, text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  };

  let demos = [];
  let records = [];
  let visible = [];
  let current;
  let source = 'all';
  let pendingTask;
  let report = '';

  function localTime(date = new Date()) {
    const day = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
    return day + ' ' + date.toTimeString().slice(0, 8);
  }

  function inZone({ x, y }, [left, top, width, height]) {
    return x >= left && y >= top && x <= left + width && y <= top + height;
  }

  // 演练只读 SVG 中绘制的标注中心与区域，使用和本机实测相同的空间规则。
  async function loadDemo([camera, title, kind], index) {
    const code = pad(index + 1);
    const image = 'assets/frame-' + code + '.svg';
    const response = await fetch(image);
    if (!response.ok) throw new Error('演练图读取失败');
    const svg = new DOMParser().parseFromString(await response.text(), 'image/svg+xml');
    const area = svg.getElementById('zone');
    const zone = ['x', 'y', 'width', 'height'].map(attr => Number(area.getAttribute(attr)));
    const marks = [...svg.querySelectorAll('circle.target')];
    const inside = marks.filter(mark => inZone({
      x: Number(mark.getAttribute('cx')), y: Number(mark.getAttribute('cy'))
    }, zone));
    return {
      id: 'DEMO-' + code, code, camera, title, image, source: 'demo',
      detail: `按合成标注中心计数，黄框内有 ${inside.length} 个${kind}标注，全图共 ${marks.length} 个。`
    };
  }

  function readReview(key) {
    const raw = localStorage.getItem(key);
    try {
      const history = JSON.parse(raw ?? '[]');
      if (!Array.isArray(history)) throw new Error('复核记录格式异常');
      let state = 'pending';
      for (const step of history) {
        if (step.from !== state || !allowed[state].includes(step.to) ||
            typeof step.at !== 'string' || !Number.isFinite(Date.parse(step.at.replace(' ', 'T'))) ||
            typeof step.operator !== 'string' || !step.operator.trim()) {
          throw new Error('复核记录异常');
        }
        state = step.to;
      }
      return { history, state };
    } catch {
      // 保留原始记录，避免把损坏的处置历史当作新待办再次写入。
      return { history: [], state: 'unreadable' };
    }
  }

  function entries() {
    const sent = Desk.list().map(item => ({ ...item, source: 'sent' }));
    return [...sent, ...demos].map(item => {
      const key = prefix + item.source + '.' + item.id;
      const receivedAt = Number.isFinite(item.received) ? localTime(new Date(item.received)) : '';
      return { ...item, key, at: item.at.replace('T', ' '), receivedAt, ...readReview(key) };
    });
  }

  function badge(node, item) {
    node.textContent = states[item.state];
    node.className = 'badge10 ' + item.state;
    return node;
  }

  function select(item, jump = true) {
    if (current?.key !== item?.key || current?.state !== item?.state) {
      operator.value = '';
      note.value = '';
    }
    if (!byId('full10').hidden && current?.key !== item?.key) photo.close();
    current = item;
    const index = visible.indexOf(item);
    highlight(item, index);
    renderReview(item);
    renderEvidence(item, index);
    if (jump && matchMedia('(max-width: 1080px)').matches) byId('evidence').scrollIntoView();
  }

  function highlight(item, index) {
    const list = byId('alert-list');
    [...list.children].forEach((button, i) => button.setAttribute('aria-current', i === index));
    const selected = list.children[index];
    if (selected) {
      const top = selected.getBoundingClientRect().top - list.getBoundingClientRect().top;
      if (top < 0) list.scrollTop += top;
      else if (top + selected.offsetHeight > list.clientHeight) {
        list.scrollTop += top + selected.offsetHeight - list.clientHeight;
      }
    }
    for (const pin of byId('map').children) {
      const active = pin.dataset.camera === item?.camera;
      pin.classList.toggle('active', active);
      pin.setAttribute('aria-pressed', active);
    }
    byId('spot').textContent = item ? item.camera + ' · ' + cameras[item.camera][0] : '暂无点位';
    const sameCamera = visible.filter(row => row.camera === item?.camera);
    byId('map-hint').textContent = sameCamera.length > 1
      ? `同点 ${sameCamera.indexOf(item) + 1} / ${sameCamera.length} · 再点切换`
      : '';
  }

  function renderEvidence(item, index) {
    byId('caption').textContent = item ? `${sources[item.source]} · #${item.code} · ${item.camera}` : '证据图';
    byId('position').textContent = (index + 1) + ' / ' + visible.length;
    byId('prev').disabled = byId('next').disabled = visible.length < 2;
    byId('record10').hidden = !item;
    byId('empty10').hidden = !!item;
    byId('forget').hidden = item?.source !== 'sent';
    const image = byId('detail-img');
    if (!item) {
      image.removeAttribute('src');
      image.alt = '';
      byId('upstream').removeAttribute('href');
      byId('detail-status').className = '';
      for (const id of ['detail-heading', 'detail-summary', 'detail-time', 'detail-id', 'detail-status']) {
        byId(id).textContent = '';
      }
      return;
    }
    if (image.getAttribute('src') !== item.image) image.src = item.image;
    image.alt = item.title;
    byId('detail-heading').textContent = item.title;
    badge(byId('detail-status'), item);
    byId('detail-summary').textContent = item.detail;
    byId('detail-time').textContent = '图片时间 ' + item.at;
    byId('detail-id').textContent = '编号 ' + item.id;
    byId('upstream').href = '../' + item.code + '/';
  }

  function renderReview(item) {
    const actions = item ? allowed[item.state] : [];
    for (const button of document.querySelectorAll('.watch [data-action]')) {
      button.disabled = !actions.includes(button.dataset.action);
      button.classList.toggle('primary', actions[0] === button.dataset.action);
    }
    note.disabled = operator.disabled = !actions.length;
    const receipt = byId('receipt10');
    receipt.hidden = item?.source !== 'sent';
    receipt.textContent = receipt.hidden ? '' : '送交时间 ' + (item.receivedAt || '未记录');
    byId('stage').textContent = !item ? '未选中' : {
      pending: '确认后可记录处置', confirmed: '已确认，待处置', false: '已结束', resolved: '已结束',
      unreadable: '暂停复核'
    }[item.state];
    const log = byId('history-list');
    log.replaceChildren();
    byId('history-count').textContent = (item?.history.length || 0) + ' 条';
    if (!item) {
      log.textContent = '选中提示后可查看操作记录';
      return;
    }
    if (item.state === 'unreadable') {
      byId('history-count').textContent = '读取失败';
      log.textContent = '该条处置记录异常，已保留原始数据。';
      return;
    }
    if (!item.history.length) log.textContent = '等待值班员复核';
    for (const step of item.history) {
      const line = element('p', '');
      line.append(element('strong', transition(step)), ' · ' + step.operator + ' · ' + step.at);
      if (step.note) line.append('\n' + step.note);
      log.append(line);
    }
  }

  function renderQueue() {
    for (const button of byId('sources').children) {
      const type = button.dataset.source;
      const count = records.filter(item => type === 'all' || item.source === type).length;
      button.textContent = sources[type] + ' ' + count;
      button.classList.toggle('active', type === source);
      button.setAttribute('aria-pressed', type === source);
    }
    const list = byId('alert-list');
    const rows = visible.map(item => {
      const row = element('button', '');
      row.className = 'entry10';
      row.title = `#${item.code} ${item.title} · ${item.at}`;
      const thumb = new Image();
      thumb.src = item.image;
      thumb.alt = '';
      const body = element('span', '');
      const meta = `#${item.code} · ${item.camera} · ${item.at.slice(11, 16)} · ${item.source === 'demo' ? '演练' : '送交'}`;
      body.append(element('b', item.title), element('small', meta));
      row.append(thumb, body, badge(element('span', ''), item));
      row.addEventListener('click', () => select(item));
      return row;
    });
    list.replaceChildren(...rows);
    byId('empty-queue').hidden = !!visible.length;
    byId('count10').textContent = visible.length + ' 条';
    byId('clear').hidden = !filteredSubmissions().length;
    byId('clear').textContent = '删除 #' + origin.value + ' 送交记录';
    for (const pin of byId('map').children) {
      const count = visible.filter(item => item.camera === pin.dataset.camera).length;
      pin.disabled = !count;
      pin.querySelector('b').textContent = count;
      pin.setAttribute('aria-label', `${pin.title}，${count} 条提示`);
    }
  }

  function refresh(reset = false) {
    const previousFirst = visible[0]?.key;
    try {
      records = entries();
      byId('fault').hidden = true;
      byId('download-report').disabled = false;
    } catch {
      records = [];
      byId('fault').textContent = '读取失败，请检查本机存储权限和复核记录后刷新。';
      byId('fault').hidden = false;
      byId('download-report').disabled = true;
    }
    if (pendingTask && pendingTask.keys.some(key => !records.some(item => item.key === key))) {
      pendingTask = null;
      confirmBox.close();
      Desk.toast('记录已移除，请重新核对列表');
    }
    visible = records.filter(item => (source === 'all' || item.source === source) &&
      (!origin.value || item.code === origin.value) &&
      (!statusFilter.value || item.state === statusFilter.value));
    renderQueue();
    const retained = !reset && visible.find(item => item.key === current?.key);
    const preferSent = previousFirst !== visible[0]?.key && visible[0]?.source === 'sent' &&
      (current?.key === previousFirst || current?.source === 'demo') &&
      !note.value && !operator.value && !confirmBox.open && !photo.open;
    select((preferSent ? null : retained) || visible[0], false);
    updateReport();
  }

  function transition(step) {
    return states[step.from] + ' → ' + states[step.to];
  }

  function updateReport() {
    const day = localTime().slice(0, 10);
    byId('day10').textContent = day;
    const totals = byId('totals10');
    totals.replaceChildren();
    const lines = ['值班日报  ' + day + '（本机时间）', '保留记录汇总，含跨日待办'];
    for (const type of ['sent', 'demo']) {
      const group = records.filter(item => item.source === type);
      const today = group.filter(item => item.at.startsWith(day));
      const operations = group.flatMap(item => item.history
        .filter(step => step.at.startsWith(day)).map(step => ({ item, step })));
      operations.sort((a, b) => a.step.at.localeCompare(b.step.at));
      const count = state => group.filter(item => item.state === state).length;
      const actions = state => operations.filter(row => row.step.to === state).length;
      const deliveries = group.filter(item => item.receivedAt.startsWith(day));
      const headline = `${sources[type]} · 保留 ${group.length} 条`;
      const intake = '今日提示 ' + today.length + ' 条' +
        (type === 'sent' ? '　今日送交 ' + deliveries.length + ' 条' : '');
      const workload = `当前待复核 ${count('pending')}　待处置 ${count('confirmed')}`;
      const summary = `今日操作 ${operations.length} 次　确认 ${actions('confirmed')}　误报 ${actions('false')}　已处置 ${actions('resolved')}`;
      const box = element('div', '');
      box.dataset.group = type;
      box.append(element('strong', headline), element('p', intake), element('p', workload), element('p', summary));
      totals.append(box);
      lines.push('', headline, intake, workload, summary);
      const unreadable = count('unreadable');
      if (unreadable) {
        const warning = `${unreadable} 条处置记录异常，待办和操作统计已排除这些记录。`;
        box.append(element('p', warning));
        lines.push(warning);
      }
      lines.push('今日涉及的提示与跨日待办');
      const involved = new Set([...today, ...deliveries, ...operations.map(row => row.item)]);
      for (const item of group) {
        if (involved.has(item) || allowed[item.state].length || item.state === 'unreadable') {
          const receipt = type === 'sent' ? '  送交 ' + (item.receivedAt || '未记录') : '';
          lines.push(`图片 ${item.at}${receipt}  #${item.code}  ${item.camera}  ${item.id}  ${item.title}  ${states[item.state]}`);
        }
      }
      lines.push('今日操作记录');
      for (const { item, step } of operations) {
        lines.push(`${step.at}  #${item.code}  ${item.camera}  ${item.id}  ${step.operator}  ${transition(step)}  ${step.note || ''}`);
      }
    }
    report = lines.join('\n');
    byId('report-preview').textContent = report;
  }

  function ask(items, question, context, commit) {
    pendingTask = { keys: items.map(item => item.key), commit };
    byId('question').textContent = question;
    byId('context10').textContent = context;
    confirmBox.showModal();
  }

  function review(to) {
    if (!current || !allowed[current.state].includes(to) || !operator.reportValidity()) return;
    const item = current;
    const step = { from: item.state, to, operator: operator.value, note: note.value.trim() };
    const description = [byId('caption').textContent, item.title, item.id, '值班代号 ' + step.operator, step.note]
      .filter(Boolean).join('\n');
    ask([item], '记录「' + transition(step) + '」？', description, () => {
      const latest = entries().find(row => row.key === item.key);
      if (!latest || latest.state !== step.from) return '提示已变更，请重新核对';
      step.at = localTime();
      localStorage.setItem(item.key, JSON.stringify([...latest.history, step]));
      return '已记录 ' + states[to];
    });
  }

  function filteredSubmissions() {
    return visible.filter(item => item.source === 'sent' && item.code === origin.value);
  }

  function remove(items) {
    if (!items.length) return;
    const label = items.length === 1
      ? items[0].title + '\n' + items[0].id
      : '当前筛选范围内的送交记录 · ' + (states[statusFilter.value] || '全部状态');
    ask(items, `删除 #${items[0].code} 的 ${items.length} 条送交记录？`,
      label + '\n本机图片及对应处置记录将一并删除，日报会重新统计。此操作无法撤销。', () => {
        const latest = entries();
        for (const item of items) {
          if (!latest.some(row => row.key === item.key && row.state === item.state)) {
            return '记录已变更，请重新核对';
          }
        }
        for (const item of items) {
          if (Desk.forget(item.id) === false || Desk.list().some(row => row.id === item.id)) {
            return '删除未完成，请检查本机存储';
          }
          localStorage.removeItem(item.key);
        }
        return '已删除 ' + items.length + ' 条送交记录';
      });
  }

  byId('commit10').addEventListener('click', async () => {
    if (!pendingTask) return;
    const task = pendingTask.commit;
    pendingTask = null;
    confirmBox.close();
    try {
      // 同源标签页串行写入，在锁内重读，阻止陈旧页面重复确认。
      if (!navigator.locks) return Desk.toast('请通过本机回环地址使用支持网页锁的浏览器');
      Desk.toast(await navigator.locks.request(prefix, task));
    } catch {
      Desk.toast('操作未完成，请核对列表与本机存储空间');
    } finally {
      refresh();
    }
  });
  byId('cancel10').addEventListener('click', () => confirmBox.close());
  confirmBox.addEventListener('close', () => {
    pendingTask = null;
    byId('question').textContent = '';
    byId('context10').textContent = '';
  });
  byId('forget').addEventListener('click', () => {
    if (current?.source === 'sent') remove([current]);
  });
  byId('clear').addEventListener('click', () => remove(filteredSubmissions()));
  byId('download-report').addEventListener('click', () => {
    refresh();
    if (byId('fault').hidden) Desk.download('值班日报-' + byId('day10').textContent + '.txt', '\uFEFF' + report);
  });
  for (const button of document.querySelectorAll('.watch [data-action]')) {
    button.addEventListener('click', () => review(button.dataset.action));
  }

  function changeSource(type) {
    source = type;
    origin.value = statusFilter.value = '';
    refresh(true);
  }
  for (const button of byId('sources').children) {
    button.addEventListener('click', () => changeSource(button.dataset.source));
  }
  byId('reset').addEventListener('click', () => changeSource('all'));
  for (const [state, title] of Object.entries(states)) statusFilter.add(new Option(title, state));
  const topics = ['客流', '车流', '倒地', '接触', '聚集', '物品', '溯源', '遮挡与大件', '检索'];
  topics.forEach((title, index) => {
    const code = pad(index + 1);
    origin.add(new Option('#' + code + ' ' + title, code));
  });
  for (const filter of [origin, statusFilter]) filter.addEventListener('change', () => refresh(true));

  function move(items, direction) {
    if (!items.length) return;
    const index = items.indexOf(current);
    select(items[(index + direction + items.length) % items.length]);
  }
  byId('prev').addEventListener('click', () => move(visible, -1));
  byId('next').addEventListener('click', () => move(visible, 1));
  for (const [camera, [name, left, top]] of Object.entries(cameras)) {
    const pin = element('button', camera);
    pin.title = camera + ' · ' + name;
    pin.dataset.camera = camera;
    pin.style.left = left + '%';
    pin.style.top = top + '%';
    pin.append(element('b', '0'), element('small', name));
    pin.addEventListener('click', () => move(visible.filter(item => item.camera === camera), 1));
    byId('map').append(pin);
  }

  byId('expand10').addEventListener('click', () => {
    byId('image-title').textContent = current.title;
    byId('full10').src = current.image;
    byId('full10').hidden = false;
    byId('result10').textContent = byId('caption').textContent + ' · ' + current.at;
    photo.showModal();
  });
  byId('close10').addEventListener('click', () => photo.close());
  photo.addEventListener('close', () => {
    byId('full10').removeAttribute('src');
    byId('full10').hidden = true;
    byId('sample10').hidden = true;
    byId('sample10').width = 0;
    byId('image-title').textContent = byId('result10').textContent = '';
  });

  // 临时实测与已送交的证据相互独立，关闭即释放图像。
  byId('replace').addEventListener('click', () => byId('file10').click());
  byId('file10').addEventListener('change', async event => {
    const file = event.target.files[0];
    event.target.value = '';
    const replace = byId('replace');
    if (!file || replace.disabled) return;
    replace.disabled = true;
    byId('expand10').disabled = true;
    replace.textContent = '分析中…';
    try {
      const { image, width, height, objects, ms } = await Desk.read(file, { mode: '01' });
      const canvas = byId('sample10');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0, width, height);
      const zone = [0.15, 0.15, 0.7, 0.7];
      ctx.lineWidth = Math.max(2, width / 350);
      ctx.strokeStyle = '#ffdb53';
      ctx.strokeRect(width * zone[0], height * zone[1], width * zone[2], height * zone[3]);
      const people = objects.filter(obj => obj.type === 'person');
      let count = 0;
      for (const person of people) {
        const { x, y, w, h } = person;
        const inside = inZone({ x: x + w / 2, y: y + h / 2 }, zone);
        if (inside) count++;
        ctx.strokeStyle = inside ? '#46ffca' : '#eef1ff';
        ctx.strokeRect(x * width, y * height, w * width, h * height);
      }
      byId('image-title').textContent = '本机实测 · 临时换图';
      byId('result10').textContent = `全图人员候选 ${people.length} 个，中心落在黄框内 ${count} 个。耗时 ${Math.round(ms)} ms。\n关闭即清除。需送交复核时，请在 #01–#09 换图后手工送交。`;
      canvas.hidden = false;
      photo.showModal();
    } catch (error) {
      Desk.toast(error.message);
    } finally {
      byId('expand10').disabled = false;
      replace.disabled = false;
      replace.textContent = '本地换图';
    }
  });

  async function start() {
    try {
      const loaded = await Promise.all(examples.map(loadDemo));
      const anchorKey = prefix + 'demoTime';
      const anchor = Number(localStorage.getItem(anchorKey)) || Date.now();
      if (!localStorage.getItem(anchorKey)) localStorage.setItem(anchorKey, String(anchor));
      demos = loaded.map((item, i) => ({ ...item, at: localTime(new Date(anchor - i * 60000)) }));
    } catch {
      Desk.toast('演练图加载失败，请从本机启动页进入并检查存储权限');
    }
    refresh();
    window.addEventListener('storage', () => refresh());
    window.addEventListener('desk-change', () => refresh());
    window.addEventListener('pageshow', () => refresh());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refresh();
    });
    setInterval(() => {
      if (localTime().slice(0, 10) !== byId('day10').textContent) updateReport();
    }, 1000);
  }
  start();
})();
