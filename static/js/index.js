const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// A TV is an anonymous, read-only viewer, even on a previously joined device.
const tv = new URLSearchParams(window.location.search).has('tv');
if (tv) document.body.dataset.mode = 'tv';
let me = tv ? null : JSON.parse(localStorage.getItem('mhf_me') || 'null');
let pin = tv ? '' : sessionStorage.getItem('mhf_pin') || '';
let S = null;
const sig = {};

// Shared reveal clock: render only the information allowed in this beat.
// Identical durations on phones and TV; polling arrival is not a server timestamp.
const REVEAL_BEAT_ENDS = [1500, 2500]; // Drumroll ends, then score-only ends.
let revealClock = null, revealTimer = null;
function revealBeat(song, now = performance.now()) {
  if (!song || !song.revealed) return 0;
  if (!revealClock || revealClock.id !== song.id) return 3;
  const elapsed = Math.max(0, now - revealClock.started);
  return elapsed < REVEAL_BEAT_ENDS[0] ? 1 : elapsed < REVEAL_BEAT_ENDS[1] ? 2 : 3;
}
function observeReveal(previous, next) {
  const song = next.songs.find(s => s.id === next.current);
  if (!song || !song.revealed) {
    clearTimeout(revealTimer);
    revealTimer = null;
    revealClock = null;
    return;
  }
  const before = previous && previous.songs.find(s => s.id === song.id);
  if (!before || before.revealed) return; // Initial/reloaded results are immediate.
  clearTimeout(revealTimer);
  revealClock = {id: song.id, started: performance.now(), sounded: 1};
  haptic.drum();
  scheduleReveal();
}
function scheduleReveal() {
  clearTimeout(revealTimer);
  if (!revealClock) return;
  const elapsed = Math.max(0, performance.now() - revealClock.started);
  const boundary = REVEAL_BEAT_ENDS.find(end => end > elapsed);
  if (boundary == null) { revealTimer = null; return; }
  revealTimer = setTimeout(() => {
    const song = S && S.songs.find(s => s.id === S.current);
    if (!song || !revealClock || song.id !== revealClock.id || !song.revealed) return;
    const beat = revealBeat(song);
    if (beat >= 2 && revealClock.sounded === 1) {
      revealClock.sounded = 2;
      haptic.reveal();
    }
    render();
    scheduleReveal();
  }, Math.max(1, boundary - elapsed));
}
function visibleRevealed(st) {
  // Neither leaderboard may leak the active score/picker before unmasking.
  return st.songs.filter(s => s.revealed && revealBeat(s) === 3);
}
// End shared reveal clock.

// Logo motion is presentation-only: use the existing reveal clock, never polling redraws.
let heartTimer = null, heartRevealKey = null;
function animateHeart(motion) {
  const heart = $('.brand-heart');
  if (!heart) return;
  clearTimeout(heartTimer);
  heartTimer = null;
  heart.removeAttribute('data-heart-motion');
  if (!motion) return;
  // Restart the same finite animation after another successful action.
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) void heart.getBoundingClientRect();
  heart.dataset.heartMotion = motion;
  if (motion !== 'drumroll') heartTimer = setTimeout(() => {
    heart.removeAttribute('data-heart-motion');
    heartTimer = null;
  }, motion === 'thump' ? 600 : 650);
}
function syncHeartReveal(song) {
  const live = song && song.revealed && revealClock && revealClock.id === song.id;
  if (!live) {
    heartRevealKey = null;
    const heart = $('.brand-heart');
    if (heart && heart.dataset.heartMotion === 'drumroll') animateHeart(null);
    return;
  }
  const beat = revealBeat(song), key = song.id + ':' + beat;
  if (heartRevealKey === key) return;
  heartRevealKey = key;
  if (beat === 1) animateHeart('drumroll');
  else if (beat === 2) animateHeart('burst');
  else {
    const heart = $('.brand-heart');
    if (heart && heart.dataset.heartMotion === 'drumroll') animateHeart(null);
  }
}
// End logo motion.



