// hand.js — Χειρισμός φύλλων στο χέρι (Hearthstone-style).
//  • Tap: επιλογή/αποεπιλογή · Double-tap: όλα τα φύλλα ίδιας αξίας
//  • Σύρσιμο προς τα πάνω (σε [data-drop]): παίζει / δίνει τα επιλεγμένα
//  • Σύρσιμο οριζόντια μέσα στο χέρι: αλλάζει τη σειρά (χειροκίνητη ταξινόμηση)
//  • Πληκτρολόγιο: ←/→ εστίαση, Space επιλογή, Enter παίξε
// Μόνο transforms (GPU), τα στοιχεία ξαναχρησιμοποιούνται → ομαλά animations χωρίς re-render.
(function (G) {
  'use strict';
  const SPECIAL_ORDER = { dog: 0, mahjong: 1, phoenix: 15.5, dragon: 16 };
  const SUIT_ORDER = { special: 0, jade: 1, sword: 2, pagoda: 3, star: 4 };

  class HandController {
    constructor(root, opts) {
      this.root = root;
      this.render = opts.render;          // id -> HTMLElement (.card)
      this.onChange = opts.onChange || (() => {});
      this.onDrop = opts.onDrop || (() => false);
      this.onActivate = opts.onActivate || (() => {});
      this.els = new Map();
      this.order = [];
      this.sel = new Set();
      this.pos = new Map();
      this.sortMode = 'rank';
      this.enabled = true;
      this.focusIdx = -1;
      this.drag = null;
      this.lastTap = { id: null, t: 0 };
      this.hot = null;

      root.tabIndex = 0;
      root.addEventListener('pointerdown', e => this._down(e));
      root.addEventListener('keydown', e => this._key(e));
      root.addEventListener('contextmenu', e => e.preventDefault());
      this._ro = new ResizeObserver(() => this.layout());
      this._ro.observe(root);
    }

    static key(id, mode) {
      const c = G.Tichu.BY_ID[id];
      const r = c.sp ? SPECIAL_ORDER[c.sp] : c.rank;
      if (mode === 'suit') return SUIT_ORDER[c.suit] * 100 + r;
      return r * 10 + (SUIT_ORDER[c.suit] || 0);
    }

    sort(mode) {
      if (mode) this.sortMode = mode;
      if (this.sortMode !== 'manual') this.order.sort((a, b) => HandController.key(a, this.sortMode) - HandController.key(b, this.sortMode));
      this.layout();
    }

    // Ορίζει τα φύλλα του χεριού (diff: κρατάει όσα υπάρχουν, μπαίνουν νέα με animation)
    setCards(ids) {
      const want = new Set(ids);
      for (const [id, el] of this.els) if (!want.has(id)) { el.remove(); this.els.delete(id); this.sel.delete(id); this.pos.delete(id); }
      this.order = this.order.filter(id => want.has(id));
      const fresh = ids.filter(id => !this.els.has(id));
      const W = this.root.clientWidth, H = this.root.clientHeight;
      fresh.forEach((id, i) => {
        const el = this.render(id);
        el.dataset.id = id;
        el.style.transform = `translate3d(${W / 2}px,${H * 1.6}px,0) rotate(${(i % 2 ? 1 : -1) * 20}deg)`;
        el.style.transitionDelay = (i * 35) + 'ms';
        this.root.appendChild(el);
        this.els.set(id, el);
        if (this.sortMode === 'manual') this.order.push(id);
        else {
          const k = HandController.key(id, this.sortMode);
          const at = this.order.findIndex(o => HandController.key(o, this.sortMode) > k);
          at < 0 ? this.order.push(id) : this.order.splice(at, 0, id);
        }
      });
      if (fresh.length) {
        void this.root.offsetWidth; // force style flush ώστε να παίξει το transition
        setTimeout(() => fresh.forEach(id => { const el = this.els.get(id); if (el) el.style.transitionDelay = ''; }), 700);
      }
      this.layout();
      this.onChange(this.selected());
    }

    selected() { return this.order.filter(id => this.sel.has(id)); }
    select(ids) { this.sel = new Set(ids.filter(id => this.els.has(id))); this.layout(); this.onChange(this.selected()); }
    clear() { if (this.sel.size) this.select([]); }
    setEnabled(on) { this.enabled = on; this.root.classList.toggle('locked', !on); }
    rectOf(id) { const el = this.els.get(id); return el ? el.getBoundingClientRect() : null; }
    setMarks(fn) { for (const [id, el] of this.els) el.classList.toggle('dim', !!fn(id)); }

    metrics() {
      const first = this.els.values().next().value;
      const cw = first ? first.offsetWidth : 70, ch = first ? first.offsetHeight : 98;
      const W = this.root.clientWidth;
      const n = this.order.length;
      const spread = n > 1 ? Math.min(cw * 0.7, (W - cw - 8) / (n - 1)) : 0;
      const x0 = (W - (cw + spread * (n - 1))) / 2;
      return { cw, ch, W, n, spread, x0, lift: cw * 0.32 };
    }

    layout(skip) {
      const m = this.metrics();
      const mid = (m.n - 1) / 2, ang = Math.min(2.2, 24 / Math.max(m.n, 1)), bow = m.cw / 140;
      this.order.forEach((id, i) => {
        const t = i - mid;
        const p = { x: m.x0 + i * m.spread, y: m.lift + t * t * 0.55 * bow - (this.sel.has(id) ? m.lift : 0), r: t * ang };
        this.pos.set(id, p);
        const el = this.els.get(id);
        el.style.zIndex = i + 1;
        el.classList.toggle('sel', this.sel.has(id));
        el.classList.toggle('focus', i === this.focusIdx);
        if (skip && skip.has(id)) return;
        el.style.transform = `translate3d(${p.x}px,${p.y}px,0) rotate(${p.r}deg)`;
      });
      this._m = m;
    }

    // ---------- pointer ----------
    _down(e) {
      const el = e.target.closest('.card');
      if (!el || !this.enabled || e.button > 0 || this.drag) return;
      e.preventDefault();
      this.root.focus({ preventScroll: true });
      const id = el.dataset.id;
      el.setPointerCapture(e.pointerId);
      const d = this.drag = { id, el, pid: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false, group: null };
      const move = ev => this._move(ev);
      const up = ev => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); this._up(ev, ev.type === 'pointercancel'); };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    }

    _move(e) {
      const d = this.drag;
      if (!d || e.pointerId !== d.pid) return;
      const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
      if (!d.moved) {
        if (dx * dx + dy * dy < 64) return;
        d.moved = true;
        // πρόθεση: κάθετα = σήκωσε/παίξε, οριζόντια = άλλαξε σειρά (μόνο για ένα φύλλο)
        d.mode = Math.abs(dy) > Math.abs(dx) ? 'lift' : 'reorder';
        // στην ανταλλαγή (single) τραβιέται μόνο το φύλλο που έπιασες, όχι όλος ο επιλεγμένος συνδυασμός
        d.group = this.sel.has(d.id) && !this.single ? this.selected() : [d.id];
        // ο τραβηγμένος μπροστά
        d.group = [d.id, ...d.group.filter(x => x !== d.id)];
        d.base = { ...this.pos.get(d.id) };
        d.group.forEach((id, k) => { const el = this.els.get(id); el.classList.add('dragging'); el.style.zIndex = 200 - k; });
        this.root.classList.add('is-dragging');
      }
      const b = d.base;
      d.group.forEach((id, k) => {
        this.els.get(id).style.transform = `translate3d(${b.x + dx + k * 14}px,${b.y + dy + k * 4}px,0) rotate(${k * 4 - dx * 0.02}deg) scale(1.06)`;
      });
      // drop targets
      const zone = this._zoneAt(e.clientX, e.clientY);
      if (zone !== this.hot) { if (this.hot) this.hot.classList.remove('hot'); this.hot = zone; if (zone) zone.classList.add('hot'); }
      // reorder μέσα στο χέρι
      if (d.mode === 'reorder' && (zone || d.group.length > 1)) d.mode = 'lift';
      if (d.mode === 'reorder') {
        const r = this.root.getBoundingClientRect();
        if (e.clientY < r.top - 30) d.mode = 'lift';
        else {
          const m = this._m;
          const lx = e.clientX - r.left - m.cw / 2;
          const idx = Math.max(0, Math.min(m.n - 1, Math.round((lx - m.x0) / Math.max(m.spread, 1))));
          const cur = this.order.indexOf(d.id);
          if (idx !== cur) {
            this.order.splice(cur, 1); this.order.splice(idx, 0, d.id);
            this.sortMode = 'manual';
            this.layout(new Set([d.id]));
            this.root.dispatchEvent(new CustomEvent('sortmode', { detail: 'manual' }));
          }
        }
      }
    }

    _zoneAt(x, y) {
      for (const el of document.elementsFromPoint(x, y)) {
        if (this.root.contains(el)) continue;
        const z = el.closest('[data-drop]');
        if (z && !z.classList.contains('off')) return z;
      }
      return null;
    }

    _up(e, cancelled) {
      const d = this.drag;
      this.drag = null;
      this.root.classList.remove('is-dragging');
      if (!d) return;
      if (!d.moved) {
        if (cancelled) return;
        const now = performance.now();
        if (this.lastTap.id === d.id && now - this.lastTap.t < 320) { this._selectSameRank(d.id); this.lastTap = { id: null, t: 0 }; return; }
        this.lastTap = { id: d.id, t: now };
        this.sel.has(d.id) ? this.sel.delete(d.id) : this.sel.add(d.id);
        this.focusIdx = this.order.indexOf(d.id);
        this.layout();
        this.onChange(this.selected());
        return;
      }
      const zone = this.hot;
      if (zone) zone.classList.remove('hot');
      this.hot = null;
      d.group.forEach(id => { const el = this.els.get(id); if (el) el.classList.remove('dragging'); });
      let accepted = false;
      if (zone && !cancelled) accepted = this.onDrop(zone.dataset.drop, d.group, zone) === true;
      if (!accepted) this.layout();
    }

    _selectSameRank(id) {
      const c = G.Tichu.BY_ID[id];
      if (c.sp) return;
      const same = this.order.filter(x => { const k = G.Tichu.BY_ID[x]; return !k.sp && k.rank === c.rank; });
      const allOn = same.every(x => this.sel.has(x));
      same.forEach(x => allOn ? this.sel.delete(x) : this.sel.add(x));
      this.layout();
      this.onChange(this.selected());
    }

    _key(e) {
      if (!this.enabled || !this.order.length) return;
      const n = this.order.length;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        this.focusIdx = this.focusIdx < 0 ? 0 : (this.focusIdx + (e.key === 'ArrowRight' ? 1 : -1) + n) % n;
        this.layout(); e.preventDefault();
      } else if (e.key === ' ') {
        const id = this.order[this.focusIdx];
        if (id) { this.sel.has(id) ? this.sel.delete(id) : this.sel.add(id); this.layout(); this.onChange(this.selected()); }
        e.preventDefault();
      } else if (e.key === 'Enter') { this.onActivate(); e.preventDefault(); }
      else if (e.key === 'Escape') this.clear();
    }
  }

  G.HandController = HandController;
})(window);
