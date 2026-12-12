// bot.js — Bots με στυλ (data/bots.json) και επίπεδα δυσκολίας.
// Βλέπουν ΜΟΝΟ το view της θέσης τους (το χέρι τους + δημόσια πληροφορία) — δεν «κλέβουν».
//  • Εύκολα/Κανονικά: κανόνες (heuristics) με τις παραμέτρους του στυλ.
//  • Δύσκολα: επιπλέον Monte Carlo — μοιράζει τυχαία τα άγνωστα φύλλα (μετρώντας ό,τι έχει παιχτεί
//    και ό,τι έδωσε στην ανταλλαγή), παίζει γρήγορα τον γύρο ως το τέλος για κάθε υποψήφια κίνηση
//    και διαλέγει αυτή με το καλύτερο μέσο αποτέλεσμα πόντων.
(function (G) {
  'use strict';
  const T = G.Tichu;
  const card = id => T.BY_ID[id];
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  const DEFAULTS = { grand: 0.66, tichu: 0.62, save: 0.6, respect: 1, bombDanger: 2, bombFun: 0, dog: 3, lenWeight: 2.2, noise: 0, wish: 'high', talk: 1 };
  const BUILTIN_LEVELS = { easy: { noise: 6, respect: 0.85, bombDanger: 0, tichuAdd: 2.5 }, normal: {}, hard: { mc: true, samples: 28, budgetMs: 350 } };

  class Bot {
    constructor(style = 'balanced', level = 'normal') {
      const conf = Bot.CONF || {};
      const st = (conf.styles && conf.styles[style]) || {};
      const base = (conf.styles && conf.styles.balanced) || {};
      const lv = Object.assign({}, BUILTIN_LEVELS[level] || {}, (conf.levels || {})[level] || {});
      this.style = style; this.level = level; this.lv = lv;
      const p = this.p = Object.assign({}, DEFAULTS, base, st);
      if (lv.noise) p.noise += lv.noise;
      if (lv.respect != null) p.respect = Math.min(p.respect, lv.respect);
      if (lv.bombDanger != null) { p.bombDanger = Math.min(p.bombDanger, lv.bombDanger); p.bombFun = 0; }
      if (lv.tichuAdd) { p.tichu += lv.tichuAdd; p.grand += lv.tichuAdd; } // πιο δύσκολα δηλώνει
    }

    static async load(url = 'data/bots.json') {
      try { const r = await fetch(url, { cache: 'no-cache' }); if (r.ok) Bot.CONF = await r.json(); } catch (e) {}
    }
    static label(style) { const s = Bot.CONF && Bot.CONF.styles && Bot.CONF.styles[style]; return s ? s.label : ''; }

    static strength(hand) {
      let s = 0;
      const cnt = {};
      for (const c of hand) {
        if (c.sp === 'dragon' || c.sp === 'phoenix') s += 3;
        else if (c.sp === 'dog') s -= 1;
        else if (!c.sp) { if (c.rank === 14) s += 1.5; else if (c.rank === 13) s += 0.6; cnt[c.rank] = (cnt[c.rank] || 0) + 1; }
      }
      for (const k in cnt) if (cnt[k] === 4) s += 4;
      const lowSingles = Object.keys(cnt).filter(k => cnt[k] === 1 && +k < 9).length;
      return s - lowSingles * 0.5;
    }

    // Κόστος χρήσης ενός συνδυασμού (χαμηλό = καλό να παιχτεί)
    static cost(p, hand, lenWeight = 2.2) {
      let c = p.combo.rank;
      if (p.cards.some(x => x.sp === 'phoenix')) c += 9;
      if (p.cards.some(x => x.sp === 'dragon')) c += 14;
      if (p.cards.some(x => x.rank === 14 && !x.sp)) c += 3;
      const cnt = {};
      for (const x of hand) if (!x.sp) cnt[x.rank] = (cnt[x.rank] || 0) + 1;
      if (p.combo.type !== 'bomb' && p.cards.some(x => !x.sp && cnt[x.rank] === 4)) c += 12;
      return c - p.cards.length * lenWeight;
    }

    // ταξινόμηση κατά κόστος + «θόρυβο» του στυλ
    rank(plays, hand) {
      const n = this.p.noise;
      return plays.map(p => ({ p, k: Bot.cost(p, hand, this.p.lenWeight) + (n ? (Math.random() - 0.5) * n : 0) }))
        .sort((a, b) => a.k - b.k).map(x => x.p);
    }

    // Φτηνός έλεγχος: έχει κάτι να κάνει τώρα; (η ακριβή απόφαση γίνεται όταν έρθει η ώρα)
    wants(v) {
      const s = v.seat;
      if (v.phase === 'grand') return !v.grandDecided[s];
      if (v.phase === 'exchange') return !v.exchangeDone[s];
      if (v.phase !== 'play') return false;
      if (v.pendingDragon) return v.pendingDragon.seat === s;
      if (v.turn === s) return true;
      return !!this.outOfTurnBomb(v, v.hand.map(card));
    }

    decide(v) {
      const s = v.seat, hand = v.hand.map(card), partner = T.partnerOf(s), p = this.p;
      if (v.phase === 'grand') {
        if (v.grandDecided[s]) return null;
        return { type: 'grand', call: this.callOk(v, p.grand) };
      }
      if (v.phase === 'exchange') {
        if (v.exchangeDone[s]) return null;
        if (v.canTichu && this.callOk(v, p.tichu)) return { type: 'tichu' };
        return { type: 'exchange', give: this.pickExchange(hand, v) };
      }
      if (v.phase !== 'play') return null;
      if (v.pendingDragon) {
        if (v.pendingDragon.seat !== s) return null;
        const a = (s + 1) % 4, b = (s + 3) % 4;
        return { type: 'dragon', to: v.counts[a] >= v.counts[b] ? a : b };
      }
      if (v.turn !== s) return this.outOfTurnBomb(v, hand);
      // μετά την ανταλλαγή ξανακοιτάει το χέρι (με τα φύλλα που πήρε) πριν παίξει το πρώτο του φύλλο
      if (v.canTichu && this.callOk(v, p.tichu)) return { type: 'tichu' };
      return this.play(v, hand);
    }

    pickExchange(hand, v) {
      const cnt = {};
      for (const c of hand) if (!c.sp) cnt[c.rank] = (cnt[c.rank] || 0) + 1;
      const inBomb = c => !c.sp && cnt[c.rank] === 4;
      const val = c => (c.sp === 'dragon' ? 20 : c.sp === 'phoenix' ? 19 : c.sp === 'mahjong' ? 1.5 : c.sp === 'dog' ? 0 : c.rank);
      const sorted = hand.filter(c => !inBomb(c)).sort((a, b) => val(a) - val(b));
      const iCalled = !!(v.calls && v.calls[v.seat]);
      const forPartner = iCalled ? sorted.find(c => !c.sp && c.rank < 10) || sorted[0]
        : [...sorted].reverse().find(c => c.sp !== 'dragon' && c.sp !== 'phoenix') || sorted[sorted.length - 1];
      const rest = sorted.filter(c => c !== forPartner && c.sp !== 'mahjong');
      const pool = rest.length >= 2 ? rest : sorted.filter(c => c !== forPartner);
      const right = pool[0], left = pool.find(c => c !== right);
      return [right.id, forPartner.id, left.id];
    }

    chooseWish(hand) {
      if (this.p.wish === 'random') return 2 + Math.floor(Math.random() * 13);
      for (let r = 14; r >= 2; r--) if (!hand.some(c => !c.sp && c.rank === r)) return r;
      return 0;
    }

    toAction(p, hand) {
      const a = { type: 'play', ids: p.cards.map(c => c.id) };
      if (p.cards.some(c => c.sp === 'mahjong')) a.wish = this.chooseWish(hand.filter(c => !p.cards.includes(c)));
      return a;
    }

    outOfTurnBomb(v, hand) {
      const t = v.trick;
      if (!t || !t.top || T.team(t.topSeat) === T.team(v.seat)) return null;
      const n = v.counts[t.topSeat];
      const danger = n <= this.p.bombDanger || (v.calls[t.topSeat] && n <= this.p.bombDanger + 3);
      const fun = this.p.bombFun && Math.random() < this.p.bombFun * 0.3; // ανά ευκαιρία, ώστε να μη βομβαρδίζει συνέχεια
      if (!danger && !fun) return null;
      const bombs = T.legalPlays(hand, t.top, null).plays.filter(p => p.combo.type === 'bomb');
      if (!bombs.length) return null;
      bombs.sort((a, b) => a.combo.rank - b.combo.rank);
      return this.toAction(bombs[0], hand);
    }

    play(v, hand) {
      const s = v.seat, partner = T.partnerOf(s), p = this.p;
      const top = v.trick ? v.trick.top : null;
      const { plays, forced } = T.legalPlays(hand, top, v.wish);
      if (!plays.length) return { type: 'pass' };
      const full = plays.find(x => x.cards.length === hand.length);
      if (full) return this.toAction(full, hand);
      const normal = this.rank(plays.filter(x => x.combo.type !== 'bomb' && x.combo.type !== 'dog'), hand);
      const bombs = plays.filter(x => x.combo.type === 'bomb').sort((a, b) => a.combo.rank - b.combo.rank);
      const dog = plays.find(x => x.combo.type === 'dog');
      if (this.lv.mc) {
        const cands = [];
        if (!top) { normal.slice(0, 6).forEach(x => cands.push(x)); if (dog) cands.push(dog); if (!normal.length && bombs.length) cands.push(bombs[0]); }
        else { normal.slice(0, 5).forEach(x => cands.push(x)); if (bombs.length) cands.push(bombs[0]); }
        const acts = cands.map(x => this.toAction(x, hand));
        if (top && !forced) acts.push({ type: 'pass' });
        if (acts.length) return this.mcChoose(v, acts);
      }
      const oppMin = Math.min(...[1, 3].map(d => v.counts[(s + d) % 4]).filter(n => n > 0));
      if (!top) {
        const partnerIn = v.counts[partner] > 0;
        if (dog && partnerIn && !forced && (v.calls[partner] || Bot.strength(hand) < p.dog || hand.length <= 4)) return this.toAction(dog, hand);
        const pool = normal.length ? normal : plays.filter(x => x.combo.type !== 'dog');
        return this.toAction((pool.length ? pool : plays)[0], hand);
      }
      if (v.trick.topSeat === partner && !forced && Math.random() < p.respect) return { type: 'pass' };
      // κίνδυνος: αντίπαλος σχεδόν έξω, ή αντίπαλος με Τίτσου που πλησιάζει να βγει
      const danger = oppMin <= 2 || (v.calls[v.trick.topSeat] && v.counts[v.trick.topSeat] <= 7);
      if (normal.length) {
        const best = normal[0];
        const pricey = best.cards.some(c => c.sp === 'dragon' || c.sp === 'phoenix');
        if (!forced && pricey && !danger && hand.length > 4 && Math.random() < p.save) return { type: 'pass' };
        return this.toAction(best, hand);
      }
      if (bombs.length && (danger || forced || Math.random() < p.bombFun)) return this.toAction(bombs[0], hand);
      if (forced) return this.toAction(plays[0], hand);
      return { type: 'pass' };
    }

    // ---------- Πιθανότητα να βγει πρώτος (για Τίτσου / Μεγάλο Τίτσου) ----------
    // Μοιράζει τυχαία τα υπόλοιπα φύλλα, παίζει τον γύρο ως το τέλος και μετράει πόσες φορές βγήκε πρώτο.
    static winChance(myIds, seat, samples = 40) {
      const known = new Set(myIds);
      const rest = T.DECK.map(c => c.id).filter(id => !known.has(id));
      const policy = Bot._fast || (Bot._fast = new Bot('balanced', 'normal'));
      let first = 0, n = 0;
      for (let k = 0; k < samples; k++) {
        for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
        const pool = rest.slice(), hands = [[], [], [], []];
        hands[seat] = myIds.concat(pool.splice(0, 14 - myIds.length));
        for (let s = 0; s < 4; s++) if (s !== seat) hands[s] = pool.splice(0, 14);
        const turn = hands.findIndex(h => h.includes('mahjong'));
        const g = T.Game.fromView({ target: 1000, scores: [0, 0], round: 1, calls: [null, null, null, null], pileIds: [[], [], [], []],
          finish: [], trick: null, turn, wish: null, played: [] }, hands);
        Bot.rollout(g, policy);
        if (!g.finish.length) continue;
        n++;
        if (g.finish[0] === seat) first++;
      }
      return n ? first / n : 0;
    }

    // Μία φορά ανά χέρι (cache), γιατί το decide μπορεί να κληθεί ξανά για το ίδιο χέρι
    // Όριο για δήλωση: αν έχει ήδη δηλώσει αντίπαλος, θέλει πολύ καλύτερο χέρι
    callOk(v, thr) {
      const s = v.seat;
      if (v.calls[T.partnerOf(s)]) return false;
      const opp = v.calls[(s + 1) % 4] || v.calls[(s + 3) % 4];
      return this.chance(v) >= thr + (opp ? 0.15 : 0);
    }

    chance(v) {
      const key = v.round + ':' + v.hand.slice().sort().join(',');
      if (this._ck !== key) { this._ck = key; this._cv = Bot.winChance(v.hand, v.seat, this.lv.tichuSamples || 40); }
      return this._cv;
    }

    // ---------- Monte Carlo (επίπεδο «Δύσκολα») ----------
    // Τυχαίο μοίρασμα των άγνωστων φύλλων, συνεπές με ό,τι ξέρει το bot.
    determinize(v) {
      const me = v.seat;
      const known = new Set(v.hand.concat(v.played));
      const fixed = [[], [], [], []];
      if (v.gave) v.gave.forEach((id, i) => { const to = (me + 1 + i) % 4; if (!known.has(id)) { fixed[to].push(id); known.add(id); } });
      const pool = T.DECK.map(c => c.id).filter(id => !known.has(id));
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
      const hands = [[], [], [], []];
      for (let s = 0; s < 4; s++) {
        if (s === me) { hands[s] = v.hand.slice(); continue; }
        const need = v.counts[s] - fixed[s].length;
        if (need < 0) return null;
        hands[s] = fixed[s].concat(pool.splice(0, need));
      }
      return pool.length === 0 ? hands : null;
    }

    static rollout(g, policy) {
      for (let n = 0; g.phase === 'play' && n < 300; n++) {
        const s = g.pendingDragon ? g.pendingDragon.seat : g.turn;
        if (s == null) break;
        const a = policy.decide(g.view(s)) || { type: 'pass' };
        if (!g.act(s, a).ok) {
          const top = g.trick ? g.trick.top : null;
          const lp = T.legalPlays(g.hands[s], top, g.wish).plays;
          if (!lp.length || !g.act(s, { type: 'play', ids: lp[0].cards.map(c => c.id) }).ok) g.act(s, { type: 'pass' });
        }
      }
      return g;
    }

    mcChoose(v, acts) {
      if (acts.length === 1) return acts[0];
      const t0 = now(), team = T.team(v.seat);
      const policy = Bot._fast || (Bot._fast = new Bot('balanced', 'normal'));
      const sum = acts.map(() => 0), cnt = acts.map(() => 0);
      for (let k = 0; k < (this.lv.samples || 24); k++) {
        if (k > 3 && now() - t0 > (this.lv.budgetMs || 300)) break;
        const hands = this.determinize(v);
        if (!hands) break;
        acts.forEach((a, i) => {
          const g = T.Game.fromView(v, hands);
          if (!g.act(v.seat, a).ok) return;
          Bot.rollout(g, policy);
          if (!g.roundPts) return;
          sum[i] += g.roundPts.total[team] - g.roundPts.total[1 - team];
          cnt[i]++;
        });
      }
      let best = 0, bestV = -Infinity;
      acts.forEach((a, i) => { if (cnt[i]) { const val = sum[i] / cnt[i]; if (val > bestV) { bestV = val; best = i; } } });
      return acts[best];
    }
  }

  G.TichuBot = Bot;
})(typeof window !== 'undefined' ? window : globalThis);