// TV-only presentation: no player registration, links, or write requests.
if (tv) {
  $('#tv-join-url').textContent = window.location.origin;
  try { $('#tv-qr-image').innerHTML = createJoinQR(window.location.origin); }
  catch (e) { $('#tv-qr-image').textContent = 'Join at the address below'; }
}
const TV_UPNEXT_LIMIT = 2;
function tvLobbyData(st) {
  const queued = st.songs.filter(s => !s.revealed && s.id !== st.current)
    .map(s => ({id: s.id, title: s.title, artist: s.artist}));
  return {
    players: st.players.map(p => ({id: p.id, name: p.name})),
    upcoming: queued.slice(0, TV_UPNEXT_LIMIT),
    upcomingExtra: Math.max(0, queued.length - TV_UPNEXT_LIMIT),
    leaders: visibleRevealed(st)
      .sort((a, b) => b.results.avg - a.results.avg || a.id - b.id).slice(0, 3)
      .map(s => ({id: s.id, title: s.title, submitter: s.submitter, avg: s.results.avg}))
  };
}
function renderTvLobby(p) {
  document.body.dataset.tvPhase = p;
  const lobby = p === 'queue', qr = $('#tv-qr');
  $('#tv-lobby').hidden = !lobby;
  const sidebar = $('#tv-sidebar');
  sidebar.hidden = lobby || p === 'reveal'; // Reveal takes the full width.
  const boardHome = lobby ? $('.tv-lobby-right') : sidebar;
  for (const id of ['tv-podium', 'tv-upnext']) {
    const board = $('#' + id);
    if (board.parentNode !== boardHome) boardHome.appendChild(board);
  }
  $('#tv-qr-mini').hidden = lobby;
  const home = lobby ? $('#tv-welcome') : $('#tv-qr-mini');
  if (qr.parentNode !== home) home.appendChild(qr);
  const data = tvLobbyData(S);
  part('tv-players', JSON.stringify(data.players), data.players.length
    ? data.players.map(player => `<span class="tv-player">${esc(player.name)}</span>`).join('')
    : '<p class="muted">Waiting for players to join.</p>');
  part('tv-upnext', JSON.stringify(data.upcoming) + ':' + data.upcomingExtra, '<h2>Up next' + (data.upcomingExtra ? ` <span class="tv-more">+${data.upcomingExtra} in queue</span>` : '') + '</h2>' + (data.upcoming.length
    ? data.upcoming.map(song => `<div class="tv-song"><span><b>${esc(song.title)}</b>${song.artist ? `<small>${esc(song.artist)}</small>` : ''}</span><span class="tv-mystery">Mystery pick</span></div>`).join('')
    : '<p class="muted">No songs queued yet.</p>'));
  part('tv-podium', JSON.stringify(data.leaders), '<h2>Top 3</h2>' + (data.leaders.length
    ? '<div class="tv-podium-grid">' + data.leaders.map((song, i) => `<article class="tv-place tv-place-${i + 1}"><span class="tv-rank">${i + 1}</span><b class="tv-podium-score">${song.avg.toFixed(1)}<small>/10</small></b><h3>${esc(song.title)}</h3><p>${esc(song.submitter)}</p></article>`).join('') + '</div>'
    : '<p class="muted">Revealed songs show up here.</p>'));
}

async function api(path, body) {
  if (tv && body) throw new Error('The TV screen is display only.');
  const r = await fetch('/api/' + path, body ? {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)} : {});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Something went wrong.');
  return j;
}
function part(id, key, html) { if (sig[id] === key) return false; sig[id] = key; $('#' + id).innerHTML = html; return true; }
let toastTimer;
function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 2500); }

// When the phase changes, let the browser glide the cards to their new spots.
// Browsers without view transitions (or with reduced motion on) just redraw.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function phaseOf(st) { const c = st.songs.find(s => s.id === st.current); return !c ? 'queue' : c.revealed ? 'reveal' : 'voting'; }
let stateETag = null;
async function poll({signal, isCurrent}) {
  const pid = me ? me.id : '';
  const headers = stateETag ? {'If-None-Match': stateETag} : {};
  const r = await fetch('/api/state?player_id=' + pid, {signal, headers, cache:'no-store'});
  if (!isCurrent()) return;
  if (r.status === 304) return; // No state parsing or redraw when nothing changed.
  if (!r.ok) throw new Error('Could not refresh the game.');
  const next = await r.json();
  if (!isCurrent()) return;
  stateETag = r.headers.get('ETag');
  observeReveal(S, next);
  S = next;
  const draw = () => { if (isCurrent()) render(); };
  if ((me || tv) && phase && phaseOf(S) !== phase && phaseOf(S) !== 'reveal' && document.startViewTransition && !calm.matches) {
    const t = document.startViewTransition(draw);
    t.ready.catch(() => {});
    t.finished.catch(() => {});
    await t.finished.catch(() => {});
  } else draw();
}
const poller = createSmartRefresh({poll, visible: () => !document.hidden});
function refresh() { stateETag = null; poller.refresh(); }
document.addEventListener('visibilitychange', () => {
  poller.visibilityChanged();
  if (!document.hidden && S) { render(); scheduleReveal(); }
});
window.addEventListener('offline', () => poller.networkChanged(false));
window.addEventListener('online', () => poller.networkChanged(true));
window.addEventListener('pagehide', () => poller.stop());
window.addEventListener('pageshow', () => poller.start());

