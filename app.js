/* The Daily Class — Interactive Textbook Application (v4 Deep Country & Anti-Doomscroll) */
(() => {
  'use strict';

  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  const store = {
    get(k, f) { try { const v = localStorage.getItem(k); return v == null ? f : JSON.parse(v); } catch { return f; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  };

  // Default Home baseline for "Compare With Home" card (United States / Pacific)
  const HOME = { name: 'United States', area: 9372610, pop: 340000000, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Los_Angeles' };

  let DAYS = [];
  let byDate = {};
  let COUNTRIES = {};
  let PUBLISHED = new Set();
  let lessonCache = {};
  let worldFeats = null;
  let cur = null;
  let activeGlossaryMap = {};

  let done = store.get('dc-done', {});
  let rate = store.get('dc-rate', 1);
  let themePref = store.get('dc-theme', 'auto');
  let sizePref = store.get('dc-size', 'normal');
  let remTime = store.get('dc-rem-time', '08:00');
  let remEnabled = store.get('dc-rem-on', false);
  let deferredInstall = null;

  // Globe interactive state
  let globeRot = [0, 0];
  let globeZoomed = false;
  let globeDrag = null;

  // Calendar filter state
  let calQuery = '';
  let calSubj = 'all';

  // Speech state
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  let activeSpeechBtn = null;
  let speechPaused = false;
  let speechChunks = [];
  let speechIdx = 0;
  let speechToken = 0;
  let speechTimer = null;
  let speechLabelBase = 'Reading aloud';
  let speechResetTimer = null;

  // Focus timer state
  let timerSec = 45 * 60;
  let timerInit = 45 * 60;
  let timerHandle = null;

  // Section observer
  let secObserver = null;

  /* ---------- Preferences & Layout Measurements ---------- */
  function syncBarHeight() {
    const bar = $('.bar');
    if (bar) document.documentElement.style.setProperty('--bar-h', `${Math.ceil(bar.getBoundingClientRect().height)}px`);
  }

  function applyPrefs() {
    if (themePref === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', themePref);
    if (sizePref === 'normal') document.documentElement.removeAttribute('data-size');
    else document.documentElement.setAttribute('data-size', sizePref);
    const ts = $('#themeSel'), ss = $('#sizeSel'), rt = $('#remTime'), tss = $('#ttsSpeedSel');
    if (ts) ts.value = themePref;
    if (ss) ss.value = sizePref;
    if (rt) rt.value = remTime;
    if (tss) tss.value = String(rate);
    $$('[data-set-theme]').forEach(b => b.classList.toggle('active', b.dataset.setTheme === themePref));
    $$('[data-set-size]').forEach(b => b.classList.toggle('active', b.dataset.setSize === sizePref));
    updateNotifUI();
  }

  /* ---------- Date Helpers ---------- */
  const fmtFull = d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
  });
  const fmtShort = d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', {
    month: 'long', day: 'numeric'
  });
  const localISO = dt => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  function todayISO() {
    if (!DAYS.length) return '2026-12-31';
    const t = localISO(new Date());
    if (t < DAYS[0].d) return DAYS[0].d;
    if (t > DAYS[DAYS.length - 1].d) return DAYS[DAYS.length - 1].d;
    return t;
  }
  function calcStreak() {
    let streak = 0;
    const t = todayISO();
    const startIdx = byDate[t] ? byDate[t].n - 1 : 0;
    let i = startIdx;
    if (!done[DAYS[i]?.d] && i > 0 && done[DAYS[i - 1]?.d]) i = i - 1;
    while (i >= 0 && done[DAYS[i].d]) { streak++; i--; }
    return streak;
  }
  function countWords(text) {
    return String(text || '').trim().split(/\s+/).filter(Boolean).length;
  }
  function lessonWordCount(L) {
    if (!L) return 0;
    const txt = [];
    const pushBlocks = arr => (arr || []).forEach(b => {
      if (typeof b === 'string') txt.push(b);
      else if (b) { if (b.h) txt.push(b.h); (b.p || []).forEach(p => txt.push(p)); }
    });
    if (L.country) {
      const K = L.country;
      txt.push(K.lede);
      pushBlocks(K.sections || K.body);
      (K.glossary || []).forEach(g => txt.push(g[0], g[1]));
      (K.surprises || []).forEach(s => txt.push(s));
      (K.niche || []).forEach(n => txt.push(n));
      (K.flagMeaning || []).forEach(f => txt.push(f));
      if (K.food) txt.push(K.food.national || '', K.food.daily || '', K.food.cookAtHome || '');
      if (K.languageBite) {
        (K.languageBite.phrases || []).forEach(p => txt.push(p.phrase, p.meaning));
        if (K.languageBite.proverb) txt.push(K.languageBite.proverb.text, K.languageBite.proverb.meaning);
      }
    }
    if (L.main) {
      const M = L.main;
      txt.push(M.lede);
      pushBlocks(M.sections || M.body);
      (M.glossary || []).forEach(g => txt.push(g[0], g[1]));
      (M.myths || []).forEach(m => txt.push(m.myth, m.reality));
    }
    if (L.onthisday) txt.push(L.onthisday.title, L.onthisday.text);
    (L.media || []).forEach(m => { if (m.watchFor) txt.push(m.watchFor); });
    if (L.tryIt) txt.push(L.tryIt.title, L.tryIt.prompt, ...(L.tryIt.steps || []));
    return countWords(txt.join(' '));
  }

  /* ---------- Live "Compare With Home" Helper ---------- */
  function renderCompareCard(day, L) {
    const c = COUNTRIES[day.c];
    if (!c) return '';
    const tz = L?.country?.capitalTz;
    let timeNow = '—', tzNote = c.sub || c.reg;
    if (tz) {
      try {
        const now = new Date();
        timeNow = now.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
        const homeDate = new Date(now.toLocaleString('en-US', { timeZone: HOME.tz }));
        const capDate = new Date(now.toLocaleString('en-US', { timeZone: tz }));
        const diffH = Math.round((capDate - homeDate) / 3600000);
        tzNote = diffH === 0 ? 'Same time as you' : `${diffH > 0 ? '+' : ''}${diffH} hr vs. your time`;
      } catch {}
    }
    const areaVal = L?.country?.areaKm2 || c.area || 0;
    const areaCmp = areaVal > 0
      ? (areaVal < HOME.area / 100
          ? `${Math.round(HOME.area / areaVal).toLocaleString()}× smaller than US`
          : areaVal < HOME.area
            ? `~${Math.round(HOME.area / areaVal * 10) / 10}× smaller than US`
            : `~${Math.round(areaVal / HOME.area * 10) / 10}× size of US`)
      : '';
    const popVal = L?.country?.popNum || 0;
    const popCmp = popVal > 0
      ? (popVal < HOME.pop
          ? `${Math.round(HOME.pop / popVal).toLocaleString()}× fewer people than US`
          : `${(popVal / HOME.pop).toFixed(1)}× US population`)
      : '';
    return `<div class="compare-card" aria-label="Compare ${esc(c.name)} with home">
      ${tz ? `<div class="cmp-stat"><small>Time in ${esc(c.cap || c.name)}</small><strong>${esc(timeNow)}</strong><span>${esc(tzNote)}</span></div>` : ''}
      ${areaVal ? `<div class="cmp-stat"><small>Land area</small><strong>${Math.round(areaVal).toLocaleString()} km²</strong><span>${esc(areaCmp)}</span></div>` : ''}
      ${popVal ? `<div class="cmp-stat"><small>Population vs. US</small><strong>${popVal.toLocaleString()}</strong><span>${esc(popCmp)}</span></div>` : ''}
    </div>`;
  }

  /* ---------- Gentle Focus Timer ---------- */
  function fmtClock(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  function paintTimer() {
    const d = $('#tpDisplay');
    if (d) d.textContent = fmtClock(timerSec);
    const sb = $('#tpStartBtn');
    if (sb) sb.textContent = timerHandle ? 'Pause' : (timerSec === 0 ? 'Done!' : 'Start');
    const tb = $('#timerBtn');
    if (tb) tb.classList.toggle('running', !!timerHandle);
  }
  function chime() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 528;
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.2);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(); osc.stop(ctx.currentTime + 1.2);
    } catch {}
  }

  /* ---------- Floating Read-Aloud Speech (Chunked & Mobile-Safe) ---------- */
  function splitSpeechChunks(text, maxLen = 210) {
    const clean = (text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    const chunks = [];
    const pushWrapped = str => {
      if (str.length <= maxLen) { chunks.push(str); return; }
      let wb = '';
      for (const w of str.split(' ')) {
        if (!wb) wb = w;
        else if ((wb + ' ' + w).length <= maxLen) wb += ' ' + w;
        else { chunks.push(wb); wb = w; }
      }
      if (wb) chunks.push(wb);
    };
    for (const s of clean.split(/(?<=[.!?])\s+(?=[A-Z0-9"“‘'])/)) {
      if (s.length <= maxLen) { chunks.push(s); continue; }
      let buf = '';
      for (const p of s.split(/(?<=[,;:])\s+/)) {
        if (!buf) {
          if (p.length <= maxLen) buf = p;
          else pushWrapped(p);
        } else if ((buf + ' ' + p).length <= maxLen) {
          buf += ' ' + p;
        } else {
          pushWrapped(buf);
          if (p.length <= maxLen) buf = p;
          else { pushWrapped(p); buf = ''; }
        }
      }
      if (buf) pushWrapped(buf);
    }
    return chunks.filter(Boolean);
  }
  function pickEnglishVoice() {
    try {
      const voices = speechSynthesis.getVoices() || [];
      return voices.find(v => /^en[-_]?US$/i.test(v.lang) && /google|natural|samantha|aria|jenny|microsoft/i.test(v.name))
        || voices.find(v => /^en[-_]?US$/i.test(v.lang))
        || voices.find(v => /^en/i.test(v.lang))
        || null;
    } catch { return null; }
  }
  function sectionBlocksText(blocks) {
    const out = [];
    for (const b of blocks || []) {
      if (typeof b === 'string') out.push(b);
      else if (b && typeof b === 'object') {
        if (b.h) out.push(b.h + '.');
        for (const p of b.p || []) out.push(p);
      }
    }
    return out;
  }
  function extractSectionSpeechText(id) {
    const L = cur ? lessonCache[cur] : null;
    if (L && id === 'countryTxt' && L.country) {
      const K = L.country;
      const parts = [];
      const cName = (byDate[cur] && COUNTRIES[byDate[cur].c]) ? (COUNTRIES[byDate[cur].c].official || COUNTRIES[byDate[cur].c].name) : '';
      if (cName) parts.push(cName + '.');
      if (K.lede) parts.push(K.lede);
      if (K.surprises && K.surprises.length) {
        parts.push('Did you know?');
        K.surprises.forEach(s => parts.push(s));
      }
      parts.push(...sectionBlocksText(K.sections || K.body));
      if (K.niche && K.niche.length) {
        parts.push('Niche Corner: Oddities and Deep Cuts.');
        K.niche.forEach(n => parts.push(n));
      }
      if (K.languageBite) {
        parts.push('Language Bite.');
        (K.languageBite.phrases || []).forEach(p => {
          parts.push(`${p.phrase}. ${p.meaning || ''}`);
        });
        if (K.languageBite.proverb && K.languageBite.proverb.text) {
          parts.push(`Proverb: ${K.languageBite.proverb.text}. ${K.languageBite.proverb.meaning || ''}`);
        }
      }
      if (K.food) {
        parts.push('Food and Daily Table.');
        if (K.food.national) parts.push(`National dish: ${K.food.national}`);
        if (K.food.daily) parts.push(`Everyday eating: ${K.food.daily}`);
        if (K.food.cookAtHome) parts.push(`Try it at home: ${K.food.cookAtHome}`);
      }
      return parts.join(' ');
    }
    if (L && id === 'mainTxt' && L.main) {
      const M = L.main;
      const parts = [];
      if (M.title) parts.push(M.title + '.');
      if (M.lede) parts.push(M.lede);
      parts.push(...sectionBlocksText(M.sections || M.body));
      if (M.myths && M.myths.length) {
        parts.push('Myth versus Reality.');
        M.myths.forEach(m => {
          parts.push(`Common myth: ${m.myth} What evidence shows: ${m.reality}`);
        });
      }
      return parts.join(' ');
    }
    if (L && id === 'otdTxt' && L.onthisday) {
      const O = L.onthisday;
      return `On this day in ${O.year}: ${O.title}. ${O.text || ''}`;
    }
    const el = document.getElementById(id);
    return el ? el.innerText.replace(/\s+/g, ' ').trim() : '';
  }
  function updateTtsLabel(suffix) {
    const lbl = $('#ttsLabel');
    if (!lbl) return;
    if (suffix) lbl.textContent = suffix;
    else if (speechChunks.length) lbl.textContent = `${speechLabelBase} · ${Math.min(speechIdx + 1, speechChunks.length)}/${speechChunks.length}`;
    else lbl.textContent = speechLabelBase;
  }
  function stopSpeech(keepErrorMsg = false) {
    if (!canSpeak) return;
    speechToken++;
    clearTimeout(speechTimer); speechTimer = null;
    clearTimeout(speechResetTimer); speechResetTimer = null;
    try { speechSynthesis.cancel(); } catch {}
    speechPaused = false;
    speechChunks = [];
    speechIdx = 0;
    if (activeSpeechBtn) {
      activeSpeechBtn.classList.remove('speaking');
      activeSpeechBtn.textContent = '▶ Listen';
      activeSpeechBtn = null;
    }
    const pb = $('#ttsPauseBtn');
    if (pb) pb.textContent = '❚❚ Pause';
    const bar = $('#ttsBar');
    if (bar && !keepErrorMsg) bar.hidden = true;
  }
  function showSpeechError(msg) {
    stopSpeech(true);
    const lbl = $('#ttsLabel');
    if (lbl) lbl.textContent = msg;
    const bar = $('#ttsBar');
    if (bar) bar.hidden = false;
    speechResetTimer = setTimeout(() => { if (!activeSpeechBtn && bar) bar.hidden = true; }, 4000);
  }
  function speakChunk(token) {
    if (!canSpeak || token !== speechToken || speechPaused || !activeSpeechBtn) return;
    if (speechIdx >= speechChunks.length) { stopSpeech(); return; }
    updateTtsLabel();
    const u = new SpeechSynthesisUtterance(speechChunks[speechIdx]);
    u.rate = rate;
    u.lang = 'en-US';
    const v = pickEnglishVoice();
    if (v) u.voice = v;
    u.onend = () => {
      if (token !== speechToken || speechPaused) return;
      speechIdx++;
      if (speechIdx >= speechChunks.length) { stopSpeech(); return; }
      speakChunk(token);
    };
    u.onerror = ev => {
      if (token !== speechToken || speechPaused) return;
      const err = ev && ev.error ? ev.error : '';
      if (err === 'interrupted' || err === 'canceled') return;
      showSpeechError(err === 'not-allowed' ? 'Tap Listen again to enable audio' : 'Read-aloud unavailable in this browser');
    };
    try {
      speechSynthesis.speak(u);
    } catch {
      showSpeechError('Read-aloud unavailable in this browser');
    }
  }
  function toggleSpeechPause() {
    if (!canSpeak || !activeSpeechBtn) return;
    const pb = $('#ttsPauseBtn');
    if (!speechPaused) {
      speechPaused = true;
      speechToken++;
      clearTimeout(speechTimer);
      try { speechSynthesis.cancel(); } catch {}
      if (pb) pb.textContent = '▶ Resume';
      activeSpeechBtn.textContent = '▶ Resume';
      updateTtsLabel(`${speechLabelBase} (Paused ${Math.min(speechIdx + 1, speechChunks.length)}/${speechChunks.length})`);
    } else {
      speechPaused = false;
      const token = ++speechToken;
      if (pb) pb.textContent = '❚❚ Pause';
      activeSpeechBtn.textContent = '❚❚ Playing…';
      speechTimer = setTimeout(() => speakChunk(token), 60);
    }
  }
  function speakEl(id, btn) {
    if (!canSpeak) return;
    if (activeSpeechBtn === btn) {
      if (speechPaused) toggleSpeechPause();
      else stopSpeech();
      return;
    }
    stopSpeech();
    const text = extractSectionSpeechText(id);
    const chunks = splitSpeechChunks(text);
    if (!chunks.length) { showSpeechError('Nothing to read in this section'); return; }
    const labelMap = { countryTxt: 'Reading Country', mainTxt: 'Reading Lesson', otdTxt: 'On This Day' };
    speechLabelBase = labelMap[id] || 'Reading aloud';
    speechChunks = chunks;
    speechIdx = 0;
    speechPaused = false;
    activeSpeechBtn = btn;
    btn.classList.add('speaking');
    btn.textContent = '❚❚ Playing…';
    const bar = $('#ttsBar');
    if (bar) bar.hidden = false;
    const pb = $('#ttsPauseBtn');
    if (pb) pb.textContent = '❚❚ Pause';
    updateTtsLabel();
    const token = ++speechToken;
    // Brief delay after cancel() prevents Chrome/Safari silently dropping playback when switching sections.
    speechTimer = setTimeout(() => speakChunk(token), 60);
  }
  const speechBar = id => canSpeak
    ? `<div class="tools" role="group" aria-label="Read aloud controls">
         <button type="button" data-say="${id}">▶ Listen</button>
         <button type="button" data-stop>■ Stop</button>
         <select data-rate aria-label="Reading speed">
           ${[0.8, 0.9, 1, 1.15, 1.3].map(r => `<option value="${r}"${r == rate ? ' selected' : ''}>${r}× speed</option>`).join('')}
         </select>
       </div>`
    : '';

  /* ---------- SVG Variable Fix ---------- */
  function fixSvg(str) {
    return str.replace(/<[^>]+>/g, tag => {
      const st = [];
      const t2 = tag.replace(/\s(fill|stroke)="((?:var|light-dark)\([^"]*\))"/g, (m, a, v) => {
        st.push(`${a}:${v}`); return '';
      });
      return st.length ? t2.replace(/^<(\w+)/, `<$1 style="${st.join(';')}"`) : tag;
    });
  }

  /* ---------- Interactive Orthographic Globe ---------- */
  function centerGlobeOn(code) {
    const c = COUNTRIES[code];
    if (!c) return;
    const [lat, lon] = c.ll;
    globeRot = [-lon, -lat];
    globeZoomed = false;
    const zb = $('#globeZoomBtn');
    if (zb) { zb.setAttribute('aria-pressed', 'false'); zb.textContent = 'Zoom in'; }
    drawGlobe(code);
  }
  function drawGlobe(code) {
    const box = $('#globe');
    const cap = $('#globeCap');
    const c = COUNTRIES[code];
    if (!box || !c || !window.d3) return;
    const W0 = box.clientWidth || 380;
    const H0 = box.clientHeight || 380;
    const S = Math.min(W0, H0);
    const [lat, lon] = c.ll;
    const scaleFactor = globeZoomed ? 1.85 : 1;
    const proj = d3.geoOrthographic()
      .scale((S / 2 - 10) * scaleFactor)
      .translate([W0 / 2, H0 / 2])
      .rotate(globeRot)
      .clipAngle(90);
    const path = d3.geoPath(proj);
    const grat = d3.geoGraticule10();

    let s = `<svg viewBox="0 0 ${W0} ${H0}" aria-hidden="true">
      <defs>
        <clipPath id="globeClip"><circle cx="${W0 / 2}" cy="${H0 / 2}" r="${S / 2 - 4}"/></clipPath>
        <radialGradient id="gShade" cx="35%" cy="30%">
          <stop offset="0" stop-color="#ffffff" stop-opacity=".26"/>
          <stop offset=".58" stop-color="#ffffff" stop-opacity="0"/>
          <stop offset="1" stop-color="#1a100c" stop-opacity=".38"/>
        </radialGradient>
      </defs>
      <ellipse cx="${W0 / 2}" cy="${H0 / 2 + S / 2 - 6}" rx="${S * .31}" ry="${S * .028}" fill="#000" opacity=".22"/>
      <g clip-path="url(#globeClip)">
        <path d="${path({ type: 'Sphere' })}" fill="var(--sea)" stroke="rgba(255,255,255,.5)" stroke-width="1.5"/>
        <path d="${path(grat)}" fill="none" stroke="rgba(255,255,255,.15)" stroke-width=".8"/>`;

    let area = 0;
    if (worldFeats) {
      for (const f of worldFeats) {
        const me = String(f.id) === String(c.id);
        const p = path(f);
        if (!p) continue;
        if (me) area = path.area(f);
        s += `<path d="${p}" fill="${me ? '#e3a008' : 'var(--land)'}" stroke="${me ? '#1e1612' : 'rgba(30,22,18,.38)'}" stroke-width="${me ? 1.5 : .45}"/>`;
      }
    }
    const dist = d3.geoDistance([lon, lat], [-globeRot[0], -globeRot[1]]);
    const pt = dist < Math.PI / 2 ? proj([lon, lat]) : null;
    const isSmall = area < 160 * scaleFactor;
    if (pt && isSmall) {
      s += `<circle cx="${pt[0]}" cy="${pt[1]}" r="16" fill="none" stroke="#fff" stroke-width="4" opacity=".6"/>
            <circle cx="${pt[0]}" cy="${pt[1]}" r="16" fill="none" stroke="#8e1e3b" stroke-width="3"/>
            <circle cx="${pt[0]}" cy="${pt[1]}" r="4.5" fill="#8e1e3b" stroke="#fffdf9" stroke-width="1.5"/>`;
    }
    s += `<path d="${path({ type: 'Sphere' })}" fill="url(#gShade)"/>`;
    if (pt) {
      const label = esc(c.name);
      const pw = Math.max(76, label.length * 8.6 + 22);
      const lx = Math.min(Math.max(pt[0], pw / 2 + 6), W0 - pw / 2 - 6);
      const ly = Math.max(30, pt[1] - (isSmall ? 26 : 16));
      s += `<g>
        <rect x="${lx - pw / 2}" y="${ly - 16}" width="${pw}" height="28" rx="2" fill="#fffdf9" stroke="#1e1612" stroke-width="1.8"/>
        <text x="${lx}" y="${ly + 3}" text-anchor="middle" font-family="Space Grotesk,sans-serif" font-weight="700" font-size="13" fill="#1e1612">${label}</text>
      </g>`;
    }
    s += `</g><circle cx="${W0 / 2}" cy="${H0 / 2}" r="${S / 2 - 10}" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.2"/></svg>`;
    box.innerHTML = fixSvg(s);
    box.setAttribute('aria-label', `Interactive globe centered on ${c.name}. Drag to rotate.`);
    if (cap) cap.textContent = `Fig. 1 · ${c.name} (${lat.toFixed(1)}°, ${lon.toFixed(1)}°) — drag globe to spin`;
  }

  function bindGlobeDrag() {
    const box = $('#globe');
    if (!box) return;
    box.addEventListener('pointerdown', e => {
      globeDrag = { x: e.clientX, y: e.clientY, r: [...globeRot] };
      box.setPointerCapture(e.pointerId);
    });
    box.addEventListener('pointermove', e => {
      if (!globeDrag || !cur || !byDate[cur]) return;
      const sens = globeZoomed ? 0.22 : 0.4;
      const dx = e.clientX - globeDrag.x;
      const dy = e.clientY - globeDrag.y;
      globeRot = [globeDrag.r[0] + dx * sens, Math.max(-85, Math.min(85, globeDrag.r[1] - dy * sens))];
      drawGlobe(byDate[cur].c);
    });
    const end = () => { globeDrag = null; };
    box.addEventListener('pointerup', end);
    box.addEventListener('pointercancel', end);
  }

  /* ---------- Timeline Figure ---------- */
  function fmtYearValue(v, mode) {
    if (mode === 'ce') return v < 0 ? `${Math.abs(v).toLocaleString()} BCE` : `${v.toLocaleString()} CE`;
    if (mode === 'bp') {
      if (v >= 1e9) return `${(v / 1e9).toFixed(2).replace(/\.?0+$/, '')} bn yrs ago`;
      if (v >= 1e6) return `${(v / 1e6).toFixed(1).replace(/\.0$/, '')} m yrs ago`;
      if (v >= 1000) return `${Math.round(v).toLocaleString()} yrs ago`;
      return 'today';
    }
    if (mode === 'after') {
      if (v < 1) return 'first minutes';
      if (v >= 1e9) return `${(v / 1e9).toFixed(2).replace(/\.?0+$/, '')} bn yrs`;
      if (v >= 1e6) return `${(v / 1e6).toFixed(1).replace(/\.0$/, '')} m yrs`;
      return `${Math.round(v).toLocaleString()} yrs`;
    }
    return String(v);
  }
  function renderTimelineFig(fig) {
    if (!fig || !Array.isArray(fig.items) || !fig.items.length || !window.d3) return '';
    const vals = fig.items.map(d => Number(d[1]));
    const mode = fig.mode || 'ce';
    const sc = fig.log
      ? d3.scaleLog().domain([Math.max(1e-6, d3.min(vals)), d3.max(vals)]).range([3, 97])
      : d3.scaleLinear().domain(d3.extent(vals)).range([3, 97]);
    const invert = mode === 'bp';
    const pos = v => invert ? 100 - sc(v) : sc(v);
    let ticks = '';
    if (fig.log) {
      const lo = Math.ceil(Math.log10(Math.max(1e-6, d3.min(vals))));
      const hi = Math.floor(Math.log10(d3.max(vals)));
      for (let k = lo; k <= hi; k++) ticks += `<span class="tl-tick" style="left:${pos(10 ** k)}%"></span>`;
    }
    return `
      <figure class="plate">
        <div class="tl">
          ${fig.items.map(d => {
            const label = d[2] || fmtYearValue(Number(d[1]), mode);
            return `<div class="tl-row">
              <div class="tl-lab">${esc(d[0])}<small>${esc(label)}</small></div>
              <div class="tl-track">${ticks}<span class="tl-dot" style="left:${pos(Number(d[1]))}%"></span></div>
            </div>`;
          }).join('')}
          <div class="tl-row">
            <div></div>
            <div class="tl-axis"><span>← ${mode === 'bp' ? 'older' : 'earlier'}</span><span>${mode === 'bp' ? 'today' : 'later'} →</span></div>
          </div>
        </div>
        <figcaption>${esc(fig.caption || '')}</figcaption>
      </figure>`;
  }

  /* ---------- Inline Glossary Term Highlighter (XSS-safe) ---------- */
  const escapeRegex = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function highlightTerms(escapedText, glossaryList, seenSet) {
    if (!glossaryList || !glossaryList.length) return escapedText;
    let out = escapedText;
    for (const [term, def] of glossaryList) {
      const base = term.split('(')[0].split('/')[0].trim();
      if (base.length < 3 || seenSet.has(base.toLowerCase())) continue;
      const re = new RegExp(`\\b(${escapeRegex(esc(base))})\\b`, 'i');
      if (re.test(out)) {
        seenSet.add(base.toLowerCase());
        activeGlossaryMap[base.toLowerCase()] = { term, def };
        out = out.replace(re, `<button type="button" class="term-ref" data-term="${esc(base.toLowerCase())}">$1</button>`);
      }
    }
    return out;
  }

  function renderBlocks(blocks, glossaryList = []) {
    if (!Array.isArray(blocks)) return '';
    const seen = new Set();
    return blocks.map(b => {
      if (typeof b === 'string') return `<p>${highlightTerms(esc(b), glossaryList, seen)}</p>`;
      let out = '';
      if (b.h) out += `<h3>${esc(b.h)}</h3>`;
      (b.p || []).forEach(p => { out += `<p>${highlightTerms(esc(p), glossaryList, seen)}</p>`; });
      return out;
    }).join('');
  }

  function renderGlossary(terms) {
    if (!Array.isArray(terms) || !terms.length) return '';
    return `<div class="glossary-box">
      <h4>Key Terms</h4>
      <dl class="glossary-list">
        ${terms.map(([t, d]) => `<div><dt>${esc(t)}</dt><dd>${esc(d)}</dd></div>`).join('')}
      </dl>
    </div>`;
  }

  function renderPhotoPlate(ph, inline = false) {
    if (!ph || !ph.url) return '';
    const capFull = `${ph.title ? ph.title + ' — ' : ''}${ph.caption || ''}`;
    const credit = [ph.author, ph.license].filter(Boolean).join(' · ');
    return `<figure class="photo-card${inline ? ' inline-photo' : ''}">
      <div class="photo-frame" data-lb-src="${esc(ph.url)}" data-lb-title="${esc(ph.title || 'Plate')}" data-lb-cap="${esc(capFull + (credit ? ' (' + credit + ')' : ''))}" role="button" tabindex="0" aria-label="Enlarge photo: ${esc(ph.title || ph.caption || 'image')}">
        <img src="${esc(ph.url)}" alt="${esc(ph.alt || ph.caption || ph.title || '')}" loading="lazy" referrerpolicy="no-referrer">
      </div>
      <div class="photo-body">
        ${ph.title ? `<div class="photo-title">${esc(ph.title)}</div>` : ''}
        ${ph.caption ? `<div class="photo-cap">${esc(ph.caption)}</div>` : ''}
        <div class="photo-credit">
          ${credit ? esc(credit) : 'Public-domain / open-access collection'}
          ${ph.page ? ` · <a href="${esc(ph.page)}" target="_blank" rel="noopener">Source plate ↗</a>` : ''}
        </div>
      </div>
    </figure>`;
  }

  function renderMediaCard(m, idx) {
    const kind = m.kind || 'Video';
    const hasYT = !!m.youtubeId;
    const hasAudio = !!m.audioUrl;
    const thumb = hasYT ? `https://i.ytimg.com/vi/${esc(m.youtubeId)}/hqdefault.jpg` : '';
    return `<article class="media-card" id="mediaCard-${idx}">
      ${hasYT ? `
        <div class="video-box" data-yt-id="${esc(m.youtubeId)}" data-yt-title="${esc(m.title)}">
          <button type="button" class="video-facade" aria-label="Play video inside page: ${esc(m.title)}">
            <img src="${thumb}" alt="" loading="lazy">
            ${m.duration ? `<span class="video-meta-badge">${esc(m.duration)}</span>` : ''}
            <span class="play-pill" aria-hidden="true"></span>
          </button>
        </div>` : ''}
      <div class="media-info">
        <span class="media-kind ${esc(kind.split(' ')[0])}">${esc(kind)}</span>
        <h4>${esc(m.title)}</h4>
        <div class="media-by">${esc(m.creator || '')}${m.duration && !hasYT ? ' · ' + esc(m.duration) : ''}</div>
        ${hasAudio ? `<audio controls preload="none" src="${esc(m.audioUrl)}">Your browser does not support embedded audio.</audio>` : ''}
        ${m.watchFor ? `<div class="watch-for"><b>What to ${hasAudio || kind === 'Audio' || kind === 'Podcast' ? 'listen' : 'watch'} for:</b> ${esc(m.watchFor)}</div>` : ''}
        <div class="media-foot">
          <a href="${esc(m.url || (hasYT ? 'https://www.youtube.com/watch?v=' + m.youtubeId : '#'))}" target="_blank" rel="noopener">Open on original site ↗</a>
          ${hasYT ? `<span class="vid-hint"> · Plays inline</span>` : ''}
        </div>
      </div>
    </article>`;
  }

  const qEnc = s => encodeURIComponent(s);
  const trackLinks = {
    'History': t => [['World History Encyclopedia', 'https://www.worldhistory.org/search/?q=' + qEnc(t)], ['Khan Academy', 'https://www.khanacademy.org/search?page_search_query=' + qEnc(t)], ['Crash Course', 'https://www.youtube.com/results?search_query=' + qEnc('Crash Course ' + t)]],
    'Literature': t => [['Project Gutenberg', 'https://www.gutenberg.org/ebooks/search/?query=' + qEnc(t)], ['Poetry Foundation', 'https://www.poetryfoundation.org/search?query=' + qEnc(t)], ['Crash Course Literature', 'https://www.youtube.com/results?search_query=' + qEnc('Crash Course Literature ' + t)]],
    'Science': t => [['NASA', 'https://www.nasa.gov/?search=' + qEnc(t)], ['Smithsonian', 'https://www.si.edu/search?edan_q=' + qEnc(t)], ['Khan Academy', 'https://www.khanacademy.org/search?page_search_query=' + qEnc(t)]],
    'Art': t => [['Smarthistory', 'https://smarthistory.org/?s=' + qEnc(t)], ['The Met Museum', 'https://www.metmuseum.org/search-results?q=' + qEnc(t)], ['UNESCO', 'https://whc.unesco.org/en/list/?search=' + qEnc(t)]],
    'Music': t => [['Library of Congress Audio', 'https://www.loc.gov/audio/?q=' + qEnc(t)], ['BBC Sounds', 'https://www.bbc.co.uk/search?q=' + qEnc(t) + '&filter=sounds'], ['Performances', 'https://www.youtube.com/results?search_query=' + qEnc(t + ' performance')]],
    'Philosophy & Ideas': t => [['Stanford Encyclopedia', 'https://plato.stanford.edu/search/searcher.py?query=' + qEnc(t)], ['Internet Encyclopedia of Philosophy', 'https://iep.utm.edu/?s=' + qEnc(t)], ['Crash Course Philosophy', 'https://www.youtube.com/results?search_query=' + qEnc('Crash Course Philosophy ' + t)]]
  };

  /* ---------- Interactive Activities ---------- */
  let fcState = { list: [], idx: 0, flipped: false, mastered: new Set() };
  let dndState = { items: [], checked: false };
  let mapqState = { qs: [], idx: 0, score: 0, answered: false };

  function updateFinishChecklist() {
    const box = $('#finChecks');
    const L = lessonCache[cur];
    if (!box || !L) return;
    const fcTotal = (L.flashcards || []).length;
    const fcDone = store.get('dc-fc-' + cur, []).length >= fcTotal && fcTotal > 0;
    const tlDone = !!store.get('dc-tl-done-' + cur, false);
    const mqBest = store.get('dc-map-score-' + cur, null);
    const mqDone = mqBest !== null;
    const qBest = store.get('dc-qbest-' + cur, null);
    const qDone = qBest !== null;
    const tiyDone = !!store.get('dc-tiy-' + cur, false);
    const nbDone = countWords(store.get('dc-nb-' + cur, '')) > 0;

    if (fcDone) markTabDone('tab-flash');
    if (tlDone) markTabDone('tab-timeline');
    if (mqDone) markTabDone('tab-map');
    if (qDone) markTabDone('tab-quiz');
    if (tiyDone) markTabDone('tab-tiy');

    const pills = [
      ['Flashcards', fcDone],
      ['Timeline', tlDone],
      [mqDone ? `Map ${mqBest}/${(L.mapQuiz || []).length}` : 'Map Quiz', mqDone],
      [qDone ? `Quiz ${qBest}/${(L.quiz || []).length}` : '10-Q Quiz', qDone],
      ['Exercise', tiyDone],
      ['Notebook', nbDone]
    ];
    box.innerHTML = pills.map(([lbl, ok]) => `<span class="fin-pill${ok ? ' ok' : ''}">${ok ? '✓ ' : ''}${esc(lbl)}</span>`).join('');
  }

  function mountFlashcards(cards) {
    if (!cards || !cards.length) return;
    const savedM = store.get('dc-fc-' + cur, []);
    fcState = { list: cards.map((c, i) => ({ ...c, _id: i })), idx: 0, flipped: false, mastered: new Set(savedM) };
    paintFlashcard();
  }
  function paintFlashcard() {
    const box = $('#fcArea');
    if (!box || !fcState.list.length) return;
    const card = fcState.list[fcState.idx];
    const isM = fcState.mastered.has(card._id);
    box.innerHTML = `
      <div class="fc-wrap">
        <div class="fc-stage">
          <div class="fc-card${fcState.flipped ? ' flipped' : ''}" id="fcCard" role="button" tabindex="0" aria-label="Flashcard. Press Space or click to flip.">
            <div class="fc-face fc-front">
              <span class="fc-tag">${esc(card.tag || 'Term')}</span>
              <span class="fc-counter">${fcState.idx + 1} / ${fcState.list.length}</span>
              <div class="fc-front-text">${esc(card.front)}</div>
              <span class="fc-hint">Click or press Space to reveal</span>
            </div>
            <div class="fc-face fc-back">
              <span class="fc-tag">Answer</span>
              <span class="fc-counter">${fcState.idx + 1} / ${fcState.list.length}</span>
              <div class="fc-back-text">${esc(card.back)}</div>
              <span class="fc-hint">Click to flip back</span>
            </div>
          </div>
        </div>
        <div class="fc-controls">
          <button type="button" id="fcPrev">‹ Prev</button>
          <button type="button" id="fcFlip">Flip</button>
          <button type="button" id="fcNext">Next ›</button>
          <button type="button" id="fcGotIt" class="${isM ? 'fc-mastered' : ''}">${isM ? '✓ Got it' : 'Mark got it'}</button>
          <button type="button" id="fcShuffle">Shuffle</button>
          <span class="fc-progress">${fcState.mastered.size}/${fcState.list.length} mastered</span>
        </div>
      </div>`;
  }

  function shuffleArr(arr) {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function mountTimelineActivity(tl) {
    if (!tl || !Array.isArray(tl.events) || !tl.events.length) return;
    const correct = tl.events.map((e, i) => ({ ...e, order: i }));
    const solvedBefore = !!store.get('dc-tl-done-' + cur, false);
    let items = solvedBefore ? correct : shuffleArr(correct);
    if (!solvedBefore && items.every((e, i) => e.order === i) && items.length > 1) [items[0], items[1]] = [items[1], items[0]];
    dndState = { items, checked: solvedBefore, prompt: tl.prompt || 'Arrange these events from earliest (top) to latest (bottom).' };
    paintDnd();
  }
  function paintDnd() {
    const box = $('#dndArea');
    if (!box) return;
    box.innerHTML = `
      <p class="sans" style="color:var(--mute);margin-top:0">${esc(dndState.prompt)} Drag the cards or use ↑/↓ buttons.</p>
      <ul class="dnd-list" id="dndList">
        ${dndState.items.map((it, idx) => {
          const isOk = dndState.checked && it.order === idx;
          const isNo = dndState.checked && it.order !== idx;
          return `<li class="dnd-item${isOk ? ' ok' : ''}${isNo ? ' no' : ''}" draggable="true" data-dnd-idx="${idx}">
            <span class="dnd-grip" aria-hidden="true">⋮⋮</span>
            <div class="dnd-text">
              ${esc(it.label)}
              ${dndState.checked ? `<small><strong>${esc(it.date)}</strong> — ${esc(it.note || '')}</small>` : ''}
            </div>
            <div class="dnd-arrows">
              <button type="button" data-move="up" data-idx="${idx}" aria-label="Move up" ${idx === 0 ? 'disabled' : ''}>↑</button>
              <button type="button" data-move="down" data-idx="${idx}" aria-label="Move down" ${idx === dndState.items.length - 1 ? 'disabled' : ''}>↓</button>
            </div>
          </li>`;
        }).join('')}
      </ul>
      <div class="tools">
        <button type="button" id="dndCheck" class="done-btn" style="min-height:42px;border-radius:10px;background:var(--blue)">Check order</button>
        <button type="button" id="dndReveal">Show correct order</button>
        <button type="button" id="dndReset">Shuffle again</button>
      </div>
      <div class="dnd-feedback" id="dndFeedback"></div>`;

    if (dndState.checked) {
      const right = dndState.items.filter((it, i) => it.order === i).length;
      const fb = $('#dndFeedback');
      if (fb) fb.textContent = right === dndState.items.length
        ? `Perfect! All ${right} events are in chronological order.`
        : `${right} of ${dndState.items.length} events are in the exact right position. Green = correct, red = try moving.`;
      if (right === dndState.items.length) {
        store.set('dc-tl-done-' + cur, true);
        markTabDone('tab-timeline');
        updateFinishChecklist();
      }
    }

    let dragIdx = null;
    $$('#dndList .dnd-item').forEach(li => {
      li.addEventListener('dragstart', () => { dragIdx = Number(li.dataset.dndIdx); li.classList.add('dragging'); });
      li.addEventListener('dragend', () => li.classList.remove('dragging'));
      li.addEventListener('dragover', e => { e.preventDefault(); li.classList.add('over'); });
      li.addEventListener('dragleave', () => li.classList.remove('over'));
      li.addEventListener('drop', e => {
        e.preventDefault();
        li.classList.remove('over');
        const toIdx = Number(li.dataset.dndIdx);
        if (dragIdx === null || dragIdx === toIdx) return;
        const [moved] = dndState.items.splice(dragIdx, 1);
        dndState.items.splice(toIdx, 0, moved);
        dndState.checked = false;
        paintDnd();
      });
    });
  }

  function mountMapQuiz(mapQuiz, fallbackCode) {
    const qs = (Array.isArray(mapQuiz) && mapQuiz.length)
      ? mapQuiz
      : [{ code: fallbackCode, prompt: `Find today's country on the map: ${COUNTRIES[fallbackCode]?.name || fallbackCode}` }];
    mapqState = { qs, idx: 0, score: 0, answered: false };
    paintMapQuiz();
  }
  function paintMapQuiz() {
    const box = $('#mapqArea');
    if (!box || !mapqState.qs.length) return;
    if (mapqState.idx >= mapqState.qs.length) {
      const prev = store.get('dc-map-score-' + cur, 0);
      if (prev === null || mapqState.score > prev) store.set('dc-map-score-' + cur, mapqState.score);
      markTabDone('tab-map');
      updateFinishChecklist();
      box.innerHTML = `<div class="mapq-box">
        <h4>Map quiz complete!</h4>
        <p class="mapq-score">You found ${mapqState.score} of ${mapqState.qs.length} places on the first click.</p>
        <button type="button" id="mapqRestart">Try map quiz again</button>
      </div>`;
      return;
    }
    const q = mapqState.qs[mapqState.idx];
    const target = COUNTRIES[q.code];
    box.innerHTML = `<div class="mapq-box">
      <div class="mapq-prompt">
        <div>
          <span class="sans" style="font-size:12px;color:var(--red);font-weight:800;text-transform:uppercase;letter-spacing:.06em">Question ${mapqState.idx + 1} of ${mapqState.qs.length}</span>
          <h4>${esc(q.prompt)}</h4>
        </div>
        <div class="mapq-score">Score: ${mapqState.score}/${mapqState.qs.length}</div>
      </div>
      <div class="mapq-svg-wrap" id="mapqWrap"></div>
      <div class="mapq-feedback" id="mapqFeedback">Click on a country (or pulsing marker for microstates/islands).</div>
      <div class="tools" style="margin-top:10px;margin-bottom:0">
        <button type="button" id="mapqHint">Show region hint</button>
        <button type="button" id="mapqNext" style="display:none">Next question ›</button>
      </div>
    </div>`;

    const wrap = $('#mapqWrap');
    if (!wrap || !worldFeats || !window.d3) {
      if (wrap) wrap.innerHTML = '<p style="padding:18px">Map data loading…</p>';
      return;
    }
    const W = wrap.clientWidth || 780;
    const H = Math.round(W / 2);
    const proj = d3.geoNaturalEarth1().fitExtent([[10, 10], [W - 10, H - 10]], { type: 'Sphere' });
    const path = d3.geoPath(proj);
    const idToCode = {};
    Object.entries(COUNTRIES).forEach(([cc, info]) => { idToCode[String(info.id)] = cc; });

    const svg = d3.select(wrap).append('svg').attr('viewBox', `0 0 ${W} ${H}`);
    svg.append('path').attr('d', path({ type: 'Sphere' })).attr('fill', 'var(--sea)').attr('opacity', 0.14);
    svg.append('g').selectAll('path').data(worldFeats).enter().append('path')
      .attr('d', path)
      .attr('class', 'mapq-country')
      .attr('fill', 'var(--land)')
      .attr('stroke', 'var(--bg)')
      .attr('stroke-width', 0.5)
      .attr('data-cc', d => idToCode[String(d.id)] || '')
      .on('click', function(ev, d) {
        if (mapqState.answered) return;
        handleMapAnswer(idToCode[String(d.id)], this);
      });

    const targetFeat = worldFeats.find(f => String(f.id) === String(target?.id));
    if (!targetFeat || path.area(targetFeat) < 35) {
      const candidates = [...new Set([q.code, ...(q.pins || [])])].filter(c => COUNTRIES[c]);
      candidates.forEach(cc => {
        const [la, lo] = COUNTRIES[cc].ll;
        const pt = proj([lo, la]);
        if (!pt) return;
        svg.append('circle')
          .attr('cx', pt[0]).attr('cy', pt[1]).attr('r', 8)
          .attr('fill', '#8e1e3b').attr('fill-opacity', 0.25)
          .attr('stroke', '#8e1e3b').attr('stroke-width', 2)
          .attr('style', 'cursor:pointer')
          .attr('data-pin', cc)
          .on('click', function() {
            if (mapqState.answered) return;
            handleMapAnswer(cc, this);
          });
      });
    }

    function handleMapAnswer(clickedCC, el) {
      mapqState.answered = true;
      const fb = $('#mapqFeedback');
      const ok = clickedCC === q.code;
      if (ok) {
        mapqState.score++;
        if (el) d3.select(el).attr('fill', '#235743').attr('fill-opacity', 1);
        fb.style.color = 'var(--green)';
        fb.textContent = `Correct! That is ${target ? target.name : q.code}. ${q.note || ''}`;
      } else {
        const wrongName = clickedCC && COUNTRIES[clickedCC] ? COUNTRIES[clickedCC].name : 'another territory';
        if (el) d3.select(el).attr('fill', '#8e1e3b');
        svg.selectAll('[data-cc="' + q.code + '"]').attr('fill', '#235743');
        svg.selectAll('[data-pin="' + q.code + '"]').attr('fill', '#235743').attr('fill-opacity', 0.9);
        const [la, lo] = target ? target.ll : [0, 0];
        const pt = proj([lo, la]);
        if (pt) {
          svg.append('circle').attr('cx', pt[0]).attr('cy', pt[1]).attr('r', 12)
            .attr('fill', 'none').attr('stroke', '#235743').attr('stroke-width', 3);
        }
        fb.style.color = 'var(--red)';
        fb.textContent = `That was ${wrongName}. ${target ? target.name : q.code} is highlighted in green. ${q.note || ''}`;
      }
      const nextBtn = $('#mapqNext');
      if (nextBtn) {
        nextBtn.style.display = 'inline-block';
        nextBtn.textContent = mapqState.idx + 1 < mapqState.qs.length ? 'Next question ›' : 'See score ›';
      }
    }
  }

  function restoreQuizAnswers(L) {
    const saved = store.get('dc-quizans-' + cur, {});
    const quiz = L.quiz || [];
    let answeredCount = 0;
    let rightCount = 0;
    quiz.forEach((qObj, qi) => {
      if (saved[qi] == null) return;
      const oi = Number(saved[qi]);
      const box = document.querySelector(`.quiz-item[data-qi="${qi}"]`);
      if (!box) return;
      const isOk = oi === qObj.answer;
      box.dataset.answered = isOk ? '1' : '0';
      answeredCount++;
      if (isOk) rightCount++;
      box.querySelectorAll('.opts button').forEach((b, j) => {
        if (j === qObj.answer) b.classList.add('ok');
        else if (j === oi) b.classList.add('no');
      });
      const why = box.querySelector('.why');
      if (why) {
        why.hidden = false;
        why.innerHTML = `<strong>${isOk ? 'Correct.' : 'Not quite.'}</strong> ${esc(qObj.explanation)}`;
      }
    });
    if (answeredCount === quiz.length && quiz.length > 0) {
      const sb = $('#quizScore');
      if (sb) {
        sb.hidden = false;
        sb.innerHTML = `<span>You scored ${rightCount} out of ${quiz.length}.</span><button type="button" id="quizRetry">Retry quiz</button>`;
      }
      markTabDone('tab-quiz');
    }
  }

  function markTabDone(tabId) {
    const t = document.getElementById(tabId);
    if (t) t.classList.add('done');
  }

  /* ---------- Sticky Section ScrollSpy ---------- */
  function setupSectionObserver() {
    if (secObserver) secObserver.disconnect();
    const sections = $$('main section[id]');
    if (!sections.length || !('IntersectionObserver' in window)) return;
    secObserver = new IntersectionObserver(entries => {
      const visible = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (!visible.length) return;
      const id = visible[0].target.id;
      $$('#plan a').forEach(a => {
        const hit = a.dataset.jump === id;
        a.classList.toggle('active', hit);
        if (hit && a.scrollIntoView) a.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'nearest' });
      });
    }, { rootMargin: '-28% 0px -60% 0px', threshold: 0 });
    sections.forEach(s => secObserver.observe(s));
  }

  /* ---------- Main Render ---------- */
  async function render() {
    if (!cur || !byDate[cur]) return;
    stopSpeech();
    activeGlossaryMap = {};
    const termPop = $('#termPop');
    if (termPop) termPop.hidden = true;

    const day = byDate[cur];
    const c = COUNTRIES[day.c];
    const isPublished = PUBLISHED.has(cur);
    let L = null;
    if (isPublished) {
      if (!lessonCache[cur]) {
        try {
          const r = await fetch(`lessons/${cur}.json`);
          if (r.ok) lessonCache[cur] = await r.json();
        } catch {}
      }
      L = lessonCache[cur] || null;
    }

    const finCount = Object.keys(done).length;
    const streak = calcStreak();
    const wc = lessonWordCount(L);
    const estMin = L ? Math.max(40, Math.min(70, Math.round(wc / 170) + 30)) : 50;

    $('#kick').textContent = `Day ${day.n} of 365 · ${fmtFull(cur)}`;
    $('#title').innerHTML = `<span class="hero-country">${esc(c.name)}${day.v === 2 ? ' · Second Visit' : ''} · ${esc(day.t)}</span>${esc(L ? L.main.title : day.topic)}`;
    $('#sub').textContent = L ? L.country.lede : `Country of the day: ${c.name}. Main lesson (${day.t}): ${day.topic}.`;
    $('#chips').innerHTML = [
      [`${day.t} day`, ''],
      [L ? 'Full lesson ready' : 'Syllabus preview', L ? 'ready' : 'preview'],
      [L ? `~${estMin} min · ${wc.toLocaleString()} words` : '45–60 min', ''],
      [`${finCount}/365 finished`, ''],
      streak > 0 ? [`${streak}-day streak`, 'streak'] : null
    ].filter(Boolean).map(([t, cls]) => `<span class="chip ${cls}">${esc(t)}</span>`).join('');
    document.title = `Day ${day.n}: ${c.name} — ${L ? L.main.title : day.topic} | The Daily Class`;

    $('#previewBanner').hidden = !!L;

    const planItems = L
      ? [['s1', '1 Country', 18], ['s2', '2 ' + day.t, 18], ['s3', '3 Gallery', 5], ['s4', '4 On this day', 4], ['s5', '5 Watch & listen', 12], ['s6', '6 Activities', 10], ['s7', '7 Notebook', 5], ['s8', '8 Sources', 0]]
      : [['s1', '1 Country', 10], ['s2', '2 ' + day.t, 25], ['s4', '3 On this day', 10], ['s7', '4 Notebook', 5]];
    $('#plan').innerHTML = planItems.map(([id, lbl, m]) =>
      `<a href="#${id}" data-jump="${id}">${esc(lbl)}${m ? ` <span>· ${m}m</span>` : ''}</a>`
    ).join('') + `<a href="#sFinish" data-jump="sFinish" class="plan-done">${done[cur] ? '✓ Finished' : 'Finish'}</a>`;

    let h = '';

    // Section 1: Country of the day (deep magazine format!)
    const flagHTML = `<img class="flag" id="flagImg" src="flags/${day.c.toLowerCase()}.svg" alt="Flag of ${esc(c.name)}">`;
    if (L) {
      const K = L.country;
      const flagMeaningHTML = (K.flagMeaning && K.flagMeaning.length)
        ? `<div class="flag-meaning"><b>What the flag symbolizes</b><ul>${K.flagMeaning.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`
        : '';
      const surprisesHTML = (K.surprises && K.surprises.length)
        ? `<div class="surprises-box"><h3>Did you know?</h3><div class="surprises-grid">${K.surprises.map((s, i) => `<div class="surprise-item"><span class="surprise-num">${i + 1}</span><div>${esc(s)}</div></div>`).join('')}</div></div>`
        : '';
      const countryPhotosHTML = (K.photos && K.photos.length)
        ? `<div class="country-gallery">${K.photos.map(p => renderPhotoPlate(p, false)).join('')}</div>`
        : (K.photo ? renderPhotoPlate(K.photo, true) : '');
      const nicheHTML = (K.niche && K.niche.length)
        ? `<div class="niche-box"><h4>Niche Corner · Oddities &amp; Deep Cuts</h4><ul>${K.niche.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`
        : '';
      const langHTML = K.languageBite
        ? `<div class="lang-box"><h4>Language Bite</h4>
            <div class="phrase-grid">${(K.languageBite.phrases || []).map(p => `<div class="phrase-card"><strong>${esc(p.phrase)}</strong><em>${esc(p.pronounce || '')}</em><span>${esc(p.meaning)}</span></div>`).join('')}</div>
            ${K.languageBite.proverb ? `<div class="proverb-box"><q>${esc(K.languageBite.proverb.text)}</q><p>${esc(K.languageBite.proverb.meaning)}</p></div>` : ''}
          </div>`
        : '';
      const foodHTML = K.food
        ? `<div class="food-box"><h4>Food &amp; Daily Table</h4>
            ${K.food.national ? `<p><strong>National dish:</strong> ${esc(K.food.national)}</p>` : ''}
            ${K.food.daily ? `<p><strong>Everyday eating:</strong> ${esc(K.food.daily)}</p>` : ''}
            ${K.food.cookAtHome ? `<p><strong>Try it at home:</strong> ${esc(K.food.cookAtHome)}</p>` : ''}
          </div>`
        : '';

      h += `<section class="ch" id="s1">
        <div class="num">Section 1 · Country of the day${day.v === 2 ? ' · Second visit' : ''}</div>
        <aside>
          <div class="card-box">
            ${flagHTML}
            ${flagMeaningHTML}
            <table class="facts">
              ${(K.facts || []).map(([k, v, src]) => `<tr><td>${esc(k)}</td><td>${esc(v)}${src ? `<small>${esc(src)}</small>` : ''}</td></tr>`).join('')}
            </table>
          </div>
          ${K.note ? `<div class="note"><b>Atlas note</b>${esc(K.note)}</div>` : `<div class="note"><b>Fig. 1</b>Drag the globe above to explore ${esc(c.name)} and its neighbors, or tap Zoom in.</div>`}
          ${renderGlossary(K.glossary)}
        </aside>
        <h2>${esc(c.official || c.name)}</h2>
        <p class="lede">${esc(K.lede)}</p>
        ${renderCompareCard(day, L)}
        ${speechBar('countryTxt')}
        ${surprisesHTML}
        ${countryPhotosHTML}
        <div class="txt dropcap" id="countryTxt">${renderBlocks(K.sections || K.body, K.glossary)}</div>
        ${nicheHTML}
        ${langHTML}
        ${foodHTML}
      </section>`;
    } else {
      const qf = [
        ['Capital', c.cap], ['Region', c.sub || c.reg],
        ['Languages', (c.lang || []).join(', ')], ['Currency', (c.cur || []).join(', ')],
        ['Area', c.area ? Math.round(c.area).toLocaleString() + ' km²' : ''],
        ['Landlocked', c.ll2 ? 'Yes' : 'No']
      ].filter(r => r[1]);
      h += `<section class="ch" id="s1">
        <div class="num">Section 1 · Country of the day (Preview)</div>
        <aside>
          <div class="card-box">${flagHTML}<table class="facts">${qf.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table></div>
          <div class="note"><b>Quick facts</b>From Natural Earth &amp; world-countries data. The full researched chapter publishes the week before ${fmtShort(cur)}.</div>
        </aside>
        <h2>${esc(c.official || c.name)}</h2>
        <p class="lede">This day is still a syllabus preview. Use these verified references if you'd like to explore early:</p>
        <div class="links">
          <a href="https://www.britannica.com/search?query=${qEnc(c.name)}" target="_blank" rel="noopener">Britannica ↗</a>
          <a href="https://data.worldbank.org/country/${esc(day.c)}" target="_blank" rel="noopener">World Bank Data ↗</a>
          <a href="https://data.un.org/en/search.html?q=${qEnc(c.name)}" target="_blank" rel="noopener">UN Data ↗</a>
          <a href="https://en.wikipedia.org/wiki/Special:Search?search=${qEnc(c.name)}" target="_blank" rel="noopener">Wikipedia ↗</a>
        </div>
      </section>`;
    }

    // Section 2: Main lesson
    if (L) {
      const M = L.main;
      const mythHTML = (M.myths && M.myths.length)
        ? `<div class="myth-box"><h3 style="margin:6px 0 0;font-size:13px;text-transform:uppercase;letter-spacing:.08em;color:var(--blue)">Myth vs. Reality</h3>${M.myths.map(x => `<div class="myth-item"><div class="myth-side m"><b>Common myth</b><p>${esc(x.myth)}</p></div><div class="myth-side r"><b>What evidence shows</b><p>${esc(x.reality)}</p></div></div>`).join('')}</div>`
        : '';
      h += `<section class="ch" id="s2">
        <div class="num">Section 2 · ${esc(day.t)}</div>
        <aside>
          ${M.note ? `<div class="note"><b>Margin note</b>${esc(M.note)}</div>` : ''}
          ${renderGlossary(M.glossary)}
        </aside>
        <h2>${esc(M.title)}</h2>
        <p class="lede">${esc(M.lede)}</p>
        ${speechBar('mainTxt')}
        <div class="txt dropcap" id="mainTxt">${renderBlocks(M.sections || M.body, M.glossary)}</div>
        ${mythHTML}
        ${M.timeline ? renderTimelineFig(M.timeline) : ''}
      </section>`;

      // Section 3: Gallery
      const photos = (L.gallery || []).filter(p => p && p.url);
      if (photos.length) {
        h += `<section class="ch wide" id="s3">
          <div class="num">Section 3 · Visual Archive</div>
          <h2>Places, artworks &amp; objects</h2>
          <p class="lede">Public-domain and open-access plates from Wikimedia Commons and museum collections. Click any plate to inspect it closely.</p>
          <div class="gallery">${photos.map(p => renderPhotoPlate(p, false)).join('')}</div>
        </section>`;
      }

      // Section 4: On this day
      const O = L.onthisday;
      h += `<section class="ch wide" id="s4">
        <div class="num">Section 4 · On this day · ${fmtShort(cur)}</div>
        <div class="otd">
          <div>
            <div class="otd-year">${esc(O.year)}</div>
            <div class="otd-date">${fmtShort(cur)}</div>
          </div>
          <div>
            <h2>${esc(O.title)}</h2>
            ${speechBar('otdTxt')}
            <div class="txt" id="otdTxt"><p>${esc(O.text)}</p></div>
            ${O.photo ? renderPhotoPlate(O.photo, true) : ''}
          </div>
        </div>
      </section>`;

      // Section 5: Watch & Listen
      const media = L.media || [];
      h += `<section class="ch wide" id="s5">
        <div class="num">Section 5 · Watch &amp; listen</div>
        <h2>Lectures, documentaries &amp; sound</h2>
        <p class="lede">Confirmed real recordings that play right inside this page when online. Read each “What to watch for” note first.</p>
        <div class="media-grid">${media.map((m, i) => renderMediaCard(m, i)).join('')}</div>
      </section>`;

      // Section 6: Activities
      const quiz = L.quiz || [];
      const savedBest = store.get('dc-qbest-' + cur, null);
      h += `<section class="ch wide" id="s6">
        <div class="num">Section 6 · Interactive activities</div>
        <h2>Practice &amp; remember</h2>
        <div class="act-tabs" role="tablist" aria-label="Lesson activities">
          <button type="button" class="act-tab active" role="tab" id="tab-flash" data-tab="pan-flash">Flashcards <span class="dot-ok"></span></button>
          <button type="button" class="act-tab" role="tab" id="tab-timeline" data-tab="pan-timeline">Timeline Order <span class="dot-ok"></span></button>
          <button type="button" class="act-tab" role="tab" id="tab-map" data-tab="pan-map">Map Quiz <span class="dot-ok"></span></button>
          <button type="button" class="act-tab" role="tab" id="tab-quiz" data-tab="pan-quiz">10-Question Quiz <span class="dot-ok"></span></button>
          <button type="button" class="act-tab" role="tab" id="tab-tiy" data-tab="pan-tiy">Try It Yourself <span class="dot-ok"></span></button>
        </div>
        <div class="act-panel active" id="pan-flash" role="tabpanel" aria-labelledby="tab-flash"><div id="fcArea"></div></div>
        <div class="act-panel" id="pan-timeline" role="tabpanel" aria-labelledby="tab-timeline"><div id="dndArea"></div></div>
        <div class="act-panel" id="pan-map" role="tabpanel" aria-labelledby="tab-map"><div id="mapqArea"></div></div>
        <div class="act-panel" id="pan-quiz" role="tabpanel" aria-labelledby="tab-quiz">
          <div class="quiz-head">
            <span class="sans" style="color:var(--mute)">${quiz.length} questions · Instant explanations (progress saved)</span>
            <span class="sans" id="quizBestLabel" style="font-weight:700;color:var(--green)">${savedBest !== null ? `Best score: ${savedBest}/${quiz.length}` : ''}</span>
          </div>
          <div id="quizList">
            ${quiz.map((x, i) => `
              <div class="quiz-item" data-qi="${i}">
                <p class="q-text">${i + 1}. ${esc(x.q)}</p>
                <div class="opts">${x.options.map((o, j) => `<button type="button" data-q="${i}" data-o="${j}">${esc(o)}</button>`).join('')}</div>
                <p class="why" hidden></p>
              </div>`).join('')}
          </div>
          <div class="score-banner" id="quizScore" hidden></div>
        </div>
        <div class="act-panel" id="pan-tiy" role="tabpanel" aria-labelledby="tab-tiy">
          ${L.tryIt ? `
            <div class="tiy-card">
              <div class="tiy-meta">${esc(L.tryIt.time || '10–15 min')} · ${esc(L.tryIt.materials || 'Paper & pen')}</div>
              <h4>${esc(L.tryIt.title)}</h4>
              <p>${esc(L.tryIt.prompt)}</p>
              ${Array.isArray(L.tryIt.steps) ? `<ol class="tiy-steps">${L.tryIt.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}
              <label class="tiy-check">
                <input type="checkbox" id="tiyCheck" ${store.get('dc-tiy-' + cur, false) ? 'checked' : ''}>
                I completed this exercise today
              </label>
            </div>` : ''}
        </div>
      </section>`;
    } else {
      const md = fmtShort(cur);
      const [mo, dd] = md.split(' ');
      h += `<section class="ch wide" id="s2">
        <div class="num">Section 2 · ${esc(day.t)} (Preview)</div>
        <h2>${esc(day.topic)}</h2>
        <div class="soon">The full chapter, deep country guide, niche lore, verified photos, videos, flashcards, timeline challenge, map quiz, and 10-question quiz will publish automatically during the weekly update before ${md}.</div>
        <div class="links">
          ${(trackLinks[day.t] ? trackLinks[day.t](day.topic) : []).map(([lbl, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(lbl)} ↗</a>`).join('')}
          <a href="https://www.britannica.com/search?query=${qEnc(day.topic)}" target="_blank" rel="noopener">Britannica ↗</a>
        </div>
      </section>
      <section class="ch wide" id="s4">
        <div class="num">Section 3 · On this day (Preview)</div>
        <h2>What happened on ${esc(md)}?</h2>
        <div class="links">
          <a href="https://www.britannica.com/on-this-day/${qEnc(mo)}-${qEnc(dd)}" target="_blank" rel="noopener">Britannica: On This Day ↗</a>
          <a href="https://en.wikipedia.org/wiki/${qEnc(mo)}_${qEnc(dd)}" target="_blank" rel="noopener">Wikipedia: ${esc(md)} ↗</a>
        </div>
      </section>`;
    }

    // Section 7: Notebook
    const savedNb = store.get('dc-nb-' + cur, '');
    h += `<section class="ch wide" id="s7">
      <div class="num">${L ? 'Section 7' : 'Section 4'} · Personal Notebook</div>
      <h2>Reflect</h2>
      <p class="lede">${esc(L ? L.reflect : 'Write three things you want to remember about today’s country or topic, and one question you’d like to explore.')}</p>
      <textarea id="nb" aria-label="Your notebook reflection for ${cur}" placeholder="Write freely — saved automatically in your browser and never sent anywhere.">${esc(savedNb)}</textarea>
      <div class="nb-meta">
        <span id="nbWords">${countWords(savedNb)} words · Saved locally</span>
        <button type="button" id="nbExportInline">Export all notes (.md)</button>
      </div>
    </section>`;

    // Section 8: Sources
    if (L) {
      const renderSrcUl = arr => (arr || []).length
        ? `<ul>${arr.map(([t, u]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a></li>`).join('')}</ul>`
        : '<p class="sans" style="color:var(--mute);font-size:13px">See above.</p>';
      h += `<section class="ch wide" id="s8">
        <div class="num">Section 8 · Sources &amp; Verification</div>
        <h2>Where these facts come from</h2>
        <p class="lede">Every fact in this lesson is complete above. These references are listed purely so you can verify dates, figures, and quotes — not as required reading.</p>
        <div class="src-grid">
          <div class="src-group"><h4>${esc(c.name)}</h4>${renderSrcUl(L.country?.sources)}</div>
          <div class="src-group"><h4>${esc(day.t)} Lesson</h4>${renderSrcUl(L.main?.sources)}</div>
          <div class="src-group"><h4>On This Day (${esc(L.onthisday?.year || '')})</h4>${renderSrcUl(L.onthisday?.sources)}</div>
          ${L.media?.length ? `<div class="src-group"><h4>Media &amp; Recordings</h4><ul>${L.media.map(m => `<li><a href="${esc(m.url || (m.youtubeId ? 'https://www.youtube.com/watch?v=' + m.youtubeId : '#'))}" target="_blank" rel="noopener">${esc(m.title)} (${esc(m.creator || m.kind)})</a></li>`).join('')}</ul></div>` : ''}
        </div>
      </section>`;
    }

    // Curated Rabbit Holes (Cross-day links)
    if (L && Array.isArray(L.crossLinks) && L.crossLinks.length) {
      h += `<div class="cross-box">
        <h3>If you found this fascinating…</h3>
        <div class="cross-grid">
          ${L.crossLinks.map(xl => {
            const targetDay = byDate[xl.date];
            const tag = targetDay ? `Day ${targetDay.n} · ${COUNTRIES[targetDay.c]?.name || ''}` : xl.date;
            return `<button type="button" class="cross-card" data-jumpday="${esc(xl.date)}">
              <small>${esc(tag)}</small>
              <strong>${esc(xl.title)}</strong>
              <span>${esc(xl.why)}</span>
            </button>`;
          }).join('')}
        </div>
      </div>`;
    }

    // Finish Band
    h += `<section class="finish-band" id="sFinish" aria-label="Lesson completion">
      <div>
        <h2>${done[cur] ? 'Chapter complete!' : 'Finished today’s class?'}</h2>
        <p>${done[cur] ? `Great work — you’ve finished ${finCount} of 365 days this year.` : `Mark Day ${day.n} (${esc(c.name)}) as complete to stamp your World Passport.`}</p>
        ${L ? `<div class="fin-checks" id="finChecks"></div>` : ''}
      </div>
      <div class="tools" style="margin:0">
        <button type="button" class="done-btn${done[cur] ? ' on' : ''}" id="markDoneBtn">${done[cur] ? '✓ Finished' : 'Mark as finished'}</button>
        <button type="button" id="nextDayBtn" ${day.n === 365 ? 'disabled' : ''}>Next day ›</button>
      </div>
    </section>`;

    $('#main').innerHTML = h;
    $('#prevBtn').disabled = day.n === 1;
    $('#nextBtn').disabled = day.n === 365;

    const nb = $('#nb');
    if (nb) {
      nb.addEventListener('input', () => {
        store.set('dc-nb-' + cur, nb.value);
        const nw = $('#nbWords');
        if (nw) nw.textContent = `${countWords(nb.value)} words · Saved locally`;
        updateFinishChecklist();
      });
    }
    if (L) {
      mountFlashcards(L.flashcards);
      mountTimelineActivity(L.timelineQuiz);
      mountMapQuiz(L.mapQuiz, day.c);
      restoreQuizAnswers(L);
      const tc = $('#tiyCheck');
      if (tc) {
        if (tc.checked) markTabDone('tab-tiy');
        tc.addEventListener('change', () => {
          store.set('dc-tiy-' + cur, tc.checked);
          if (tc.checked) markTabDone('tab-tiy');
          else $('#tab-tiy')?.classList.remove('done');
          updateFinishChecklist();
        });
      }
      updateFinishChecklist();
    }

    centerGlobeOn(day.c);
    syncBarHeight();
    setupSectionObserver();
    updateScrollBar();
  }

  /* ---------- Navigation ---------- */
  function go(d) {
    if (!byDate[d]) return;
    cur = d;
    if (location.hash !== '#day-' + d) location.hash = 'day-' + d;
    render();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
  function shift(delta) {
    const i = byDate[cur].n - 1 + delta;
    if (i >= 0 && i < DAYS.length) go(DAYS[i].d);
  }
  function fromHash() {
    const m = location.hash.match(/^#day-(\d{4}-\d{2}-\d{2})$/);
    return m && byDate[m[1]] ? m[1] : null;
  }

  /* ---------- Searchable Calendar & World Passport ---------- */
  function buildCalendar() {
    const fin = Object.keys(done).length;
    const pub = PUBLISHED.size;
    const prev = DAYS.length - pub;
    const q = calQuery.trim().toLowerCase();
    const stampedSet = new Set(Object.keys(done).filter(d => byDate[d]).map(d => byDate[d].c));
    $('#calStats').innerHTML = `
      <span>✓ ${fin} finished</span>
      <span>🌍 ${stampedSet.size}/195 countries stamped</span>
      <span>● ${pub} full lessons ready</span>
      <span>○ ${prev} previews</span>`;

    const months = [...new Set(DAYS.map(d => d.d.slice(0, 7)))];
    let html = '';
    for (const m of months) {
      const first = new Date(m + '-01T12:00:00');
      const name = first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      const lead = (first.getDay() + 6) % 7;
      const numDays = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
      let cells = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => `<i>${x}</i>`).join('') + '<span></span>'.repeat(lead);
      for (let k = 1; k <= numDays; k++) {
        const d = `${m}-${String(k).padStart(2, '0')}`;
        const D = byDate[d];
        if (!D) { cells += '<span></span>'; continue; }
        const cName = COUNTRIES[D.c]?.name || '';
        const subjMatch = calSubj === 'all' || D.t === calSubj;
        const textMatch = !q || cName.toLowerCase().includes(q) || D.topic.toLowerCase().includes(q) || D.t.toLowerCase().includes(q) || String(D.n) === q;
        const filtering = calSubj !== 'all' || !!q;
        const isHit = filtering && subjMatch && textMatch;
        const isDim = filtering && !isHit;
        const cls = [
          PUBLISHED.has(d) ? 'has' : '',
          done[d] ? 'd' : '',
          d === cur ? 'cur' : '',
          isHit ? 'match' : '',
          isDim ? 'dim' : ''
        ].filter(Boolean).join(' ');
        const statusLabel = done[d] ? 'Finished' : PUBLISHED.has(d) ? 'Full lesson ready' : 'Preview';
        cells += `<button type="button" data-go="${d}" class="${cls}" title="Day ${D.n} · ${esc(cName)} · ${esc(D.t)}: ${esc(D.topic)} (${statusLabel})">${k}</button>`;
      }
      html += `<div class="mo"><h3>${name}</h3><div class="grid7">${cells}</div></div>`;
    }
    $('#calMonths').innerHTML = html;
  }

  function buildPassport() {
    const finDays = DAYS.filter(d => done[d.d]);
    const stampedCC = new Set(finDays.map(d => d.c));
    const pubCC = new Set(DAYS.filter(d => PUBLISHED.has(d.d)).map(d => d.c));
    $('#passSub').textContent = `${stampedCC.size} of 195 countries stamped (spruce green) · ${pubCC.size} ready to explore (burnt orange).`;

    const wrap = $('#passMap');
    if (wrap && worldFeats && window.d3) {
      const W = wrap.clientWidth || 760;
      const H = Math.round(W / 2.15);
      const proj = d3.geoNaturalEarth1().fitExtent([[6, 6], [W - 6, H - 6]], { type: 'Sphere' });
      const path = d3.geoPath(proj);
      const idToCode = {};
      Object.entries(COUNTRIES).forEach(([cc, info]) => { idToCode[String(info.id)] = cc; });
      wrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-label="World passport progress map">
        <path d="${path({ type: 'Sphere' })}" style="fill:var(--sea);opacity:.12"/>
        ${worldFeats.map(f => {
          const cc = idToCode[String(f.id)];
          const fill = stampedCC.has(cc) ? '#235743' : pubCC.has(cc) ? '#c2410c' : 'var(--land)';
          const op = stampedCC.has(cc) || pubCC.has(cc) ? 1 : 0.65;
          return `<path d="${path(f)}" style="fill:${fill};opacity:${op};stroke:var(--bg);stroke-width:.4"><title>${esc(COUNTRIES[cc]?.name || '')}</title></path>`;
        }).join('')}
      </svg>`;
    }

    const first195 = DAYS.slice(0, 195);
    const stamps = first195.filter(d => done[d.d] || PUBLISHED.has(d.d));
    $('#stampsGrid').innerHTML = stamps.map(d => `
      <button type="button" class="stamp-card${done[d.d] ? ' stamped' : ''}" data-go="${d.d}">
        <b>${esc(d.c)}</b>
        <span>${esc(COUNTRIES[d.c]?.name || d.c)}</span>
        <small>${done[d.d] ? `STAMPED · D${d.n}` : `Day ${d.n} · Ready`}</small>
      </button>`).join('');
  }

  function startFlagReview() {
    const pool = DAYS.filter(d => PUBLISHED.has(d.d) || done[d.d]);
    if (pool.length < 4) return;
    const area = $('#reviewArea');
    area.hidden = false;
    const target = pool[Math.floor(Math.random() * pool.length)];
    const decoys = shuffleArr(Object.keys(COUNTRIES).filter(cc => cc !== target.c)).slice(0, 3);
    const opts = shuffleArr([target.c, ...decoys]);
    area.innerHTML = `<div class="review-box">
      <div class="sans" style="font-size:11.5px;font-weight:800;color:var(--red);text-transform:uppercase;letter-spacing:.06em;margin-bottom:8px">Quick Flag Review · From Your Published Days</div>
      <img class="review-flag" src="flags/${target.c.toLowerCase()}.svg" alt="Mystery country flag">
      <div class="opts" style="max-width:440px;margin:0 auto">
        ${opts.map(cc => `<button type="button" data-rev-pick="${cc}" data-rev-ans="${target.c}" data-rev-day="${target.d}">${esc(COUNTRIES[cc]?.name || cc)}</button>`).join('')}
      </div>
      <p class="why" id="revMsg" hidden></p>
    </div>`;
  }

  /* ---------- Quick 5-Minute Curiosity Modal (Anti-Doomscroll) ---------- */
  async function showRandomCuriosity() {
    const body = $('#curioBody');
    body.innerHTML = '<p class="sans" style="color:var(--mute)">Picking a surprising verified fact…</p>';
    if (!$('#curioDlg').open) $('#curioDlg').showModal();
    const pubList = [...PUBLISHED];
    if (!pubList.length) {
      body.innerHTML = '<p>No full lessons published yet.</p>';
      return;
    }
    const pickDate = pubList[Math.floor(Math.random() * pubList.length)];
    if (!lessonCache[pickDate]) {
      try {
        const r = await fetch(`lessons/${pickDate}.json`);
        if (r.ok) lessonCache[pickDate] = await r.json();
      } catch {}
    }
    const L = lessonCache[pickDate];
    const D = byDate[pickDate];
    if (!L || !D) return;
    const pool = [];
    (L.country?.surprises || []).forEach(t => pool.push(['Did You Know?', t]));
    (L.country?.niche || []).forEach(t => pool.push(['Niche Curiosity', t]));
    (L.country?.flagMeaning || []).forEach(t => pool.push(['Flag Secret', t]));
    if (L.country?.languageBite?.proverb) {
      pool.push(['Local Proverb', `“${L.country.languageBite.proverb.text}” — ${L.country.languageBite.proverb.meaning}`]);
    }
    if (!pool.length && L.country?.note) pool.push(['Atlas Note', L.country.note]);
    if (!pool.length && L.onthisday) pool.push([`On This Day (${L.onthisday.year})`, L.onthisday.text]);

    const [kicker, text] = pool[Math.floor(Math.random() * pool.length)];
    body.innerHTML = `
      <div class="curio-kicker">${esc(kicker)} · Day ${D.n}</div>
      <div class="curio-country">${esc(COUNTRIES[D.c]?.name || D.c)}</div>
      <p class="curio-fact">${esc(text)}</p>
      <div class="curio-actions">
        <button type="button" id="curioNext" class="primary">Another fact ↻</button>
        <button type="button" data-curio-open="${esc(pickDate)}">Open full chapter ›</button>
      </div>`;
  }

  /* ---------- Export Notebook ---------- */
  function exportNotebook() {
    const lines = ['# The Daily Class — Personal Notebook', ''];
    let count = 0;
    for (const d of DAYS) {
      const note = store.get('dc-nb-' + d.d, '').trim();
      if (!note) continue;
      count++;
      lines.push(`## Day ${d.n} · ${d.d} — ${COUNTRIES[d.c].name} · ${d.t}: ${d.topic}`, '', note, '', '---', '');
    }
    if (!count) { alert('You haven’t written any notebook entries yet!'); return; }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `the-daily-class-notebook-${todayISO()}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /* ---------- Daily In-Browser Notification ---------- */
  function updateNotifUI() {
    const btn = $('#notifToggle'), st = $('#notifStatus');
    if (!btn || !st) return;
    if (!('Notification' in window)) {
      btn.disabled = true;
      st.textContent = 'Notifications not supported in this browser — use the .ics calendar download above.';
      return;
    }
    btn.textContent = remEnabled ? 'Disable' : 'Enable';
    st.textContent = remEnabled
      ? `Enabled for ${remTime} daily (when browser is running). For guaranteed phone alerts, download the .ics file above.`
      : 'Optional alert while the browser is running. For guaranteed phone alerts, download the .ics file above.';
  }
  setInterval(() => {
    if (!remEnabled || !('Notification' in window) || Notification.permission !== 'granted') return;
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const tISO = localISO(now);
    const lastFired = store.get('dc-rem-fired', '');
    if (hhmm === remTime && lastFired !== tISO && byDate[tISO] && !done[tISO]) {
      store.set('dc-rem-fired', tISO);
      const D = byDate[tISO];
      new Notification(`The Daily Class · Day ${D.n}`, {
        body: `${COUNTRIES[D.c].name} · ${D.t}: ${D.topic}`,
        icon: 'icons/icon-192.png'
      });
    }
  }, 30000);

  /* ---------- Reading Progress ---------- */
  function updateScrollBar() {
    const bar = $('#readProgress');
    if (!bar) return;
    const h = document.documentElement.scrollHeight - window.innerHeight;
    bar.style.width = h > 0 ? `${Math.min(100, Math.max(0, (window.scrollY / h) * 100))}%` : '0%';
  }

  /* ---------- Event Delegation ---------- */
  document.addEventListener('click', e => {
    const rp = $('#readerPop');
    if (rp && !rp.hidden && !e.target.closest('#readerPop') && !e.target.closest('#readerBtn')) rp.hidden = true;
    const tp = $('#timerPop');
    if (tp && !tp.hidden && !e.target.closest('#timerPop') && !e.target.closest('#timerBtn')) tp.hidden = true;

    const tr = e.target.closest('[data-term]');
    if (tr) {
      const info = activeGlossaryMap[tr.dataset.term];
      if (info) {
        $('#termPopTitle').textContent = info.term;
        $('#termPopBody').textContent = info.def;
        $('#termPop').hidden = false;
      }
      return;
    }

    const j = e.target.closest('[data-jump]');
    if (j) {
      e.preventDefault();
      const target = document.getElementById(j.dataset.jump);
      if (target) target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      return;
    }

    const lb = e.target.closest('[data-lb-src]');
    if (lb) {
      $('#lbImg').src = lb.dataset.lbSrc;
      $('#lbTitle').textContent = lb.dataset.lbTitle || 'Plate view';
      $('#lbCap').textContent = lb.dataset.lbCap || '';
      $('#lbDlg').showModal();
      return;
    }

    const ytBtn = e.target.closest('.video-facade');
    if (ytBtn) {
      const box = ytBtn.closest('.video-box');
      const vid = box.dataset.ytId;
      const title = box.dataset.ytTitle || 'Video';
      box.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${esc(vid)}?autoplay=1&rel=0" title="${esc(title)}" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>`;
      return;
    }

    if (e.target.closest('#fcCard') || e.target.id === 'fcFlip') {
      fcState.flipped = !fcState.flipped;
      $('#fcCard')?.classList.toggle('flipped', fcState.flipped);
      return;
    }

    const btn = e.target.closest('button');
    if (!btn) return;

    // Cross-day rabbit hole jump
    if (btn.dataset.jumpday) { go(btn.dataset.jumpday); return; }

    // Curiosity modal buttons
    if (btn.id === 'curioNext') { showRandomCuriosity(); return; }
    if (btn.dataset.curioOpen) { $('#curioDlg').close(); go(btn.dataset.curioOpen); return; }

    // Timer preset / controls
    if (btn.dataset.timerSet) {
      clearInterval(timerHandle); timerHandle = null;
      timerInit = timerSec = Number(btn.dataset.timerSet) * 60;
      $$('[data-timer-set]').forEach(b => b.classList.toggle('active', b === btn));
      paintTimer();
      return;
    }
    if (btn.id === 'tpStartBtn') {
      if (timerHandle) { clearInterval(timerHandle); timerHandle = null; }
      else {
        if (timerSec <= 0) timerSec = timerInit;
        timerHandle = setInterval(() => {
          timerSec--;
          if (timerSec <= 0) { timerSec = 0; clearInterval(timerHandle); timerHandle = null; chime(); }
          paintTimer();
        }, 1000);
      }
      paintTimer();
      return;
    }
    if (btn.id === 'tpResetBtn') {
      clearInterval(timerHandle); timerHandle = null;
      timerSec = timerInit; paintTimer(); return;
    }

    // Calendar / Passport mode tabs
    if (btn.dataset.calmode) {
      const isPass = btn.dataset.calmode === 'passport';
      $('#calTabDays').classList.toggle('active', !isPass);
      $('#calTabPass').classList.toggle('active', isPass);
      $('#calDaysPane').hidden = isPass;
      $('#calPassPane').hidden = !isPass;
      if (isPass) buildPassport();
      return;
    }
    if (btn.id === 'reviewStartBtn') { startFlagReview(); return; }
    if (btn.dataset.revPick) {
      const pick = btn.dataset.revPick, ans = btn.dataset.revAns;
      const box = btn.closest('.review-box');
      if (box.dataset.done) return;
      box.dataset.done = '1';
      box.querySelectorAll('[data-rev-pick]').forEach(b => {
        if (b.dataset.revPick === ans) b.classList.add('ok');
        else if (b.dataset.revPick === pick) b.classList.add('no');
      });
      const msg = $('#revMsg');
      msg.hidden = false;
      msg.innerHTML = `${pick === ans ? '<strong>Correct!</strong> ' : '<strong>Not quite — </strong>'}That flag belongs to ${esc(COUNTRIES[ans]?.name || ans)}. <button type="button" id="reviewStartBtn" style="margin-left:8px;min-height:30px">Next flag ›</button>`;
      return;
    }

    // Quick reader theme / size
    if (btn.dataset.setTheme) { themePref = btn.dataset.setTheme; store.set('dc-theme', themePref); applyPrefs(); return; }
    if (btn.dataset.setSize) { sizePref = btn.dataset.setSize; store.set('dc-size', sizePref); applyPrefs(); return; }

    // Calendar subject filter
    if (btn.dataset.subj) {
      calSubj = btn.dataset.subj;
      $$('#calFilters button').forEach(b => b.classList.toggle('active', b === btn));
      buildCalendar();
      return;
    }

    if (btn.dataset.say) { speakEl(btn.dataset.say, btn); return; }
    if (btn.hasAttribute('data-stop') || btn.id === 'ttsStopBtn') { stopSpeech(); return; }
    if (btn.id === 'ttsPauseBtn' && canSpeak) { toggleSpeechPause(); return; }
    if (btn.dataset.go) { $('#calDlg').close(); go(btn.dataset.go); return; }

    if (btn.dataset.tab) {
      $$('.act-tab').forEach(t => t.classList.remove('active'));
      $$('.act-panel').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      const panel = document.getElementById(btn.dataset.tab);
      if (panel) panel.classList.add('active');
      if (btn.dataset.tab === 'pan-map') paintMapQuiz();
      return;
    }

    if (btn.id === 'fcPrev') { fcState.idx = (fcState.idx - 1 + fcState.list.length) % fcState.list.length; fcState.flipped = false; paintFlashcard(); return; }
    if (btn.id === 'fcNext') { fcState.idx = (fcState.idx + 1) % fcState.list.length; fcState.flipped = false; paintFlashcard(); return; }
    if (btn.id === 'fcShuffle') { fcState.list = shuffleArr(fcState.list); fcState.idx = 0; fcState.flipped = false; paintFlashcard(); return; }
    if (btn.id === 'fcGotIt') {
      const id = fcState.list[fcState.idx]._id;
      if (fcState.mastered.has(id)) fcState.mastered.delete(id);
      else fcState.mastered.add(id);
      store.set('dc-fc-' + cur, [...fcState.mastered]);
      if (fcState.mastered.size === fcState.list.length) markTabDone('tab-flash');
      updateFinishChecklist();
      paintFlashcard();
      return;
    }

    if (btn.dataset.move) {
      const idx = Number(btn.dataset.idx);
      const to = btn.dataset.move === 'up' ? idx - 1 : idx + 1;
      if (to >= 0 && to < dndState.items.length) {
        [dndState.items[idx], dndState.items[to]] = [dndState.items[to], dndState.items[idx]];
        dndState.checked = false;
        paintDnd();
      }
      return;
    }
    if (btn.id === 'dndCheck') { dndState.checked = true; paintDnd(); return; }
    if (btn.id === 'dndReveal') { dndState.items.sort((a, b) => a.order - b.order); dndState.checked = true; paintDnd(); return; }
    if (btn.id === 'dndReset') { store.set('dc-tl-done-' + cur, false); dndState.items = shuffleArr(dndState.items); dndState.checked = false; paintDnd(); updateFinishChecklist(); return; }

    if (btn.id === 'mapqHint') {
      const q = mapqState.qs[mapqState.idx];
      const info = COUNTRIES[q.code];
      const fb = $('#mapqFeedback');
      if (fb && info) fb.textContent = `Hint: Look in ${info.sub || info.reg} (${info.ll[0] >= 0 ? 'Northern' : 'Southern'} hemisphere, ${info.ll[1] >= 0 ? 'Eastern' : 'Western'} hemisphere).`;
      return;
    }
    if (btn.id === 'mapqNext') { mapqState.idx++; mapqState.answered = false; paintMapQuiz(); return; }
    if (btn.id === 'mapqRestart') { mapqState.idx = 0; mapqState.score = 0; mapqState.answered = false; paintMapQuiz(); return; }

    if (btn.dataset.q != null) {
      const L = lessonCache[cur];
      if (!L) return;
      const qi = Number(btn.dataset.q);
      const oi = Number(btn.dataset.o);
      const qObj = L.quiz[qi];
      const box = btn.closest('.quiz-item');
      if (box.dataset.answered) return;
      const isOk = oi === qObj.answer;
      box.dataset.answered = isOk ? '1' : '0';
      const savedAns = store.get('dc-quizans-' + cur, {});
      savedAns[qi] = oi;
      store.set('dc-quizans-' + cur, savedAns);

      box.querySelectorAll('.opts button').forEach((b, j) => {
        if (j === qObj.answer) b.classList.add('ok');
        else if (j === oi) b.classList.add('no');
      });
      const why = box.querySelector('.why');
      why.hidden = false;
      why.innerHTML = `<strong>${isOk ? 'Correct.' : 'Not quite.'}</strong> ${esc(qObj.explanation)}`;
      const all = $$('.quiz-item');
      const doneAll = all.filter(x => x.dataset.answered);
      if (doneAll.length === all.length) {
        const sc = doneAll.filter(x => x.dataset.answered === '1').length;
        const prevBest = store.get('dc-qbest-' + cur, 0);
        if (sc > prevBest) {
          store.set('dc-qbest-' + cur, sc);
          const bl = $('#quizBestLabel');
          if (bl) bl.textContent = `Best score: ${sc}/${all.length}`;
        }
        markTabDone('tab-quiz');
        updateFinishChecklist();
        const sb = $('#quizScore');
        sb.hidden = false;
        sb.innerHTML = `<span>You scored ${sc} out of ${all.length}.</span><button type="button" id="quizRetry">Retry quiz</button>`;
      }
      return;
    }
    if (btn.id === 'quizRetry') {
      store.set('dc-quizans-' + cur, {});
      $$('.quiz-item').forEach(b => {
        delete b.dataset.answered;
        b.querySelectorAll('.opts button').forEach(ob => ob.classList.remove('ok', 'no'));
        const w = b.querySelector('.why'); w.hidden = true; w.textContent = '';
      });
      const sb = $('#quizScore'); if (sb) sb.hidden = true;
      return;
    }

    if (btn.id === 'nbExportInline' || btn.id === 'exportNbBtn') { exportNotebook(); return; }
    if (btn.id === 'markDoneBtn') {
      if (done[cur]) delete done[cur]; else done[cur] = 1;
      store.set('dc-done', done);
      render().then(() => document.getElementById('sFinish')?.scrollIntoView());
      return;
    }
    if (btn.id === 'nextDayBtn') { shift(1); return; }
  });

  document.addEventListener('change', e => {
    if (e.target.matches('[data-rate]') || e.target.id === 'ttsSpeedSel') {
      rate = Number(e.target.value);
      store.set('dc-rate', rate);
      $$('[data-rate]').forEach(s => { s.value = String(rate); });
      const tss = $('#ttsSpeedSel'); if (tss) tss.value = String(rate);
      if (canSpeak && activeSpeechBtn && !speechPaused) {
        const token = ++speechToken;
        clearTimeout(speechTimer);
        try { speechSynthesis.cancel(); } catch {}
        speechTimer = setTimeout(() => speakChunk(token), 60);
      }
    }
    if (e.target.id === 'themeSel') { themePref = e.target.value; store.set('dc-theme', themePref); applyPrefs(); }
    if (e.target.id === 'sizeSel') { sizePref = e.target.value; store.set('dc-size', sizePref); applyPrefs(); }
    if (e.target.id === 'remTime') { remTime = e.target.value; store.set('dc-rem-time', remTime); updateNotifUI(); }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if ($('#termPop')) $('#termPop').hidden = true;
      if ($('#readerPop')) $('#readerPop').hidden = true;
      if ($('#timerPop')) $('#timerPop').hidden = true;
    }
    if (e.target.closest('textarea,input,select') || $('#calDlg').open || $('#setDlg').open || $('#lbDlg').open || $('#curioDlg').open) return;
    if (e.key === 'ArrowLeft') shift(-1);
    if (e.key === 'ArrowRight') shift(1);
    if (e.key === ' ' && e.target.id === 'fcCard') {
      e.preventDefault();
      fcState.flipped = !fcState.flipped;
      $('#fcCard')?.classList.toggle('flipped', fcState.flipped);
    }
    if (e.key === 'Enter' && e.target.hasAttribute('data-lb-src')) e.target.click();
  });

  // Top bar buttons
  $('#prevBtn').onclick = () => shift(-1);
  $('#nextBtn').onclick = () => shift(1);
  $('#todayBtn').onclick = () => go(todayISO());
  $('#brandLink').onclick = e => { e.preventDefault(); go(todayISO()); };
  $('#curioBtn').onclick = () => showRandomCuriosity();
  $('#curioClose').onclick = () => $('#curioDlg').close();
  $('#timerBtn').onclick = () => { const tp = $('#timerPop'); if (tp) tp.hidden = !tp.hidden; };
  $('#readerBtn').onclick = () => { const rp = $('#readerPop'); if (rp) rp.hidden = !rp.hidden; };
  $('#printBtn').onclick = () => { $('#readerPop').hidden = true; window.print(); };
  $('#termPopClose').onclick = () => { $('#termPop').hidden = true; };

  $('#globeZoomBtn').onclick = () => {
    if (!cur || !byDate[cur]) return;
    globeZoomed = !globeZoomed;
    const zb = $('#globeZoomBtn');
    zb.setAttribute('aria-pressed', globeZoomed ? 'true' : 'false');
    zb.textContent = globeZoomed ? 'Zoom out' : 'Zoom in';
    drawGlobe(byDate[cur].c);
  };
  $('#globeResetBtn').onclick = () => { if (cur && byDate[cur]) centerGlobeOn(byDate[cur].c); };

  $('#calBtn').onclick = () => { buildCalendar(); $('#calDlg').showModal(); };
  $('#calClose').onclick = () => $('#calDlg').close();
  $('#calSearch').addEventListener('input', e => { calQuery = e.target.value; buildCalendar(); });
  $('#calNextUnfin').onclick = () => {
    const next = DAYS.find(d => PUBLISHED.has(d.d) && !done[d.d]) || DAYS.find(d => !done[d.d]);
    if (next) { $('#calDlg').close(); go(next.d); }
  };

  $('#settingsBtn').onclick = () => { applyPrefs(); $('#setDlg').showModal(); };
  $('#setClose').onclick = () => $('#setDlg').close();
  $('#lbClose').onclick = () => $('#lbDlg').close();

  $('#notifToggle').onclick = async () => {
    if (!('Notification' in window)) return;
    if (remEnabled) { remEnabled = false; store.set('dc-rem-on', false); updateNotifUI(); return; }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') { remEnabled = true; store.set('dc-rem-on', true); }
    updateNotifUI();
  };

  $('#cacheAllBtn').onclick = () => {
    const st = $('#offlineStatus');
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      st.textContent = 'Downloading all published lessons, flags, and map data for offline use…';
      navigator.serviceWorker.controller.postMessage({ type: 'CACHE_ALL_PUBLISHED' });
    } else {
      st.textContent = 'Reload once online to activate offline caching.';
    }
  };

  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredInstall = e;
    const ib = $('#installBtn');
    if (ib) {
      ib.hidden = false;
      ib.onclick = async () => {
        if (!deferredInstall) return;
        deferredInstall.prompt();
        await deferredInstall.userChoice;
        deferredInstall = null;
        ib.hidden = true;
      };
    }
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
    navigator.serviceWorker.addEventListener('message', ev => {
      const st = $('#offlineStatus');
      if (!st || !ev.data) return;
      if (ev.data.type === 'CACHE_DONE') st.textContent = `Saved! All ${ev.data.count} published lessons plus maps and flags are ready offline.`;
      if (ev.data.type === 'CACHE_ERROR') st.textContent = 'Offline save failed — check your connection and try again.';
    });
  }

  window.addEventListener('hashchange', () => {
    const d = fromHash();
    if (d && d !== cur) { cur = d; render(); }
  });
  let rz;
  window.addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(() => { syncBarHeight(); if (cur && byDate[cur]) drawGlobe(byDate[cur].c); }, 150);
  });
  window.addEventListener('scroll', updateScrollBar, { passive: true });
  window.addEventListener('pagehide', () => stopSpeech());

  /* ---------- Bootstrap ---------- */
  async function init() {
    applyPrefs();
    bindGlobeDrag();
    syncBarHeight();
    paintTimer();
    try {
      const [sched, ctry, man, world] = await Promise.all([
        fetch('data/schedule.json').then(r => r.json()),
        fetch('data/countries.json').then(r => r.json()),
        fetch('data/manifest-lessons.json').then(r => r.json()).catch(() => ({ published: [] })),
        fetch('data/world.json').then(r => r.json()).catch(() => null)
      ]);
      DAYS = sched;
      byDate = Object.fromEntries(DAYS.map(d => [d.d, d]));
      COUNTRIES = ctry;
      PUBLISHED = new Set(Array.isArray(man.published) ? man.published : []);
      if (world && window.topojson) worldFeats = topojson.feature(world, world.objects.countries).features;
      cur = fromHash() || todayISO();
      await render();
    } catch (err) {
      $('#main').innerHTML = `<section class="ch wide"><h2>Could not load lesson data</h2><p>Make sure you are serving this site over HTTP (e.g. Cloudflare Pages or a local server) so JSON files can load.</p><pre>${esc(err)}</pre></section>`;
    }
  }
  init();
})();
