(function () {
  var INSTAGRAM_URL = 'https://www.instagram.com/sadaka.app/';
  var INSTAGRAM_HANDLE = '@sadaka.app';
  var SHARE_TEXT = '«Садака» — помощь рядом. Сайт с адресами людей, которым нужна помощь в Ингушетии. Выберите город или село, посмотрите, кому нужна помощь, и постройте маршрут. Instagram: ' + INSTAGRAM_HANDLE;

  var SERIF = '"New York", "Iowan Old Style", Georgia, "Times New Roman", serif';
  var SANS = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

  var PALETTES = {
    light: {
      bg: '#f7f6f3', ink: '#111110', soft: '#3a3935', muted: '#73716a',
      line: '#ddd9d1', lineStrong: '#c2beb5', surface: '#efede8'
    },
    dark: {
      bg: '#0c0c0b', ink: '#f3f1ec', soft: '#d0cdc5', muted: '#9d9a90',
      line: '#2a2a26', lineStrong: '#46443e', surface: '#191917'
    }
  };

  var CONTENT = {
    eyebrow: 'САЙТ С АДРЕСАМИ ПОМОЩИ',
    title: 'Помощь рядом',
    lead: 'Адреса людей, которым нужна помощь в Ингушетии.',
    whatLabel: 'ЧТО ЭТО',
    whatText: '«Садака» — сайт с адресами людей, которым нужна помощь. Здесь видно, кому и что нужно, и как доехать.',
    steps: [
      { n: '01', text: 'Выберите город или село' },
      { n: '02', text: 'Посмотрите адрес и что нужно' },
      { n: '03', text: 'Постройте маршрут и помогите' }
    ],
    whyLabel: 'ЗАЧЕМ ОН НУЖЕН',
    whyText: 'Чтобы помощь находила тех, кому она нужна. Добавьте адрес — его увидят те, кто готов помочь.',
    qrLabel: 'INSTAGRAM',
    note: 'Новости и новые адреса'
  };

  var canvas = document.getElementById('cardCanvas');
  var ctx = canvas.getContext('2d');
  var previewWrap = document.getElementById('previewWrap');
  var statusEl = document.getElementById('status');
  var formatPost = document.getElementById('formatPost');
  var formatStory = document.getElementById('formatStory');
  var themeLight = document.getElementById('themeLight');
  var themeDark = document.getElementById('themeDark');
  var downloadBtn = document.getElementById('downloadBtn');
  var shareBtn = document.getElementById('shareBtn');

  var state = { format: 'post', theme: 'light' };
  var qrCache = {};
  var markOuter = null;
  var markHeart = null;

  function font(size, weight, family) {
    return (weight ? weight + ' ' : '') + size + 'px ' + family;
  }

  function line(x1, y, x2, color, width) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width || 1.5;
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.stroke();
    ctx.restore();
  }

  function wrapLines(text, maxWidth) {
    var out = [];
    var paragraphs = String(text || '').split('\n');
    for (var p = 0; p < paragraphs.length; p++) {
      var words = paragraphs[p].split(/\s+/).filter(Boolean);
      var current = '';
      for (var i = 0; i < words.length; i++) {
        var test = current ? current + ' ' + words[i] : words[i];
        if (ctx.measureText(test).width > maxWidth && current) {
          out.push(current);
          current = words[i];
        } else {
          current = test;
        }
      }
      if (current) out.push(current);
    }
    return out;
  }

  function drawParagraph(text, x, baseline, maxWidth, lineHeight, fontStr, color) {
    ctx.save();
    ctx.font = fontStr;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    var lines = wrapLines(text, maxWidth);
    for (var i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], x, baseline + i * lineHeight);
    }
    ctx.restore();
    return {
      lines: lines.length,
      lastBaseline: baseline + (lines.length - 1) * lineHeight,
      nextBaseline: baseline + lines.length * lineHeight
    };
  }

  function drawTracked(text, x, baseline, spacing, fontStr, color, align) {
    ctx.save();
    ctx.font = fontStr;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    var chars = Array.from(String(text));
    var widths = [];
    var total = 0;
    for (var i = 0; i < chars.length; i++) {
      var w = ctx.measureText(chars[i]).width;
      widths.push(w);
      total += w;
    }
    total += spacing * Math.max(0, chars.length - 1);
    var cursor = x;
    if (align === 'right') cursor = x - total;
    else if (align === 'center') cursor = x - total / 2;
    for (var j = 0; j < chars.length; j++) {
      ctx.fillText(chars[j], cursor, baseline);
      cursor += widths[j] + spacing;
    }
    ctx.restore();
    return total;
  }

  function fitFont(text, maxWidth, maxSize, minSize, weight, family) {
    var size = maxSize;
    while (size > minSize) {
      ctx.font = font(size, weight, family);
      if (ctx.measureText(text).width <= maxWidth) return size;
      size -= 2;
    }
    return minSize;
  }

  function roundRectPath(x, y, w, h, r) {
    var radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function drawMark(x, y, size, color) {
    if (typeof Path2D === 'undefined') return;
    if (!markOuter) {
      markOuter = new Path2D('M32 55.6C28.8 51.6 14.6 39.4 14.6 26.4A17.4 17.4 0 0 1 49.4 26.4C49.4 39.4 35.2 51.6 32 55.6Z');
      markHeart = new Path2D('M32 35.2C30.4 33.7 22.34 28.4 22.34 23.1C22.34 20.5 24.4 18.4 27.2 18.4C29.7 18.4 31.3 19.9 32 21.75C32.7 19.9 34.3 18.4 36.8 18.4C39.6 18.4 41.66 20.5 41.66 23.1C41.66 28.4 33.6 33.7 32 35.2Z');
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 64, size / 64);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke(markOuter);
    ctx.fill(markHeart);
    ctx.restore();
  }

  function getQr(text) {
    if (!qrCache[text] && typeof qrcode !== 'undefined') {
      var qr = qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      qrCache[text] = qr;
    }
    return qrCache[text] || null;
  }

  function drawQr(x, y, size) {
    ctx.save();
    roundRectPath(x, y, size, size, 10);
    ctx.fillStyle = '#f7f6f3';
    ctx.fill();
    ctx.strokeStyle = 'rgba(17, 17, 16, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    var qr = getQr(INSTAGRAM_URL);
    if (!qr) return;
    var count = qr.getModuleCount();
    var pad = Math.round(size * 0.095);
    var cell = Math.floor((size - pad * 2) / count);
    var qrSize = cell * count;
    var ox = x + Math.floor((size - qrSize) / 2);
    var oy = y + Math.floor((size - qrSize) / 2);
    ctx.save();
    ctx.fillStyle = '#0f0f0e';
    for (var r = 0; r < count; r++) {
      for (var c = 0; c < count; c++) {
        if (qr.isDark(r, c)) ctx.fillRect(ox + c * cell, oy + r * cell, cell, cell);
      }
    }
    ctx.restore();
  }

  function drawHeader(W, M, top, p, opts) {
    drawMark(M, top, opts.markSize, p.ink);
    var nameX = M + opts.markSize + 22;
    var baseline = top + opts.nameSize * 0.84;
    ctx.save();
    ctx.font = font(opts.nameSize, 700, SERIF);
    ctx.fillStyle = p.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Садака', nameX, baseline);
    ctx.restore();
    drawTracked('ПОМОЩЬ РЯДОМ', nameX + 2, baseline + opts.taglineGap, opts.tagTracking, font(opts.tagSize, 600, SANS), p.muted, 'left');
    drawTracked('РЕСПУБЛИКА ИНГУШЕТИЯ', W - M, baseline, opts.rightTracking, font(opts.rightSize, 600, SANS), p.muted, 'right');
    line(M, top + opts.ruleGap, W - M, p.line, 1.5);
  }

  function drawSectionLabel(label, x, baseline, width, p) {
    var used = drawTracked(label, x, baseline, 3.2, font(17, 700, SANS), p.muted, 'left');
    line(x + used + 20, baseline - 6, x + width, baseline - 6, p.line, 1.25);
  }

  function drawStepsColumns(M, width, top, p) {
    var gap = 24;
    var colW = (width - gap * 2) / 3;
    for (var i = 0; i < CONTENT.steps.length; i++) {
      var x = M + i * (colW + gap);
      line(x, top, x + colW, top, p.lineStrong, 1.25);
      ctx.save();
      ctx.font = font(28, 600, SERIF);
      ctx.fillStyle = p.muted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(CONTENT.steps[i].n, x, top + 48);
      ctx.restore();
      drawParagraph(CONTENT.steps[i].text, x, top + 88, colW, 32, font(23, 500, SANS), p.soft);
    }
    line(M, top + 146, M + width, top + 146, p.line, 1.25);
  }

  function drawStepsRows(M, width, top, p) {
    var rowH = 108;
    for (var i = 0; i < CONTENT.steps.length; i++) {
      var y = top + i * rowH;
      line(M, y, M + width, y, p.lineStrong, 1.25);
      ctx.save();
      ctx.font = font(32, 600, SERIF);
      ctx.fillStyle = p.muted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(CONTENT.steps[i].n, M, y + 66);
      ctx.restore();
      drawParagraph(CONTENT.steps[i].text, M + 104, y + 66, width - 104, 44, font(32, 500, SANS), p.soft);
    }
    line(M, top + CONTENT.steps.length * rowH, M + width, top + CONTENT.steps.length * rowH, p.line, 1.25);
  }

  function drawInstagramIcon(x, y, size, color) {
    var r = size * 0.27;
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = Math.max(2.5, size * 0.075);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(size - r, 0);
    ctx.quadraticCurveTo(size, 0, size, r);
    ctx.lineTo(size, size - r);
    ctx.quadraticCurveTo(size, size, size - r, size);
    ctx.lineTo(r, size);
    ctx.quadraticCurveTo(0, size, 0, size - r);
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.225, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(size * 0.735, size * 0.265, size * 0.062, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawSocialBlock(M, width, top, p, size) {
    line(M, top, M + width, top, p.line, 1.5);
    var qrY = top + 30;
    drawQr(M, qrY, size);
    var textX = M + size + 40;
    var maxW = M + width - textX;
    var centerY = qrY + size / 2;
    drawTracked(CONTENT.qrLabel, textX, centerY - 68, 3.2, font(17, 700, SANS), p.muted, 'left');
    var iconSize = Math.round(size * 0.18);
    var handleX = textX + iconSize + 16;
    var handleSize = fitFont(INSTAGRAM_HANDLE, maxW - iconSize - 16, Math.round(size * 0.2), 26, 700, SANS);
    drawInstagramIcon(textX, centerY - iconSize / 2 - 4, iconSize, p.ink);
    ctx.save();
    ctx.font = font(handleSize, 700, SANS);
    ctx.fillStyle = p.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(INSTAGRAM_HANDLE, handleX, centerY - 4 + handleSize * 0.34);
    ctx.restore();
    ctx.save();
    ctx.font = font(22, 500, SANS);
    ctx.fillStyle = p.muted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(CONTENT.note, textX, centerY + 62);
    ctx.restore();
  }

  function drawPost(p) {
    var W = 1080, H = 1350;
    var M = 78, C = W - M * 2;
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, W, H);

    drawHeader(W, M, 68, p, {
      markSize: 78, nameSize: 56, tagSize: 14, tagTracking: 3.2, taglineGap: 28,
      rightSize: 14, rightTracking: 2.6, ruleGap: 120
    });

    drawTracked(CONTENT.eyebrow, M, 246, 4, font(18, 700, SANS), p.muted, 'left');

    var titleSize = fitFont(CONTENT.title, C, 100, 72, 700, SERIF);
    ctx.save();
    ctx.font = font(titleSize, 700, SERIF);
    ctx.fillStyle = p.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(CONTENT.title, M - 4, 346);
    ctx.restore();

    var lead = drawParagraph(CONTENT.lead, M, 404, C, 45, font(32, 500, SANS), p.soft);

    var whatLabelY = lead.nextBaseline + 26;
    drawSectionLabel(CONTENT.whatLabel, M, whatLabelY, C, p);
    var whatText = drawParagraph(CONTENT.whatText, M, whatLabelY + 54, C, 45, font(32, 500, SANS), p.soft);

    var stepsTop = whatText.nextBaseline + 34;
    drawStepsColumns(M, C, stepsTop, p);

    var whyLabelY = stepsTop + 204;
    drawSectionLabel(CONTENT.whyLabel, M, whyLabelY, C, p);
    var whyText = drawParagraph(CONTENT.whyText, M, whyLabelY + 54, C, 45, font(32, 500, SANS), p.soft);

    var qrTop = whyText.nextBaseline + 32;
    drawSocialBlock(M, C, qrTop, p, 220);
  }

  function drawStory(p) {
    var W = 1080, H = 1920;
    var M = 88, C = W - M * 2;
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, W, H);

    drawHeader(W, M, 86, p, {
      markSize: 92, nameSize: 66, tagSize: 16, tagTracking: 3.6, taglineGap: 31,
      rightSize: 16, rightTracking: 3, ruleGap: 146
    });

    drawTracked(CONTENT.eyebrow, M, 314, 5, font(20, 700, SANS), p.muted, 'left');

    var titleSize = fitFont(CONTENT.title, C, 126, 88, 700, SERIF);
    ctx.save();
    ctx.font = font(titleSize, 700, SERIF);
    ctx.fillStyle = p.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(CONTENT.title, M - 5, 456);
    ctx.restore();

    var lead = drawParagraph(CONTENT.lead, M, 534, C, 52, font(36, 500, SANS), p.soft);

    var whatLabelY = lead.nextBaseline + 48;
    drawSectionLabel(CONTENT.whatLabel, M, whatLabelY, C, p);
    var whatText = drawParagraph(CONTENT.whatText, M, whatLabelY + 62, C, 52, font(36, 500, SANS), p.soft);

    var stepsTop = whatText.nextBaseline + 48;
    drawStepsRows(M, C, stepsTop, p);
    var afterSteps = stepsTop + 108 * CONTENT.steps.length;

    var whyLabelY = afterSteps + 64;
    drawSectionLabel(CONTENT.whyLabel, M, whyLabelY, C, p);
    var whyText = drawParagraph(CONTENT.whyText, M, whyLabelY + 62, C, 52, font(36, 500, SANS), p.soft);

    var qrTop = whyText.nextBaseline + 36;
    drawSocialBlock(M, C, qrTop, p, 256);
  }

  function drawCard() {
    var p = PALETTES[state.theme];
    if (state.format === 'story') {
      canvas.width = 1080;
      canvas.height = 1920;
      drawStory(p);
    } else {
      canvas.width = 1080;
      canvas.height = 1350;
      drawPost(p);
    }
    if (previewWrap) previewWrap.classList.toggle('preview-wrap--story', state.format === 'story');
    updateUi();
  }

  function updateUi() {
    var post = state.format === 'post';
    if (formatPost) formatPost.setAttribute('aria-pressed', post ? 'true' : 'false');
    if (formatStory) formatStory.setAttribute('aria-pressed', post ? 'false' : 'true');
    if (themeLight) themeLight.setAttribute('aria-pressed', state.theme === 'light' ? 'true' : 'false');
    if (themeDark) themeDark.setAttribute('aria-pressed', state.theme === 'dark' ? 'true' : 'false');
    if (statusEl) {
      statusEl.textContent = (post ? 'Пост 1080×1350' : 'Сторис 1080×1920') + ' · ' +
        (state.theme === 'light' ? 'светлая тема' : 'тёмная тема');
    }
  }

  function fileName() {
    return 'sadaka-' + state.format + '-' + state.theme + '.png';
  }

  function canvasToBlob(callback) {
    if (canvas.toBlob) {
      canvas.toBlob(callback, 'image/png');
      return;
    }
    try {
      var data = canvas.toDataURL('image/png');
      var binary = atob(data.split(',')[1]);
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      callback(new Blob([bytes], { type: 'image/png' }));
    } catch (e) {
      callback(null);
    }
  }

  function downloadBlob(blob, name) {
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
  }

  if (formatPost) formatPost.addEventListener('click', function () { state.format = 'post'; drawCard(); });
  if (formatStory) formatStory.addEventListener('click', function () { state.format = 'story'; drawCard(); });
  if (themeLight) themeLight.addEventListener('click', function () { state.theme = 'light'; drawCard(); });
  if (themeDark) themeDark.addEventListener('click', function () { state.theme = 'dark'; drawCard(); });

  if (downloadBtn) {
    downloadBtn.addEventListener('click', function () {
      canvasToBlob(function (blob) {
        if (!blob) return;
        downloadBlob(blob, fileName());
      });
    });
  }

  if (shareBtn) {
    shareBtn.addEventListener('click', function () {
      canvasToBlob(function (blob) {
        if (!blob) return;
        var file = null;
        try { file = new File([blob], fileName(), { type: 'image/png' }); } catch (e) { file = null; }
        if (file && navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file], text: SHARE_TEXT }).catch(function () {});
        } else {
          downloadBlob(blob, fileName());
        }
      });
    });
  }

  drawCard();
})();