// Verdict tier for a revealed average: drives the marquee badge and the card lighting.
const TIERS = [
  [9, 'banger', '👑 Certified banger'],
  [7.5, 'solid', '🔥 Solid pick'],
  [5, 'divider', '🤷 Room divider'],
  [0, 'roast', '🗑️ Musical hurt feelings'],
];
function tier(avg) { return TIERS.find(t => avg >= t[0]); }

// The kindest and harshest voter, by their average across categories.
function extremes(c) {
  const v = c.results.votes.map(x => ({name: x.name, avg: S.categories.reduce((a, k) => a + (+x.scores[k.id] || 0), 0) / (S.categories.length || 1)}));
  if (v.length < 2) return '';
  v.sort((a, b) => b.avg - a.avg);
  const hi = v[0], lo = v[v.length - 1];
  if (hi.avg === lo.avg) return '';
  return `<div class="extremes"><p class="champ">💖 Champion <b>${esc(hi.name)}</b><span>${hi.avg.toFixed(1)}</span></p>` +
    `<p class="exec">😈 Executioner <b>${esc(lo.name)}</b><span>${lo.avg.toFixed(1)}</span></p></div>`;
}

function results(c, beat = revealBeat(c)) {
  if (beat === 1) return '<p class="drumroll" role="status"><span aria-hidden="true">🥁</span> Drumroll...</p>';
  const r = c.results;
  const score = `<div class="reveal-score"><div class="big">${r.avg.toFixed(1)}<small>/10</small></div>` +
    `<p class="marquee">${tier(r.avg)[2]}</p></div>`;
  if (beat === 2) return score;
  const picked = tv
    ? `<p class="unmask unmask-banner"><span class="unmask-label">🎭 Submitter unmasked</span> <b class="picker">${esc(c.submitter)}</b></p>`
    : `<p class="unmask">Picked by: <b class="picker">${esc(c.submitter)}</b></p>`;
  if (!r.votes.length) return score + picked + '<p class="muted">No votes were cast.</p>';
  return score + '<div class="reveal-details"><div class="reveal-drama">' + picked + verdict(c) + extremes(c) + '</div><div class="reveal-data">' +
    S.categories.map((k, i) => `<div class="res" style="--i:${i}"><span>${esc(k.name)}</span><div class="bar"><i style="width:${r.cat[k.id] * 10}%"></i></div><b>${r.cat[k.id].toFixed(1)}</b></div>`).join('') +
    (tv ? tvVoterGrid(r.votes) : `<details open><summary>Who gave what</summary>` +
      `<p class="muted">${S.categories.map(k => esc(k.name)).join(', ')}</p>` +
      r.votes.map(v => `<p><b>${esc(v.name)}</b>: ${S.categories.map(k => v.scores[k.id]).join(', ')}</p>`).join('') + `</details>`) + '</div></div>';
}

// TV only: one average badge per voter, laid out two per row.
function tvVoterGrid(votes) {
  const n = S.categories.length || 1;
  return '<div class="tv-breakdown"><h3>Who gave what</h3><div class="tv-voter-grid">' + votes.map(v => {
    const avg = S.categories.reduce((a, k) => a + (+v.scores[k.id] || 0), 0) / n;
    return `<p class="tv-voter-badge"><span class="tv-voter-name">${esc(v.name)}</span><b class="tv-voter-avg">${avg.toFixed(1)}</b></p>`;
  }).join('') + '</div></div>';
}

