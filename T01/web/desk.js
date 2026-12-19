(() => {
  'use strict';

  const names = ['客流预警', '车流与穿行', '倒地提示', '激烈接触', '异常聚集',
    '长刀类物品', '跨点位溯源', '遮挡与大件', '一句话检索', '复核看板'];
  const prefix = 'saig.t01.review.v2.';
  const local = location.protocol === 'http:' && location.hostname === '127.0.0.1';
  let code = '';
  let timer;
  const notice = document.createElement('div');
  notice.className = 'desk-toast';
  notice.setAttribute('role', 'status');
  notice.hidden = true;

  function toast(message) {
    clearTimeout(timer);
    notice.textContent = message;
    notice.hidden = false;
    timer = setTimeout(() => { notice.hidden = true; }, 3600);
  }

  function mount(number, title, subtitle) {
    code = String(number).padStart(2, '0');
    const top = document.createElement('header');
    top.className = 'desk-bar';
    top.innerHTML = '<div class="desk-inner">' +
      '<a href="../T01/web/index.html" class="desk-brand"><span class="desk-symbol" aria-hidden="true"></span>平安街区</a>' +
      '<select class="desk-select" aria-label="切换赛题"></select>' +
      '<div class="desk-state"><span class="desk-led">连接本机</span>' +
      '<span class="desk-note">仅供人工复核</span>' +
      '<a href="../10/index.html" class="desk-review">复核看板 ↗</a></div></div>';
    const menu = top.querySelector('select');
    const led = top.querySelector('.desk-led');
    const review = top.querySelector('.desk-review');
    if (code === '10') {
      review.textContent = '返回总览 ↗';
      review.href = '../T01/web/index.html';
    }
    names.forEach((name, idx) => {
      const key = String(idx + 1).padStart(2, '0');
      menu.add(new Option('#' + key + '  ' + name, key, false, key === code));
    });
    menu.addEventListener('change', () => {
      location.href = '../' + menu.value + '/index.html';
    });
    const heading = document.createElement('div');
    heading.className = 'desk-heading';
    const h1 = document.createElement('h1');
    h1.textContent = title;
    const p = document.createElement('p');
    p.textContent = subtitle;
    heading.append(h1, p);
    document.body.prepend(top, heading);
    document.body.append(notice);
    document.title = '#' + code + ' ' + title + ' · 平安街区';
    const offline = () => {
      led.textContent = '仅合成演练';
      const warning = document.createElement('div');
      warning.className = 'desk-offline';
      warning.textContent = '本机识别服务未连接。请解压整包后双击「启动.cmd」，在打开的页面换图。';
      top.after(warning);
    };
    if (!local) return offline();
    fetch('/api/status', {cache: 'no-store'}).then(res => res.json()).then(data => {
      if (!data.ready || !data.pages.includes(code)) throw new Error();
      for (const option of Array.from(menu.options)) {
        if (!data.pages.includes(option.value)) option.remove();
      }
      if (!data.pages.includes('10')) review.hidden = true;
      led.textContent = data.vision ? '本机离线识别' : '本机离线运行';
      led.classList.add('ready');
    }).catch(offline);
  }

  async function read(file, options = {}) {
    if (!local) throw new Error('请先双击「启动.cmd」，从本机页面导入图片。');
    if (!(file instanceof Blob) || !file.size) throw new Error('图片为空，请重新选择。');
    if (file.size > 16 * 1024 * 1024) throw new Error('每张图片限 16 MB，建议缩小后重试。');
    const started = performance.now();
    const params = new URLSearchParams({mode: options.mode || code, pose: options.pose ? '1' : '0'});
    let data;
    try {
      const response = await fetch('/api/analyze?' + params, {
        method: 'POST', headers: {'Content-Type': 'application/octet-stream'},
        body: file, signal: AbortSignal.timeout(60000)
      });
      data = await response.json();
    } catch {
      throw new Error('本机识别服务连接中断，请检查启动窗口后重试。');
    }
    if (data.error) throw new Error(data.error);
    const image = new Image();
    image.src = data.preview;
    await image.decode();
    const {objects, hints, width, height, inferenceMs} = data;
    return {image, width, height, objects, hints, inferenceMs, ms: Math.round(performance.now() - started)};
  }

  function download(name, value) {
    const blob = value instanceof Blob ? value : new Blob([value], {type: 'text/plain;charset=utf-8'});
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.download = name;
    link.href = url;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }

  function list() {
    const records = [];
    try {
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith(prefix)) continue;
        let record;
        try {
          record = JSON.parse(localStorage.getItem(key));
        } catch { continue; }
        if (record && key === prefix + record.id && /^0[1-9]$/.test(record.code) &&
            /^C[1-4]$/.test(record.camera) && /^data:image\/jpeg;base64,/.test(record.image) &&
            typeof record.title === 'string' && typeof record.detail === 'string' &&
            Number.isFinite(Date.parse(record.at))) records.push(record);
      }
    } catch { toast('当前浏览器限制了本机存储，请允许本站保存数据。'); }
    return records.sort((a, b) => b.received - a.received);
  }

  function localTime() {
    const date = new Date();
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
  }

  function link({title, detail, camera, canvas, at}) {
    if (!local) {
      toast('请从「启动.cmd」打开，确保与复核看板使用相同地址。');
      return false;
    }
    if (!canvas?.width || !canvas.height || !/^C[1-4]$/.test(camera) || !/^0[1-9]$/.test(code)) {
      toast('请选择有效画面和点位。');
      return false;
    }
    if (at && !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(at)) {
      toast('请检查抓拍日期和时间。');
      return false;
    }
    try {
      const thumb = document.createElement('canvas');
      const scale = Math.min(1, 880 / canvas.width, 590 / canvas.height);
      thumb.width = Math.max(1, Math.round(canvas.width * scale));
      thumb.height = Math.max(1, Math.round(canvas.height * scale));
      const ctx = thumb.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, thumb.width, thumb.height);
      ctx.drawImage(canvas, 0, 0, thumb.width, thumb.height);
      const image = thumb.toDataURL('image/jpeg', .78);
      const received = Date.now();
      const record = {
        id: 'r' + crypto.randomUUID(), code, received, camera, at: at || localTime(), image,
        title: String(title || '待复核提示').slice(0, 36), detail: String(detail || '').slice(0, 180)
      };
      if (!Number.isFinite(Date.parse(record.at))) throw new Error();
      const duplicate = list().some(item => item.code === code && item.camera === camera &&
        item.title === record.title && item.image === image && (at ? item.at === at : received - item.received < 60000));
      if (duplicate) {
        toast('这张证据已在复核看板中。');
        return false;
      }
      if (!window.confirm('将当前画面缩略图、时间、点位和提示保存在本机浏览器，供 #10 人工复核？可在看板删除。')) return false;
      localStorage.setItem(prefix + record.id, JSON.stringify(record));
      window.dispatchEvent(new Event('desk-change'));
      toast('已送交 #10 复核看板。');
      return true;
    } catch {
      toast('证据保存失败，请在 #10 清理过期记录或检查浏览器存储权限。');
      return false;
    }
  }

  function forget(id) {
    try {
      localStorage.removeItem(prefix + id);
      window.dispatchEvent(new Event('desk-change'));
      return true;
    } catch {
      toast('删除失败，请检查浏览器存储权限。');
      return false;
    }
  }

  window.Desk = Object.freeze({mount, toast, download, read, link, list, forget});
})();
