(() => {
  'use strict';
  // 관리자가 고른 사진에서 앱과 같은 방식으로 밝기·명암 폭·색온도·색조·채도를 잰다.
  // (features/focus ReferenceLook.Stats.measure 와 같은 식: 64x64 표본, 휘도 히스토그램 12% 클리핑)
  const el = id => document.getElementById(id);
  const scenes = [
    ['color', '색감·풍경'],
    ['portrait', '인물 상반신'],
    ['full', '인물 전신'],
    ['horizon', '지평선·수평'],
    ['layout', '구도·배치']
  ];
  const maxDecoded = 360 * 1024;

  function measure(image) {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d', {willReadFrequently: true});
    context.drawImage(image, 0, 0, size, size);
    const pixels = context.getImageData(0, 0, size, size).data;
    const histogram = new Array(64).fill(0);
    let ySum = 0, warmSum = 0, tintSum = 0, satSum = 0, count = 0, chromatic = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
      const lum = (54 * r + 183 * g + 19 * b) >> 8;
      histogram[lum >> 2]++;
      count++;
      ySum += lum;
      if (lum < 24 || lum > 232) continue;
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      warmSum += (r - b) / 255;
      tintSum += (g - (r + b) * 0.5) / 255;
      satSum += (max - min) / Math.max(1, max);
      chromatic++;
    }
    let low = 0, high = 63, seen = 0;
    while (low < 63 && (seen += histogram[low]) < count * 0.12) low++;
    seen = 0;
    while (high > 0 && (seen += histogram[high]) < count * 0.12) high--;
    return {
      light: ySum / (255 * Math.max(count, 1)),
      range: (high - low) / 63,
      warm: warmSum / Math.max(1, chromatic),
      tint: tintSum / Math.max(1, chromatic),
      saturation: satSum / Math.max(1, chromatic)
    };
  }


  // 브라우저가 만든 JPEG에는 sRGB ICC(APP2)가 붙는다. 서버는 앱과 같은 엄격한 JPEG 검사를 하므로
  // JFIF(APP0)만 남기고 다른 APP 세그먼트와 EOI 뒤 데이터를 걷어 낸다.
  function cleanJpeg(base64) {
    let binary;
    try { binary = atob(base64); } catch { return base64; }
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    if (bytes.length < 4 || bytes[0] !== 0xFF || bytes[1] !== 0xD8) return base64;
    const parts = [bytes.subarray(0, 2)];
    let pos = 2;
    while (pos + 4 <= bytes.length) {
      if (bytes[pos] !== 0xFF) return base64;
      const marker = bytes[pos + 1];
      if (marker === 0xD9) {
        parts.push(bytes.subarray(pos, pos + 2));
        break;
      }
      const length = (bytes[pos + 2] << 8) | bytes[pos + 3];
      if (length < 2 || pos + 2 + length > bytes.length) return base64;
      const end = pos + 2 + length;
      if (marker === 0xDA) {
        parts.push(bytes.subarray(pos));
        break;
      }
      if (marker < 0xE0 || marker > 0xEF || marker === 0xE0) parts.push(bytes.subarray(pos, end));
      pos = end;
    }
    const total = parts.reduce((sum, part) => sum + part.length, 0);
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const part of parts) {
      merged.set(part, offset);
      offset += part.length;
    }
    let eoi = -1;
    for (let i = merged.length - 2; i >= 0; i--) {
      if (merged[i] === 0xFF && merged[i + 1] === 0xD9) { eoi = i + 1; break; }
    }
    if (eoi < 0 || eoi + 1 < 128) return base64;
    const clean = merged.subarray(0, eoi + 1);
    let text = '';
    for (let i = 0; i < clean.length; i++) text += String.fromCharCode(clean[i]);
    return btoa(text);
  }

  function encode(image) {
    const width = image.naturalWidth || image.width, height = image.naturalHeight || image.height;
    const scale = Math.min(1, 1280 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    let url = '';
    for (const quality of [0.86, 0.74, 0.62, 0.5, 0.38]) {
      url = canvas.toDataURL('image/jpeg', quality);
      if ((url.length - url.indexOf(',') - 1) * 0.75 <= maxDecoded) break;
    }
    return cleanJpeg(url.slice(url.indexOf(',') + 1));
  }

  function look(scene, stats) {
    const framed = scene === 'portrait' || scene === 'full' || scene === 'layout';
    return {
      kind: scene,
      x: 0.5, y: 0.5, size: framed ? 0.5 : 0,
      light: Math.min(1, Math.max(0, stats.light)),
      range: Math.min(1, Math.max(0, stats.range)),
      warm: Math.min(1, Math.max(-1, stats.warm)),
      tint: Math.min(1, Math.max(-1, stats.tint)),
      saturation: Math.min(1, Math.max(0, stats.saturation)),
      shutter_rate: 0, f_number: 0
    };
  }

  const percent = value => Math.round(value * 100) + '%';
  const signed = value => (value > 0 ? '+' : '') + value.toFixed(2);

  function create({rpc, onAdded}) {
    const form = el('add-form');
    const open = el('add-open');
    const file = el('add-file');
    const scene = el('add-scene');
    const note = el('add-note');
    const preview = el('add-preview');
    const image = el('add-image');
    const metrics = el('add-metrics');
    const status = el('add-status');
    const submit = el('add-submit');
    const cancel = el('add-cancel');
    scene.replaceChildren(...scenes.map(([value, label]) => new Option(label, value)));
    let pending = null, busy = false, version = 0;

    function reset(message = '') {
      version++;
      pending = null;
      file.value = '';
      note.value = '';
      scene.value = 'color';
      image.removeAttribute('src');
      preview.hidden = true;
      metrics.replaceChildren();
      submit.disabled = true;
      status.textContent = message;
    }

    function show(values) {
      const rows = [
        ['밝기', percent(values.light)],
        ['명암 폭', percent(values.range)],
        ['색온도', signed(values.warm)],
        ['색조', signed(values.tint)],
        ['채도', percent(values.saturation)]
      ];
      metrics.replaceChildren(...rows.flatMap(([key, value]) => {
        const dt = document.createElement('dt'), dd = document.createElement('dd');
        dt.textContent = key;
        dd.textContent = value;
        return [dt, dd];
      }));
    }

    async function pick() {
      const token = ++version;
      pending = null;
      submit.disabled = true;
      preview.hidden = true;
      status.textContent = '';
      const chosen = file.files && file.files[0];
      if (!chosen) return;
      status.textContent = '사진을 읽고 있어요.';
      try {
        // 페이지 CSP가 blob: 이미지를 막으므로 파일은 data URL 로 읽는다.
        const source = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(reader.error || new Error('read'));
          reader.onload = () => resolve(String(reader.result || ''));
          reader.readAsDataURL(chosen);
        });
        if (token !== version) return;
        const loaded = new Image();
        loaded.src = source;
        await loaded.decode();
        if (token !== version) return;
        const stats = measure(loaded);
        const photo = encode(loaded);
        if (token !== version) return;
        pending = {photo, stats, name: chosen.name};
        image.src = 'data:image/jpeg;base64,' + photo;
        preview.hidden = false;
        show(stats);
        submit.disabled = false;
        status.textContent = '장면을 고르고 등록하면 AI 학습 예시로 바로 들어가요.';
      } catch {
        if (token === version) {
          pending = null;
          preview.hidden = true;
          status.textContent = '이 사진은 읽을 수 없어요. JPEG·PNG 사진을 골라 주세요.';
        }
      }
    }

    async function save(event) {
      event.preventDefault();
      if (!pending || busy) return;
      busy = true;
      submit.disabled = true;
      const token = version;
      const values = pending.stats, sceneValue = scene.value;
      const args = {
        p_scene: sceneValue,
        p_look: look(sceneValue, values),
        p_photo: pending.photo,
        p_luma: Math.round(values.light * 255)
      };
      const memo = note.value.trim();
      if (memo) args.p_note = memo;
      status.textContent = '학습 사진으로 등록하고 있어요.';
      try {
        const result = await rpc('reference', 'admin_add', args);
        if (token !== version) return;
        if (result?.status !== 'approved' || !result.id) throw new Error('unexpected result');
        reset('학습 사진으로 등록했어요. 아래 승인 사진 목록에 바로 보여요.');
        await onAdded?.('학습 사진으로 등록했어요.');
      } catch {
        if (token !== version) return;
        status.textContent = '등록하지 못했어요. 사진과 네트워크를 확인하고 다시 시도해 주세요.';
        submit.disabled = false;
      } finally {
        busy = false;
      }
    }

    open.addEventListener('click', () => {
      const closed = form.hidden;
      form.hidden = !closed;
      open.setAttribute('aria-expanded', String(closed));
      open.textContent = closed ? '학습 사진 추가 닫기' : '+ 학습 사진 추가';
      if (closed) reset();
      else open.focus();
    });
    cancel.addEventListener('click', () => {
      form.hidden = true;
      open.setAttribute('aria-expanded', 'false');
      open.textContent = '+ 학습 사진 추가';
      reset();
      open.focus();
    });
    file.addEventListener('change', pick);
    form.addEventListener('submit', save);
    return {reset};
  }

  window.OjjudaFocusAdd = {create, measure, look, cleanJpeg};
})();