// How close the submitter's guess landed. Only shown after the reveal.
function verdict(c) {
  const p = c.prediction;
  if (p == null || !c.results.votes.length) return '';
  const off = p - c.results.avg;
  const tag = Math.abs(off) <= 0.5 ? 'spot on 🎯' : Math.abs(off) <= 1.5 ? 'close' : off > 0 ? 'delusional 🤡' : 'too humble 😇';
  return `<p class="prediction">${esc(c.submitter)} predicted ${p.toFixed(1)} vs. ${c.results.avg.toFixed(1)} actual — ${tag}</p>`;
}

function nowView(c) {
  if (!c) return ['none', '<h2>Now playing</h2><p class="muted">Waiting for the host to pick a song.</p>'];
  const by = c.own ? 'your pick' : 'mystery pick';
  const head = `<h2>${esc(c.title)}</h2><p class="muted">${c.artist ? esc(c.artist) : ''}${c.revealed || tv ? '' : (c.artist ? ', ' : '') + by}${!tv && c.link ? ` (<a href="${esc(c.link)}" target="_blank" rel="noopener">listen</a>)` : ''}</p>`;
  if (c.revealed) {
    const beat = revealBeat(c);
    const animated = revealClock && revealClock.id === c.id;
    return ['rev' + c.id + ':' + beat + JSON.stringify(c.results) + c.prediction + c.submitter,
      `<div class="reveal${animated ? ' reveal-live' : ''}" data-beat="${beat}">${head}${results(c, beat)}</div>`];
  }
  if (tv) return ['tv' + c.id, '<p class="tv-trial">Song on Trial</p>' + head +
    '<p class="tv-poker">🤫 Submitter is in this room... Keep your poker face.</p><div id="voters" class="chips"></div>'];
  if (c.own) {
    const v = c.prediction != null ? c.prediction : 5;
    return ['own' + c.id + (c.prediction != null ? 1 : 0), head +
      `<p><b>Your song is on trial!</b> Poker face. Don't give yourself away.</p>` +
      `<div class="slider"><label for="pred">Call your shot: what will the room give it?</label><b id="pv" class="score">${v.toFixed(1)}</b><input id="pred" type="range" min="0" max="10" step="0.5" value="${v}" oninput="slide(this,'pv',1)"></div>` +
      `<button class="lock${c.prediction != null ? ' locked' : ''}" onclick="predict(${c.id})">${c.prediction != null ? 'Prediction locked ✓' : 'Lock in prediction'}</button><div id="voters" class="chips"></div>`];
  }
  const sliders = S.categories.map(k => {
    const v = c.mine && c.mine[k.id] != null ? c.mine[k.id] : 5;
    return `<div class="slider"><label for="k${k.id}">${esc(k.name)}</label><b id="v${k.id}" class="score">${v}</b><input id="k${k.id}" data-k="${k.id}" type="range" min="0" max="10" value="${v}" oninput="slide(this,'v${k.id}')"></div>`;
  }).join('');
  return ['sc' + c.id + (c.mine ? 1 : 0), head + sliders + `<button class="lock${c.mine ? ' locked' : ''}" onclick="send(${c.id})">${c.mine ? 'Scores locked in ✓' : 'Lock in scores'}</button><div id="voters" class="chips"></div>`];
}

