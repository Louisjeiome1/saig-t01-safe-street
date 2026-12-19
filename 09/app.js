(() => {
  'use strict';
  Desk.mount('09', '一句话检索抓拍图', '用时间、点位与衣着物件找相似图片，供人工复核。外观相似不能确认身份。');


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

  // 连续色差允许不同光照下的同色衣物进入候选。
  function lab(value) {
    if (!/^#[a-f\d]{6}$/i.test(value || '')) return null;
    const [r, g, b] = value.slice(1).match(/../g).map(pair => {
      const channel = parseInt(pair, 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    const curve = channel => channel > 0.008856
      ? Math.cbrt(channel) : 7.787 * channel + 16 / 116;
    const x = curve((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
    const y = curve(0.2126 * r + 0.7152 * g + 0.0722 * b);
    const z = curve((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }

  function colorDistance(first, second) {
    const a = lab(first);
    const b = lab(second);
    return a && b ? Math.hypot(...a.map((channel, i) => channel - b[i])) : Infinity;
  }

  // 同一物件至多关联一个衣着框。多人均在合理范围内时保留独立物件。
  function indexFrame(frame) {
    const objects = frame.objects.filter(o => Object.hasOwn(kinds, o.type) && o.w > 0 && o.h > 0)
      .map(({x, y, w, h, type, top, bottom, color, score}) => ({
        x, y, w, h, type, strength: score ?? 0,
        primary: type === 'person' ? top : color, secondary: bottom,
        tone: colorName(type === 'person' ? top : color),
        lower: type === 'person' ? colorName(bottom) : '', owner: null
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
      if (candidates.length === 1) item.owner = candidates[0];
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

  const prompts = [
    '下午三点后穿红外套、背黑色双肩包的人',
    '上午十点半以前，二号摄像头拍到的蓝衣服',
    '晚上七点到九点在东桥打黄色雨伞的人',
    '找一找拎红色手袋、穿灰色上衣的人',
    '西门附近穿白衬衫和黑裤子的人',
    '中午十二点至下午两点的蓝色电动车',
    '穿黄夹克、背蓝书包的行人',
    '凌晨在 C3 出现的黑色拉杆箱',
    '早上八点一刻之后穿绿衣撑伞的路人',
    '16:00 到 18:30，背红色背包穿黑衣的人'
  ];
  const wardrobe = [
    ['红','黑','backpack','黑'], ['蓝','灰','handbag','白'],
    ['黑','蓝','umbrella','黄'], ['灰','黑','handbag','红'],
    ['白','黑','suitcase','灰'], ['橙','灰','motorcycle','蓝'],
    ['黄','蓝','backpack','蓝'], ['灰','白','suitcase','黑'],
    ['绿','灰','umbrella','白'], ['黑','灰','backpack','红'],
    ['红','蓝','backpack','黄'], ['紫','灰','suitcase','蓝'],
    ['#b52e30','灰','backpack','黑'], ['米','蓝','handbag','绿']
  ];
  // 时间与点位由演练设置；图库的检索特征来自渲染后的像素和框。
  const samples = [
    ['C1','15:24',0,1], ['C2','09:42',1,2], ['C4','20:18',2,4],
    ['C3','16:07',3,8], ['C1','11:26',4,7], ['C2','13:36',5,2],
    ['C3','17:11',6,1], ['C3','00:32',7,11], ['C4','08:16',8,13],
    ['C4','17:48',9,10], ['C3','15:01',12,9], ['C2','18:50',0,6],
    ['C4','21:08',12,3], ['C1','14:51',10,0], ['C1','15:00',0,11],
    ['C2','19:20',10,12], ['C4','23:47',0,13], ['C2','16:23',10,9]
  ].map(([camera, time, first, second]) => {
    const actors = [first,second].map(index => {
      const [top,bottom,type,color] = wardrobe[index];
      return [palette[top] || top, palette[bottom], type, palette[color]];
    });
    return indexFrame(makeStreetFrame(camera,'2026-12-18T' + time + ':00',actors));
  });

  const periods = {
    凌晨: [0,360], 清晨: [300,480], 早上: [360,600], 上午: [360,720],
    中午: [660,840], 下午: [720,1080], 傍晚: [1020,1140], 晚上: [1080,1440], 夜间: [1080,360]
  };
  const timePattern = /(凌晨|早上|清晨|上午|中午|下午|傍晚|晚上|夜间)?([零一二三四五六七八九十\d]{1,3})(?:点钟?|时|:)(半|一刻|三刻|[零一二三四五六七八九十\d]{1,3}分?)?/g;
  const cameraPattern = /C(\d+)|([一二三四五六七八九\d])号(?:摄像头|点位|镜头|机位|相机)?/g;
  function number(text) {
    if (/^\d+$/.test(text)) return Number(text);
    const digits = '零一二三四五六七八九';
    if (!text.includes('十')) return Number([...text].map(char => digits.indexOf(char)).join(''));
    const [tens,units] = text.split('十');
    return (tens ? digits.indexOf(tens) : 1) * 10 + (units ? digits.indexOf(units) : 0);
  }
  const clock = minutes => pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60);
  function timeRule(text) {
    const matches = [...text.matchAll(timePattern)];
    if (!matches.length) {
      const word = Object.keys(periods).find(word => text.includes(word));
      if (!word) return null;
      const [from,to] = periods[word];
      return {label: word + ' ' + clock(from) + '–' + clock(to),
        test: t => from <= to ? t >= from && t < to : t >= from || t < to};
    }
    let period;
    const times = matches.map((match,i) => {
      period = match[1] || period;
      let hour = number(match[2]);
      const suffix = match[3] || '0';
      const minute = {半:30,一刻:15,三刻:45}[suffix] ?? number(suffix.replace('分',''));
      if (hour < 0 || minute < 0 || hour > 23 || minute > 59 || !Number.isFinite(hour + minute)) throw Error('请检查时分范围');
      if (['下午','傍晚','晚上','夜间'].includes(period) && hour < 12) hour += 12;
      if (period === '中午' && hour < 6) hour += 12;
      if (hour === 12 && ['凌晨','晚上','夜间'].includes(period)) hour = 0;
      if (i && !match[1] && period === '晚上' && number(match[2]) < 6) hour = number(match[2]);
      return hour * 60 + minute;
    });
    const [from,to] = times;
    if (times.length > 2) throw Error('一次请输入一个时间段');
    if (to !== undefined) {
      return {label: clock(from) + '–' + clock(to) + (from > to ? '（跨夜）' : ''),
        test: t => from <= to ? t >= from && t <= to : t >= from || t <= to};
    }
    const rest = text.slice(matches[0].index + matches[0][0].length);
    if (/^起/.test(rest)) return {label: clock(from) + ' 起', test: t => t >= from};
    if (/^(之|以)?后/.test(rest)) return {label: clock(from) + ' 后', test: t => t > from};
    if (/^(之|以)?前/.test(rest)) return {label: clock(from) + ' 前', test: t => t < from};
    const span = matches[0][3] ? 1 : 60;
    return {label: clock(from) + '–' + clock(from + span) + '（止点除外）', test: t => t >= from && t < from + span};
  }

  const words = {
    top: '上衣|上装|衣服|衣裳|外套|夹克|短袖|长袖|卫衣|风衣|大衣|棉衣|衬衫|衬衣|毛衣|T恤|衣',
    bottom: '下装|牛仔裤|长裤|短裤|裤子|裙子|裤|裙',
    backpack: '双肩背包|双肩包|背包|书包|旅行背囊|背囊',
    handbag: '手提袋|手提包|手袋|斜挎包|挎包|拎包|提包|购物袋|单肩包|手包',
    suitcase: '行李箱|行李包|拉杆箱|旅行箱|箱子|箱',
    umbrella: '雨伞|遮阳伞|阳伞|伞', bag: '包袋|包包|包|袋子', luggage: '箱包',
    motorcycle: '电动自行车|电瓶车|电动车|摩托车|摩托|电单车',
    bicycle: '自行车|单车|脚踏车', car: '小汽车|轿车|汽车|小车',
    truck: '货车|卡车', bus: '公交车|巴士|公交|大客车'
  };
  const vocabulary = new Map();
  for (const [type, group] of Object.entries(words)) {
    for (const word of group.split('|')) vocabulary.set(word,type);
  }
  const names = {...kinds,top:'上衣',bottom:'下装',bag:'包袋',luggage:'箱包'};
  const colors = '深色|浅色|[红橙黄绿青蓝紫粉棕米黑灰白]色?';
  const terms = new RegExp('(' + colors + ')?的?(' +
    [...vocabulary.keys()].sort((a,b) => b.length-a.length).join('|') + ')', 'g');

  // 长词优先，避免把“之间”“手拿着”等拆出未识别的单字。
  const filler = [
    '我想找|我想看|帮我|找一找|找一下|找找|查一下|搜一下|查找|搜索|检索|查询|找|请',
    '拍摄到|拍到|看到|出现于|出现|经过|身穿|穿着|穿了|穿|背着|背了|背',
    '手拿着|手拿|手提着|手提|手拎着|手拎|拎着|提着|拿着|拖着|撑着|打着|拉着',
    '撑|打|拎|提|拿|拖|拉|戴着|戴|携带|拥有|一个|一位|行人|路人|人物|人',
    '全部|所有|图片|照片|抓拍图|画面|图像|附近|周围|周边|一带|旁边',
    '时间|点位|摄像头|相机|镜头|机位|颜色是|颜色为|颜色|在|里|中|的|有|与|和|并且|搭配|配',
    '起|以后|之后|之前|以前|左右|之间|期间|时段|这段时间|这段|到|至|内|后|前'
  ];
  const fillerPattern = new RegExp(filler.join('|'), 'g');
  const periodPattern = new RegExp(Object.keys(periods).join('|'), 'g');
  const placePattern = new RegExp(Object.values(places).join('|'), 'g');

  function unsupportedText(text) {
    return text
      .replace(terms, '')
      .replace(timePattern, '')
      .replace(cameraPattern, '')
      .replace(periodPattern, '')
      .replace(placePattern, '')
      .replace(fillerPattern, '')
      .replace(/[\s，,、。.!！?？;；:：()（）\-–—~]/g, '');
  }

  function parse(input) {
    const text = input.normalize('NFKC').replace(/\s/g,'').toUpperCase().replaceAll('两','二')
      .replace(/(?<!傍)晚(?=[零一二三四五六七八九十\d])/g, '晚上')
      .replace(/晚间(?=[零一二三四五六七八九十\d])/g, '晚上')
      .replace(/早(?=[零一二三四五六七八九十\d])/g, '早上')
      .replace(/(上午|下午|晚上|中午|凌晨)([零一二三四五六七八九十\d]+)(?=到|至|-)/g,'$1$2点')
      .replace(/(半|刻)钟/g,'$1').replace(/([一二三四])号相机/g,'$1号摄像头')
      .replace(/枣红|大红|酒红|鲜红/g,'红').replace(/藏蓝|天蓝|宝蓝/g,'蓝')
      .replace(/咖啡|褐/g,'棕').replace(/银灰|银/g,'灰').replace(/粉红/g,'粉')
      .replace(/深([蓝黑灰绿红])|浅([蓝灰绿黄])/g,'$1$2')
      .replace(/穿(?:着|了)?(红|橙|黄|绿|青|蓝|紫|粉|棕|米|黑|灰|白)色?(?=[，,、背提拿拎撑打穿或]|$)/g,'$1衣');
    if (/不|没|无|非|排除|除去|除了|之外|以外|或|还是|未穿|未背|未带|未拿|未携带|未戴|别找/.test(text)) {
      throw Error('暂不支持否定、排除或多选查询，请使用单组肯定条件检索');
    }
    const time = timeRule(text);
    const cameraIds = [...text.matchAll(cameraPattern)]
      .map(match => 'C' + number(match[1] || match[2]));
    const placeIds = Object.entries(places)
      .filter(([, name]) => text.includes(name))
      .map(([id]) => id);
    const mentionedCameras = [...new Set([...cameraIds, ...placeIds])];
    if (mentionedCameras.some(id => !places[id])) throw Error('请选择 C1 至 C4');
    if (mentionedCameras.length > 1) throw Error('查询中包含多个点位，请保留一个');
    const camera = mentionedCameras[0] || null;
    const parts = [];
    for (const match of text.matchAll(terms)) {
      const type = vocabulary.get(match[2]);
      const tone = (match[1] || '').replace('色','');
      parts.push({type,tone});
    }
    if (text && !parts.length && !time && !camera && !/^(行人|人|路人|全部)$/.test(text)) {
      throw Error('未识别查询，请尝试衣着颜色、物件、点位或时间');
    }
    const remaining = unsupportedText(text);
    if (remaining) {
      throw Error('暂不支持条件「' + remaining.slice(0, 16) + '」，请只用衣着颜色、物件、点位或时间');
    }
    const person = parts.some(p => p.type === 'top' || p.type === 'bottom') ||
      /行人|路人|的人|^人$/.test(text) || parts.length > 1;
    const labels = [time?.label, camera && camera + ' ' + places[camera],
      ...parts.map(p => p.tone + names[p.type])].filter(Boolean);
    if (person && !parts.length) labels.push('衣着框');
    return {time,camera,parts,person,labels};
  }

  function agrees(tone, actual, value) {
    if (!tone) return true;
    if (!actual || !value) return false;
    if (tone === '深' || tone === '浅') {
      const [r,g,b] = value.slice(1).match(/../g).map(pair => parseInt(pair,16));
      const brightness = 0.299*r + 0.587*g + 0.114*b;
      return tone === '深' ? brightness < 100 : brightness > 165;
    }
    return tone === actual || colorDistance(palette[tone], value) <= 18;
  }

  // 颜色、检测置信度与箱包类别共同参与同帧候选排序。
  function relevance(object, part) {
    const lower = part.type === 'bottom';
    const actual = lower ? object.lower : object.tone;
    const value = lower ? object.secondary : object.primary;
    if (!agrees(part.tone,actual,value)) return -1;
    const reference = palette[part.tone];
    const confidence = Math.max(0, Math.min(1, object.strength));
    const bag = ['backpack', 'handbag', 'suitcase'].includes(object.type);
    const confidenceWeight = bag ? 0.2 : 0.1;
    if (!reference) return confidence * confidenceWeight;
    const distance = colorDistance(value, reference);
    return Math.exp(-distance / 35) + confidence * confidenceWeight;
  }

  function matchesKind(item, type) {
    if (type === 'luggage') return ['backpack', 'handbag', 'suitcase'].includes(item.type);
    if (type === 'bag') return ['backpack', 'handbag'].includes(item.type);
    return item.type === type;
  }

  function fit(frame, object, rule) {
    if (rule.person && object.type !== 'person') return -1;
    const items = object.type === 'person' ? attached(frame,object) : [object];
    let score = 0;
    for (const part of rule.parts) {
      if (['top','bottom'].includes(part.type)) {
        const value = relevance(object,part);
        if (value < 0) return -1;
        score += value;
        continue;
      }
      if (!rule.person && object.type === 'person') return -1;
      const candidates = items.filter(item => matchesKind(item, part.type));
      const best = candidates.map(item => ({item,value: relevance(item,part)}))
        .sort((a,b) => b.value - a.value || b.item.strength - a.item.strength)[0];
      if (!best || best.value < 0) return -1;
      score += best.value;
      items.splice(items.indexOf(best.item),1);
    }
    return rule.parts.length ? score : object.strength;
  }

  function find(frame, rule) {
    if (rule.camera && frame.camera !== rule.camera) return null;
    const [h,m,s] = frame.at.slice(11).split(':').map(Number);
    if (rule.time && !rule.time.test(h*60 + m + s/60)) return null;
    if (!rule.person && !rule.parts.length && !frame.objects.length) return {frame,score:0};
    return frame.objects.map(object => ({frame,object,score:fit(frame,object,rule)}))
      .filter(hit => hit.score >= 0).sort((a,b) => b.score - a.score)[0];
  }

  let results = [];
  let active;
  function chip(text, error = false) {
    const span = document.createElement('span');
    span.textContent = text;
    if (error) span.className = 'error';
    $('terms').append(span);
  }

  function search() {
    const start = performance.now();
    results = [];
    $('terms').replaceChildren();
    let message = '';
    try {
      const rule = parse($('query').value);
      const from = $('from-time').value;
      const to = $('to-time').value;
      const camera = $('camera').value;
      const lower = from.length === 16 ? from + ':00' : from;
      const upper = to.length === 16 ? to + ':00' : to;
      if (lower && upper && lower > upper) throw Error('截止时间早于起始时间，请调整日期或时间');
      if (camera && rule.camera && rule.camera !== camera) throw Error('查询点位与筛选点位冲突');
      if (camera && !rule.camera) rule.labels.push(camera + ' ' + places[camera]);
      if (from) rule.labels.push('自 ' + lower.replace('T',' '));
      if (to) rule.labels.push('至 ' + upper.replace('T',' '));
      if (!rule.labels.length) chip('全部图片');
      rule.labels.forEach(label => chip(label));
      for (const frame of library()) {
        if ((camera && frame.camera !== camera) || (lower && frame.at < lower) || (upper && frame.at > upper)) continue;
        const hit = find(frame,rule);
        if (hit) results.push(hit);
      }
      const sort = $('sort').value;
      results.sort((a,b) => {
        if (sort === 'rank' && a.score !== b.score) return b.score - a.score;
        const order = a.frame.at.localeCompare(b.frame.at);
        return sort === 'old' ? order : -order;
      });
    } catch (error) {
      results = [];
      message = error.message;
      chip(message,true);
    }
    const elapsed = performance.now() - start;
    $('timing').textContent = '索引检索 ' + (elapsed < 0.1 ? '< 0.1' : elapsed.toFixed(1)) + ' ms';
    $('count').textContent = (isDemo ? '合成示例' : '本地图库') + ' · ' + results.length + ' 张';
    $('export-images').disabled = !results.length;
    $('results').replaceChildren();
    if (!results.length) {
      const empty = document.createElement('p');
      empty.className = 'panel empty';
      empty.textContent = message || (library().length ? '暂无符合条件的图片。试试减少条件或查看全部。' : '请先批量导入本地图片。');
      $('results').append(empty);
    }
    results.forEach(render);
  }

  function detail(hit) {
    active = hit;
    $('title').textContent = stamp(hit.frame);
    $('description').textContent = source(hit.frame) + ' · ' + (hit.object ? describe(hit.frame,hit.object) : '未检出目标');
    $('review').disabled = !hit.object;
    paint($('large'),hit.frame,hit.object,1200);
    $('detail').showModal();
  }

  function render(hit) {
    const {frame,object} = hit;
    const card = document.createElement('article');
    card.className = 'panel result';
    card.innerHTML = '<button class="picture"><canvas></canvas></button>' +
      '<div class="info"><div class="row"><strong></strong><time></time></div>' +
      '<h3></h3><div class="row"><span class="muted"></span><button>查看与复核</button></div></div>';
    const get = tag => card.querySelector(tag);
    paint(get('canvas'),frame,object,540);
    get('.picture').setAttribute('aria-label','放大 ' + stamp(frame));
    get('.picture').onclick = get('.info button').onclick = () => detail(hit);
    get('strong').textContent = frame.camera + ' ' + places[frame.camera];
    get('time').dateTime = frame.at;
    get('time').textContent = frame.at.replace('T',' ');
    get('h3').textContent = object ? describe(frame,object) : '未检出目标';
    get('.muted').textContent = source(frame);
    $('results').append(card);
  }

  // 只编码画布像素。使用 ZIP STORE 封装 JPEG，不带原始文件名、注释或 EXIF。
  async function encode(frame) {
    const canvas = document.createElement('canvas');
    paint(canvas,frame,null,1600);
    const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',0.91));
    if (!blob) throw Error('图片编码失败');
    return new Uint8Array(await blob.arrayBuffer());
  }
  const crcTable = Array.from({length:256},(_,value) => {
    for (let i = 0; i < 8; i++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
    return value;
  });
  function crc32(data) {
    let crc = 0xffffffff;
    for (const byte of data) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }
  function header(size,signature) {
    const view = new DataView(new ArrayBuffer(size));
    view.setUint32(0,signature,true);
    return view;
  }
  async function archive(hits) {
    const files = [], directory = [];
    let offset = 0, directorySize = 0;
    for (const [i,hit] of hits.entries()) {
      $('export-images').textContent = '编码 ' + (i+1) + ' / ' + hits.length;
      const data = await encode(hit.frame);
      const name = new TextEncoder().encode('image-' + pad(i+1) + '.jpg');
      const file = header(30,0x04034b50);
      file.setUint16(4,20,true);
      file.setUint16(12,33,true); // DOS 日期固定为 1980-01-01
      file.setUint32(14,crc32(data),true);
      file.setUint32(18,data.length,true);
      file.setUint32(22,data.length,true);
      file.setUint16(26,name.length,true);
      const entry = header(46,0x02014b50);
      entry.setUint16(4,20,true);
      new Uint8Array(entry.buffer,6,26).set(new Uint8Array(file.buffer,4));
      entry.setUint32(42,offset,true);
      files.push(file.buffer,name,data);
      directory.push(entry.buffer,name);
      offset += file.byteLength + name.length + data.length;
      directorySize += entry.byteLength + name.length;
    }
    const end = header(22,0x06054b50);
    end.setUint16(8,hits.length,true);
    end.setUint16(10,hits.length,true);
    end.setUint32(12,directorySize,true);
    end.setUint32(16,offset,true);
    return new Blob([...files,...directory,end.buffer], {type:'application/zip'});
  }
  $('export-images').onclick = async () => {
    busy(true);
    try {
      Desk.download('候选图片.zip', await archive(results));
    } catch (error) {
      Desk.toast('导出失败，请缩小筛选范围后重试。');
    } finally {
      $('export-images').textContent = '一键导出图片 ZIP';
      busy(false);
    }
  };
  $('save').onclick = async () => {
    $('save').disabled = true;
    try {
      Desk.download('候选图.jpg', new Blob([await encode(active.frame)], {type:'image/jpeg'}));
    } catch (error) {
      Desk.toast('图片编码失败，请重试。');
    } finally {
      $('save').disabled = false;
    }
  };
  $('review').onclick = () => {
    if (active?.object && send(active.frame,active.object) !== false) $('detail').close();
  };
  $('close').onclick = () => $('detail').close();
  $('detail').onclose = () => {
    active = null;
    $('large').width = 1;
    $('description').textContent = '';
    $('title').textContent = '';
  };

  function resetFilters() {
    for (const id of ['from-time','to-time','camera']) $(id).value = '';
  }
  function switchLibrary(demo) {
    isDemo = demo;
    sources();
    resetFilters();
    $('query').value = demo ? prompts[0] : '';
    $('examples').open = false;
    search();
  }

  for (const prompt of prompts) {
    const button = document.createElement('button');
    button.textContent = prompt;
    button.onclick = () => {
      $('query').value = prompt;
      resetFilters();
      $('examples').open = false;
      search();
    };
    $('prompts').append(button);
  }
  for (const [id,name] of Object.entries(places)) $('camera').add(new Option(id + ' · ' + name,id));
  const mobile = window.matchMedia('(max-width: 650px)');
  function showFilters() {
    $('filters').open = !mobile.matches;
  }
  showFilters();
  mobile.addEventListener('change', showFilters);
  $('lookup').onsubmit = event => {
    event.preventDefault();
    search();
  };
  for (const id of ['from-time','to-time','camera','sort']) $(id).onchange = search;
  $('query').oninput = search;
  $('clear-filters').onclick = () => {
    resetFilters();
    search();
  };
  $('reset').onclick = () => {
    $('query').value = '';
    $('sort').value = 'rank';
    resetFilters();
    search();
  };
  setupImport(switchLibrary, () => switchLibrary(true));
  switchLibrary(true);
})();
