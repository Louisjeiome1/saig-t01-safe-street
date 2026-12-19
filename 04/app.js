(() => {
  'use strict';

  Desk.mount(
    '04',
    '打架斗殴（激烈肢体冲突）识别',
    '按匿名关节运动、多人接近关系与连续有效帧生成提示，交由人工复核。'
  );

  const DEFAULT_GAP = 1;
  const DEFAULT_MOTION_THRESHOLD = 0.045;
  const MIN_GAP = 0.2;
  const MAX_GAP = 30;
  const MIN_MOTION_THRESHOLD = 0.02;
  const MAX_MOTION_THRESHOLD = 0.1;
  const EVIDENCE_FRAME_COUNT = 11;
  const REQUIRED_PEOPLE = 2;
  const cameraNames = {
    C1: '西门',
    C2: '林荫路',
    C3: '中央广场',
    C4: '东桥',
  };

  const $ = (selector) => document.querySelector(selector);
  const canvas = $('#view');
  const context = canvas.getContext('2d');
  const ui = Object.fromEntries(
    [
      'source', 'kind', 'camera', 'gap', 'motionThreshold', 'at', 'files',
      'choose', 'run', 'link', 'reset', 'sourceLabel', 'frameLabel',
      'placeLabel', 'exercise', 'result', 'metrics', 'eventCard', 'strip', 'evidenceState', 'sweep',
    ].map((id) => [id, $('#' + id)])
  );

  let frames = [];
  let loading = false;
  let importGeneration = 0;
  let selectedEvidence = null;

  function joint(x, y, confidence = 0.98) {
    return [x, y, confidence];
  }

  function makePerson(centerX, frameIndex, kind, side) {
    const phase = frameIndex * 1.44;
    let amplitude = 0;

    if (kind === 'fight') {
      amplitude = side === 0 ? 0.17 : 0.025;
    } else if (kind === 'play') {
      amplitude = 0.12;
    } else if (kind === 'dance') {
      amplitude = 0.16;
    } else if (kind === 'performance') {
      amplitude = 0.2;
    } else if (kind === 'hug') {
      amplitude = 0.025;
    }

    const swing = amplitude * Math.sin(phase);
    const shoulderY = side === 0 ? 0.32 : 0.34;
    const pose = {
      leftShoulder: joint(centerX - 0.035, shoulderY),
      rightShoulder: joint(centerX + 0.035, shoulderY),
      leftElbow: joint(centerX - 0.11, shoulderY + 0.08 + swing),
      rightElbow: joint(centerX + 0.11, shoulderY + 0.08 - swing),
      leftWrist: joint(centerX - 0.18, shoulderY + swing),
      rightWrist: joint(centerX + 0.18, shoulderY - swing),
      leftHip: joint(centerX - 0.035, shoulderY + 0.24),
      rightHip: joint(centerX + 0.035, shoulderY + 0.24),
      leftKnee: joint(centerX - 0.048, shoulderY + 0.41),
      rightKnee: joint(centerX + 0.048, shoulderY + 0.41),
      leftAnkle: joint(centerX - 0.052, shoulderY + 0.58),
      rightAnkle: joint(centerX + 0.052, shoulderY + 0.58),
    };

    return {
      type: 'person',
      x: centerX - 0.19,
      y: shoulderY - 0.19,
      w: 0.38,
      h: 0.82,
      score: 0.99,
      pose,
    };
  }

  function syntheticSequence(kind, gap) {
    return Array.from({ length: 15 }, (_, index) => {
      const missing = kind === 'noPose' || (kind === 'interrupted' && index === 7);
      const motion = kind === 'interrupted' ? 'fight' : kind;
      const objects = missing ? [] : [
        makePerson(0.43, index, motion, 0),
        makePerson(0.57, index, motion, 1),
      ];
      return { t: index * gap, synthetic: true, index, objects };
    });
  }

  function containedImageRect(image, width, height) {
    const scale = Math.min(width / image.width, height / image.height);
    const drawWidth = image.width * scale;
    const drawHeight = image.height * scale;
    return {
      x: (width - drawWidth) / 2,
      y: (height - drawHeight) / 2,
      width: drawWidth,
      height: drawHeight,
    };
  }

  function drawPeople(target, width, height, frame, imageRect = null) {
    const bones = [
      ['leftShoulder', 'rightShoulder'],
      ['leftShoulder', 'leftElbow'],
      ['leftElbow', 'leftWrist'],
      ['rightShoulder', 'rightElbow'],
      ['rightElbow', 'rightWrist'],
      ['leftShoulder', 'leftHip'],
      ['rightShoulder', 'rightHip'],
      ['leftHip', 'rightHip'],
      ['leftHip', 'leftKnee'],
      ['leftKnee', 'leftAnkle'],
      ['rightHip', 'rightKnee'],
      ['rightKnee', 'rightAnkle'],
    ];
    const joints = [
      'leftWrist', 'rightWrist', 'leftElbow', 'rightElbow',
      'leftShoulder', 'rightShoulder', 'leftHip', 'rightHip',
      'leftKnee', 'rightKnee', 'leftAnkle', 'rightAnkle',
    ];
    const mapX = (value) => imageRect
      ? imageRect.x + value * imageRect.width
      : value * width;
    const mapY = (value) => imageRect
      ? imageRect.y + value * imageRect.height
      : value * height;

    (frame?.objects || []).forEach((person, index) => {
      const pose = person.pose;
      if (!pose) return;

      target.strokeStyle = index === 0 ? '#08796d' : '#3473b5';
      target.lineWidth = Math.max(2, width * 0.0067);
      target.lineCap = 'round';
      for (const [first, second] of bones) {
        if (!validJoint(pose[first]) || !validJoint(pose[second])) continue;
        target.beginPath();
        target.moveTo(mapX(pose[first][0]), mapY(pose[first][1]));
        target.lineTo(mapX(pose[second][0]), mapY(pose[second][1]));
        target.stroke();
      }

      target.fillStyle = '#f3aa56';
      for (const name of joints) {
        const point = pose[name];
        if (!validJoint(point)) continue;
        target.beginPath();
        target.arc(mapX(point[0]), mapY(point[1]), Math.max(2, width * 0.0058), 0, Math.PI * 2);
        target.fill();
      }

      target.strokeStyle = '#ac421c';
      target.lineWidth = Math.max(1, width * 0.0025);
      target.strokeRect(
        mapX(person.x),
        mapY(person.y),
        person.w * (imageRect ? imageRect.width : width),
        person.h * (imageRect ? imageRect.height : height)
      );
    });
  }

  function frameTime(offsetSeconds) {
    if (!ui.at.value) ui.at.value = currentLocalInputValue();
    const time = new Date(new Date(ui.at.value).getTime() + Math.round(offsetSeconds * 1000));
    const local = new Date(time.getTime() - time.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, time.getMilliseconds() ? 21 : 19);
  }

  function place() {
    return ui.camera.value + ' ' + cameraNames[ui.camera.value];
  }

  function drawFrame(target, frame) {
    const { width, height } = target.canvas;
    target.clearRect(0, 0, width, height);
    if (!frame) {
      target.canvas.setAttribute('aria-label', '本地图片 · 等待导入');
      target.fillStyle = '#49636c';
      target.font = '32px sans-serif';
      target.textAlign = 'center';
      target.fillText('请选择本地连续抓拍图片', width / 2, height / 2);
      target.textAlign = 'start';
      return;
    }

    let rect = { x: 0, y: 0, width, height };
    if (frame.synthetic) {
      PoseScene.paint(target, frame.objects, '04');
    } else {
      target.fillStyle = '#dce8e6';
      target.fillRect(0, 0, width, height);
      rect = containedImageRect(frame.image, width, height);
      target.drawImage(frame.image, rect.x, rect.y, rect.width, rect.height);
    }
    drawPeople(target, width, height, frame, rect);

    const source = frame.synthetic ? 'AI 合成示意' : '本地图片';
    const stamp = place() + '   ' + frame.at.replace('T', ' ') + '   第 ' + (frame.index + 1) + ' 帧';
    target.canvas.setAttribute('aria-label', source + ' · ' + stamp);
    target.save();
    target.scale(width / 1200, height / 680);
    target.font = 'bold 23px "Microsoft YaHei", sans-serif';
    target.textBaseline = 'middle';
    const stampWidth = target.measureText(stamp).width + 32;
    target.fillStyle = 'rgba(16, 47, 57, 0.93)';
    target.beginPath();
    target.roundRect(1178 - stampWidth, 20, stampWidth, 44, 8);
    if (!frame.synthetic) target.roundRect(22, 20, 150, 44, 8);
    target.fill();
    target.fillStyle = '#fff';
    target.fillText(stamp, 1194 - stampWidth, 43);
    if (!frame.synthetic) target.fillText(source, 51, 43);
    target.restore();
  }

  function validJoint(point) {
    return Array.isArray(point)
      && point.length >= 3
      && Number.isFinite(point[0])
      && Number.isFinite(point[1])
      && Number.isFinite(point[2])
      && point[0] >= 0
      && point[0] <= 1
      && point[1] >= 0
      && point[1] <= 1
      && point[2] >= 0.25;
  }

  function hasMotionPose(person) {
    if (person?.type !== 'person' || !person.pose) return false;
    if (![person.x, person.y, person.w, person.h].every(Number.isFinite)) return false;
    if (person.w <= 0 || person.h <= 0) return false;

    return [
      'leftWrist', 'rightWrist', 'leftElbow', 'rightElbow',
    ].every((name) => validJoint(person.pose[name]));
  }

  function people(frame) {
    return (frame?.objects || []).filter(hasMotionPose);
  }

  function personCenter(person) {
    return [person.x + person.w / 2, person.y + person.h / 2];
  }

  function pairFrames(previous, current) {
    const previousPeople = people(previous);
    const currentPeople = people(current);
    const pairs = [];
    const usedCurrent = new Set();

    for (const previousPerson of previousPeople) {
      let bestIndex = -1;
      let bestDistance = 0.2;
      const previousCenter = personCenter(previousPerson);

      currentPeople.forEach((currentPerson, index) => {
        if (usedCurrent.has(index)) return;
        const currentCenter = personCenter(currentPerson);
        const distance = Math.hypot(
          previousCenter[0] - currentCenter[0],
          previousCenter[1] - currentCenter[1]
        );
        if (distance < bestDistance) {
          bestIndex = index;
          bestDistance = distance;
        }
      });

      if (bestIndex >= 0) {
        usedCurrent.add(bestIndex);
        pairs.push([previousPerson, currentPeople[bestIndex]]);
      }
    }

    return pairs;
  }

  function jointMotion(previousPerson, currentPerson) {
    const jointNames = ['leftWrist', 'rightWrist', 'leftElbow', 'rightElbow'];
    let displacement = 0;
    let count = 0;

    for (const name of jointNames) {
      const previousPoint = previousPerson.pose[name];
      const currentPoint = currentPerson.pose[name];
      if (!validJoint(previousPoint) || !validJoint(currentPoint)) continue;
      displacement += Math.hypot(
        previousPoint[0] - currentPoint[0],
        previousPoint[1] - currentPoint[1]
      );
      count += 1;
    }

    return count ? displacement / count : null;
  }

  function closeMotion(previous, current, threshold) {
    const motions = pairFrames(previous, current).map(([before, after]) => ({
      center: personCenter(after),
      displacement: jointMotion(before, after),
    }));
    let close = false;
    for (let i = 0; i < motions.length; i += 1) {
      for (let j = i + 1; j < motions.length; j += 1) {
        const a = motions[i];
        const b = motions[j];
        if (Math.hypot(a.center[0] - b.center[0], a.center[1] - b.center[1]) >= 0.34) continue;
        close = true;
        if (Math.max(a.displacement, b.displacement) >= threshold &&
            Math.abs(a.displacement - b.displacement) >= threshold * 0.55) {
          return 'asymmetric';
        }
      }
    }
    return close ? 'symmetric' : null;
  }

  function validContinuousWindow(sequence, start, gap) {
    const window = sequence.slice(start, start + EVIDENCE_FRAME_COUNT);
    if (window.length !== EVIDENCE_FRAME_COUNT || !Number.isFinite(gap) || gap <= 0) return false;

    for (let index = 0; index < window.length; index += 1) {
      const frame = window[index];
      if (!Number.isFinite(frame.t) || people(frame).length < REQUIRED_PEOPLE) return false;
      if (index === 0) continue;

      const previous = window[index - 1];
      const observedGap = frame.t - previous.t;
      const tolerance = Math.max(0.01, gap * 0.02);
      if (observedGap <= 0 || Math.abs(observedGap - gap) > tolerance) return false;
      if (pairFrames(previous, frame).length < REQUIRED_PEOPLE) return false;
    }

    return true;
  }

  function scoreWindow(sequence, start, motionThreshold, length = EVIDENCE_FRAME_COUNT) {
    let closePairs = 0;
    let asymmetric = 0;
    let centerActive = false;
    for (let index = start + 1; index < start + length; index += 1) {
      const motion = closeMotion(sequence[index - 1], sequence[index], motionThreshold);
      if (!motion) continue;
      closePairs += 1;
      if (motion === 'asymmetric') {
        asymmetric += 1;
        if (index === start + 5) centerActive = true;
      }
    }
    const symmetric = closePairs - asymmetric;
    return {
      closePairs,
      asymmetric,
      symmetric,
      trigger: length === EVIDENCE_FRAME_COUNT && centerActive && closePairs >= 6 && asymmetric >= 4 && asymmetric > symmetric,
    };
  }

  function detect(sequence, motionThreshold, gap) {

    let firstValidMetrics = null;
    for (let start = 0; start + EVIDENCE_FRAME_COUNT <= sequence.length; start += 1) {
      if (!validContinuousWindow(sequence, start, gap)) continue;

      const metrics = scoreWindow(sequence, start, motionThreshold);
      if (!firstValidMetrics) firstValidMetrics = metrics;
      if (metrics.trigger) {
        return {
          trigger: true,
          insufficient: false,
          center: start + 5,
          evidence: sequence.slice(start, start + EVIDENCE_FRAME_COUNT),
          metrics,
        };
      }
    }

    return {
      trigger: false,
      insufficient: !firstValidMetrics,
      evidence: null,
      metrics: firstValidMetrics || scoreWindow(sequence, 0, motionThreshold, sequence.length),
    };
  }

  function summarizeMotion(sequence) {
    let samples = 0;
    let totalDisplacement = 0;

    for (let index = 1; index < sequence.length; index += 1) {
      for (const [previous, current] of pairFrames(sequence[index - 1], sequence[index])) {
        const displacement = jointMotion(previous, current);
        if (displacement === null || !Number.isFinite(displacement)) continue;
        samples += 1;
        totalDisplacement += displacement;
      }
    }

    return {
      samples,
      mean: samples ? totalDisplacement / samples : 0,
    };
  }

  function normalizeNumberInput(input, fallback, minimum, maximum, digits) {
    const parsed = Number(input.value);
    const value = Number.isFinite(parsed) && parsed >= minimum && parsed <= maximum
      ? parsed
      : fallback;
    input.value = value.toFixed(digits);
    return Number(input.value);
  }

  function currentGap() {
    return normalizeNumberInput(ui.gap, DEFAULT_GAP, MIN_GAP, MAX_GAP, 1);
  }

  function currentMotionThreshold() {
    return normalizeNumberInput(
      ui.motionThreshold,
      DEFAULT_MOTION_THRESHOLD,
      MIN_MOTION_THRESHOLD,
      MAX_MOTION_THRESHOLD,
      3
    );
  }

  function currentLocalInputValue() {
    const now = new Date();
    const pad = (value) => String(value).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T`
      + `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  }

  function renderStrip(evidence) {
    ui.strip.replaceChildren();
    if (!evidence) {
      ui.evidenceState.textContent = '待触发 · 需连续 11 帧双人有效姿态';
      return;
    }

    ui.evidenceState.textContent = '前 5 张 · 中心触发帧 · 后 5 张，送交中心抓拍至 #10';
    evidence.forEach((frame, index) => {
      const figure = document.createElement('figure');
      const thumbnail = document.createElement('canvas');
      const caption = document.createElement('figcaption');
      thumbnail.width = 480;
      thumbnail.height = 272;
      drawFrame(thumbnail.getContext('2d'), frame);
      figure.className = index === 5 ? 'evidence center' : 'evidence';
      const relative = index === 5 ? '中心触发帧' : (index < 5 ? '前 ' : '后 ') + Math.abs(index - 5);
      caption.textContent = relative + ' · ' + frame.at.slice(11);
      figure.title = thumbnail.getAttribute('aria-label');
      figure.append(thumbnail, caption);
      ui.strip.append(figure);
    });
  }

  function showRuleSweep() {
    const controls = ['play', 'dance', 'performance', 'hug'];
    for (const threshold of [0.025, 0.045, 0.065]) {
      const fires = (kind) => detect(syntheticSequence(kind, 1), threshold, 1).trigger;
      const row = document.createElement('div');
      const value = document.createElement('strong');
      value.textContent = `接触组 ${Number(fires('fight'))}/1 · 对照组 ${controls.filter(fires).length}/4`;
      row.append(`阈值 ${threshold.toFixed(3)} · 触发`, value);
      ui.sweep.append(row);
    }
  }

  function analyze() {
    if (loading) return;
    const gap = currentGap();
    const motionThreshold = currentMotionThreshold();
    const sequence = ui.source.value === 'demo'
      ? syntheticSequence(ui.kind.value, gap)
      : frames.map((frame, index) => ({ ...frame, index, t: index * gap }));

    if (!sequence.length) {
      clearAnalysis('请先导入同一点位的连续抓拍图片，至少需要 11 张。');
      return;
    }

    for (const frame of sequence) frame.at = frameTime(frame.t);
    const result = detect(sequence, motionThreshold, gap);
    const movement = summarizeMotion(sequence);
    const validPoseFrames = sequence.filter((frame) => people(frame).length > 0).length;
    selectedEvidence = result.trigger ? sequence[result.center] : null;
    const shown = selectedEvidence || sequence.at(-1);
    ui.link.disabled = !result.trigger;
    ui.eventCard.hidden = !result.trigger;
    ui.eventCard.textContent = '';
    drawFrame(context, shown);
    renderStrip(result.evidence);

    if (result.trigger) {
      const first = result.evidence[0];
      const last = result.evidence.at(-1);
      ui.result.textContent = '近距离接触伴随不对称关节运动，生成风险提示，等待人工复核。';
      ui.eventCard.textContent = [
        `触发时间 ${shown.at.replace('T', ' ')}`,
        `点位 ${place()} · 中心帧 ${shown.index + 1}/${sequence.length}`,
        `前 5 张自 ${first.at.replace('T', ' ')}`,
        `后 5 张至 ${last.at.replace('T', ' ')}`,
        `帧间隔 ${gap.toFixed(1)} 秒`,
      ].join('\n');
    } else if (!validPoseFrames) {
      ui.result.textContent = '未检测到有效姿态，无法计算运动或生成前后证据。';
    } else if (result.insufficient) {
      ui.result.textContent = '时序证据不足，未找到连续 11 帧且每帧至少两名可关联目标的窗口。';
    } else {
      ui.result.textContent = '已观察到连续有效姿态，未达到激烈接触规则。';
      ui.evidenceState.textContent = '未触发提示';
    }

    const metrics = [
      `输入帧 ${sequence.length} · 有效姿态帧 ${validPoseFrames}`,
      `运动配对 ${movement.samples} · 平均关节位移 ${movement.mean.toFixed(4)}`,
      `运动阈值 ${motionThreshold.toFixed(3)} · 间隔 ${gap.toFixed(1)} 秒`,
    ];
    const scope = result.insufficient ? '全序列' : '窗口';
    metrics.push(`${scope}近距帧对 ${result.metrics.closePairs} · 不对称运动帧 ${result.metrics.asymmetric}`);
    metrics.push(`对称或低运动帧 ${result.metrics.symmetric}`);

    if (shown.ms != null) metrics.push(`当前证据帧耗时 ${shown.ms} ms`);
    ui.metrics.textContent = metrics.join('\n');
    const label = result.trigger ? '中心触发帧' : '当前帧';
    ui.frameLabel.textContent = `${label} ${shown.index + 1} / ${sequence.length} · ${shown.at.replace('T', ' ')}`;
    ui.placeLabel.textContent = place();
  }

  function clearAnalysis(message) {
    frames = [];
    selectedEvidence = null;
    ui.link.disabled = true;
    ui.eventCard.hidden = true;
    ui.eventCard.textContent = '';
    ui.result.textContent = message;
    ui.metrics.textContent = '';
    renderStrip(null);
    previewSource();
  }

  function uniqueFiles(fileList) {
    const sorted = Array.from(fileList || []).sort((first, second) =>
      first.name.localeCompare(second.name, 'zh-CN', { numeric: true })
    );
    const unique = new Map();
    for (const file of sorted) {
      const key = `${file.name}|${file.size}|${file.lastModified}`;
      if (!unique.has(key)) unique.set(key, file);
    }
    return Array.from(unique.values());
  }

  function previewSource() {
    const demo = ui.source.value === 'demo';
    ui.files.value = '';
    ui.kind.disabled = !demo;
    ui.exercise.hidden = !demo;
    ui.placeLabel.textContent = place();
    ui.sourceLabel.textContent = demo ? 'AI 合成示意' : '本地图片';
    ui.frameLabel.textContent = demo ? '演练首帧 · 待分析' : '本地图片 · 等待导入';
    const preview = demo ? syntheticSequence(ui.kind.value, 1)[0] : null;
    if (preview) preview.at = frameTime(0);
    drawFrame(context, preview);
  }

  function setLoading(busy) {
    loading = busy;
    ui.run.disabled = busy;
    ui.choose.disabled = busy;
  }

  async function importImages() {
    const selectedFiles = uniqueFiles(ui.files.files);
    if (!selectedFiles.length) return;
    const token = ++importGeneration;
    ui.source.value = 'local';
    clearAnalysis('正在本机读取图片，完成后可开始分析。');
    if (selectedFiles.length > 60) {
      setLoading(false);
      ui.result.textContent = '一次最多导入 60 张，请重新选择连续的抓拍图片。';
      return;
    }

    setLoading(true);
    try {
      const imported = [];
      for (const file of selectedFiles) {
        ui.sourceLabel.textContent = `正在本机读取 ${imported.length + 1}/${selectedFiles.length}`;
        const result = await Desk.read(file, { pose: true });
        if (token !== importGeneration) return;
        if (!result?.image || !result.width || !result.height) {
          throw new Error('图片内容无效，请重新选择。');
        }
        imported.push({
          image: result.image,
          objects: result.objects,
          ms: result.ms,
        });
      }

      frames = imported;
      ui.sourceLabel.textContent = `本地图片 · ${frames.length} 张`;
      ui.frameLabel.textContent = '预览第 1 帧 · 按文件名自然排序';
      ui.result.textContent = '图片已读入，核对点位、起始时间与帧间隔后点击“分析动作”。';
      drawFrame(context, { ...frames[0], index: 0, at: frameTime(0) });
    } catch (error) {
      if (token !== importGeneration) return;
      clearAnalysis('导入失败。' + error.message + ' 请重新选择图片重试。');
      ui.sourceLabel.textContent = '导入失败';
    } finally {
      if (token === importGeneration) setLoading(false);
    }
  }

  function cancelImport(message) {
    importGeneration += 1;
    setLoading(false);
    clearAnalysis(message);
  }

  ui.source.addEventListener('change', () => cancelImport('来源已切换，请选择图片或重新分析。'));
  ui.reset.addEventListener('click', () => cancelImport('已清空。选择合成场景或重新导入图片。'));
  ui.kind.addEventListener('change', analyze);
  ui.choose.addEventListener('click', () => ui.files.click());
  ui.files.addEventListener('change', importImages);
  ui.run.addEventListener('click', analyze);
  for (const input of [ui.gap, ui.motionThreshold, ui.at, ui.camera]) {
    input.addEventListener('change', () => {
      ui.placeLabel.textContent = place();
      if (frames.length || ui.source.value === 'demo') analyze();
    });
  }
  ui.link.addEventListener('click', () => {
    if (!selectedEvidence || ui.link.disabled) return;
    const source = selectedEvidence.synthetic ? '合成演练' : '本地图片';
    Desk.link({
      title: `${source} · 激烈关节运动人工复核提示`,
      detail: source + ' · ' + ui.eventCard.textContent.replaceAll('\n', ' · '),
      camera: ui.camera.value,
      canvas,
      at: selectedEvidence.at.slice(0, 19),
    });
  });

  if (!ui.at.value) ui.at.value = currentLocalInputValue();
  showRuleSweep();
  analyze();
})();