function render() {
  if (!tv && me && !S.players.some(p => p.id === me.id && p.name === me.name)) { me = null; localStorage.removeItem('mhf_me'); }
  $('#join').hidden = tv || !!me;
  if (!tv && !me && !$('#name').value) $('#name').value = localStorage.getItem('mhf_name') || '';
  showAwards();
  $('#game').hidden = !tv && !me;
  $('#who').innerHTML = me ? `Playing as ${esc(me.name)}<button class="link" onclick="leave()">not you?</button>` : '';
  if (!tv && !me) return;

  const c = S.songs.find(s => s.id === S.current);
  syncHeartReveal(c);
  const [k, html] = nowView(c);
  if (part('now', k, html)) {
    if (!c || !c.revealed) enter($('#now'));
    else $('#now').classList.remove('enter');
    $('#now').querySelectorAll('input[type=range]').forEach(i => tint(i));
  }
  voterChips(c);

  setPhase(!c ? 'queue' : c.revealed ? 'reveal' : 'voting');
  if (tv) renderTvLobby(phase);

  const q = S.songs.filter(s => !s.revealed);
  part('queue-list', JSON.stringify([q.map(s => s.id), S.current, !!pin]),
    '<h2>Song queue</h2>' + (q.length ? q.map(s =>
      `<div class="row"><span>${esc(s.title)}${s.artist ? ' by ' + esc(s.artist) : ''}<small>${s.own ? 'Your pick' : 'Mystery pick'}</small></span>` +
      '<span class="acts">' + (s.id === S.current ? '<em>Playing now</em>' : pin ? `<button class="sm" onclick="host('current',{song_id:${s.id}})">Play</button>` : '') +
      (pin ? `<button class="sm ghost" onclick="removeSong(${s.id})">Remove</button>` : '') + '</span></div>').join('')
      : (tv ? '<p class="muted">No songs queued yet.</p>' : '<p class="muted">No songs yet. Submit the first one.</p>')));

  const r = visibleRevealed(S).sort((a, b) => b.results.avg - a.results.avg);
  part('board', JSON.stringify(r.map(s => [s.id, s.results.avg, s.title, s.submitter])),
    '<h2>Leaderboard</h2>' + (tv ? '' : '<p><a href="/leaderboard">See every score</a></p>') + (r.length ? r.map((s, i) =>
      `<div class="row"><span>${i + 1}. ${esc(s.title)}<small>Submitted by ${esc(s.submitter)}</small></span><b>${s.results.avg.toFixed(1)}</b></div>`).join('')
      : '<p class="muted">Revealed songs show up here.</p>'));

  if (tv) { $('#host').hidden = true; return; }
  $('#host').classList.toggle('on', !!pin);
  part('host', JSON.stringify([!!pin, S.current, c && c.revealed, S.players.map(p => p.id)]),
    pin ? (c && !c.revealed ? `<button style="margin-top:0" onclick="host('reveal')">Reveal scores</button>` : '<p class="muted">Pick a song from the queue to start the next round.</p>') +
      `<details ontoggle="hostOpen=this.open"${hostOpen ? ' open' : ''}><summary>Host controls</summary>` +
      '<h3>Players</h3>' + S.players.map(p => `<div class="row"><span>${esc(p.name)}</span><button class="sm ghost" onclick="removePlayer(${p.id})">Remove</button></div>`).join('') +
      '<button class="ghost" onclick="stepDown()">Step down as host</button>' +
      '<div class="zone"><button class="danger" onclick="newNight()">Save tonight and start a new night</button>' +
      '<button class="danger" onclick="resetGame()">Delete everything</button></div></details>'
    : '<button class="ghost" style="margin:0" onclick="unlock()">Host controls</button>');
}

// Who has voted on the current song. Everyone gets a chip so the picker stays
// secret; theirs ticks when they save a prediction.
// Kept in its own box so the sliders above it never redraw mid-vote.
let chipSeen = {};
function voterChips(c) {
  const box = $('#voters');
  if (!box || !c) return;
  const done = new Set(c.voters || []);
  const list = S.players;
  const key = JSON.stringify(list.map(p => [p.id, p.name, done.has(p.id)]));
  if (box.dataset.k === key) return;
  box.dataset.k = key;
  // Chips that just flipped to done get a little bounce (not on first draw).
  const before = chipSeen.song === c.id ? chipSeen.done : null;
  chipSeen = {song: c.id, done};
  box.innerHTML = list.length
    ? list.map(p => `<span class="chip${done.has(p.id) ? ' done' : ''}${before && done.has(p.id) && !before.has(p.id) ? ' pop' : ''}">${esc(p.name)} ${done.has(p.id) ? '✓' : '…'}</span>`).join('')
    : '<span class="muted">Waiting for more players to join.</span>';
}

// Phase-aware layout. The song form opens when nothing is playing and folds away
// once a song starts, unless someone is in the middle of filling it in.
let phase = null, hostOpen = false;
function setPhase(p) {
  const current = S.songs.find(s => s.id === S.current);
  const beat = revealBeat(current);
  const avg = current && current.revealed && beat >= 2 ? current.results.avg : null;
  $('#game').dataset.beat = String(beat);
  $('#game').dataset.verdict = avg == null ? '' : tier(avg)[1];
  if (p === phase) return;
  phase = p;
  $('#game').dataset.phase = p;
  if (tv) return;
  const f = $('#submit'), form = f.querySelector('form');
  const busy = [...form.querySelectorAll('input')].some(e => e.value || e === document.activeElement);
  if (!busy) f.open = p === 'queue';
}

