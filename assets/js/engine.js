// engine.js — Κανόνες Tichu (καθαρή λογική, χωρίς DOM). Τρέχει σε browser και σε node.
// Ο host κρατάει ένα Game· οι clients χρησιμοποιούν μόνο τις στατικές συναρτήσεις (analyze, legalPlays).
(function (G) {
  'use strict';
  const SUITS = ['jade', 'sword', 'pagoda', 'star'];
  const team = s => s % 2;
  const partnerOf = s => (s + 2) % 4;

  function makeDeck() {
    const d = [];
    for (const s of SUITS) for (let r = 2; r <= 14; r++) d.push({ id: s + '-' + r, suit: s, rank: r });
    d.push({ id: 'mahjong', suit: 'special', rank: 1, sp: 'mahjong' });
    d.push({ id: 'dog', suit: 'special', rank: 0, sp: 'dog' });
    d.push({ id: 'phoenix', suit: 'special', rank: 0, sp: 'phoenix' });
    d.push({ id: 'dragon', suit: 'special', rank: 15, sp: 'dragon' });
    return d;
  }
  const DECK = makeDeck();
  const BY_ID = Object.fromEntries(DECK.map(c => [c.id, c]));

  function points(c) {
    if (c.sp === 'dragon') return 25;
    if (c.sp === 'phoenix') return -25;
    if (c.sp) return 0;
    return c.rank === 5 ? 5 : (c.rank === 10 || c.rank === 13) ? 10 : 0;
  }
  const sumPts = cards => cards.reduce((a, c) => a + points(c), 0);

  function consecutive(keys) {
    for (let i = 1; i < keys.length; i++) if (keys[i] !== keys[i - 1] + 1) return false;
    return true;
  }

  // ranks: αριθμοί (mahjong = 1). real: τα πραγματικά φύλλα (μόνο όταν ΔΕΝ υπάρχει φοίνικας → μπορεί να είναι βόμβα)
  function classify(ranks, real) {
    const n = ranks.length;
    const cnt = new Map();
    for (const r of ranks) cnt.set(r, (cnt.get(r) || 0) + 1);
    const keys = [...cnt.keys()].sort((a, b) => a - b);
    const hasOne = cnt.has(1);
    if (n === 2) return keys.length === 1 && !hasOne ? { type: 'pair', rank: keys[0], len: 2 } : null;
    if (n === 3) return keys.length === 1 && !hasOne ? { type: 'triple', rank: keys[0], len: 3 } : null;
    if (n === 4 && keys.length === 1 && !hasOne) return real ? { type: 'bomb', rank: keys[0], len: 4 } : null;
    if (n === 5 && keys.length === 2 && !hasOne) {
      const [a, b] = keys, ca = cnt.get(a), cb = cnt.get(b);
      if (ca === 3 && cb === 2) return { type: 'fullhouse', rank: a, len: 5 };
      if (cb === 3 && ca === 2) return { type: 'fullhouse', rank: b, len: 5 };
    }
    if (n >= 4 && n % 2 === 0 && !hasOne && keys.every(k => cnt.get(k) === 2) && consecutive(keys))
      return { type: 'pairs', rank: keys[keys.length - 1], len: n };
    if (n >= 5 && keys.length === n && consecutive(keys)) {
      const top = keys[n - 1];
      if (real && real.every(c => !c.sp && c.suit === real[0].suit)) return { type: 'bomb', sf: true, rank: top, len: n };
      return { type: 'straight', rank: top, len: n };
    }
    return null;
  }

  const bombPower = c => (c.sf ? 1000 + c.len * 20 + c.rank : c.rank);

  function beats(c, prev) {
    if (!prev) return true;
    if (c.type === 'dog' || prev.type === 'dog') return false;
    if (c.type === 'bomb') return prev.type !== 'bomb' || bombPower(c) > bombPower(prev);
    if (prev.type === 'bomb') return false;
    return c.type === prev.type && c.len === prev.len && c.rank > prev.rank;
  }

  // Επιστρέφει τον καλύτερο συνδυασμό (που κερδίζει το prev, αν δοθεί) ή null.
  function analyze(cards, prev) {
    const n = cards.length;
    if (!n) return null;
    let opts = [];
    if (n === 1) {
      const c = cards[0];
      if (c.sp === 'dog') opts = [{ type: 'dog', rank: 0, len: 1 }];
      else if (c.sp === 'phoenix') {
        if (prev && prev.type === 'single' && prev.rank >= 15) return null;
        const base = prev && prev.type === 'single' ? prev.rank : 1;
        opts = [{ type: 'single', rank: base + 0.5, len: 1, phoenix: true }];
      } else opts = [{ type: 'single', rank: c.rank, len: 1 }];
    } else {
      if (cards.some(c => c.sp === 'dog' || c.sp === 'dragon')) return null;
      const ph = cards.filter(c => c.sp === 'phoenix').length;
      if (ph > 1) return null;
      const real = cards.filter(c => c.sp !== 'phoenix');
      const rr = real.map(c => c.rank);
      if (ph) { for (let r = 2; r <= 14; r++) { const o = classify(rr.concat(r), null); if (o) opts.push(o); } }
      else { const o = classify(rr, real); if (o) opts.push(o); }
    }
    if (prev) opts = opts.filter(o => beats(o, prev));
    if (!opts.length) return null;
    opts.sort((a, b) => b.rank - a.rank);
    return opts[0];
  }

  // Όλα τα πιθανά «σχήματα» από ένα χέρι (αντιπροσωπευτικά φύλλα ανά αξία + όλες οι κέντες χρώματος).
  function allPlays(hand) {
    const out = [], byRank = new Map();
    let ph = null, mj = null;
    for (const c of hand) {
      if (c.sp === 'phoenix') ph = c;
      else if (c.sp === 'dog' || c.sp === 'dragon') continue;
      else { if (c.sp === 'mahjong') mj = c; if (!byRank.has(c.rank)) byRank.set(c.rank, []); byRank.get(c.rank).push(c); }
    }
    const g = r => byRank.get(r) || [];
    const R = [...byRank.keys()].filter(r => r >= 2).sort((a, b) => a - b);
    for (const c of hand) out.push([c]);
    for (const r of R) {
      const a = g(r);
      if (a.length >= 2) out.push(a.slice(0, 2));
      if (ph) out.push([a[0], ph]);
      if (a.length >= 3) out.push(a.slice(0, 3));
      if (ph && a.length >= 2) out.push([a[0], a[1], ph]);
      if (a.length === 4) out.push(a.slice());
    }
    for (const t of R) for (const p of R) {
      if (t === p) continue;
      const at = g(t), ap = g(p);
      if (at.length >= 3 && ap.length >= 2) out.push([...at.slice(0, 3), ...ap.slice(0, 2)]);
      if (ph && at.length >= 2 && at.length < 3 && ap.length >= 2) out.push([...at.slice(0, 2), ph, ...ap.slice(0, 2)]);
      if (ph && at.length >= 3 && ap.length === 1) out.push([...at.slice(0, 3), ap[0], ph]);
    }
    for (let st = 2; st <= 13; st++) {
      let used = false; const cs = [];
      for (let r = st; r <= 14; r++) {
        const a = g(r);
        if (a.length >= 2) cs.push(a[0], a[1]);
        else if (a.length === 1 && ph && !used) { cs.push(a[0], ph); used = true; }
        else break;
        if (r > st) out.push(cs.slice());
      }
    }
    const has = r => (r === 1 ? !!mj : g(r).length > 0);
    const pick = r => (r === 1 ? mj : g(r)[0]);
    for (let st = 1; st <= 10; st++) {
      let gap = false; const cs = [];
      for (let r = st; r <= 14; r++) {
        if (has(r)) cs.push(pick(r));
        else if (ph && !gap && r !== 1) { cs.push(ph); gap = true; }
        else break;
        if (cs.length >= 5) out.push(cs.slice());
      }
    }
    for (const s of SUITS) {
      const sr = new Map();
      for (const c of hand) if (c.suit === s) sr.set(c.rank, c);
      for (let st = 2; st <= 10; st++) {
        const cs = [];
        for (let r = st; r <= 14 && sr.has(r); r++) { cs.push(sr.get(r)); if (cs.length >= 5) out.push(cs.slice()); }
      }
    }
    const seen = new Set(), res = [];
    for (const cs of out) {
      const k = cs.map(c => c.id).sort().join(',');
      if (!seen.has(k)) { seen.add(k); res.push(cs); }
    }
    return res;
  }

  const hasWish = (cards, wish) => cards.some(c => !c.sp && c.rank === wish);

  // Νόμιμες κινήσεις δεδομένου του φύλλου στο τραπέζι και της ευχής. forced = πρέπει να παίξει την ευχή.
  function legalPlays(hand, top, wish) {
    let plays = allPlays(hand).map(cards => ({ cards, combo: analyze(cards, top) })).filter(p => p.combo);
    if (wish && hasWish(hand, wish)) {
      const w = plays.filter(p => hasWish(p.cards, wish));
      if (w.length) return { plays: w, forced: true };
    }
    return { plays, forced: false };
  }

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  class Game {
    constructor(opts = {}) {
      this.target = opts.target || 1000;
      this.scores = [0, 0];
      this.history = [];
      this.round = 0;
      this.seq = 0;
      this.events = [];
      this.startRound();
    }

    ev(e) { e.seq = ++this.seq; this.events.push(e); if (this.events.length > 30) this.events.shift(); }
    active(s) { return this.hands[s].length > 0; }
    nextActive(s) { for (let i = 1; i <= 4; i++) { const t = (s + i) % 4; if (this.active(t)) return t; } return s; }

    startRound() {
      this.round++;
      const deck = shuffle(DECK.slice());
      this.hands = [0, 1, 2, 3].map(i => deck.slice(i * 14, i * 14 + 8));
      this.rest = [0, 1, 2, 3].map(i => deck.slice(i * 14 + 8, i * 14 + 14));
      this.phase = 'grand';
      this.grandDecided = [false, false, false, false];
      this.calls = [null, null, null, null];
      this.played = [false, false, false, false];
      this.exchange = [null, null, null, null];
      this.received = [null, null, null, null];
      this.piles = [[], [], [], []];
      this.finish = [];
      this.trick = null;
      this.turn = null;
      this.wish = null;
      this.pendingDragon = null;
      this.roundPts = null;
      this.playedIds = [];
      this.ev({ k: 'round', n: this.round });
    }

    canTichu(s) { return (this.phase === 'exchange' || this.phase === 'play') && !this.calls[s] && !this.played[s] && this.hands[s].length === 14; }

    act(s, a) {
      try { const err = this._act(s, a); return err ? { ok: false, err } : { ok: true }; }
      catch (e) { return { ok: false, err: String(e.message || e) }; }
    }

    _act(s, a) {
      const P = this.phase;
      switch (a.type) {
        case 'grand':
          if (P !== 'grand' || this.grandDecided[s]) return 'Όχι τώρα';
          this.grandDecided[s] = true;
          if (a.call) { this.calls[s] = 'grand'; this.ev({ k: 'tichu', seat: s, grand: true }); }
          if (this.grandDecided.every(Boolean)) {
            for (let i = 0; i < 4; i++) this.hands[i] = this.hands[i].concat(this.rest[i]);
            this.phase = 'exchange';
          }
          return;
        case 'tichu':
          if (!this.canTichu(s)) return 'Δεν μπορείς να πεις Τίτσου τώρα';
          this.calls[s] = 'tichu'; this.ev({ k: 'tichu', seat: s });
          return;
        case 'exchange': {
          if (P !== 'exchange' || this.exchange[s]) return 'Όχι τώρα';
          const ids = a.give || [];
          if (ids.length !== 3 || new Set(ids).size !== 3) return 'Διάλεξε 3 φύλλα';
          if (!ids.every(id => this.hands[s].some(c => c.id === id))) return 'Λάθος φύλλα';
          this.exchange[s] = ids.slice();
          if (this.exchange.every(Boolean)) this._doExchange();
          return;
        }
        case 'play': return this._play(s, a);
        case 'pass': return this._pass(s);
        case 'dragon': {
          const pd = this.pendingDragon;
          if (P !== 'play' || !pd || pd.seat !== s) return 'Όχι τώρα';
          if (team(a.to) === team(s)) return 'Ο δράκος πάει σε αντίπαλο';
          this.piles[a.to].push(...pd.cards);
          this.pendingDragon = null;
          this.ev({ k: 'dragon', seat: s, to: a.to });
          this.turn = this.active(s) ? s : this.nextActive(s);
          return;
        }
        case 'next':
          if (P !== 'roundEnd') return 'Όχι τώρα';
          this.startRound();
          return;
      }
      return 'Άγνωστη κίνηση';
    }

    _doExchange() {
      const gives = this.exchange.map((ids, s) => ids.map(id => this.hands[s].find(c => c.id === id)));
      this.received = [[], [], [], []];
      for (let s = 0; s < 4; s++) this.hands[s] = this.hands[s].filter(c => !this.exchange[s].includes(c.id));
      for (let s = 0; s < 4; s++) {
        // give[0] → δεξιά (s+1), give[1] → συμπαίκτης (s+2), give[2] → αριστερά (s+3)
        gives[s].forEach((c, i) => { const to = (s + 1 + i) % 4; this.hands[to].push(c); this.received[to].push({ from: s, id: c.id }); });
      }
      this.phase = 'play';
      this.turn = this.hands.findIndex(h => h.some(c => c.sp === 'mahjong'));
      this.ev({ k: 'exchanged' });
    }

    _play(s, a) {
      if (this.phase !== 'play' || this.pendingDragon) return 'Όχι τώρα';
      const hand = this.hands[s];
      const ids = a.ids || [];
      if (!ids.length || new Set(ids).size !== ids.length) return 'Διάλεξε φύλλα';
      const cards = ids.map(id => hand.find(c => c.id === id));
      if (cards.some(c => !c)) return 'Δεν έχεις αυτά τα φύλλα';
      const top = this.trick ? this.trick.top : null;
      const combo = analyze(cards, top);
      if (!combo) return top ? 'Δεν κερδίζει το τραπέζι' : 'Μη έγκυρος συνδυασμός';
      if (s !== this.turn) {
        if (combo.type !== 'bomb' || !top) return 'Δεν είναι η σειρά σου';
      }
      if (s === this.turn && this.wish) {
        const lp = legalPlays(hand, top, this.wish);
        if (lp.forced && !hasWish(cards, this.wish)) return 'Πρέπει να εκπληρώσεις την ευχή (' + rankLabel(this.wish) + ')';
      }
      // εφαρμογή
      this.hands[s] = hand.filter(c => !ids.includes(c.id));
      this.played[s] = true;
      this.playedIds.push(...ids);
      if (!this.trick) this.trick = { plays: [], top: null, topSeat: null, passed: [] };
      this.trick.plays.push({ seat: s, ids: ids.slice(), combo });
      this.trick.top = combo; this.trick.topSeat = s; this.trick.passed = [];
      this.ev({ k: 'play', seat: s, ids: ids.slice(), combo });
      if (this.wish && hasWish(cards, this.wish)) { this.ev({ k: 'wishDone', rank: this.wish }); this.wish = null; }
      if (cards.some(c => c.sp === 'mahjong') && a.wish >= 2 && a.wish <= 14) { this.wish = a.wish; this.ev({ k: 'wish', seat: s, rank: a.wish }); }
      if (!this.hands[s].length) { this.finish.push(s); this.ev({ k: 'out', seat: s, place: this.finish.length }); }
      const f = this.finish;
      if (f.length === 3 || (f.length === 2 && team(f[0]) === team(f[1]))) { this._endRound(); return; }
      if (combo.type === 'dog') {
        this.piles[s].push(...this._trickCards());
        this.trick = null;
        const p = partnerOf(s);
        this.turn = this.active(p) ? p : this.nextActive(p);
        this.ev({ k: 'dog', seat: s, to: this.turn });
        return;
      }
      this.turn = this.nextActive(s);
    }

    _pass(s) {
      if (this.phase !== 'play' || this.pendingDragon || s !== this.turn) return 'Όχι τώρα';
      if (!this.trick) return 'Ξεκινάς εσύ — δεν γίνεται πάσο';
      if (this.wish && legalPlays(this.hands[s], this.trick.top, this.wish).forced) return 'Πρέπει να εκπληρώσεις την ευχή (' + rankLabel(this.wish) + ')';
      const t = this.trick;
      t.passed.push(s);
      this.ev({ k: 'pass', seat: s });
      const others = [0, 1, 2, 3].filter(x => x !== t.topSeat && this.active(x)).length;
      if (t.passed.length >= others) this._trickWon(t.topSeat);
      else this.turn = this.nextActive(s);
    }

    _trickCards() { return this.trick.plays.flatMap(p => p.ids.map(id => BY_ID[id])); }

    _trickWon(w) {
      const cards = this._trickCards();
      const top = this.trick.top;
      this.trick = null;
      this.ev({ k: 'trick', seat: w, pts: sumPts(cards) });
      if (top.type === 'single' && top.rank === 15) {
        this.pendingDragon = { seat: w, cards };
        this.turn = null;
        return;
      }
      this.piles[w].push(...cards);
      this.turn = this.active(w) ? w : this.nextActive(w);
    }

    _endRound() {
      const f = this.finish;
      if (this.trick) {
        const cards = this._trickCards(), w = this.trick.topSeat;
        if (this.trick.top.type === 'single' && this.trick.top.rank === 15) {
          const opp = [(w + 1) % 4, (w + 3) % 4].sort((a, b) => f.includes(b) - f.includes(a))[0];
          this.piles[opp].push(...cards);
        } else this.piles[w].push(...cards);
        this.trick = null;
      }
      const pts = [0, 0];
      const dbl = f.length >= 2 && team(f[0]) === team(f[1]);
      let last = null;
      if (dbl) pts[team(f[0])] += 200;
      else {
        last = [0, 1, 2, 3].find(s => !f.includes(s));
        pts[1 - team(last)] += sumPts(this.hands[last]);
        this.piles[f[0]].push(...this.piles[last]);
        this.piles[last] = [];
        for (let s = 0; s < 4; s++) pts[team(s)] += sumPts(this.piles[s]);
      }
      const bonus = [0, 0];
      for (let s = 0; s < 4; s++) if (this.calls[s]) {
        const v = this.calls[s] === 'grand' ? 200 : 100;
        bonus[team(s)] += f[0] === s ? v : -v;
      }
      const total = [pts[0] + bonus[0], pts[1] + bonus[1]];
      this.scores[0] += total[0]; this.scores[1] += total[1];
      this.roundPts = { cards: pts, bonus, total, dbl, finish: f.slice(), last, calls: this.calls.slice() };
      this.history.push({ round: this.round, total, scores: this.scores.slice() });
      this.turn = null;
      const over = Math.max(...this.scores) >= this.target && this.scores[0] !== this.scores[1];
      this.phase = over ? 'gameEnd' : 'roundEnd';
      this.ev({ k: 'roundEnd', total });
    }

    // Ανακατασκευή παιχνιδιού από ένα view + υποθετικά χέρια (για προσομοιώσεις Monte Carlo των bots)
    static fromView(v, hands) {
      const g = Object.create(Game.prototype);
      Object.assign(g, {
        target: v.target, scores: v.scores.slice(), history: [], round: v.round, seq: 0, events: [], phase: 'play',
        hands: hands.map(h => h.map(id => BY_ID[id])), rest: [[], [], [], []],
        grandDecided: [true, true, true, true], calls: v.calls.slice(), played: [true, true, true, true],
        exchange: [null, null, null, null], received: [null, null, null, null],
        piles: v.pileIds.map(p => p.map(id => BY_ID[id])), finish: v.finish.slice(),
        trick: v.trick ? { plays: v.trick.plays.map(p => ({ seat: p.seat, ids: p.ids.slice(), combo: p.combo })), top: v.trick.top, topSeat: v.trick.topSeat, passed: v.trick.passed.slice() } : null,
        turn: v.turn, wish: v.wish, pendingDragon: null, roundPts: null, playedIds: v.played.slice(),
      });
      return g;
    }

    // Τι βλέπει ο παίκτης s (τα χέρια των άλλων κρύβονται).
    view(s) {
      return {
        seat: s, phase: this.phase, round: this.round, target: this.target,
        hand: this.hands[s].map(c => c.id),
        counts: this.hands.map(h => h.length),
        calls: this.calls.slice(),
        grandDecided: this.grandDecided.slice(),
        exchangeDone: this.exchange.map(Boolean),
        received: this.received[s],
        canTichu: this.canTichu(s),
        trick: this.trick ? { plays: this.trick.plays, top: this.trick.top, topSeat: this.trick.topSeat, passed: this.trick.passed.slice() } : null,
        turn: this.turn, wish: this.wish,
        finish: this.finish.slice(),
        piles: this.piles.map(p => p.length),
        // δημόσια πληροφορία (όλοι τα είδαν): ό,τι παίχτηκε στον γύρο και ποιος πήρε ποιες λεβέ
        played: this.playedIds.slice(),
        pileIds: this.piles.map(p => p.map(c => c.id)),
        gave: this.exchange[s] ? this.exchange[s].slice() : null, // τι έδωσα εγώ στην ανταλλαγή
        pendingDragon: this.pendingDragon ? { seat: this.pendingDragon.seat } : null,
        scores: this.scores.slice(), history: this.history.slice(-12), roundPts: this.roundPts,
        events: this.events.slice(), seq: this.seq,
      };
    }
  }

  const RANK_LABEL = { 1: '1', 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '龍' };
  function rankLabel(r) { return RANK_LABEL[r] || String(r); }
  const TYPE_NAME = {
    single: 'Μονό', pair: 'Ζευγάρι', triple: 'Τρίο', fullhouse: 'Φουλ', straight: 'Κέντα',
    pairs: 'Συνεχόμενα ζευγάρια', bomb: 'ΒΟΜΒΑ', dog: 'Σκύλος',
  };
  function describe(c) {
    if (!c) return '';
    if (c.type === 'dog') return 'Σκύλος — η σειρά στον συμπαίκτη';
    if (c.type === 'single' && c.phoenix) return 'Φοίνικας (' + (c.rank === 1.5 ? 'μονό' : '+½') + ')';
    if (c.type === 'single' && c.rank === 15) return 'Δράκος';
    const n = c.type === 'bomb' ? (c.sf ? 'ΒΟΜΒΑ κέντα χρώματος' : 'ΒΟΜΒΑ καρέ') : TYPE_NAME[c.type];
    const extra = (c.type === 'straight' || c.type === 'pairs' || c.sf) ? ' ' + c.len + ' φύλλων' : '';
    return n + extra + ' · ' + rankLabel(Math.floor(c.rank));
  }

  G.Tichu = { SUITS, DECK, BY_ID, team, partnerOf, points, sumPts, analyze, beats, allPlays, legalPlays, Game, rankLabel, describe, hasWish };
})(typeof window !== 'undefined' ? window : globalThis);
