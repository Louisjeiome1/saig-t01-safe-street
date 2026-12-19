(() => {
  'use strict';

  Desk.mount(
    '03',
    '有人晕倒、跌倒识别',
    '连续观察匿名身体关节，满足时间与姿态条件后提示人工复核。'
  );

  const DEFAULT_GAP = 1;
  const DEFAULT_THRESHOLD = 10;
  const MIN_GAP = 0.2;
  const MAX_GAP = 30;
  const MIN_THRESHOLD = 2;
  const MAX_THRESHOLD = 60;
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
      'source', 'kind', 'camera', 'gap', 'threshold', 'at', 'files',
      'choose', 'run', 'link', 'reset', 'sourceLabel', 'frameLabel',
      'placeLabel', 'exercise', 'result', 'metrics', 'eventCard', 'captures', 'sweep',
    ].map((id) => [id, $('#' + id)])
  );

  let frames = [];
  let loading = false;
  let importGeneration = 0;
  let selectedEvidence = null;

  function joint(x, y, confidence = 0.98) {
    return [x, y, confidence];
  }

  function buildPerson(centerX, mode, frameIndex) {
    const pose = {
      leftShoulder: joint(centerX - 0.035, 0.25),
      rightShoulder: joint(centerX + 0.035, 0.25),
      leftHip: joint(centerX - 0.035, 0.49),
      rightHip: joint(centerX + 0.035, 0.49),
      leftKnee: joint(centerX - 0.055, 0.69),
      rightKnee: joint(centerX + 0.055, 0.69),
      leftAnkle: joint(centerX - 0.075, 0.89),
      rightAnkle: joint(centerX + 0.075, 0.89),
      leftElbow: joint(centerX - 0.11, 0.37),
      rightElbow: joint(centerX + 0.11, 0.37),
      leftWrist: joint(centerX - 0.15, 0.47),
      rightWrist: joint(centerX + 0.15, 0.47),
    };

    if (mode === 'fall') {
      const sway = Math.sin(frameIndex * 0.35) * 0.008;
      Object.assign(pose, {
        leftShoulder: joint(centerX - 0.20, 0.68 + sway),
        rightShoulder: joint(centerX - 0.19, 0.75 + sway),
        leftElbow: joint(centerX - 0.25, 0.61 + sway),
        rightElbow: joint(centerX - 0.25, 0.82 + sway),
        leftWrist: joint(centerX - 0.31, 0.59 + sway),
        rightWrist: joint(centerX - 0.31, 0.84 + sway),
        leftHip: joint(centerX - 0.01, 0.69 + sway),
        rightHip: joint(centerX, 0.76 + sway),
        leftKnee: joint(centerX + 0.15, 0.68 + sway),
        rightKnee: joint(centerX + 0.16, 0.79 + sway),
        leftAnkle: joint(centerX + 0.31, 0.69 + sway),
        rightAnkle: joint(centerX + 0.32, 0.80 + sway),
      });
    } else if (mode === 'sit') {
      // 座凳在左侧中景，按该处的透视缩短四肢。
      Object.assign(pose, {
        leftShoulder: joint(centerX - 0.025, 0.34),
        rightShoulder: joint(centerX + 0.025, 0.34),
        leftElbow: joint(centerX - 0.048, 0.45),
        rightElbow: joint(centerX + 0.048, 0.45),
        leftWrist: joint(centerX - 0.032, 0.53),
        rightWrist: joint(centerX + 0.032, 0.53),
        leftHip: joint(centerX - 0.025, 0.53),
        rightHip: joint(centerX + 0.025, 0.53),
        leftKnee: joint(centerX - 0.055, 0.56),
        rightKnee: joint(centerX + 0.055, 0.56),
        leftAnkle: joint(centerX - 0.055, 0.70),
        rightAnkle: joint(centerX + 0.055, 0.70),
      });
    } else if (mode === 'squat') {
      Object.assign(pose, {
        leftShoulder: joint(centerX - 0.035, 0.40),
        rightShoulder: joint(centerX + 0.035, 0.40),
        leftHip: joint(centerX - 0.035, 0.54),
        rightHip: joint(centerX + 0.035, 0.54),
        leftKnee: joint(centerX - 0.12, 0.62),
        rightKnee: joint(centerX + 0.12, 0.62),
        leftAnkle: joint(centerX - 0.12, 0.78),
        rightAnkle: joint(centerX + 0.12, 0.78),
      });
    } else if (mode === 'tie') {
      Object.assign(pose, {
        leftShoulder: joint(centerX - 0.095, 0.40),
        rightShoulder: joint(centerX - 0.025, 0.40),
        leftHip: joint(centerX - 0.035, 0.53),
        rightHip: joint(centerX + 0.035, 0.53),
        leftKnee: joint(centerX - 0.10, 0.69),
        rightKnee: joint(centerX + 0.10, 0.69),
        leftAnkle: joint(centerX - 0.12, 0.87),
        rightAnkle: joint(centerX + 0.12, 0.87),
      });
    } else if (mode === 'photo') {
      Object.assign(pose, {
        leftShoulder: joint(centerX - 0.055, 0.34),
        rightShoulder: joint(centerX + 0.015, 0.34),
        leftHip: joint(centerX - 0.035, 0.53),
        rightHip: joint(centerX + 0.035, 0.53),
        leftKnee: joint(centerX - 0.11, 0.65),
        rightKnee: joint(centerX + 0.11, 0.65),
        leftAnkle: joint(centerX - 0.13, 0.83),
        rightAnkle: joint(centerX + 0.13, 0.83),
      });
    } else if (mode === 'lowstand') {
      Object.assign(pose, {
        leftShoulder: joint(centerX - 0.035, 0.40),
        rightShoulder: joint(centerX + 0.035, 0.40),
        leftHip: joint(centerX - 0.035, 0.62),
        rightHip: joint(centerX + 0.035, 0.62),
        leftKnee: joint(centerX - 0.04, 0.79),
        rightKnee: joint(centerX + 0.04, 0.79),
        leftAnkle: joint(centerX - 0.06, 0.94),
        rightAnkle: joint(centerX + 0.06, 0.94),
      });
    }

    const points = Object.values(pose);
    const padding = 0.015;
    const minX = Math.max(0, Math.min(...points.map((point) => point[0])) - padding);
    const minY = Math.max(0, Math.min(...points.map((point) => point[1])) - padding);
    const maxX = Math.min(1, Math.max(...points.map((point) => point[0])) + padding);
    const maxY = Math.min(1, Math.max(...points.map((point) => point[1])) + padding);

    return {
      type: 'person',
      x: minX,
      y: minY,
      w: maxX - minX,
      h: maxY - minY,
      score: 0.99,
      pose,
    };
  }

  function scenarioFrame(kind, index, gap) {
    let objects = [];
    if (kind === 'fall') objects = [buildPerson(0.48, 'fall', index)];
    if (kind === 'interrupt') {
      objects = [buildPerson(0.48, index < 6 || index >= 11 ? 'fall' : 'stand', index)];
    }
    if (kind === 'multi') {
      objects = [buildPerson(0.36, 'fall', index), buildPerson(0.67, 'squat', index)];
    }
    if (kind === 'sit') objects = [buildPerson(0.165, 'sit', index)];
    if (['squat', 'tie', 'photo', 'lowstand'].includes(kind)) {
      objects = [buildPerson(0.50, kind, index)];
    }

    return {
      t: index * gap,
      ms: null,
      objects,
      synthetic: true,
      index,
    };
  }

  function createSequence(kind, gap) {
    const count = kind === 'interrupt' ? 17 : 15;
    return Array.from({ length: count }, (_, index) => scenarioFrame(kind, index, gap));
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

  function drawPeople(target, width, height, frame, imageRect) {
    const mapX = (value) => imageRect.x + value * imageRect.width;
    const mapY = (value) => imageRect.y + value * imageRect.height;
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
    const jointNames = [
      'leftShoulder', 'rightShoulder', 'leftElbow', 'rightElbow',
      'leftWrist', 'rightWrist', 'leftHip', 'rightHip',
      'leftKnee', 'rightKnee', 'leftAnkle', 'rightAnkle',
    ];

    (frame?.objects || []).forEach((person, index) => {
      if (!person.pose) return;
      target.strokeStyle = index === 0 ? '#087c70' : '#3168a7';
      target.lineWidth = Math.max(3, width * 0.0067);
      target.lineCap = 'round';
      for (const [first, second] of bones) {
        if (!validJoint(person.pose[first]) || !validJoint(person.pose[second])) continue;
        target.beginPath();
        target.moveTo(mapX(person.pose[first][0]), mapY(person.pose[first][1]));
        target.lineTo(mapX(person.pose[second][0]), mapY(person.pose[second][1]));
        target.stroke();
      }

      target.fillStyle = '#f5aa54';
      for (const name of jointNames) {
        const point = person.pose[name];
        if (!validJoint(point)) continue;
        target.beginPath();
        target.arc(mapX(point[0]), mapY(point[1]), Math.max(3, width * 0.0058), 0, Math.PI * 2);
        target.fill();
      }

      target.strokeStyle = '#ac421c';
      target.lineWidth = Math.max(2, width * 0.0025);
      target.strokeRect(
        mapX(person.x),
        mapY(person.y),
        person.w * imageRect.width,
        person.h * imageRect.height
      );
      if (target.canvas === canvas) {
        const x = Math.max(0, Math.min(width - 112, mapX(person.x)));
        const y = Math.max(0, mapY(person.y) - 31);
        target.fillStyle = '#863819';
        target.fillRect(x, y, 112, 31);
        target.fillStyle = '#fff';
        target.font = 'bold 17px sans-serif';
        target.fillText(`匿名目标 ${index + 1}`, x + 10, y + 22);
      }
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
      PoseScene.paint(target, frame.objects, '03');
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
      && point.every(Number.isFinite)
      && point[0] >= 0 && point[0] <= 1
      && point[1] >= 0 && point[1] <= 1
      && point[2] >= 0.25;
  }

  function extractPeople(frame) {
    return (frame?.objects || []).filter((item) => item.type === 'person' && item.pose).map((item) => {
      const pose = item.pose;
      const required = [
        pose.leftShoulder, pose.rightShoulder, pose.leftHip, pose.rightHip,
        pose.leftKnee, pose.rightKnee, pose.leftAnkle, pose.rightAnkle,
      ];
      if (!required.every(validJoint)) return null;

      const shoulderX = (pose.leftShoulder[0] + pose.rightShoulder[0]) / 2;
      const shoulderY = (pose.leftShoulder[1] + pose.rightShoulder[1]) / 2;
      const hipX = (pose.leftHip[0] + pose.rightHip[0]) / 2;
      const hipY = (pose.leftHip[1] + pose.rightHip[1]) / 2;
      const bodyWidth = Math.abs(shoulderX - hipX);
      const bodyHeight = Math.abs(shoulderY - hipY);
      const ankleY = (pose.leftAnkle[1] + pose.rightAnkle[1]) / 2;
      const lying = bodyWidth > bodyHeight * 1.2 && hipY > 0.56 && ankleY > 0.67;

      return {
        center: [item.x + item.w / 2, item.y + item.h / 2],
        lying,
      };
    }).filter(Boolean);
  }

  function followPeople(sequence, threshold) {
    const tracks = [];

    sequence.forEach((frame, frameIndex) => {
      const detections = extractPeople(frame);
      const usedTracks = new Set();

      detections.forEach((detection) => {
        let selectedTrack = -1;
        let nearestDistance = 0.14;
        tracks.forEach((track, trackIndex) => {
          if (usedTracks.has(trackIndex) || track.lastFrame !== frameIndex - 1) return;
          const distance = Math.hypot(
            track.center[0] - detection.center[0],
            track.center[1] - detection.center[1]
          );
          if (distance < nearestDistance) {
            nearestDistance = distance;
            selectedTrack = trackIndex;
          }
        });

        if (selectedTrack < 0) {
          selectedTrack = tracks.length;
          tracks.push({
            firstFrame: frameIndex,
            lastFrame: frameIndex,
            center: detection.center,
            streakStart: null,
            streakCount: 0,
            maximumDuration: 0,
            alerts: [],
          });
        }

        const track = tracks[selectedTrack];
        usedTracks.add(selectedTrack);
        track.center = detection.center;
        track.lastFrame = frameIndex;

        if (!detection.lying) {
          track.streakStart = null;
          return;
        }
        if (track.streakStart === null) {
          track.streakStart = frameIndex;
          track.streakCount += 1;
        }
        // 首帧为 0 秒，按输入框的一位小数精度比较，恰好等于阈值仍需继续观察。
        const elapsed = Math.round((frame.t - sequence[track.streakStart].t) * 10) / 10;
        track.maximumDuration = Math.max(track.maximumDuration, elapsed);
        if (elapsed > threshold && !track.alerts.length) {
          track.alerts.push({ frameIndex, startIndex: track.streakStart, elapsed });
        }
      });
    });

    return tracks;
  }

  function evaluate(sequence, threshold) {
    const tracks = followPeople(sequence, threshold);
    const alerts = tracks.flatMap((track) => track.alerts);
    return {
      tracks,
      alert: alerts.sort((first, second) => first.frameIndex - second.frameIndex)[0],
      insufficient: !tracks.some((track) => track.firstFrame < track.lastFrame),
    };
  }

  function currentLocalInputValue() {
    const now = new Date();
    const pad = (value) => String(value).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T`
      + `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  }

  function normalizeInput(input, fallback, minimum, maximum, digits) {
    const parsed = Number(input.value);
    const value = Number.isFinite(parsed) && parsed >= minimum && parsed <= maximum
      ? parsed
      : fallback;
    input.value = value.toFixed(digits);
    return Number(input.value);
  }

  function currentGap() {
    return normalizeInput(ui.gap, DEFAULT_GAP, MIN_GAP, MAX_GAP, 1);
  }

  function currentThreshold() {
    return normalizeInput(ui.threshold, DEFAULT_THRESHOLD, MIN_THRESHOLD, MAX_THRESHOLD, 0);
  }

  function showRuleSweep() {
    const sustained = ['fall', 'multi'];
    const controls = ['interrupt', 'sit', 'squat', 'tie', 'photo', 'lowstand'];
    for (const threshold of [6, 10, 14]) {
      const fires = (kind) => evaluate(createSequence(kind, 1), threshold).alert;
      const row = document.createElement('div');
      const value = document.createElement('strong');
      value.textContent = `倒地组 ${sustained.filter(fires).length}/2 · 对照组 ${controls.filter(fires).length}/6`;
      row.append(`${threshold} 秒阈值 · 触发`, value);
      ui.sweep.append(row);
    }
  }

  function showCaptures(start, trigger) {
    for (const [name, frame] of [['连续起点', start], ['触发抓拍', trigger]]) {
      const figure = document.createElement('figure');
      const preview = document.createElement('canvas');
      preview.width = 480;
      preview.height = 272;
      drawFrame(preview.getContext('2d'), frame);
      const text = document.createElement('figcaption');
      text.textContent = name + ' · ' + frame.at.slice(11);
      figure.append(preview, text);
      ui.captures.append(figure);
    }
  }

  function analyze() {
    if (loading) return;
    const gap = currentGap();
    const threshold = currentThreshold();
    const sequence = ui.source.value === 'demo'
      ? createSequence(ui.kind.value, gap)
      : frames.map((frame, index) => ({ ...frame, index, t: index * gap }));

    if (!sequence.length) {
      clearAnalysis('时序证据不足，请先导入同一点位的连续抓拍图片。');
      return;
    }

    for (const frame of sequence) frame.at = frameTime(frame.t);
    const { tracks, alert, insufficient } = evaluate(sequence, threshold);
    selectedEvidence = alert ? sequence[alert.frameIndex] : null;
    const shown = selectedEvidence || sequence.at(-1);
    drawFrame(context, shown);
    ui.link.disabled = !alert;
    ui.captures.replaceChildren();
    ui.eventCard.hidden = !alert;
    ui.eventCard.textContent = '';
    if (alert) {
      const start = sequence[alert.startIndex];
      ui.result.textContent = `连续倒地姿态 ${alert.elapsed.toFixed(1)} 秒，超过 ${threshold} 秒阈值，提示人工复核。`;
      ui.eventCard.textContent = [
        `触发时间 ${shown.at.replace('T', ' ')}`,
        `点位 ${place()} · 证据帧 ${shown.index + 1}/${sequence.length}`,
        `连续起点 ${start.at.replace('T', ' ')}`,
        `同帧目标 ${extractPeople(shown).length} · 持续 ${alert.elapsed.toFixed(1)} 秒`,
      ].join('\n');
      showCaptures(start, shown);
    } else if (insufficient) {
      ui.result.textContent = '时序证据不足，未找到相邻帧中可连续关联的有效姿态。';
    } else {
      ui.result.textContent = '连续倒地时长未超过设定阈值，本次未触发提示。';
    }

    const longest = Math.max(0, ...tracks.map((track) => track.maximumDuration));
    const streaks = tracks.reduce((sum, track) => sum + track.streakCount, 0);
    const metrics = [
      `关联轨迹 ${tracks.length} · 输入帧 ${sequence.length}`,
      `倒地片段 ${streaks} · 最长连续倒地 ${longest.toFixed(1)} 秒`,
      `阈值 ${threshold} 秒 · 帧间隔 ${gap.toFixed(1)} 秒`,
    ];
    if (shown.ms != null) metrics.push(`当前证据帧耗时 ${shown.ms} ms`);
    ui.metrics.textContent = metrics.join('\n');
    const label = alert ? '阈值触发帧' : '当前帧';
    ui.frameLabel.textContent = `${label} ${shown.index + 1} / ${sequence.length} · ${shown.at.replace('T', ' ')}`;
    ui.placeLabel.textContent = place();
  }

  function clearAnalysis(message) {
    frames = [];
    selectedEvidence = null;
    ui.link.disabled = true;
    ui.eventCard.hidden = true;
    ui.eventCard.textContent = '';
    ui.captures.replaceChildren();
    ui.result.textContent = message;
    ui.metrics.textContent = '';
    previewSource();
  }

  function uniqueFiles(fileList) {
    const sorted = Array.from(fileList || []).sort((first, second) =>
      first.name.localeCompare(second.name, 'zh-CN', { numeric: true })
    );
    const unique = new Map();
    sorted.forEach((file) => {
      const key = `${file.name}|${file.size}|${file.lastModified}`;
      if (!unique.has(key)) unique.set(key, file);
    });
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
    const preview = demo ? scenarioFrame(ui.kind.value, 0, 1) : null;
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
    if (selectedFiles.length > 30) {
      setLoading(false);
      ui.result.textContent = '一次最多导入 30 张，请重新选择连续的抓拍图片。';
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
      ui.result.textContent = '图片已读入，核对点位、起始时间与帧间隔后点击“分析序列”。';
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
  for (const input of [ui.gap, ui.threshold, ui.at, ui.camera]) {
    input.addEventListener('change', () => {
      ui.placeLabel.textContent = place();
      if (frames.length || ui.source.value === 'demo') analyze();
    });
  }
  ui.link.addEventListener('click', () => {
    if (!selectedEvidence || ui.link.disabled) return;
    const source = selectedEvidence.synthetic ? '合成演练' : '本地图片';
    Desk.link({
      title: `${source} · 连续倒地姿态人工复核提示`,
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
