(() => {
  'use strict';

  const topics = [
    ['大客流预警', '区域人数、热力图与十分钟趋势'],
    ['车流与穿行', '三类计数、区域与过线速度'],
    ['倒地提示', '持续时间、姿态与抓拍位置'],
    ['激烈接触提示', '动作对照与前后各五张证据'],
    ['异常聚集', '人数突增、围聚与白名单'],
    ['长刀类物品提示', '局部放大与模型置信度'],
    ['跨点位外观检索', '四点位候选图与轨迹时间线'],
    ['遮挡与大件提示', '值班时段手动开启，默认关闭'],
    ['一句话查图', '按描述、时间和点位筛选图片'],
    ['统一复核看板', '逐条核对证据，生成值班日报']
  ];
  const led = document.querySelector('.desk-led');
  const nav = document.getElementById('pages');
  const offline = document.querySelector('.offline');
  const board = document.getElementById('board');

  function card(page) {
    const [title, detail] = topics[Number(page) - 1];
    const entry = document.createElement('a');
    entry.href = '../../' + page + '/';
    const preview = document.createElement('img');
    preview.alt = '';
    preview.src = 'assets/preview-' + page + '.webp';
    const heading = document.createElement('h2');
    const number = document.createElement('span');
    number.textContent = '#' + page;
    heading.append(number, title);
    const description = document.createElement('p');
    description.textContent = detail;
    entry.append(preview, heading, description);
    return entry;
  }

  async function connect() {
    led.textContent = '连接本机';
    led.classList.remove('ready');
    offline.hidden = true;
    board.hidden = true;
    nav.replaceChildren();
    if (location.protocol === 'http:' && location.hostname === '127.0.0.1') {
      try {
        const response = await fetch('/api/status', {cache: 'no-store', signal: AbortSignal.timeout(5000)});
        const status = await response.json();
        const available = status.pages.filter(page => /^(0[1-9]|10)$/.test(page));
        if (status.ready && available.length) {
          nav.append(...available.map(card));
          board.hidden = !available.includes('10');
          led.classList.add('ready');
          led.textContent = status.vision ? '本机离线识别' : '本机离线运行';
          return;
        }
      } catch {
        // The instructions below apply to missing or stopped local services.
      }
    }
    led.textContent = '未连接';
    offline.hidden = false;
  }
  document.getElementById('retry').addEventListener('click', connect);
  window.addEventListener('pageshow', event => { if (event.persisted) connect(); });
  connect();
})();
