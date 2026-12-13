// ui.js — Οθόνες, τραπέζι, panels, ήχοι. Ζωγραφίζει ό,τι λέει το view του host· δεν αλλάζει ποτέ μόνο του την κατάσταση.
(function (G) {
  'use strict';
  const T = G.Tichu;
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem('tichu.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('tichu.' + k, JSON.stringify(v)); } catch (e) {} },
  };

  // ================= Theme (sprites από data/theme.json) =================
  const Theme = {
    d: null,
    async load() {
      const r = await fetch('data/theme.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error('data/theme.json → ' + r.status);
      this.d = await r.json();
      const t = this.d.table || {}, root = document.documentElement.style;
      if (t.felt) root.setProperty('--felt', t.felt);
      if (t.feltDark) root.setProperty('--felt-d', t.feltDark);
      if (t.image) $('#table').style.background = `center/cover url("${t.image}")`;
      const imgs = [this.d.cardBack, ...Object.values(this.d.specials).map(s => s.img), ...Object.values(this.d.suits).map(s => s.icon), ...this.d.characters.map(c => c.img)];
      imgs.forEach(src => { const i = new Image(); i.src = src; });
      Sfx.loadFiles(this.d.sounds);
    },
    char(id) { return this.d.characters.find(c => c.id === id) || this.d.characters[0]; },
    cardHTML(id) {
      const c = T.BY_ID[id], d = this.d;
      const p = T.points(c);
      const pts = p ? `<span class="pts${p < 0 ? ' neg' : ''}">${p > 0 && c.sp ? '+' : ''}${p}</span>` : '';
      if (c.sp) {
        const s = d.specials[c.sp];
        return `<div class="face sp ${c.sp}"><img class="art" src="${s.img}" alt="" draggable="false"><span class="crn">${s.mark}</span>${pts}<span class="nm">${s.name}</span></div>`;
      }
      const su = d.suits[c.suit], lab = T.rankLabel(c.rank);
      const own = d.faces && d.faces[id];
      if (own) return `<div class="face" style="--sc:${su.color}"><img class="art" src="${own}" alt="" draggable="false"><span class="crn">${lab}</span>${pts}</div>`;
      const corner = `${lab}<img src="${su.icon}" alt="" draggable="false">`;
      return `<div class="face" style="--sc:${su.color}" aria-label="${lab} ${su.name}"><span class="crn">${corner}</span><img class="pip" src="${su.icon}" alt="" draggable="false">` +
        `<span class="kan">${(d.rankMarks || {})[c.rank] || ''}</span><span class="crn br">${corner}</span>${pts}</div>`;
    },
    cardEl(id, cls) { const el = document.createElement('div'); el.className = 'card' + (cls ? ' ' + cls : ''); el.dataset.id = id; el.innerHTML = this.cardHTML(id); return el; },
    mini(id) { return `<div class="card mini" data-id="${id}">${this.cardHTML(id)}</div>`; },
  };

  // ================= Ήχοι (συνθετικοί, χωρίς αρχεία) =================
  const Sfx = {
    vol: store.get('vol.sfx', 0.9), get on() { return this.vol > 0.001; }, ctx: null,
    init() { if (!this.ctx) try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} },
    files: {},
    // Δικοί σου ήχοι από data/theme.json → sounds (αλλιώς οι συνθετικοί)
    loadFiles(map) {
      for (const [k, src] of Object.entries(map || {})) if (src && !k.startsWith('_')) { const a = new Audio(src); a.preload = 'auto'; this.files[k] = a; }
    },
    play(kind) {
      if (!this.on) return;
      const f = this.files[kind];
      if (f) {
        try {
          if (this.cur) { this.cur.pause(); this.cur = null; }      // να μη μπλέκονται τα μεγάλα ηχητικά
          const a = this.cur = f.cloneNode(); a.volume = Math.min(1, this.vol);
          Music.duck(true); a.onended = a.onpause = () => Music.duck(false);
          const pr = a.play(); if (pr) pr.catch(() => {});
        } catch (e) {}
        return;
      }
      if (['grand', 'tichu', 'tichuSuccess', 'tichuFail'].includes(kind)) return this.play('gong'); // χωρίς δικό τους αρχείο → γκονγκ
      if (kind === 'dog') return this.play('card');
      if (!this.ctx) return;
      const c = this.ctx, t = c.currentTime, g = c.createGain(); g.gain.value = this.vol; g.connect(c.destination);
      const tone = (f, dur, type = 'sine', vol = .2, f2) => {
        const o = c.createOscillator(), gg = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
        if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
        gg.gain.setValueAtTime(vol, t); gg.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(gg); gg.connect(g); o.start(t); o.stop(t + dur);
      };
      if (kind === 'card') { tone(900, .07, 'triangle', .18, 300); tone(180, .09, 'sine', .25); }
      else if (kind === 'pass') tone(420, .12, 'sine', .08, 380);
      else if (kind === 'chirp') { tone(700, .06, 'sine', .06, 900); }
      else if (kind === 'trick') { tone(300, .25, 'triangle', .12, 900); }
      else if (kind === 'turn') { tone(660, .12, 'sine', .1); setTimeout(() => this.play('_t2'), 110); }
      else if (kind === '_t2') tone(990, .16, 'sine', .1);
      else if (kind === 'gong') { tone(110, 2.2, 'sine', .35); tone(220, 1.6, 'sine', .15); tone(331, 1.2, 'sine', .08); }
      else if (kind === 'bomb') { tone(80, .8, 'sawtooth', .3, 30); tone(140, .5, 'square', .12, 40); }
    },
  };

  // ================= Μουσική υπόκρουσης =================
  // Προτεραιότητα: αρχείο του παίκτη (IndexedDB, μόνο τοπικά) → theme.json "music" → συνθετική ιαπωνική μουσική.
  const Music = {
    // Παίζει μόνο ό,τι ορίζει το data/theme.json → music (λούπα). Μία μουσική τη φορά, ακόμα κι αν είναι ανοιχτές πολλές σελίδες.
    vol: store.get('vol.music', 0.35), get on() { return this.vol > 0.001; }, el: null, src: null,
    id: Math.random().toString(36).slice(2),
    chan: (() => { try { return new BroadcastChannel('tichu-music'); } catch (e) { return null; } })(),
    db() {   // κοινή αποθήκη (χρησιμοποιείται από το φόντο)
      return new Promise((res, rej) => {
        try { const r = indexedDB.open('tichu', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }
        catch (e) { rej(e); }
      });
    },
    init() {
      this.src = (Theme.d.music || [])[0] || null;
      // παλιό τοπικό αρχείο μουσικής (από προηγούμενη έκδοση): σβήνεται, παίζει μόνο του repo
      this.db().then(d => d.transaction('files', 'readwrite').objectStore('files').delete('music')).catch(() => {});
      if (this.chan) this.chan.onmessage = e => { if (e.data && e.data.playing && e.data.id !== this.id) this.stop(); };
    },
    playing() { return !!(this.el && !this.el.paused); },
    start() {
      if (!this.on || !this.src || this.playing()) return;
      if (!this.el) { this.el = new Audio(this.src); this.el.loop = true; this.el.preload = 'auto'; }
      this.el.volume = this.vol;
      const p = this.el.play();
      const told = () => { if (this.chan) this.chan.postMessage({ playing: true, id: this.id }); };
      if (p) p.then(told).catch(() => {}); else told();
    },
    stop() { if (this.el) this.el.pause(); },
    setVol(v) {
      this.vol = v; store.set('vol.music', v);
      if (!this.on) { this.stop(); return; }
      if (this.el) this.el.volume = v;
      if (!this.playing()) this.start();
    },
    duck(on) { if (this.el) this.el.volume = on ? this.vol * .35 : this.vol; },
  };

  // ================= Φόντο τραπεζιού =================
  // Από το theme.json → backgrounds, ή δικό σου αρχείο (εικόνα/GIF/βίντεο) που μένει μόνο στον browser (IndexedDB).
  const Bg = {
    cur: store.get('bg', 'classic'), own: null,
    list() { return Theme.d.backgrounds && Theme.d.backgrounds.length ? Theme.d.backgrounds : [{ id: 'classic', name: 'Κόκκινη τσόχα', src: '' }]; },
    async init() {
      try {
        const d = await Music.db();
        const rec = await new Promise(r => { const q = d.transaction('files').objectStore('files').get('bg'); q.onsuccess = () => r(q.result); q.onerror = () => r(null); });
        if (rec && rec.blob) this.own = { src: URL.createObjectURL(rec.blob), name: rec.name, video: (rec.blob.type || '').startsWith('video'), dim: .4 };
      } catch (e) {}
      $('#bg-select').onchange = e => { this.cur = e.target.value; store.set('bg', this.cur); this.apply(); };
      $('#bg-file').onchange = e => { const f = e.target.files[0]; if (f) this.saveOwn(f); e.target.value = ''; };
      $('#bg-clear').onclick = () => this.clearOwn();
      this.fill(); this.apply();
    },
    fill() {
      const opts = this.list().map(b => `<option value="${esc(b.id)}">${esc(b.name)}</option>`);
      if (this.own) opts.push(`<option value="own">Δικό μου: ${esc(this.own.name)}</option>`);
      $('#bg-select').innerHTML = opts.join('');
      if (![...$('#bg-select').options].some(o => o.value === this.cur)) this.cur = 'classic';
      $('#bg-select').value = this.cur;
      $('#bg-clear').hidden = !this.own;
    },
    async saveOwn(f) {
      try { const d = await Music.db(); d.transaction('files', 'readwrite').objectStore('files').put({ blob: f, name: f.name }, 'bg'); } catch (e) {}
      this.own = { src: URL.createObjectURL(f), name: f.name, video: f.type.startsWith('video'), dim: .4 };
      this.cur = 'own'; store.set('bg', 'own'); this.fill(); this.apply(); toast('Φόντο: ' + f.name);
    },
    async clearOwn() {
      try { const d = await Music.db(); d.transaction('files', 'readwrite').objectStore('files').delete('bg'); } catch (e) {}
      this.own = null; if (this.cur === 'own') { this.cur = 'classic'; store.set('bg', 'classic'); }
      this.fill(); this.apply();
    },
    apply() {
      const table = $('#table');
      table.querySelectorAll('.bg-layer, .arena-felt').forEach(x => x.remove());
      const b = this.cur === 'own' ? this.own : this.list().find(x => x.id === this.cur);
      if (this.arena(b)) { table.classList.remove('custom-bg'); return; }
      const on = !!(b && b.src);
      table.classList.toggle('custom-bg', on);
      if (!on) return;
      const isVideo = b.video != null ? b.video : /\.(mp4|webm|mov)$/i.test(b.src);
      const layer = document.createElement('div');
      layer.className = 'bg-layer';
      layer.style.setProperty('--dim', b.dim != null ? b.dim : .45);
      if (isVideo) {
        const v = document.createElement('video');
        Object.assign(v, { src: b.src, muted: true, loop: true, autoplay: true, playsInline: true });
        v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
        if (b.poster) v.poster = b.poster;
        layer.appendChild(v);
        const p = v.play(); if (p) p.catch(() => {});
      } else {
        const img = document.createElement('img'); img.src = b.src; img.alt = ''; layer.appendChild(img);
      }
      table.prepend(layer);
    },
    // Πίστα: φωτογραφία σε όλη την οθόνη + τσόχα με το χρώμα της πίστας και κλίση (tilt σε μοίρες)
    arena(b) {
      const on = !!(b && b.arena && b.src), ab = $('#arena-bg'), root = document.documentElement.style, t = Theme.d.table || {};
      document.body.classList.toggle('arena', on);
      ab.hidden = !on; ab.innerHTML = '';
      root.setProperty('--felt', on && b.felt || t.felt || '#6b1d18');
      root.setProperty('--felt-d', on && b.feltDark || t.feltDark || '#3d0f0c');
      if (!on) return false;
      ab.innerHTML = `<img src="${esc(b.src)}" alt="">`;
      ab.style.setProperty('--dim', b.dim != null ? b.dim : .3);
      ab.style.setProperty('--blur', (b.blur != null ? b.blur : 1.5) + 'px');
      root.setProperty('--rim', b.rim || '#5a3418');
      root.setProperty('--tilt', (b.tilt != null ? b.tilt : 18) + 'deg');
      root.setProperty('--glow', (b.glow || 0) + 'px');                       // νέον λάμψη στο στεφάνι
      const f = document.createElement('div'); f.className = 'arena-felt'; $('#table').prepend(f);
      return true;
    },
  };

  // ================= Ένταση (πάνω δεξιά, σε όλες τις οθόνες) =================
  const Vol = {
    init() {
      const pm = $('#vol-music'), ps = $('#vol-sfx');
      pm.value = Math.round(Music.vol * 100); ps.value = Math.round(Sfx.vol * 100);
      const show = () => { $('#vol-music-v').textContent = pm.value; $('#vol-sfx-v').textContent = ps.value; this.icons(); };
      pm.oninput = () => { Music.setVol(pm.value / 100); show(); };
      ps.oninput = () => { Sfx.vol = ps.value / 100; store.set('vol.sfx', Sfx.vol); show(); };
      ps.onchange = () => { Sfx.init(); Sfx.play('card'); };            // δείγμα ήχου
      for (const id of ['#b-vol', '#b-vol-float']) $(id).onclick = e => { e.stopPropagation(); this.toggle(); };
      document.addEventListener('pointerdown', e => { if (!$('#vol-panel').hidden && !e.target.closest('#vol-panel') && !e.target.closest('.vol-btn')) this.toggle(false); });
      show();
    },
    toggle(on = $('#vol-panel').hidden) {
      $('#vol-panel').hidden = !on;
      document.querySelectorAll('.vol-btn').forEach(b => b.setAttribute('aria-expanded', on));
    },
    icons() { const silent = !Music.on && !Sfx.on; document.querySelectorAll('.vol-btn .wave').forEach(w => w.style.opacity = silent ? .15 : 1); },
  };

  function toast(text, kind) {
    const el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = text;
    const box = $('#toasts');
    box.appendChild(el);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => el.remove(), kind === 'big' ? 2200 : 2800);
  }

  function modal(html) {
    $('#modal-body').innerHTML = html;
    $('#modal').hidden = false;
  }
  function closeModal() { $('#modal').hidden = true; }

  function show(id) { for (const s of ['menu', 'setup', 'lobby', 'game']) $('#' + s).hidden = s !== id; $('#b-vol-float').hidden = id === 'game'; Land.check(); }

  // ================= Οριζόντια στο κινητό =================
  // Στην αρχή του παιχνιδιού (μέσα στο πάτημα του κουμπιού): πλήρης οθόνη + κλείδωμα σε οριζόντιο (Android).
  // Όπου δεν υποστηρίζεται το κλείδωμα (iPhone), εμφανίζεται «Γύρισε το κινητό» όσο το κινητό είναι όρθιο.
  const Land = {
    dismissed: false,
    phone() { return matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 700; },
    enter() {
      if (!this.phone()) return;
      const el = document.documentElement;
      const lock = () => { try { const p = screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'); if (p) p.catch(() => {}); } catch (e) {} };
      try {
        if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen({ navigationUI: 'hide' }).then(lock, lock);
        else lock();
      } catch (e) { lock(); }
    },
    exit() {
      try { screen.orientation && screen.orientation.unlock && screen.orientation.unlock(); } catch (e) {}
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    },
    check() {
      const box = $('#rotate'); if (!box) return;
      box.hidden = !(this.phone() && !this.dismissed && !$('#game').hidden && innerHeight > innerWidth);
    },
    init() {
      addEventListener('resize', () => this.check());
      addEventListener('orientationchange', () => setTimeout(() => this.check(), 200));
      $('#rotate-skip').onclick = () => { this.dismissed = true; this.check(); };
    },
  };

  // ================= Οθόνη παιχνιδιού =================
  class GameUI {
    constructor(app) {
      this.app = app;
      this.v = null;
      this.seq = 0;
      this.sel = [];
      this.ex = [null, null, null];
      this.exRound = 0;
      this.recvAck = 0;
      this.hints = []; this.hintIdx = 0;
      this.tichuArm = 0;
      this.hand = new G.HandController($('#hand'), {
        render: id => Theme.cardEl(id),
        onChange: sel => { this.sel = sel; this.updateActions(); },
        onDrop: (zone, ids) => this.onDrop(zone, ids),
        onActivate: () => this.playSelected(),
      });
      this.hand.sortMode = store.get('sort', 'rank');
      $('#hand').addEventListener('sortmode', () => this.sortLabel());
      this.sortLabel();
      $('#b-sort').onclick = () => { const m = this.hand.sortMode === 'rank' ? 'suit' : 'rank'; this.hand.sort(m); store.set('sort', m); this.sortLabel(); };
      $('#b-play').onclick = () => this.playSelected();
      $('#b-clear').onclick = () => this.hand.clear();
      $('#b-pass').onclick = () => { this.hand.clear(); this.app.send({ type: 'pass' }); };
      $('#b-hint').onclick = () => this.hint();
      $('#b-bomb').onclick = () => this.hint(true);
      $('#b-tichu').onclick = () => {
        if (Date.now() - this.tichuArm < 3000) { this.app.send({ type: 'tichu' }); this.tichuArm = 0; return; }
        this.tichuArm = Date.now();
        const pc = this.partnerCall();
        if (pc) toast('Ο συμπαίκτης σου έχει ήδη ' + (pc === 'grand' ? 'Μεγάλο Τίτσου' : 'Τίτσου') + '! Πάτα ξανά μόνο αν σίγουρα θες.', 'err');
        $('#b-tichu').textContent = pc ? 'Κι εσύ; Σίγουρα;' : 'Σίγουρα; (+100/−100)';
        setTimeout(() => this.updateActions(), 3100);
      };
    }

    partnerCall() { const v = this.v; return v ? v.calls[T.partnerOf(v.seat)] : null; }

    sortLabel() { $('#b-sort').textContent = 'Ταξ.: ' + ({ rank: 'αξία', suit: 'χρώμα', manual: 'δική σου' }[this.hand.sortMode]); }
    rel(s) { return (s - this.v.seat + 4) % 4; }
    name(s) { const m = this.app.seats && this.app.seats[s]; return m ? m.name : 'Παίκτης ' + (s + 1); }
    seatEl(s) { return document.querySelector(`.seat[data-rel="${this.rel(s)}"]`); }

    render(v) {
      const first = !this.v;
      this.v = v;
      const evs = first ? [] : v.events.filter(e => e.seq > this.seq);
      this.seq = v.seq;
      if (v.phase === 'exchange' && this.exRound !== v.round) { this.ex = [null, null, null]; this.exRound = v.round; }
      this.hints = []; this.hintIdx = 0;

      // 1) θέσεις «από» για animation των φύλλων που μόλις έπαιξα
      const from = new Map();
      for (const e of evs) if (e.k === 'play' && e.seat === v.seat) for (const id of e.ids) { const r = this.hand.rectOf(id); if (r) from.set(id, r); }
      // 2) μάζεμα λεβέ: τα φύλλα πετάνε προς τον νικητή
      const won = evs.filter(e => e.k === 'trick' || e.k === 'roundEnd').pop();
      if (won) this.sweepTrick(won.k === 'trick' ? won.seat : null);
      const dog = evs.find(e => e.k === 'dog');
      if (dog) this.showDog(dog, from);

      // 3) χέρι
      const exIds = v.phase === 'exchange' ? this.ex.filter(Boolean) : [];
      this.hand.setCards(v.hand.filter(id => !exIds.includes(id)));
      const canTouch = ['grand', 'exchange', 'play'].includes(v.phase);
      this.hand.setEnabled(canTouch);
      this.hand.single = v.phase === 'exchange';

      this.renderBar();
      [0, 1, 2, 3].forEach(s => this.renderSeat(s));
      this.renderTrick(evs.filter(e => e.k === 'play').pop(), from);
      this.renderWish();
      this.placeWish();
      this.renderPanel();
      this.renderRecv();
      this.updateActions();
      this.announce(evs);
    }

    renderBar() {
      const v = this.v, my = T.team(v.seat);
      $('#s-us').textContent = v.scores[my];
      $('#s-them').textContent = v.scores[1 - my];
      $('#round').textContent = `Γύρος ${v.round}`; $('#round').title = 'Παιχνίδι μέχρι ' + v.target;
    }

    renderSeat(s) {
      const v = this.v, el = this.seatEl(s), meta = (this.app.seats || [])[s] || {};
      const ch = Theme.char(meta.char);
      const call = v.calls[s];
      const place = v.finish.indexOf(s);
      const passed = v.trick && v.trick.passed.includes(s);
      const r = this.rel(s);
      el.className = 'seat' + (v.turn === s || (v.pendingDragon && v.pendingDragon.seat === s) ? ' turn' : '') + (r === 2 ? ' partner' : '') + (place >= 0 ? ' out' : '');
      let status = '';
      if (v.phase === 'grand' && !v.grandDecided[s]) status = 'σκέφτεται…';
      else if (v.phase === 'exchange' && !v.exchangeDone[s]) status = 'ανταλλάσσει…';
      else if (passed) status = 'Πάσο';
      const cnt = r === 0 ? '' : `<span class="cnt"><i></i>${v.counts[s]}</span>`;
      el.innerHTML = `<div class="ava"><img src="${ch.img}" alt="">${call ? `<span class="badge${call === 'grand' ? ' grand' : ''}">${call === 'grand' ? 'Μ.Τ.' : 'Τ'}</span>` : ''}` +
        `${place >= 0 ? `<span class="place">${place + 1}</span>` : ''}</div>` +
        `<div><div class="nm">${esc(meta.name || this.name(s))}</div>${meta.style ? `<div class="sty">${esc(G.TichuBot.label(meta.style))}</div>` : ''}${cnt}</div>` +
        (status ? `<span class="bubble">${status}</span>` : '');
    }

    renderTrick(playEv, from) {
      const v = this.v, box = $('#trick');
      const plays = v.trick ? v.trick.plays.slice(-4) : [];
      box.innerHTML = plays.map((p, i) => {
        const k = plays.length - 1 - i;
        return `<div class="play" style="--k:${k}"><div class="cards">${p.ids.map(id => Theme.mini(id)).join('')}</div>` +
          `<span class="by">${esc(this.name(p.seat))} · ${esc(T.describe(p.combo))}</span></div>`;
      }).join('');
      const st = $('#status');
      if (v.phase === 'play' && !v.pendingDragon && v.turn != null) {
        st.textContent = v.turn === v.seat ? (v.trick ? 'Σειρά σου' : 'Ξεκινάς εσύ — παίξε ό,τι θες') : 'Παίζει ' + this.name(v.turn);
      } else st.textContent = '';
      if (!playEv || !v.trick) return;
      const last = box.lastElementChild;
      if (!last) return;
      const origin = this.seatEl(playEv.seat).querySelector('.ava').getBoundingClientRect();
      [...last.querySelectorAll('.card')].forEach((el, i) => {
        const to = el.getBoundingClientRect();
        const f = from.get(el.dataset.id) || { left: origin.left, top: origin.top, width: origin.width, height: origin.height };
        const dx = f.left + f.width / 2 - (to.left + to.width / 2), dy = f.top + f.height / 2 - (to.top + to.height / 2);
        const sc = from.has(el.dataset.id) ? f.width / to.width : .4;
        el.animate([{ transform: `translate(${dx}px,${dy}px) scale(${sc}) rotate(${-10 + i * 4}deg)`, opacity: from.has(el.dataset.id) ? 1 : .2 }, { transform: 'none', opacity: 1 }],
          { duration: 420, delay: i * 28, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
      });
      if (playEv.combo.type === 'bomb') { const t = $('#table'); t.classList.remove('shake'); void t.offsetWidth; t.classList.add('shake'); }
    }

    // Ο Σκύλος κλείνει αμέσως τη λεβέ στον engine· εδώ τον δείχνουμε 1,5" στο κέντρο και μετά πάει στον συμπαίκτη
    showDog(e, from) {
      const box = $('#flash');
      box.innerHTML = `<div class="play" style="--k:0"><div class="cards">${Theme.mini('dog')}</div><span class="by">${esc(this.name(e.seat))} · Σκύλος → ${esc(this.name(e.to))}</span></div>`;
      const el = box.querySelector('.card'), to = el.getBoundingClientRect();
      const f = from.get('dog') || this.seatEl(e.seat).querySelector('.ava').getBoundingClientRect();
      el.animate([{ transform: `translate(${f.left + f.width / 2 - to.left - to.width / 2}px,${f.top + f.height / 2 - to.top - to.height / 2}px) scale(.5) rotate(-15deg)` }, { transform: 'none' }],
        { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
      clearTimeout(this.dogT);
      this.dogT = setTimeout(() => { this.sweepTrick(e.to, '#flash .card'); box.innerHTML = ''; }, 1500);
    }

    sweepTrick(winner, sel = '#trick .card') {
      const cards = [...document.querySelectorAll(sel)];
      if (!cards.length) return;
      const target = winner != null ? this.seatEl(winner).querySelector('.ava').getBoundingClientRect() : null;
      cards.forEach((c, i) => {
        const r = c.getBoundingClientRect();
        const g = c.cloneNode(true);
        g.classList.add('ghost');
        Object.assign(g.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: 0 });
        document.body.appendChild(g);
        const dx = target ? target.left + target.width / 2 - (r.left + r.width / 2) : 0, dy = target ? target.top + target.height / 2 - (r.top + r.height / 2) : 30;
        g.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${dx}px,${dy}px) scale(.3) rotate(${i * 9}deg)`, opacity: 0 }],
          { duration: 520, delay: 120 + i * 18, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' }).onfinish = () => g.remove();
      });
      Sfx.play('trick');
    }

    // Η μάρκα της ευχής κάθεται ακριβώς δεξιά από τα φύλλα στο κέντρο (ή στο κέντρο, αν δεν υπάρχουν)
    placeWish() {
      const w = $('#wish');
      if (w.hidden) return;
      const c = $('#center').getBoundingClientRect();
      const cards = document.querySelector('#trick .play:last-child .cards') || document.querySelector('#flash .cards');
      const ww = w.offsetWidth || 50;
      let x = cards ? cards.getBoundingClientRect().right - c.left + 10 : (c.width - ww) / 2;
      x = Math.max(0, Math.min(x, c.width - ww));
      w.style.left = x + 'px';
    }

    renderWish() {
      const w = $('#wish'), v = this.v;
      if (v.wish) {
        if (this.lastWish !== v.wish) { w.classList.remove('gone'); clearTimeout(this.wishT); w.hidden = false;
          w.innerHTML = `<img src="${Theme.d.specials.mahjong.img}" alt=""><span>ευχή</span><b>${T.rankLabel(v.wish)}</b>`;
          w.style.animation = 'none'; void w.offsetWidth; w.style.animation = ''; }
      } else if (this.lastWish && !w.hidden) {      // εκπληρώθηκε: λάμψη και εξαφάνιση
        w.classList.add('gone');
        clearTimeout(this.wishT);
        this.wishT = setTimeout(() => { w.hidden = true; w.classList.remove('gone'); }, 700);
      } else if (!this.lastWish) w.hidden = true;
      this.lastWish = v.wish;
    }

    renderRecv() {
      const v = this.v, box = $('#recv-wrap');
      // Φαίνεται ΜΟΝΟ αμέσως μετά την ανταλλαγή (πριν παιχτεί οποιοδήποτε φύλλο), για 5" ή μέχρι tap.
      const fresh = v.phase === 'play' && v.received && this.recvAck !== v.round && v.counts.reduce((a, b) => a + b, 0) === 56;
      if (!fresh) { if (v.phase === 'play') this.recvAck = v.round; box.innerHTML = ''; return; }
      if (box.firstChild) return; // ήδη ανοιχτό
      box.innerHTML = `<div class="recv" title="Πάτα για απόκρυψη">${v.received.map(r =>
        `<figure>${Theme.mini(r.id)}<figcaption>${esc(this.name(r.from))}</figcaption></figure>`).join('')}</div>`;
      const round = v.round;
      const hide = () => { this.recvAck = round; box.innerHTML = ''; };
      box.firstChild.onclick = hide;
      clearTimeout(this.recvT);
      this.recvT = setTimeout(hide, 5000);
    }

    // ---------- panels ανά φάση ----------
    renderPanel() {
      const v = this.v, p = $('#panel'), me = v.seat;
      let html = '', lite = false;
      if (v.phase === 'grand') {
        html = !v.grandDecided[me]
          ? `<div class="sheet"><h2>Μεγάλο Τίτσου;</h2><p>Βλέπεις 8 φύλλα. Αν δηλώσεις και βγεις πρώτος: <b>+200</b>, αλλιώς <b>−200</b>.</p>
             ${this.partnerCall() ? `<p class="warnline">Ο συμπαίκτης σου έχει ήδη δηλώσει Μεγάλο Τίτσου!</p>` : ''}
             <div class="row"><button class="btn" data-a="nogrand">Όχι, μοίρασε</button><button class="btn gold" data-a="grand">${this.partnerCall() ? 'Κι εγώ (σίγουρα;)' : 'Μεγάλο Τίτσου!'}</button></div></div>`
          : `<div class="sheet"><p>Περιμένουμε τους υπόλοιπους…</p></div>`;
        lite = true;
      } else if (v.phase === 'exchange') {
        if (!v.exchangeDone[me]) {
          const lab = ['→ ' + this.name((me + 1) % 4), '↑ ' + this.name((me + 2) % 4) + ' (συμπ.)', '← ' + this.name((me + 3) % 4)];
          html = `<div class="sheet ex"><h2>Ανταλλαγή</h2><p>Σύρε ή επίλεξε ένα φύλλο και πάτα μια θέση.</p><div class="slots">${[2, 1, 0].map(i => { const id = this.ex[i];   // οπτική σειρά όπως κάθονται: αριστερός, συμπαίκτης, δεξιός
            return `<div class="slot" data-drop="ex${i}" data-slot="${i}">${id ? Theme.mini(id) : ''}<small>${esc(lab[i])}</small></div>`; }).join('')}</div>
            <div class="row"><button class="btn" data-a="exauto">Αυτόματα</button><button class="btn primary" data-a="exgo" ${this.ex.every(Boolean) ? '' : 'disabled'}>Δώσε</button></div></div>`;
        } else html = `<div class="sheet"><p>Περιμένουμε τις ανταλλαγές…</p></div>`;
        lite = true;
      } else if (v.phase === 'play' && v.pendingDragon) {
        if (v.pendingDragon.seat === me) {
          const opp = [(me + 1) % 4, (me + 3) % 4];
          html = `<div class="sheet"><h2>Ο Δράκος κέρδισε</h2><p>Σε ποιον αντίπαλο δίνεις τη λεβέ;</p><div class="pick">${opp.map(s =>
            `<button class="btn" data-a="dragon" data-to="${s}"><img src="${Theme.char((this.app.seats[s] || {}).char).img}" alt="">${esc(this.name(s))}<small>${v.counts[s]} φύλλα</small></button>`).join('')}</div></div>`;
        } else html = `<div class="sheet"><p>Ο/Η ${esc(this.name(v.pendingDragon.seat))} δίνει τον Δράκο…</p></div>`;
      } else if (v.phase === 'roundEnd' || v.phase === 'gameEnd') html = this.scoreSheet();
      p.hidden = !html;
      p.classList.toggle('lite', lite);
      p.innerHTML = html;
      p.querySelectorAll('[data-a]').forEach(b => b.onclick = () => this.panelAction(b));
      p.querySelectorAll('[data-slot]').forEach(s => s.onclick = () => this.slotTap(+s.dataset.slot));
    }

    scoreSheet() {
      const v = this.v, r = v.roundPts, my = T.team(v.seat), th = 1 - my;
      const teamNames = t => [0, 1, 2, 3].filter(s => T.team(s) === t).map(s => esc(this.name(s))).join(' & ');
      const over = v.phase === 'gameEnd';
      const won = v.scores[my] > v.scores[th];
      const head = over ? (won ? 'Νίκη!' : 'Ήττα') : 'Τέλος γύρου ' + v.round;
      const sub = r.dbl ? 'Διπλή νίκη (1–2): +200, χωρίς μέτρημα φύλλων' : 'Πρώτος βγήκε: ' + esc(this.name(r.finish[0]));
      const max = Math.max(1, ...v.history.flatMap(h => h.scores.map(Math.abs)));
      const hist = v.history.slice(-8).map(h => `<div><span>Γ${h.round}</span><i style="width:${Math.max(2, h.scores[my] / max * 100)}%"></i><i class="t" style="width:${Math.max(2, h.scores[th] / max * 100)}%"></i></div>`).join('');
      const isHost = !!this.app.host;
      const btn = over
        ? (isHost ? `<button class="btn primary" data-a="newgame">Νέο παιχνίδι</button>` : `<p>Περιμένουμε τον οικοδεσπότη…</p>`)
        : (isHost ? `<button class="btn primary" data-a="next">Επόμενος γύρος</button>` : `<p>Περιμένουμε τον οικοδεσπότη…</p>`);
      return `<div class="sheet"><h2>${head}</h2><p>${sub}</p>
        <table class="sc"><tr><th></th><th>Εμείς</th><th>Αυτοί</th></tr>
        <tr><td>Φύλλα</td><td>${r.cards[my]}</td><td>${r.cards[th]}</td></tr>
        <tr><td>Τίτσου</td><td>${r.bonus[my]}</td><td>${r.bonus[th]}</td></tr>
        <tr><td>Γύρος</td><td>${r.total[my]}</td><td>${r.total[th]}</td></tr>
        <tr class="tot"><td>Σκορ</td><td>${v.scores[my]}</td><td>${v.scores[th]}</td></tr></table>
        <p style="font-size:13px">Εμείς: ${teamNames(my)} · Αυτοί: ${teamNames(th)}</p>
        <div class="hist">${hist}</div>${btn}</div>`;
    }

    panelAction(b) {
      const a = b.dataset.a;
      if (a === 'grand' || a === 'nogrand') this.app.send({ type: 'grand', call: a === 'grand' });
      else if (a === 'exgo') this.app.send({ type: 'exchange', give: this.ex.slice() });
      else if (a === 'exauto') {
        const give = new G.TichuBot().pickExchange(this.v.hand.map(id => T.BY_ID[id]), this.v);
        this.ex = give; this.render(this.v);
      } else if (a === 'dragon') this.app.send({ type: 'dragon', to: +b.dataset.to });
      else if (a === 'next') this.app.send({ type: 'next' });
      else if (a === 'newgame') this.app.send({ type: 'newGame' });
    }

    slotTap(i) {
      if (this.ex[i]) { this.ex[i] = null; this.render(this.v); return; }
      if (this.sel.length !== 1) { toast('Διάλεξε ένα φύλλο πρώτα'); return; }
      this.ex[i] = this.sel[0];
      this.hand.clear();
      this.render(this.v);
    }

    onDrop(zone, ids) {
      const v = this.v;
      if (zone.startsWith('ex') && v.phase === 'exchange') {
        const i = +zone.slice(2);
        this.ex[i] = ids[0];
        this.hand.select(this.sel.filter(x => x !== ids[0]));
        this.render(v);
        return true;
      }
      if (zone === 'play' && v.phase === 'play') {
        this.hand.select(ids);
        return this.playSelected();
      }
      return false;
    }

    // ---------- κουμπιά ----------
    state() {
      const v = this.v, me = v.seat;
      const hand = v.hand.map(id => T.BY_ID[id]);
      const play = v.phase === 'play' && !v.pendingDragon && v.counts[me] > 0;
      const myTurn = play && v.turn === me;
      const top = v.trick ? v.trick.top : null;
      const cards = this.sel.map(id => T.BY_ID[id]);
      const combo = cards.length ? T.analyze(cards, top) : null;
      const plain = cards.length ? T.analyze(cards) : null;
      let ok = false, msg = '';
      const lp = play ? T.legalPlays(hand, top, myTurn ? v.wish : null) : { plays: [], forced: false };
      if (play && cards.length) {
        if (!combo) msg = plain ? 'Δεν κερδίζει ' + T.describe(top) : 'Μη έγκυρος συνδυασμός';
        else if (!myTurn) { ok = combo.type === 'bomb' && !!top; msg = ok ? '' : 'Περίμενε τη σειρά σου'; }
        else if (lp.forced && !T.hasWish(cards, v.wish)) msg = 'Η ευχή σε υποχρεώνει να παίξεις ' + T.rankLabel(v.wish);
        else ok = true;
      }
      return { v, me, hand, play, myTurn, top, cards, combo, plain, ok, msg, lp };
    }

    updateActions() {
      if (!this.v) return;
      const S = this.state(), v = S.v;
      const lbl = $('#combo');
      if (S.cards.length) {
        lbl.textContent = S.ok ? T.describe(S.combo) : (S.plain && !S.msg ? T.describe(S.plain) : S.msg || T.describe(S.plain));
        lbl.className = 'combo ' + (S.ok ? 'ok' : S.play ? 'bad' : '');
      } else {
        lbl.className = 'combo';
        lbl.textContent = S.myTurn ? (S.lp.forced ? 'Ευχή: πρέπει να παίξεις ' + T.rankLabel(v.wish) : S.top ? 'Πάνω: ' + T.describe(S.top) : 'Ξεκινάς εσύ') : '';
      }
      $('#b-play').disabled = !S.ok;
      $('#b-clear').hidden = !S.cards.length;
      $('#b-pass').disabled = !(S.myTurn && S.top && !S.lp.forced);
      $('#b-hint').disabled = !(S.myTurn && S.lp.plays.length);
      const bombs = S.play && !S.myTurn && S.top ? T.legalPlays(S.hand, S.top, null).plays.filter(p => p.combo.type === 'bomb') : [];
      $('#b-bomb').hidden = !bombs.length;
      const tb = $('#b-tichu');
      tb.hidden = !v.canTichu;
      if (Date.now() - this.tichuArm >= 3000) tb.textContent = this.partnerCall() ? 'Τίτσου (έχει ήδη ο συμπαίκτης)' : 'Τίτσου!';
      tb.classList.toggle('warn', !!this.partnerCall());
      // Hearthstone-style: σκούρυνε τα φύλλα που δεν μπαίνουν σε καμία νόμιμη κίνηση
      if (S.myTurn && S.top) {
        const usable = new Set();
        for (const p of S.lp.plays) for (const c of p.cards) usable.add(c.sp ? c.id : 'r' + c.rank);
        this.hand.setMarks(id => { const c = T.BY_ID[id]; return !usable.has(c.sp ? c.id : 'r' + c.rank); });
      } else this.hand.setMarks(() => false);
    }

    hint(bombsOnly) {
      const S = this.state();
      let plays = bombsOnly ? T.legalPlays(S.hand, S.top, null).plays.filter(p => p.combo.type === 'bomb') : S.lp.plays;
      if (!plays.length) return;
      if (!this.hints.length || this.hints.bombs !== !!bombsOnly) {
        this.hints = plays.slice().sort((a, b) => G.TichuBot.cost(a, S.hand) - G.TichuBot.cost(b, S.hand));
        this.hints.bombs = !!bombsOnly; this.hintIdx = 0;
      }
      const p = this.hints[this.hintIdx++ % this.hints.length];
      this.hand.select(p.cards.map(c => c.id));
    }

    playSelected() {
      const S = this.state();
      if (!S.ok) { if (S.msg) toast(S.msg, 'err'); return false; }
      const ids = this.sel.slice();
      if (S.cards.some(c => c.sp === 'mahjong')) { this.askWish(ids); return true; }
      this.app.send({ type: 'play', ids });
      return true;
    }

    askWish(ids) {
      const ranks = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
      modal(`<h2>Ευχή του Μαχ-Τζονγκ</h2><p>Ποια αξία πρέπει να παιχτεί; Όποιος την έχει, είναι υποχρεωμένος να την παίξει μόλις μπορεί.</p>
        <div class="ranks">${ranks.map(r => `<button class="btn" data-w="${r}">${T.rankLabel(r)}</button>`).join('')}</div>
        <p><button class="btn" data-w="0" style="width:100%">Χωρίς ευχή</button></p>`);
      document.querySelectorAll('#modal [data-w]').forEach(b => b.onclick = () => { closeModal(); this.app.send({ type: 'play', ids, wish: +b.dataset.w }); });
    }

    // Συννεφάκι με ατάκα δίπλα στον παίκτη
    say(seat, text, human) {
      const r = this.rel(seat);
      if (r === 0) {
        const ava = document.querySelector('.me-row .ava');
        if (!ava) return;
        document.querySelectorAll('.say.r0').forEach(x => x.remove());
        const ar = ava.getBoundingClientRect(), el = document.createElement('div');
        el.className = 'say r0 human';
        el.textContent = text;
        el.style.left = Math.max(8, ar.left) + 'px';
        el.style.bottom = (innerHeight - ar.top + 12) + 'px';
        document.body.appendChild(el);
        Sfx.play('chirp');
        setTimeout(() => { el.classList.add('bye'); setTimeout(() => el.remove(), 400); }, 3800);
        return;
      }
      const table = $('#table'), ava = this.seatEl(seat).querySelector('.ava');
      if (!ava) return;
      const tr = table.getBoundingClientRect(), ar = ava.getBoundingClientRect();
      table.querySelectorAll(`.say[data-seat="${seat}"]`).forEach(x => x.remove());
      const el = document.createElement('div');
      el.className = 'say r' + r + (human ? ' human' : '');
      el.dataset.seat = seat;
      el.textContent = text;
      const cx = ar.left - tr.left + ar.width / 2, cy = ar.top - tr.top + ar.height / 2;
      if (r === 2) { el.style.left = cx + 'px'; el.style.top = (ar.bottom - tr.top + 54) + 'px'; }
      else if (r === 3) { el.style.left = '8px'; el.style.top = (ar.bottom - tr.top + 60) + 'px'; el.style.setProperty('--tx', (cx - 8 - 7) + 'px'); }
      else { el.style.right = '8px'; el.style.top = (ar.bottom - tr.top + 60) + 'px'; el.style.setProperty('--tx', (tr.width - cx - 8 - 7) + 'px'); }
      table.appendChild(el);
      Sfx.play('chirp');
      setTimeout(() => { el.classList.add('bye'); setTimeout(() => el.remove(), 400); }, 3800);
    }

    announce(evs) {
      const v = this.v;
      let snd = null;
      const PRI = { tichuSuccess: 9, tichuFail: 9, grand: 8, tichu: 7, bomb: 6, dog: 5.5, gong: 5, card: 2, pass: 1 };
      const want = k => { if (!snd || (PRI[k] || 0) > (PRI[snd] || 0)) snd = k; };
      for (const e of evs) {
        const n = this.name(e.seat);
        if (e.k === 'play') { want(e.combo.type === 'bomb' ? 'bomb' : e.combo.type === 'dog' ? 'dog' : 'card'); if (e.combo.type === 'bomb') toast(n + ': ΒΟΜΒΑ!', 'big'); }
        else if (e.k === 'pass') want('pass');
        else if (e.k === 'tichu') { toast(n + (e.grand ? ': ΜΕΓΑΛΟ ΤΙΤΣΟΥ!' : ': ΤΙΤΣΟΥ!'), 'big'); want(e.grand ? 'grand' : 'tichu'); }
        else if (e.k === 'wish') toast(n + ' εύχεται: ' + T.rankLabel(e.rank));
        else if (e.k === 'wishDone') toast('Η ευχή εκπληρώθηκε');
        else if (e.k === 'out') {
          toast(n + ' βγήκε ' + e.place + (e.place === 1 ? 'ος!' : 'ος'));
          if (e.place === 1) for (let s = 0; s < 4; s++) if (v.calls[s]) {   // το Τίτσου κρίνεται τώρα
            const big = v.calls[s] === 'grand' ? 'Το Μεγάλο Τίτσου' : 'Το Τίτσου';
            if (s === e.seat) { toast(big + ' του/της ' + this.name(s) + ' ΠΕΤΥΧΕ!', 'big'); want('tichuSuccess'); }
            else { toast(big + ' του/της ' + this.name(s) + ' ΧΑΘΗΚΕ!', 'big'); want('tichuFail'); }
          }
        }
        else if (e.k === 'dragon') toast(n + ' δίνει τον Δράκο στον/στην ' + this.name(e.to));
        else if (e.k === 'exchanged') this.recvAck = 0;
        else if (e.k === 'roundEnd') want('gong');
      }
      if (snd) Sfx.play(snd);
      const becameMyTurn = evs.length && v.phase === 'play' && v.turn === v.seat && !v.pendingDragon;
      if (becameMyTurn) { setTimeout(() => Sfx.play('turn'), 250); try { navigator.vibrate && navigator.vibrate(30); } catch (e) {} }
    }
  }

  // ================= Εφαρμογή (μενού, lobby, σύνδεση) =================
  const App = {
    host: null, client: null, seats: null, ui: null,
    info() { return { name: ($('#name').value.trim() || 'Εγώ').slice(0, 18), char: (document.querySelector('#chars input:checked') || {}).value }; },
    send(a) {
      Sfx.init();
      if (this.host) this.host.act(0, a);
      else if (this.client) this.client.send(a);
    },
    onMsg(m) {
      queueMicrotask(() => {
        if (m.t === 'view') { this.seats = m.seats; show('game'); this.ui.render(m.v); }
        else if (m.t === 'lobby') { this.seats = m.seats; Lobby.render(m); if (!m.started) show('lobby'); }
        else if (m.t === 'say') { if (!$('#game').hidden && this.ui.v) this.ui.say(m.seat, m.text, m.emote); }
        else if (m.t === 'err') toast(m.err, 'err');
        else if (m.t === 'full') { toast('Το δωμάτιο είναι γεμάτο', 'err'); this.reset(); }
        else if (m.t === 'closed') { toast('Η σύνδεση με τον οικοδεσπότη χάθηκε', 'err'); this.reset(); }
      });
    },
    saveMenu() { const i = this.info(); store.set('name', i.name); store.set('char', i.char); store.set('target', $('#target').value); store.set('chatter', $('#chatter').checked); store.set('level', $('#level').value); store.set('speed', $('#speed').value); store.set('botuni', $('#botuni').value); },
    newHost() { const h = new G.TichuNet.Host(); h.charPool = Theme.d.characters.map(c => [c.name, c.id, c.style || 'balanced', c.universe || '', c.talk || 0]); h.botUniverse = $('#botuni').value; h.level = $('#level').value; h.speed = +$('#speed').value; if (h.chatter) h.chatter.enabled = $('#chatter').checked; return h; },
    solo(presets) {
      this.saveMenu(); Sfx.init();
      this.host = this.newHost();
      this.host.presets = presets || {};   // { θέση: id χαρακτήρα } που διάλεξε ο παίκτης
      this.host.addLocal(this.info(), m => this.onMsg(m));
      this.host.start(+$('#target').value);
    },
    hostRoom() {
      this.saveMenu(); Sfx.init();
      const note = $('#net-note');
      note.className = 'note'; note.textContent = 'Άνοιγμα δωματίου…';
      const h = this.host = this.newHost();
      h.addLocal(this.info(), m => this.onMsg(m));
      h.onLobby = m => this.onMsg(m);
      let done = false;
      const t = setTimeout(() => { if (!done) fail('δεν απάντησε ο server σύνδεσης'); }, 12000);
      const fail = err => { clearTimeout(t); done = true; h.close(); this.host = null; note.className = 'note err'; note.textContent = 'Δεν άνοιξε δωμάτιο (' + err + '). ' + netHint(); show('menu'); };
      h.openRoom(() => { done = true; clearTimeout(t); note.textContent = ''; }, fail, msg => toast(msg, 'err'));
    },
    join() {
      this.saveMenu(); Sfx.init();
      const code = $('#code').value.trim().toUpperCase();
      const note = $('#net-note');
      if (code.length !== 4) { note.className = 'note err'; note.textContent = 'Ο κωδικός έχει 4 γράμματα.'; return; }
      note.className = 'note'; note.textContent = 'Σύνδεση στο ' + code + '…';
      this.client = new G.TichuNet.RemoteClient(code, this.info(), m => this.onMsg(m), err => {
        note.className = 'note err'; note.textContent = err + ' ' + netHint();
        if (this.client) this.client.close(); this.client = null;
      }, st => { note.className = 'note'; note.textContent = st; });
    },
    reset() {
      if (this.host) this.host.close();
      if (this.client) this.client.close();
      this.host = this.client = null;
      this.ui.v = null; this.ui.lastWish = null; $('#wish').hidden = true; $('#flash').innerHTML = '';
      $('#emotes').hidden = true; document.querySelectorAll('.say.r0').forEach(x => x.remove());
      $('#panel').hidden = true;
      show('menu');
    },
  };
  function netHint() { return G.TichuNet.webrtcOK() ? '' : 'Αυτός ο browser/η προβολή δεν επιτρέπει WebRTC — άνοιξε το site από το GitHub Pages.'; }

  // ================= Χαρακτήρες ανά universe =================
  const Chars = {
    unis() {
      return [...new Set(Theme.d.characters.map(c => c.universe || 'Άλλοι'))]
        .sort((a, b) => (a === 'AI-generated-Universe') - (b === 'AI-generated-Universe'));
    },
    // πλέγμα με επικεφαλίδα ανά universe. opts: { name, selected, disabled:Set, random:true }
    grid(opts) {
      const rnd = opts.random ? `<div class="uni"><span>Τυχαία επιλογή</span></div>` +
        `<label class="rand"><input type="radio" name="${opts.name}" value="" ${!opts.selected ? 'checked' : ''}><span class="q">?</span><span>Τυχαίος</span></label>` : '';
      return rnd + this.unis().map(u => {
        const list = Theme.d.characters.filter(c => (c.universe || 'Άλλοι') === u);
        return `<div class="uni"><span>${esc(u)}</span><small>${list.length}</small></div>` + list.map(c => {
          const off = opts.disabled && opts.disabled.has(c.id);
          return `<label title="${esc(c.title || '')}"${off ? ' class="off"' : ''}><input type="radio" name="${opts.name}" value="${esc(c.id)}" ${c.id === opts.selected ? 'checked' : ''} ${off ? 'disabled' : ''}>` +
            `<img src="${c.img}" alt="" loading="lazy"><span>${esc(c.name)}</span></label>`;
        }).join('');
      }).join('');
    },
  };

  // ================= Στήσιμο τραπεζιού με bots =================
  const Setup = {
    seats: { 2: '', 1: '', 3: '' },   // '' = τυχαίος
    labels: { 2: 'Συμπαίκτης (απέναντι)', 1: 'Αντίπαλος δεξιά', 3: 'Αντίπαλος αριστερά' },
    open() {
      App.saveMenu();
      const saved = store.get('setup', null);
      if (saved) for (const k of [1, 2, 3]) this.seats[k] = Theme.d.characters.some(c => c.id === saved[k]) ? saved[k] : '';
      this.dropTaken();
      this.editing = null;
      this.render();
      show('setup');
    },
    mine() { return App.info().char; },
    dropTaken() { for (const k of [1, 2, 3]) if (this.seats[k] === this.mine()) this.seats[k] = ''; },
    render() {
      const seat = k => {
        const id = this.seats[k], c = id && Theme.char(id);
        return `<button class="seat-pick${this.editing == k ? ' on' : ''}${k == 2 ? ' partner' : ''}" data-k="${k}">` +
          (c ? `<img src="${c.img}" alt="">` : `<span class="q">?</span>`) +
          `<small>${this.labels[k]}</small><b>${c ? esc(c.name) : 'Τυχαίος'}</b>` +
          `<i>${c ? esc((G.TichuBot.label(c.style) || '') + ' · ' + (c.universe || '')) : ($('#botuni').value || 'όλα τα universes')}</i></button>`;
      };
      const me = Theme.char(this.mine());
      $('#setup-table').innerHTML = `<div class="st-top">${seat(2)}</div><div class="st-mid">${seat(3)}${seat(1)}</div>` +
        `<div class="st-me"><img src="${me.img}" alt=""><b>${esc(App.info().name)}</b><small>εσύ</small></div>`;
      $('#setup-table').querySelectorAll('[data-k]').forEach(b => b.onclick = () => { this.editing = this.editing == b.dataset.k ? null : +b.dataset.k; this.render(); });
      const pk = $('#picker');
      pk.hidden = this.editing == null;
      if (this.editing != null) {
        const k = this.editing;
        const taken = new Set([this.mine(), ...[1, 2, 3].filter(x => x !== k).map(x => this.seats[x]).filter(Boolean)]);
        pk.innerHTML = `<p class="note">${this.labels[k]}:</p><div class="chars">${Chars.grid({ name: 'pick', selected: this.seats[k], disabled: taken, random: true })}</div>`;
        pk.querySelectorAll('input').forEach(inp => inp.onchange = () => { this.seats[k] = inp.value; this.editing = null; this.save(); this.render(); });
        pk.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    },
    save() { store.set('setup', { ...this.seats }); },
    go() { this.save(); const pre = {}; for (const k of [1, 2, 3]) if (this.seats[k]) pre[k] = this.seats[k]; App.solo(pre); },
  };

  // ================= Emotes (αντί για τσατ) =================
  // Πατάς το avatar σου → όλες οι ατάκες του χαρακτήρα σου, η καθεμία ξεχωριστό κουμπί με το κείμενό της.
  const Emotes = {
    last: 0,
    init() {
      document.querySelector('.me-row').addEventListener('click', e => { if (e.target.closest('.seat')) this.toggle(); });
      document.addEventListener('pointerdown', e => {
        if (!$('#emotes').hidden && !e.target.closest('#emotes') && !e.target.closest('.me-row .seat')) this.toggle(false);
      });
    },
    myChar() { const v = App.ui.v, m = v && App.seats && App.seats[v.seat]; return m ? m.char : App.info().char; },
    toggle(on = $('#emotes').hidden) {
      const box = $('#emotes');
      if (!on) { box.hidden = true; return; }
      const list = G.TichuChatter.emoteItems(this.myChar());
      if (!list.length) { toast('Ο χαρακτήρας σου δεν έχει ατάκες'); return; }
      const ch = Theme.char(this.myChar());
      box.innerHTML = `<div class="em-head"><img src="${ch.img}" alt=""><b>${esc(ch.name)}</b></div>` +
        `<div class="em-grid em-lines">${list.map(it => `<button type="button" class="btn" data-k="${esc(it.id)}" role="menuitem" title="${esc(it.text.replace(/\{name\}/g, '…'))}">${esc(it.text.replace(/\{name\}/g, '…'))}</button>`).join('')}</div>`;
      box.querySelectorAll('[data-k]').forEach(b => b.onclick = () => this.send(b.dataset.k));
      box.hidden = false;
    },
    send(key) {
      const now = Date.now();
      if (now - this.last < 2500) { toast('Λίγο πιο αργά…'); return; }
      this.last = now;
      this.toggle(false);
      if (App.host) App.host.emote(0, key);
      else if (App.client) App.client.emote(key);
    },
  };

  const Lobby = {
    render(m) {
      const isHost = !!App.host;
      $('#room-code').textContent = m.code || '····';
      $('#host-ctrls').hidden = !isHost;
      $('#lobby-note').textContent = isHost ? 'Στείλε τον κωδικό στους φίλους σου' : 'Περιμένουμε τον οικοδεσπότη να ξεκινήσει…';
      $('#seats-list').innerHTML = m.seats.map((s, i) => {
        const ch = Theme.char(s && s.char);
        const team = i % 2 === 0 ? 'Ομάδα Α' : 'Ομάδα Β';
        return `<div><img src="${s ? ch.img : Theme.d.cardBack}" alt=""><span>${s ? esc(s.name) : '<i>κενή — bot</i>'}${s && s.style ? ' · ' + esc(G.TichuBot.label(s.style)) : ''}${i === m.you || (isHost && i === 0) ? ' (εσύ)' : ''}</span><small>${team}</small></div>`;
      }).join('');
    },
  };

  async function boot() {
    try { await Promise.all([Theme.load(), G.TichuChatter.load(), G.TichuBot.load()]); }
    catch (e) { document.body.innerHTML = '<p style="padding:20px">Δεν φορτώθηκε το data/theme.json (' + esc(e.message) + '). Αν άνοιξες το αρχείο απευθείας, τρέξε έναν τοπικό server: <code>python -m http.server</code></p>'; return; }
    // πέταλα
    const pet = $('#petals');
    pet.innerHTML = Array.from({ length: 14 }, (_, i) => `<span class="petal" style="left:${(i * 53) % 110}%;animation-duration:${9 + (i * 7) % 9}s;animation-delay:-${(i * 3.1) % 12}s;transform:scale(${.6 + (i % 4) * .15})"></span>`).join('');
    // χαρακτήρες
    const saved = store.get('char', Theme.d.characters[0].id);
    // χαρακτήρες ομαδοποιημένοι ανά universe
    const unis = Chars.unis();
    $('#chars').innerHTML = Chars.grid({ name: 'char', selected: saved });
    $('#botuni').innerHTML = '<option value="">Όλα τα universes</option>' + unis.map(u => `<option value="${esc(u)}">${esc(u)}</option>`).join('');
    $('#botuni').value = store.get('botuni', '');
    if (!document.querySelector('#chars input:checked')) document.querySelector('#chars input').checked = true;
    $('#name').value = store.get('name', '');
    $('#target').value = store.get('target', '1000');
    $('#chatter').checked = store.get('chatter', true);
    $('#level').value = store.get('level', 'normal');
    $('#speed').value = store.get('speed', '1.6');
    const room = new URLSearchParams(location.search).get('room') || (location.hash.match(/^#room-([A-Za-z]{4})$/) || [])[1];
    if (room) { $('#code').value = room.toUpperCase(); $('#net-note').textContent = 'Γράψε το όνομά σου και πάτα «Μπες».'; }
    if (!G.TichuNet.webrtcOK()) $('#net-note').textContent = netHint();

    App.ui = new GameUI(App);
    Emotes.init();
    Land.init();
    $('#btn-solo').onclick = () => Setup.open();
    $('#setup-go').onclick = () => { Land.enter(); Setup.go(); };
    $('#setup-back').onclick = () => show('menu');
    $('#setup-random').onclick = () => { Setup.seats = { 1: '', 2: '', 3: '' }; Setup.editing = null; Setup.save(); Setup.render(); };
    $('#btn-host').onclick = () => App.hostRoom();
    $('#btn-join').onclick = () => { Land.enter(); App.join(); };
    $('#code').addEventListener('keydown', e => { if (e.key === 'Enter') App.join(); });
    $('#btn-start').onclick = () => { Land.enter(); App.host && App.host.start(+$('#target').value); };
    $('#btn-shuffle').onclick = () => App.host && App.host.shuffleTeams();
    $('#btn-leave').onclick = () => App.reset();
    $('#btn-copy').onclick = async () => {
      const url = location.origin + location.pathname + '?room=' + $('#room-code').textContent;
      try { await navigator.clipboard.writeText(url); toast('Ο σύνδεσμος αντιγράφηκε'); } catch (e) { toast(url); }
    };
    const rules = async () => {
      let md = '';
      try { const r = await fetch('content/rules.md', { cache: 'no-cache' }); md = await r.text(); } catch (e) { md = 'Δεν φορτώθηκαν οι κανόνες.'; }
      modal(window.marked ? marked.parse(md) : '<pre>' + esc(md) + '</pre>');
    };
    $('#btn-rules').onclick = rules;
    $('#b-rules').onclick = rules;
    $('#modal-close').onclick = closeModal;
    $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
    $('#b-exit').onclick = () => {
      Land.exit();
      modal(`<h2>Έξοδος από το παιχνίδι;</h2><p>${App.host && App.host.peer ? 'Είσαι ο οικοδεσπότης — το δωμάτιο θα κλείσει για όλους.' : 'Η παρτίδα θα χαθεί.'}</p>
        <div class="row"><button class="btn" id="x-no">Μένω</button><button class="btn primary" id="x-yes">Έξοδος</button></div>`);
      $('#x-no').onclick = closeModal;
      $('#x-yes').onclick = () => { closeModal(); App.reset(); };
    };
    // μουσική
    Music.init();
    Vol.init();
    Bg.init();
    // ο browser επιτρέπει ήχο μόνο μετά από κλικ: ξεκίνα τη μουσική στο πρώτο κλικ αν είναι ανοιχτή
    // μουσική από την αρχή: δοκιμάζει αμέσως, κι αν ο browser το μπλοκάρει, ξεκινά με το πρώτο άγγιγμα/πλήκτρο
    Music.start();
    const kick = () => { Sfx.init(); if (Music.on && !Music.playing()) Music.start(); if (Music.playing()) { removeEventListener('pointerdown', kick, true); removeEventListener('keydown', kick, true); } };
    addEventListener('pointerdown', kick, true); addEventListener('keydown', kick, true);
    // η μουσική ακολουθεί την καρτέλα που βλέπεις (στις άλλες σταματά)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) Music.start(); });
    document.addEventListener('keydown', e => {
      if ($('#game').hidden || e.target.matches('input')) return;
      if (e.key === 'p' || e.key === 'P') $('#b-pass').disabled || $('#b-pass').click();
      if (e.key === 'h' || e.key === 'H') $('#b-hint').disabled || $('#b-hint').click();
    });
  }

  G.TichuApp = App;
  document.addEventListener('DOMContentLoaded', boot);
})(window);
