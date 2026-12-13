// net.js — Host (ο «διαιτητής» που τρέχει το Game + bots) και σύνδεση online μέσω PeerJS (WebRTC, χωρίς δικό μας server).
// Ο host είναι πάντα ένας από τους παίκτες. Οι υπόλοιποι στέλνουν μόνο κινήσεις· ο host στέλνει σε καθέναν το δικό του view.
(function (G) {
  'use strict';
  const T = G.Tichu;
  const PREFIX = 'tichu-ink-';
  // Ρυθμίσεις PeerJS (π.χ. δικός σου server): window.TICHU_PEER_OPTS = { host, port, path, secure, config }
  const peerOpts = () => Object.assign({ debug: 0 }, G.TICHU_PEER_OPTS || {});
  const BOT_NAMES = [['Κιτσούνε', 'kitsune'], ['Πόντα', 'tanuki'], ['Ουσάγκι', 'usagi'], ['Σάρου', 'saru']];

  class Host {
    constructor() {
      this.seats = [null, null, null, null]; // {name, char, kind:'local'|'remote'|'bot', send, bot, prev}
      this.game = null;
      this.timers = [];
      this.code = null;
      this.peer = null;
      this.onLobby = () => {};
      this.speed = 1; // <1 = πιο γρήγορα bots
      this.charPool = []; // [[όνομα, id, στυλ], ...] από το theme.json
      this.level = 'normal'; // δυσκολία bots: easy | normal | hard
      this.botUniverse = ''; // '' = όλα, αλλιώς μόνο χαρακτήρες από αυτό το universe
      this.presets = {};     // { θέση: id χαρακτήρα } για bots που διάλεξε ο παίκτης
      this.chatter = G.TichuChatter ? new G.TichuChatter(this) : null; // ατάκες των bots
    }

    meta() { return this.seats.map(s => s && { name: s.name, char: s.char, kind: s.kind, style: s.kind === 'bot' ? s.style : undefined }); }
    makeBot(char) { const e = this.charPool.find(x => x[1] === char); const style = (e && e[2]) || 'balanced'; return { style, talk: (e && e[4]) || 0, bot: new G.TichuBot(style, this.level) }; }

    addLocal(info, send) { this.seats[0] = { ...info, kind: 'local', send }; return 0; }

    freeSeat() { for (const s of [2, 1, 3]) if (!this.seats[s]) return s; return -1; }

    join(info, send) {
      let s = -1;
      if (this.game) {
        // επανασύνδεση: πάρε πίσω τη θέση με το ίδιο όνομα, αλλιώς οποιαδήποτε θέση bot
        s = this.seats.findIndex(x => x && x.kind === 'bot' && x.prev === info.name);
        if (s < 0) s = this.seats.findIndex(x => x && x.kind === 'bot');
      } else s = this.freeSeat();
      if (s < 0) return null;
      const obj = this.seats[s] = { name: info.name, char: info.char, kind: 'remote', send };
      this.lobbyChanged();
      if (this.game) { this.broadcast(); this.schedule(); }
      return obj;
    }

    leave(obj) {
      const seat = this.seats.indexOf(obj), s = obj;
      if (seat < 0 || s.kind !== 'remote') return;
      if (this.game) this.seats[seat] = { name: s.name + ' (bot)', char: s.char, kind: 'bot', ...this.makeBot(s.char), prev: s.name };
      else this.seats[seat] = null;
      this.lobbyChanged();
      if (this.game) { this.broadcast(); this.schedule(); }
    }

    shuffleTeams() {
      const others = [1, 2, 3].map(i => this.seats[i]);
      for (let i = others.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [others[i], others[j]] = [others[j], others[i]]; }
      [1, 2, 3].forEach((s, i) => { this.seats[s] = others[i]; });
      this.lobbyChanged();
    }

    lobbyChanged() {
      const msg = { t: 'lobby', seats: this.meta(), code: this.code, started: !!this.game };
      this.seats.forEach((s, i) => { if (s && s.kind === 'remote') s.send({ ...msg, you: i }); });
      this.onLobby(msg);
    }

    start(target) {
      // bots: τυχαίοι χαρακτήρες από το theme.json, όχι ίδιοι με των ανθρώπων
      const used = new Set(this.seats.filter(Boolean).map(s => s.char).concat(Object.values(this.presets)));
      const mix = a => a.filter(([, c]) => !used.has(c)).sort(() => Math.random() - .5);
      const uni = this.botUniverse ? this.charPool.filter(x => x[3] === this.botUniverse) : [];
      const rest = this.charPool.filter(x => !uni.includes(x));
      // πρώτα (ανακατεμένοι) οι χαρακτήρες του επιλεγμένου universe, μετά οι υπόλοιποι αν δεν φτάνουν
      const pool = this.botUniverse && uni.length ? mix(uni).concat(mix(rest)) : mix(this.charPool.length ? this.charPool : BOT_NAMES);
      pool.push(...(this.charPool.length ? this.charPool : BOT_NAMES)); // ασφάλεια αν εξαντληθούν
      let k = 0;
      for (let i = 0; i < 4; i++) if (!this.seats[i]) {
        const pre = this.presets[i] && this.charPool.find(x => x[1] === this.presets[i]);
        const [name, char] = pre || pool[k++];
        this.seats[i] = { name, char, kind: 'bot', ...this.makeBot(char) };
      }
      this.game = new T.Game({ target });
      this.lobbyChanged();
      this.broadcast();
      this.schedule();
      this.chat(c => c.greet());
    }

    // Οι ατάκες δεν πρέπει ποτέ να σπάσουν το παιχνίδι
    chat(fn) { if (this.chatter) try { return fn(this.chatter); } catch (e) { console.warn('chatter', e); } }
    // Emote από άνθρωπο (το ελεύθερο τσατ αφαιρέθηκε)
    emote(seat, key) { this.chat(c => c.emote(seat, String(key || ''))); }

    emit(msg) { this.seats.forEach(s => { if (s && s.send) s.send(msg); }); }

    act(seat, a) {
      if (!this.game) return;
      if (a.type === 'next' && seat !== 0) return; // μόνο ο host ξεκινάει νέο γύρο
      if (a.type === 'newGame' && seat === 0) { this.game = new T.Game({ target: this.game.target }); this.broadcast(); this.schedule(); this.chat(c => c.greet()); return; }
      const pre = this.chat(c => c.before(seat, a));
      const r = this.game.act(seat, a);
      if (!r.ok) { const s = this.seats[seat]; if (s && s.send) s.send({ t: 'err', err: r.err }); return; }
      this.broadcast();
      this.schedule();
      if (pre) this.chat(c => c.after(seat, a, pre));
    }

    broadcast() {
      const meta = this.meta();
      this.seats.forEach((s, i) => { if (s && s.send) s.send({ t: 'view', v: this.game.view(i), seats: meta }); });
    }

    schedule() {
      this.timers.forEach(clearTimeout);
      this.timers = [];
      const g = this.game;
      this.chat(c => c.watchSlow());
      if (!g || g.phase === 'roundEnd' || g.phase === 'gameEnd') return;
      this.seats.forEach((s, i) => {
        if (!s || s.kind !== 'bot') return;
        const v = g.view(i);
        if (!s.bot.wants(v)) return;
        let delay = 450 + Math.random() * 500;
        if (g.phase === 'play') delay = 800 + Math.random() * 500;
        if (g.phase === 'play' && g.turn !== i && !(g.pendingDragon && g.pendingDragon.seat === i)) delay = 1200; // βόμβα εκτός σειράς: λίγο χρόνο στους ανθρώπους
        delay *= this.speed;
        this.timers.push(setTimeout(() => {
          const a2 = s.bot.decide(this.game.view(i)); // ξανα-αποφασίζει με την τρέχουσα κατάσταση
          if (a2) this.act(i, a2);
        }, delay));
      });
    }

    // ---------- online ----------
    // Ανοίγει δωμάτιο. Πριν ανοίξει: onError για αποτυχία. Αφού ανοίξει, τα σφάλματα δικτύου ΔΕΝ κλείνουν το δωμάτιο:
    // γίνεται επανασύνδεση (π.χ. όταν ο οικοδεσπότης βγήκε για λίγο από τη σελίδα για να στείλει τον κωδικό).
    openRoom(onReady, onError, onWarn = () => {}) {
      if (!G.Peer) return onError('Η βιβλιοθήκη PeerJS δεν φορτώθηκε.');
      const newCode = () => Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('');
      let ready = false, reopenTries = 0;
      const make = code => {
        let peer;
        try { peer = new G.Peer(PREFIX + code, peerOpts()); } catch (e) { return onError(String(e.message || e)); }
        this.peer = peer;
        peer.on('open', () => {
          reopenTries = 0;
          if (!ready) { ready = true; this.code = code; this.lobbyChanged(); onReady(code); }
          else onWarn('Η σύνδεση του δωματίου αποκαταστάθηκε');
        });
        peer.on('error', err => {
          if (err.type === 'unavailable-id') {
            peer.destroy();
            if (!ready) return make(newCode());
            // επανάνοιγμα μετά από διακοπή: ο server θυμάται ακόμα το παλιό id για λίγο → ξαναδοκίμασε
            if (reopenTries++ < 8) return setTimeout(() => make(code), 3000);
            return onWarn('Δεν ξανάνοιξε το δωμάτιο ' + code + '. Φτιάξε νέο δωμάτιο.');
          }
          if (err.type === 'peer-unavailable') return;           // δεν αφορά τον οικοδεσπότη
          if (!ready) return onError(err.type || String(err));
          onWarn('Πρόβλημα σύνδεσης (' + (err.type || 'δίκτυο') + ') — επανασύνδεση…');
          this.revive();
        });
        peer.on('disconnected', () => { if (ready) this.revive(); });
        peer.on('connection', conn => this.accept(conn));
      };
      this.reopen = () => make(this.code);
      if (!this._vis) {   // όταν ο οικοδεσπότης γυρίσει στη σελίδα, ξανασυνδέεται αμέσως
        this._vis = () => { if (!document.hidden && ready) this.revive(); };
        document.addEventListener('visibilitychange', this._vis);
      }
      make(newCode());
    }

    revive() {
      const p = this.peer;
      if (!p) return;
      clearTimeout(this._rev);
      this._rev = setTimeout(() => {
        if (p.destroyed) this.reopen();
        else if (p.disconnected) { try { p.reconnect(); } catch (e) { this.reopen(); } }
      }, 600);
    }

    // Νέος παίκτης από το δίκτυο
    accept(conn) {
      let me = null; // ο παίκτης μπορεί να αλλάξει θέση (ανακάτεμα ομάδων) → βρίσκουμε τη θέση δυναμικά
      conn.on('data', msg => {
        if (msg.t === 'hello' && !me) {
          me = this.join({ name: String(msg.name || 'Παίκτης').slice(0, 18), char: msg.char }, m => { try { conn.send(m); } catch (e) {} });
          if (!me) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 300); }
        } else if (msg.t === 'act' && me) { const seat = this.seats.indexOf(me); if (seat >= 0) this.act(seat, msg.a); }
        else if (msg.t === 'emote' && me) { const seat = this.seats.indexOf(me); if (seat >= 0) this.emote(seat, msg.key); }
      });
      conn.on('close', () => { if (me) this.leave(me); me = null; });
    }

    close() { this.timers.forEach(clearTimeout); this.chat(c => c.stop()); if (this._vis) document.removeEventListener('visibilitychange', this._vis); this._vis = null; clearTimeout(this._rev); if (this.peer) try { this.peer.destroy(); } catch (e) {} }
  }

  // Client που συνδέεται σε απομακρυσμένο host. Ενημερώνει για κάθε βήμα (onStatus) και ξαναδοκιμάζει 3 φορές.
  class RemoteClient {
    constructor(code, info, onMsg, onError, onStatus = () => {}) {
      Object.assign(this, { code: code.toUpperCase(), info, onMsg, onError, onStatus, tries: 0, done: false, joined: false });
      if (!G.Peer) { onError('Η βιβλιοθήκη PeerJS δεν φορτώθηκε.'); return; }
      onStatus('Σύνδεση στον server…');
      const peer = this.peer = new G.Peer(peerOpts());
      this.serverT = setTimeout(() => { if (!peer.open) this.fail('Δεν απαντά ο server σύνδεσης (PeerJS). Δοκίμασε ξανά σε λίγο.'); }, 10000);
      peer.on('open', () => { clearTimeout(this.serverT); this.dial(); });
      peer.on('disconnected', () => { if (this.joined) try { peer.reconnect(); } catch (e) {} });
      peer.on('error', err => {
        const t = err.type || String(err);
        if (t === 'peer-unavailable') return this.fail('Δεν βρέθηκε δωμάτιο ' + this.code + '. Έλεγξε τον κωδικό, και ότι ο οικοδεσπότης έχει ανοιχτή τη σελίδα του παιχνιδιού.');
        if (t === 'browser-incompatible') return this.fail('Αυτός ο browser δεν υποστηρίζει online παιχνίδι. Άνοιξε τον σύνδεσμο σε Chrome ή Safari (όχι μέσα από Messenger/Instagram/Viber).');
        if (this.joined) return;                                   // ήδη μέσα: το παιχνίδι συνεχίζει
        this.fail('Πρόβλημα σύνδεσης (' + t + ').');
      });
    }
    dial() {
      if (this.done) return;
      this.tries++;
      this.onStatus(this.tries === 1 ? 'Βρέθηκε ο server. Σύνδεση με τον οικοδεσπότη…' : 'Νέα προσπάθεια σύνδεσης (' + this.tries + '/3)…');
      // json: πιο αξιόπιστο από το binary σε Safari/iPhone
      const conn = this.conn = this.peer.connect(PREFIX + this.code, { reliable: true, serialization: 'json' });
      const t = setTimeout(() => {
        if (conn.open || this.done) return;
        try { conn.close(); } catch (e) {}
        if (this.tries < 3) this.dial();
        else this.fail('Ο οικοδεσπότης βρέθηκε, αλλά το δίκτυο μπλοκάρει την απευθείας σύνδεση. Δοκιμάστε κάποιος από τους δύο από άλλο δίκτυο (π.χ. δεδομένα κινητού αντί για Wi-Fi).');
      }, 9000);
      conn.on('open', () => { clearTimeout(t); this.done = this.joined = true; this.onStatus(''); conn.send({ t: 'hello', ...this.info }); });
      conn.on('data', m => this.onMsg(m));
      conn.on('close', () => { if (this.joined) this.onMsg({ t: 'closed' }); });
    }
    fail(msg) { if (this.done) return; this.done = true; clearTimeout(this.serverT); this.onError(msg); }
    send(a) { if (this.conn && this.conn.open) this.conn.send({ t: 'act', a }); }
    emote(key) { if (this.conn && this.conn.open) this.conn.send({ t: 'emote', key }); }
    close() { this.done = true; try { this.peer.destroy(); } catch (e) {} }
  }

  G.TichuNet = { Host, RemoteClient, webrtcOK: () => typeof RTCPeerConnection !== 'undefined' };
})(window);