// Vibration where the browser supports it (Android Chrome); silently ignored elsewhere.
const haptic = (() => {
  const buzz = p => { try { if (!tv && !calm.matches && navigator.vibrate) navigator.vibrate(p); } catch (e) {} };
  return {tick: () => buzz(8), lock: () => buzz(35), drum: () => buzz([8, 40, 8, 40, 8, 40, 8]), reveal: () => buzz([25, 40, 25])};
})();

// Score colour runs from icy roast through lukewarm to fire.
function heat(v) { return v < 4 ? 'roast' : v < 7 ? 'meh' : v < 9 ? 'jam' : 'fire'; }
function tint(input) {
  const v = +input.value, box = input.closest('.slider');
  box.dataset.heat = heat(v);
  box.style.setProperty('--fill', v * 10 + '%');
}
// Slider moved: update the badge, colour and fill, buzz on each new notch, and unlock the button.
function slide(input, badge, half) {
  const b = $('#' + badge);
  b.textContent = half ? (+input.value).toFixed(1) : input.value;
  tint(input);
  b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump');
  haptic.tick();
  const btn = $('#now .lock.locked');
  if (btn) { btn.classList.remove('locked'); btn.textContent = btn.textContent.startsWith('Pred') ? 'Update prediction' : 'Update scores'; }
}

