// chatter.js — Οι ατάκες των bots. Τρέχει στον Host (βλέπει όλη την κατάσταση) και στέλνει {t:'say'} σε όλους.
// Οι φράσεις είναι στο data/phrases.json (ανά χαρακτήρα, με fallback στο "default").
(function (G) {
  'use strict';
  const T = G.Tichu;
  const pick = a => a[Math.floor(Math.random() * a.length)];

  // Οι αφορμές του παιχνιδιού αντιστοιχίζονται σε 6 κατηγορίες ατακών (+ χαιρετισμό)
  const CAT = {
    greet: 'greet', slow: 'slow', slow2: 'slow',
    overtakePartner: 'partnerHit', bombPartner: 'partnerHit',
    passedDanger: 'mistake', dragonWrong: 'mistake',
    tichuCall: 'tease', tichuFail: 'tease',
    beaten: 'ouch', bombed: 'ouch',
    outFirst: 'brag', myBomb: 'brag', myDragon: 'brag', doubleWin: 'brag', tichuSuccess: 'brag',
    chatReply: 'chatReply',
  };
  const cat = k => CAT[k] || k;

  class Chatter {
    constructor(host) {
      this.host = host;
      this.enabled = true;
      this.last = 0;                 // κοινό cooldown: να μη μιλάνε όλοι μαζί
      this.per = [0, 0, 0, 0];       // cooldown ανά bot
      this.slowT = null;
      this.slowKey = null;
    }

    static async load(url = 'data/phrases.json') {
      try { const r = await fetch(url, { cache: 'no-cache' }); Chatter.P = r.ok ? await r.json() : {}; }
      catch (e) { Chatter.P = {}; }
    }

    isBot(s) { const x = this.host.seats[s]; return !!x && x.kind === 'bot'; }
    name(s) { const x = this.host.seats[s]; return x ? x.name.replace(/ \(bot\)$/, '') : ''; }

    // Επιστρέφει true αν μίλησε. force = αγνοεί το cooldown (π.χ. αργοπορία)
    say(seat, key, about, prob = 1, force = false) {
      if (!this.enabled || !Chatter.P || seat == null || !this.isBot(seat)) return false;
      const st = this.host.seats[seat];
      const talk = st.talk || (st.bot && st.bot.p.talk) || 1;   // ομιλητικότητα: του χαρακτήρα, αλλιώς του στυλ
      if (Math.random() > Math.min(1, prob * talk)) return false;
      const now = Date.now();
      if (!force && (now - this.last < 3500 || now - this.per[seat] < 9000 / talk)) return false;
      const lines = this.lines(seat, key);
      if (!lines || !lines.length) return false;
      const text = this.pickFor(lines, about);
      if (!text) return false;
      return this.sayText(seat, text, about, now);
    }

    // Ατάκες για συγκεκριμένο αποδέκτη: {"vs": "<id χαρακτήρα>", "text": "..."}.
    // Αν ο αποδέκτης είναι αυτός ο χαρακτήρας, λέγεται η ειδική ατάκα· αλλιώς μία από τις απλές.
    pickFor(lines, about, noName) {
      const tc = about != null && this.host.seats[about] ? this.host.seats[about].char : null;
      const vs = lines.filter(x => x && typeof x === 'object' && x.vs === tc);
      if (vs.length) return pick(vs).text;
      let plain = lines.filter(x => typeof x === 'string');
      if (noName) { const nn = plain.filter(l => !l.includes('{name}')); if (nn.length) plain = nn; }
      return plain.length ? pick(plain) : null;
    }

    // Οι ατάκες ενός χαρακτήρα για μια αφορμή. Αν ο χαρακτήρας ορίζει την αφορμή αλλά μόνο με "" → σιωπή (όχι fallback).
    entry(seat, key) {
      key = cat(key);
      const P = Chatter.P, ch = this.host.seats[seat].char;
      // χαρακτήρας με δικές του ατάκες → ΜΟΝΟ αυτές (ό,τι λείπει = σιωπή). Χωρίς δικό του μπλοκ → οι γενικές.
      if (P[ch]) return P[ch][key];
      return P.default && P.default[key];
    }
    lines(seat, key) {
      const e = this.entry(seat, key);
      if (!e) return null;
      const arr = Array.isArray(e) ? e : (e.sequence || []);
      return arr.filter(Chatter.okLine);
    }
    sayText(seat, text, about, now = Date.now()) {
      text = text.replace(/\{name\}/g, about != null ? this.name(about) : '');
      this.last = this.per[seat] = now;
      setTimeout(() => { this.host.emit({ t: 'say', seat, text }); this.chorus(seat, text); }, 550); // μετά το animation του φύλλου
      return true;
    }

    // Χορωδία (phrases.json → _chorus): όταν ο χαρακτήρας "from" λέει ακριβώς το "text",
    // όλοι οι υπόλοιποι στο τραπέζι φωνάζουν το "reply" (π.χ. Πέγκυ: «Να σας παίξω λίγο;» → «ΟΧΙ !»).
    chorus(seat, text) {
      const list = (Chatter.P && Chatter.P._chorus) || [];
      const st = this.host.seats[seat], ch = st && st.char;
      const c = list.find(x => x && x.text === text && x.reply && (!x.from || x.from === ch));
      if (!c) return false;
      [0, 1, 2, 3].filter(s => s !== seat && this.host.seats[s])
        .forEach((s, i) => setTimeout(() => this.host.emit({ t: 'say', seat: s, text: c.reply }), 1100 + i * 180));
      return true;
    }

    // Ένα bot από τη λίστα (με σειρά προτίμησης) που μπορεί να μιλήσει
    sayAny(seats, key, about, prob) {
      for (const s of seats) if (this.isBot(s) && this.say(s, key, about, prob)) return true;
      return false;
    }

    // ---------- πριν/μετά από κάθε κίνηση ----------
    before(seat, a) {
      const g = this.host.game, t = g.trick;
      const pre = { topSeat: t ? t.topSeat : null, top: t ? t.top : null, counts: g.hands.map(h => h.length), finish: g.finish.length, phase: g.phase };
      if (a.type === 'pass' && t && T.team(t.topSeat) !== T.team(seat)) {
        const beat = T.legalPlays(g.hands[seat], t.top, null).plays.length > 0;
        pre.danger = beat && g.hands[t.topSeat].length <= 2;
      }
      return pre;
    }

    after(seat, a, pre) {
      const g = this.host.game, partner = T.partnerOf(seat);
      const opps = [(seat + 1) % 4, (seat + 3) % 4].sort(() => Math.random() - .5);
      if (a.type === 'play') {
        const last = g.events[g.events.length - 1];
        const play = [...g.events].reverse().find(e => e.k === 'play' && e.seat === seat);
        const combo = play && play.combo;
        if (!combo) return;
        const stillIn = g.hands[seat].length > 0;
        if (pre.topSeat === partner && stillIn) this.say(partner, combo.type === 'bomb' ? 'bombPartner' : 'overtakePartner', seat, .85);
        else if (combo.type === 'bomb' && pre.topSeat != null) {
          Math.random() < .5 ? (this.say(pre.topSeat, 'bombed', seat, .8) || this.say(seat, 'myBomb', null, .8))
            : (this.say(seat, 'myBomb', null, .8) || this.say(pre.topSeat, 'bombed', seat, .8));
        } else if (combo.type === 'single' && combo.rank === 15) this.say(seat, 'myDragon', null, .45);
        else if (pre.topSeat != null && T.team(pre.topSeat) !== T.team(seat)) this.say(pre.topSeat, 'beaten', seat, .12); // τον κέρδισε αντίπαλος
        if (g.finish.length === 1 && g.finish[0] === seat && pre.finish === 0) this.say(seat, 'outFirst', null, .8);
        if (last && last.k === 'roundEnd') this.roundEnd();
      } else if (a.type === 'pass') {
        if (pre.danger) this.say(partner, 'passedDanger', seat, .85);
      } else if (a.type === 'tichu' || (a.type === 'grand' && a.call)) {
        this.sayAny(opps, 'tichuCall', seat, .75);
      } else if (a.type === 'dragon') {
        const other = [(seat + 1) % 4, (seat + 3) % 4].find(s => s !== a.to);
        const toCount = g.hands[a.to].length, otherCount = g.hands[other].length;
        if (toCount > 0 && otherCount > 0 && toCount < otherCount) this.say(partner, 'dragonWrong', seat, .85);
      }
    }

    roundEnd() {
      const g = this.host.game, r = g.roundPts;
      if (!r) return;
      for (let s = 0; s < 4; s++) if (r.calls[s] && r.finish[0] !== s) {
        if (this.sayAny([(s + 1) % 4, (s + 3) % 4], 'tichuFail', s, .9)) return;
      }
      for (let s = 0; s < 4; s++) if (r.calls[s] && r.finish[0] === s) {
        if (this.say(T.partnerOf(s), 'tichuSuccess', s, .8)) return;
      }
      if (r.dbl) this.sayAny([r.finish[0], r.finish[1]], 'doubleWin', null, .8);
    }

    // Κάποιο bot απαντά καμιά φορά σε μήνυμα ανθρώπου
    reply(seat) {
      const bots = [0, 1, 2, 3].filter(s => this.isBot(s)).sort(() => Math.random() - .5);
      if (bots.length && Math.random() < 0.35) this.say(bots[0], 'chatReply', seat, 1);
    }

    // ---------- Emotes (όπως στο Hearthstone): ο παίκτης διαλέγει κατηγορία, ο χαρακτήρας του λέει μια ατάκα ----------
    // Emotes: ΜΟΝΟ οι ατάκες του ίδιου του χαρακτήρα (χωρίς τις γενικές). Χαρακτήρας χωρίς δικό του μπλοκ → οι γενικές.
    static charEntry(ch, key) {
      key = cat(key);
      const P = Chatter.P || {};
      const own = P[ch] || P.default || {};
      return own[key];
    }
    static okLine(x) { return (typeof x === 'string' && x.trim()) || (x && typeof x === 'object' && typeof x.text === 'string' && x.text.trim()); }
    static charLines(ch, key) {
      const e = Chatter.charEntry(ch, key);
      if (!e) return [];
      return (Array.isArray(e) ? e : (e.sequence || [])).filter(Chatter.okLine);
    }
    // Κατηγορίες που έχει ο χαρακτήρας (με τουλάχιστον μία ατάκα)
    static emotesFor(ch) { return Chatter.EMOTES.filter(([k]) => Chatter.charLines(ch, k).length); }
    // Όλες οι ατάκες του χαρακτήρα ως ξεχωριστές επιλογές (χωρίς κατηγορίες): [{ id: 'κατηγορία#θέση', text }]
    // Ίδιο κείμενο σε δύο κατηγορίες → μία φορά. Ατάκες σε σειρά → ένα κουμπί που προχωράει τη σειρά.
    static emoteItems(ch) {
      const out = [], seen = new Set();
      for (const [k] of Chatter.EMOTES) {
        const e = Chatter.charEntry(ch, k), lines = Chatter.charLines(ch, k);
        if (!lines.length) continue;
        if (e && !Array.isArray(e) && e.sequence) { out.push({ id: k, text: lines.map(l => typeof l === 'string' ? l : l.text).join('… ') }); continue; }
        lines.forEach((l, i) => {
          const text = typeof l === 'string' ? l : l.text;
          if (seen.has(text)) return;
          seen.add(text); out.push({ id: k + '#' + i, text });
        });
      }
      return out;
    }

    // Σε ποιον απευθύνεται το emote ({name})
    emoteTarget(seat, key) {
      const g = this.host.game, partner = T.partnerOf(seat), opps = [(seat + 1) % 4, (seat + 3) % 4];
      if (!g) return null;
      if (key === 'slow') { const t = g.pendingDragon ? g.pendingDragon.seat : g.turn; return t != null && t !== seat ? t : null; }
      if (key === 'partnerHit' || key === 'mistake') return partner;
      if (key === 'ouch') { const t = g.trick && g.trick.topSeat; return t != null && T.team(t) !== T.team(seat) ? t : opps[0]; }
      if (key === 'brag') return opps[0];
      if (key === 'tease') return opps.find(o => g.calls[o]) ?? opps.sort((a, b) => g.hands[a].length - g.hands[b].length)[0];
      if (key === 'chatReply') return opps[0];
      return null;
    }

    // key = 'κατηγορία' (τυχαία ατάκα της) ή 'κατηγορία#θέση' (συγκεκριμένη ατάκα από το μενού)
    emote(seat, key) {
      const s = this.host.seats[seat];
      let idx = null;
      if (typeof key === 'string' && key.includes('#')) { const [k, i] = key.split('#'); key = k; idx = parseInt(i, 10); }
      if (!s || !Chatter.EMOTES.some(([k]) => k === key)) return;
      const now = Date.now();
      if (now - (s.lastEmote || 0) < 2500) return;          // όριο ρυθμού
      const lines = Chatter.charLines(s.char, key);
      if (!lines.length) return;
      s.lastEmote = now;
      const e = Chatter.charEntry(s.char, key);
      const target = this.emoteTarget(seat, key);
      let text;
      if (e && !Array.isArray(e) && e.sequence) {             // ατάκες σε σειρά: η επόμενη σε κάθε πάτημα
        s.seq = s.seq || {};
        const i = (s.seq[key] || 0) % lines.length; s.seq[key] = i + 1; text = typeof lines[i] === 'string' ? lines[i] : lines[i].text;
      } else if (idx != null && lines[idx]) {
        text = typeof lines[idx] === 'string' ? lines[idx] : lines[idx].text;
      } else {
        text = this.pickFor(lines, target, target == null);
        if (!text) return;
      }
      text = target != null ? text.replace(/\{name\}/g, this.name(target)) : text.replace(/,?\s*\{name\}/g, '').replace(/^\s*[,.]\s*/, '');
      this.host.emit({ t: 'say', seat, text, emote: true });
      if (this.chorus(seat, text)) return;                  // η χορωδία είναι η απάντηση
      if (this.host.game && !this.isBot(seat)) setTimeout(() => this.reply(seat), 900);
    }

    greet() {
      const bots = [0, 1, 2, 3].filter(s => this.isBot(s));
      if (bots.length) this.say(pick(bots), 'greet', null, 1, true);
    }

    // ---------- αργοπορία ----------
    watchSlow() {
      clearTimeout(this.slowT);
      const g = this.host.game;
      if (!g || !this.enabled) return;
      let waiting = null;
      if (g.phase === 'play') waiting = g.pendingDragon ? g.pendingDragon.seat : g.turn;
      else if (g.phase === 'grand') waiting = [0, 1, 2, 3].find(s => !g.grandDecided[s] && !this.isBot(s));
      else if (g.phase === 'exchange') waiting = [0, 1, 2, 3].find(s => !g.exchange[s] && !this.isBot(s));
      if (waiting == null || this.isBot(waiting)) return;
      const key = g.phase + ':' + waiting + ':' + g.seq;
      // πρώτα οι αντίπαλοι (πειράζουν), μετά ο συμπαίκτης
      const order = [(waiting + 1) % 4, (waiting + 3) % 4].sort(() => Math.random() - .5).concat(T.partnerOf(waiting));
      const speaker = order.find(s => this.isBot(s));
      if (speaker == null) return;
      const e = this.entry(speaker, 'slow');
      let fire;
      if (e && !Array.isArray(e) && e.sequence) {
        // σειρά: λέει τις λέξεις μία-μία όσο συνεχίζει η αναμονή (π.χ. «Πρώτη… Δευτέρα… Τρίτη…»)
        const seq = e.sequence.filter(x => typeof x === 'string' && x.trim()), every = (e.every || 6) * 1000;
        fire = i => {
          if (!this.enabled || i >= seq.length) return;
          this.sayText(speaker, seq[i], waiting);
          this.slowT = setTimeout(() => fire(i + 1), every);
        };
        this.slowKey = key;
        this.slowT = setTimeout(() => fire(0), g.phase === 'play' ? 15000 : 25000);
        return;
      }
      fire = (stage) => {
        this.say(speaker, stage === 1 ? 'slow' : 'slow2', waiting, 1, true);
        if (stage === 1) this.slowT = setTimeout(() => fire(2), 20000);
      };
      this.slowKey = key;
      this.slowT = setTimeout(() => fire(1), g.phase === 'play' ? 15000 : 25000);
    }

    stop() { clearTimeout(this.slowT); }
  }

  // Κατηγορίες emotes: [κλειδί στο phrases.json, ετικέτα στο μενού]
  Chatter.EMOTES = [
    ['greet', 'Χαιρετισμός'], ['slow', 'Βιάσου'], ['partnerHit', 'Με έκοψες!'], ['mistake', 'Τι έκανες;!'],
    ['tease', 'Πείραγμα'], ['ouch', 'Αουτς'], ['brag', 'Καύχημα'],
  ];

  G.TichuChatter = Chatter;
})(window);
