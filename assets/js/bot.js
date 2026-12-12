// bot.js — Απλός αλλά λογικός αντίπαλος. Βλέπει ΜΟΝΟ το view της θέσης του (δεν «κλέβει»).
(function (G) {
  'use strict';
  const T = G.Tichu;
  const card = id => T.BY_ID[id];

  class Bot {
    constructor(level = 1) { this.level = level; }

    static strength(hand) {
      let s = 0;
      const cnt = {};
      for (const c of hand) {
        if (c.sp === 'dragon' || c.sp === 'phoenix') s += 3;
        else if (c.sp === 'dog') s -= 1;
        else if (!c.sp) { if (c.rank === 14) s += 1.5; else if (c.rank === 13) s += 0.6; cnt[c.rank] = (cnt[c.rank] || 0) + 1; }
      }
      for (const k in cnt) if (cnt[k] === 4) s += 4;
      // πολλά χαμηλά μονά φύλλα = αδύναμο χέρι
      const lowSingles = Object.keys(cnt).filter(k => cnt[k] === 1 && +k < 9).length;
      return s - lowSingles * 0.5;
    }

    // Κόστος χρήσης ενός συνδυασμού (χαμηλό = καλό να παιχτεί)
    static cost(p, hand) {
      let c = p.combo.rank;
      const n = p.cards.length;
      if (p.cards.some(x => x.sp === 'phoenix')) c += 9;
      if (p.cards.some(x => x.sp === 'dragon')) c += 14;
      if (p.cards.some(x => x.rank === 14 && !x.sp)) c += 3;
      // σπάει καρέ;
      const cnt = {};
      for (const x of hand) if (!x.sp) cnt[x.rank] = (cnt[x.rank] || 0) + 1;
      if (p.combo.type !== 'bomb' && p.cards.some(x => !x.sp && cnt[x.rank] === 4)) c += 12;
      return c - n * 2.2;
    }

    decide(v) {
      const s = v.seat, hand = v.hand.map(card), partner = T.partnerOf(s);
      if (v.phase === 'grand') {
        if (v.grandDecided[s]) return null;
        return { type: 'grand', call: Bot.strength(hand) >= 6 && !v.calls[partner] };
      }
      if (v.phase === 'exchange') {
        if (v.exchangeDone[s]) return null;
        if (v.canTichu && !v.calls[partner] && Bot.strength(hand) >= 8.5) return { type: 'tichu' };
        return { type: 'exchange', give: this.pickExchange(hand, v) };
      }
      if (v.phase !== 'play') return null;
      if (v.pendingDragon) {
        if (v.pendingDragon.seat !== s) return null;
        const a = (s + 1) % 4, b = (s + 3) % 4;
        return { type: 'dragon', to: v.counts[a] >= v.counts[b] ? a : b };
      }
      if (v.turn !== s) return this.outOfTurnBomb(v, hand);
      if (v.canTichu && !v.calls[partner] && Bot.strength(hand) >= 9) return { type: 'tichu' };
      return this.play(v, hand);
    }

    pickExchange(hand, v) {
      const cnt = {};
      for (const c of hand) if (!c.sp) cnt[c.rank] = (cnt[c.rank] || 0) + 1;
      const inBomb = c => !c.sp && cnt[c.rank] === 4;
      const val = c => (c.sp === 'dragon' ? 20 : c.sp === 'phoenix' ? 19 : c.sp === 'mahjong' ? 1.5 : c.sp === 'dog' ? 0 : c.rank);
      const sorted = hand.filter(c => !inBomb(c)).sort((a, b) => val(a) - val(b));
      const iCalled = !!v.calls[v.seat];
      // στον συμπαίκτη: καλό φύλλο (όχι δράκο/φοίνικα), εκτός αν πάω για Τίτσου
      const forPartner = iCalled ? sorted.find(c => !c.sp && c.rank < 10) || sorted[0]
        : [...sorted].reverse().find(c => c.sp !== 'dragon' && c.sp !== 'phoenix') || sorted[sorted.length - 1];
      const rest = sorted.filter(c => c !== forPartner && c.sp !== 'mahjong');
      const pool = rest.length >= 2 ? rest : sorted.filter(c => c !== forPartner);
      const right = pool[0], left = pool.find(c => c !== right);
      return [right.id, forPartner.id, left.id];
    }

    chooseWish(hand) {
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
      const danger = v.counts[t.topSeat] <= 2 || (v.calls[t.topSeat] && v.counts[t.topSeat] <= 5);
      if (!danger) return null;
      const bombs = T.legalPlays(hand, t.top, null).plays.filter(p => p.combo.type === 'bomb');
      if (!bombs.length) return null;
      bombs.sort((a, b) => a.combo.rank - b.combo.rank);
      return this.toAction(bombs[0], hand);
    }

    play(v, hand) {
      const s = v.seat, partner = T.partnerOf(s);
      const top = v.trick ? v.trick.top : null;
      const { plays, forced } = T.legalPlays(hand, top, v.wish);
      if (!plays.length) return { type: 'pass' };
      const full = plays.find(p => p.cards.length === hand.length);
      if (full) return this.toAction(full, hand);
      const normal = plays.filter(p => p.combo.type !== 'bomb' && p.combo.type !== 'dog');
      const oppMin = Math.min(...[1, 3].map(d => v.counts[(s + d) % 4]).filter(n => n > 0));
      if (!top) {
        const dog = plays.find(p => p.combo.type === 'dog');
        const partnerIn = v.counts[partner] > 0;
        if (dog && partnerIn && !forced && (v.calls[partner] || Bot.strength(hand) < 3 || hand.length <= 4)) return this.toAction(dog, hand);
        let pool = normal.length ? normal : plays.filter(p => p.combo.type !== 'dog');
        if (!pool.length) pool = plays;
        pool.sort((a, b) => Bot.cost(a, hand) - Bot.cost(b, hand));
        return this.toAction(pool[0], hand);
      }
      const partnerTop = v.trick.topSeat === partner;
      if (partnerTop && !forced) return { type: 'pass' };
      const pool = normal.slice().sort((a, b) => Bot.cost(a, hand) - Bot.cost(b, hand));
      const danger = oppMin <= 2 || v.calls[v.trick.topSeat];
      if (pool.length) {
        const best = pool[0];
        const pricey = best.cards.some(c => c.sp === 'dragon' || c.sp === 'phoenix');
        if (!forced && pricey && !danger && hand.length > 4 && Math.random() < 0.6) return { type: 'pass' };
        return this.toAction(best, hand);
      }
      const bombs = plays.filter(p => p.combo.type === 'bomb');
      if (bombs.length && (danger || forced)) return this.toAction(bombs[0], hand);
      if (forced) return this.toAction(plays[0], hand);
      return { type: 'pass' };
    }
  }

  G.TichuBot = Bot;
})(typeof window !== 'undefined' ? window : globalThis);