// Replay the slide-in on a card whose contents just changed.
function enter(el) { el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter'); }

let awardsKey = null, awardsTimer;
async function showAwards() {
  clearTimeout(awardsTimer);
  const box = $('#awards'), L = S.last_night;
  if (tv || me || !L || S.songs.length || Date.now() / 1000 - L.ended > 12 * 3600) { box.hidden = true; return; }
  // Unchanged state no longer redraws, so preserve the existing 12-hour expiry.
  awardsTimer = setTimeout(() => { box.hidden = true; }, Math.max(0, (L.ended + 12 * 3600) * 1000 - Date.now()));
  if (awardsKey !== L.id) {
    awardsKey = L.id;
    try {
      const r = await api('leaderboard?night=' + L.id);
      Awards.render(box, Awards.compute(r.songs), "Last night's awards");
    } catch (e) { awardsKey = null; }
  }
  box.hidden = !box.innerHTML;
}

async function join() {
  try { me = await api('join', {name: $('#name').value}); localStorage.setItem('mhf_me', JSON.stringify(me)); localStorage.setItem('mhf_name', me.name); refresh(); }
  catch (e) { toast(e.message); }
}
function leave() { me = null; localStorage.removeItem('mhf_me'); render(); refresh(); }

async function addSong(form) {
  const f = Object.fromEntries(new FormData(form));
  try { await api('songs', {...f, player_id: me.id}); cancelSongLookup(); songLookup.autofill = {}; form.reset(); $('#submit').open = false; animateHeart('thump'); toast('Song submitted.'); refresh(); }
  catch (e) { toast(e.message); }
}

async function send(id) {
  const scores = {};
  document.querySelectorAll('#now input[type=range]').forEach(i => scores[i.dataset.k] = i.value);
  try { await api('score', {player_id: me.id, song_id: id, scores}); haptic.lock(); animateHeart('thump'); toast('Scores locked in.'); refresh(); }
  catch (e) { toast(e.message); }
}

async function predict(id) {
  try { await api('predict', {player_id: me.id, song_id: id, value: $('#pred').value}); haptic.lock(); animateHeart('thump'); toast('Prediction locked in.'); refresh(); }
  catch (e) { toast(e.message); }
}

async function host(action, extra = {}) {
  try { await api('host/' + action, {pin, ...extra}); refresh(); }
  catch (e) {
    toast(e.message);
    if (e.message === 'Wrong PIN') { pin = ''; sessionStorage.removeItem('mhf_pin'); render(); }
  }
}
function unlock() {
  if (tv) return;
  const p = prompt('Host PIN');
  if (p) { pin = p; sessionStorage.setItem('mhf_pin', p); host('check'); }
}
// Song-link lookup never moves focus or closes the mobile keyboard.
const SONG_LOOKUP_DELAY = 300;
const SONG_LOOKUP_TIMEOUT = 6000;
const songLookup = {timer: null, controller: null, version: 0, autofill: {}};
function songLinkStatus(message = '', loading = false) {
  const box = $('.song-link-field'), status = $('#song-link-status');
  box.classList.toggle('is-loading', loading);
  box.setAttribute('aria-busy', String(loading));
  status.textContent = message;
}
function cancelSongLookup() {
  clearTimeout(songLookup.timer);
  songLookup.timer = null;
  if (songLookup.controller) songLookup.controller.abort();
  songLookup.controller = null;
  songLookup.version++;
  songLinkStatus();
}
// Match the currently supported backend formats, not arbitrary URLs/hosts.
function supportedSongLink(raw) {
  try {
    const u = new URL(raw), host = u.hostname.toLowerCase();
    if (!['http:', 'https:'].includes(u.protocol)) return false;
    if (host === 'open.spotify.com') return /^\/(?:intl-[a-z-]+\/)?track\/[A-Za-z0-9]{22}\/?$/.test(u.pathname);
    if (host === 'youtu.be') return /^\/[A-Za-z0-9_-]{11}$/.test(u.pathname);
    if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)) {
      return u.pathname === '/watch' && /^[A-Za-z0-9_-]{11}$/.test(u.searchParams.get('v') || '');
    }
  } catch (e) {}
  return false;
}
function scheduleSongLookup(inp) {
  cancelSongLookup();
  // A changed link must not retain details belonging to the previous song.
  for (const name of ['title', 'artist']) {
    if (inp.form.elements[name].value === songLookup.autofill[name]) inp.form.elements[name].value = '';
    delete songLookup.autofill[name];
  }
  const value = inp.value.trim();
  if (!value) return;
  if (!supportedSongLink(value)) {
    songLinkStatus('Use a Spotify track or YouTube video link, or enter details manually.');
    return;
  }
  const version = songLookup.version;
  songLookup.timer = setTimeout(() => lookup(inp, version), SONG_LOOKUP_DELAY);
}
async function lookup(inp, version = songLookup.version) {
  const f = inp.form.elements, value = inp.value.trim();
  if (version !== songLookup.version || !supportedSongLink(value)) return;
  songLookup.timer = null;
  const controller = new AbortController();
  songLookup.controller = controller;
  const timeout = setTimeout(() => controller.abort(), SONG_LOOKUP_TIMEOUT);
  songLinkStatus('Finding song details…', true);
  const current = () => version === songLookup.version && inp.value.trim() === value;
  try {
    const response = await fetch('/api/lookup?url=' + encodeURIComponent(value), {signal: controller.signal});
    const r = await response.json();
    if (!current()) return;
    if (!response.ok) throw new Error('Lookup failed');
    // Do not rewrite the URL under the caret. The submit endpoint canonicalizes it.
    for (const name of ['title', 'artist']) {
      if ((!f[name].value || f[name].value === songLookup.autofill[name]) && r[name]) {
        f[name].value = r[name];
        songLookup.autofill[name] = r[name];
      }
    }
    songLinkStatus(!r.title ? 'Details unavailable. Enter the song title and artist.'
      : !r.artist ? 'Song found. Add the artist if needed.' : 'Song details found.');
  } catch (e) {
    if (current()) songLinkStatus('Could not fetch details. Enter the song title and artist.');
  } finally {
    clearTimeout(timeout);
    if (current()) {
      songLookup.controller = null;
      $('.song-link-field').classList.remove('is-loading');
      $('.song-link-field').setAttribute('aria-busy', 'false');
    }
  }
}
if (!tv) {
  const songLinkInput = $('#submit input[name="link"]');
  songLinkInput.addEventListener('input', event => {
    if (event.isComposing) cancelSongLookup();
    else scheduleSongLookup(songLinkInput);
  });
  songLinkInput.addEventListener('compositionend', () => scheduleSongLookup(songLinkInput));
  // A user's edit is never treated as disposable autofill, even if later restored.
  for (const name of ['title', 'artist']) {
    $('#submit input[name="' + name + '"]').addEventListener('input', () => delete songLookup.autofill[name]);
  }
}
// End song-link lookup.
function removePlayer(id) { if (confirm('Remove this player and their unrevealed songs and votes?')) host('remove_player', {player_id: id}); }
function stepDown() { pin = ''; sessionStorage.removeItem('mhf_pin'); render(); toast('You are no longer the host.'); }
function removeSong(id) { if (confirm('Remove this song from the queue?')) host('remove', {song_id: id}); }
function newNight() { if (confirm("Save tonight's results and start a new game night? Everyone will need to join again.")) host('newnight'); }
function resetGame() { if (confirm('Delete everything, including saved past nights? A backup is saved first.')) host('reset'); }

poller.start();
