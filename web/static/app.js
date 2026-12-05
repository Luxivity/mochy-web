'use strict';
// Mochy Web: a single-page player over the /api and /stream routes of the Mochy server, dressed like the desktop app.
const $ = (s, r = document) => r.querySelector(s);
const el = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstChild; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

// covers always come through the server (/api/img), sized the way the desktop app asks youtube for them
function cover(u, px = 400) {
  if (!u) return '';
  if (/googleusercontent\.com|ggpht\.com/.test(u)) { const c = u.lastIndexOf('='); if (c > 0) u = `${u.slice(0, c)}=w${px}-h${px}-l90-rj`; }
  else if (/i\.ytimg\.com\/vi\//.test(u) && px > 480) u = u.slice(0, u.lastIndexOf('/')) + '/hq720.jpg';
  return '/api/img?u=' + encodeURIComponent(u);
}
const bg = (u, px) => { const c = cover(u, px); return c ? `background-image:url('${c}')` : ''; };
// songs that come back without a picture get their video's still, like the desktop does
function fixCovers(o) {
  if (Array.isArray(o)) o.forEach(fixCovers);
  else if (o && typeof o === 'object') {
    if (typeof o.id === 'string' && 'thumbnail' in o && !o.thumbnail && 'artists' in o && 'title' in o && o.id.length === 11) o.thumbnail = `https://i.ytimg.com/vi/${o.id}/hq720.jpg`;
    for (const k in o) if (o[k] && typeof o[k] === 'object') fixCovers(o[k]);
  }
  return o;
}
const api = async (path) => {
  const r = await fetch('/api' + path);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return fixCovers(j);
};
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('mochy.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('mochy.' + k, JSON.stringify(v)); } catch {} },
};
let toastT;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2000); }
const artistNames = (s) => (s.artists || []).map((a) => a.name).join(', ');

// ---------- static icons ----------
$('#logo').innerHTML = ic('mochy');
$('#b-prev').innerHTML = ic('prev'); $('#b-next').innerHTML = ic('next'); $('#b-play').innerHTML = ic('play');
$('#b-shuffle').innerHTML = ic('shuffle'); $('#b-repeat').innerHTML = ic('repeat'); $('#b-queue').innerHTML = ic('queue'); $('#b-lyrics').innerHTML = ic('lyrics');
$('#pane-close').innerHTML = ic('close');

// ---------- library (kept in this browser) ----------
let liked = store.get('liked', []);
let playlists = store.get('playlists', []);
const isLiked = (id) => liked.some((s) => s.id === id);
function toggleLike(song) {
  if (isLiked(song.id)) liked = liked.filter((s) => s.id !== song.id); else liked.unshift(song);
  store.set('liked', liked);
  document.querySelectorAll(`[data-heart="${song.id}"]`).forEach((b) => { b.classList.toggle('on', isLiked(song.id)); b.innerHTML = ic(isLiked(song.id) ? 'heartFilled' : 'heart'); });
}
function savePlaylists() { store.set('playlists', playlists); renderRail(); }
let railOpen = store.get('rail', true);
function renderRail() {
  const tab = (location.hash || '#/home').split('/')[1] || 'home';
  const n = (name, href, on, label) => `<a class="rb ${on ? 'on' : ''}" href="${href}" title="${label}" aria-label="${label}">${ic(on ? name + 'Filled' : name)}</a>`;
  $('#rail-nav').innerHTML = n('home', '#/home', tab === 'home', 'Home') + n('library', '#/library', tab === 'library', 'Library') + n('search', '#/search', tab === 'search', 'Search');
  $('#rail-pl').innerHTML = `<a class="pl-dot liked" href="#/liked" title="Liked songs">${ic('heartFilled')}</a>` + playlists.map((p) => `<a class="pl-dot" href="#/pl/${p.id}" title="${esc(p.name)}" style="${p.songs[0] ? bg(p.songs[0].thumbnail, 96) : ''}">${p.songs[0] ? '' : esc(p.name[0]?.toUpperCase() || '?')}</a>`).join('') + `<button class="rb" id="newpl" title="New playlist" aria-label="New playlist">${ic('plus')}</button>`;
  $('#newpl').onclick = newPlaylist;
  $('#rail').classList.toggle('shut', !railOpen); document.body.classList.toggle('norail', !railOpen);
  $('#toggle').innerHTML = ic(railOpen ? 'sidebar' : 'sidebarExpand');
}
function newPlaylist(song) { const name = prompt('Playlist name'); if (!name) return; playlists.push({ id: Date.now().toString(36), name, songs: song && song.id ? [song] : [] }); savePlaylists(); toast('Playlist created'); }
$('#toggle').onclick = () => { railOpen = !railOpen; store.set('rail', railOpen); renderRail(); };

// ---------- player ----------
const audio = $('#audio');
const P = { queue: [], idx: -1, shuffle: store.get('shuffle', false), repeat: store.get('repeat', 'off'), radioBusy: false, failed: 0 };
const cur = () => P.queue[P.idx];
function playList(songs, start = 0) { P.queue = songs.slice(); P.idx = start; load(); }
function playOne(song) { playList([song], 0); fillRadio(song); }
async function fillRadio(song) {
  if (P.radioBusy) return; P.radioBusy = true;
  try {
    const r = await api('/next?videoId=' + encodeURIComponent(song.id));
    if ((cur() && cur().id === song.id) || P.queue.length <= P.idx + 1) {
      const have = new Set(P.queue.map((s) => s.id));
      P.queue.push(...r.items.filter((s) => !have.has(s.id)));
      renderQueue();
    }
  } catch {} finally { P.radioBusy = false; }
}
function load() {
  const s = cur(); if (!s) return;
  audio.src = '/stream/' + encodeURIComponent(s.id);
  audio.play().catch(() => {});
  renderPill(); renderQueue(); highlightRows(); loadLyrics(s); mediaSession(s);
  const recent = store.get('recent', []).filter((x) => x.id !== s.id); recent.unshift(s); store.set('recent', recent.slice(0, 30));
}
function next(auto) {
  if (!P.queue.length) return;
  if (auto && P.repeat === 'one') { audio.currentTime = 0; audio.play(); return; }
  let n = P.idx + 1;
  if (P.shuffle && P.queue.length > 1) { do { n = Math.floor(Math.random() * P.queue.length); } while (n === P.idx); }
  if (n >= P.queue.length) { if (P.repeat === 'all') n = 0; else { fillRadio(cur()); audio.pause(); return; } }
  P.idx = n; load();
  if (P.queue.length - P.idx < 3) fillRadio(cur());
}
function prev() { if (audio.currentTime > 4 || P.idx <= 0) { audio.currentTime = 0; return; } P.idx--; load(); }
audio.addEventListener('ended', () => next(true));
audio.addEventListener('playing', () => { P.failed = 0; $('#b-play').innerHTML = ic('pause'); });
audio.addEventListener('pause', () => { $('#b-play').innerHTML = ic('play'); });
audio.addEventListener('error', () => {
  const s = cur(); if (!s) return;
  if (P.failed++ < 1) { audio.src = '/stream/' + encodeURIComponent(s.id) + '?r=' + Date.now(); audio.play().catch(() => {}); }
  else { toast("Couldn't play “" + s.title + "”, skipping"); P.failed = 0; next(true); }
});
audio.addEventListener('timeupdate', () => {
  const d = audio.duration || cur()?.duration || 0;
  if (!scrubbing && d) $('#prog-fill').style.width = Math.min(100, (audio.currentTime / d) * 100) + '%';
  tickLyrics();
  if ('mediaSession' in navigator && d && isFinite(d)) { try { navigator.mediaSession.setPositionState({ duration: d, position: Math.min(audio.currentTime, d), playbackRate: 1 }); } catch {} }
});
let scrubbing = false;
(function seekBar() {
  const p = $('#prog'); const to = (e) => { const r = p.getBoundingClientRect(); const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); $('#prog-fill').style.width = f * 100 + '%'; return f; };
  p.addEventListener('pointerdown', (e) => { scrubbing = true; p.setPointerCapture(e.pointerId); to(e); });
  p.addEventListener('pointermove', (e) => { if (scrubbing) to(e); });
  p.addEventListener('pointerup', (e) => { if (!scrubbing) return; const f = to(e); scrubbing = false; const d = audio.duration || cur()?.duration || 0; if (d) audio.currentTime = f * d; });
})();
$('#b-play').onclick = () => { if (!cur()) return; audio.paused ? audio.play() : audio.pause(); };
$('#b-next').onclick = () => next(false);
$('#b-prev').onclick = prev;
$('#b-shuffle').onclick = () => { P.shuffle = !P.shuffle; store.set('shuffle', P.shuffle); syncToggles(); };
$('#b-repeat').onclick = () => { P.repeat = { off: 'all', all: 'one', one: 'off' }[P.repeat]; store.set('repeat', P.repeat); syncToggles(); };
function syncToggles() {
  if (typeof syncFullState === 'function' && cur()) syncFullState();
  $('#b-shuffle').classList.toggle('on', P.shuffle);
  const r = $('#b-repeat'); r.classList.toggle('on', P.repeat !== 'off'); r.innerHTML = ic(P.repeat === 'one' ? 'repeatOne' : 'repeat');
  $('#b-queue').classList.toggle('on', paneTab === 'queue' && paneOpen); $('#b-lyrics').classList.toggle('on', paneTab === 'lyrics' && paneOpen);
}
function renderPill() {
  const s = cur();
  $('#chip').innerHTML = `<div class="cv" style="${s ? bg(s.thumbnail, 96) : ''}">${s ? '' : ic('music')}</div><div class="tx"><div class="t">${esc(s ? s.title : 'Nothing playing')}</div><div class="a">${esc(s ? artistNames(s) : 'Pick a song')}</div></div>`;
  $('#chip').onclick = () => s && openFull();
  if (s) {
    document.title = `${s.title} · ${artistNames(s)}`;
    const a = $('#ambient'); a.style.backgroundImage = `url('${cover(s.thumbnail, 200)}')`; a.classList.add('on');
    $('#pane-bg').style.backgroundImage = `url('${cover(s.thumbnail, 200)}')`;
    if (typeof renderFull === 'function') renderFull();
  }
}
function mediaSession(s) {
  if (!('mediaSession' in navigator)) return;
  const abs = new URL(cover(s.thumbnail, 512), location.href).href;
  navigator.mediaSession.metadata = new MediaMetadata({ title: s.title, artist: artistNames(s), album: s.album?.name || '', artwork: [{ src: abs, sizes: '512x512' }] });
  navigator.mediaSession.setActionHandler('play', () => audio.play());
  navigator.mediaSession.setActionHandler('pause', () => audio.pause());
  navigator.mediaSession.setActionHandler('nexttrack', () => next(false));
  navigator.mediaSession.setActionHandler('previoustrack', prev);
  navigator.mediaSession.setActionHandler('seekto', (e) => { audio.currentTime = e.seekTime; });
}
document.addEventListener('keydown', (e) => {
  if (/INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
  if (e.code === 'Space') { e.preventDefault(); $('#b-play').click(); }
  else if (e.code === 'ArrowRight' && e.shiftKey) next(false);
  else if (e.code === 'ArrowLeft' && e.shiftKey) prev();
  else if (e.key === 'Escape') { if (fullOn) closeFull(); else closePane(); closeMenu(); }
});

// ---------- side pane: up next + lyrics ----------
let paneOpen = false, paneTab = 'queue';
function openPane(tab, toggleIfSame) {
  if (paneOpen && paneTab === tab && toggleIfSame !== true) return closePane();
  paneOpen = true; paneTab = tab;
  $('#pane').classList.remove('shut'); document.body.classList.add('pane-open');
  $('#tab-queue').classList.toggle('on', tab === 'queue'); $('#tab-lyrics').classList.toggle('on', tab === 'lyrics');
  $('#pane-queue').classList.toggle('hidden', tab !== 'queue'); $('#pane-lyrics').classList.toggle('hidden', tab !== 'lyrics');
  renderQueue(); tickLyrics(true); syncToggles();
}
function closePane() { paneOpen = false; $('#pane').classList.add('shut'); document.body.classList.remove('pane-open'); syncToggles(); }
$('#b-queue').onclick = () => openPane('queue');
$('#b-lyrics').onclick = () => openPane('lyrics');
$('#tab-queue').onclick = () => openPane('queue', true); $('#tab-lyrics').onclick = () => openPane('lyrics', true);
$('#pane-close').onclick = closePane;
function renderQueue() {
  if (paneOpen && paneTab === 'queue') fillQueue($('#pane-queue'));
  if (fullOn && fullTab === 'queue') fillQueue($('#full-queue'));
}
function fillQueue(l) {
  l.innerHTML = '';
  if (!P.queue.length) { l.innerHTML = '<div class="ly-msg" style="padding:14px">Nothing queued. Pick a song to start.</div>'; return; }
  P.queue.forEach((s, i) => {
    const r = el(`<div class="tr2 ${i === P.idx ? 'cur' : ''}"><div class="cv" style="${bg(s.thumbnail, 96)}"></div><div class="m"><div class="t">${esc(s.title)}</div><div class="s">${esc(artistNames(s))}</div></div><div class="acts"><button class="ib" aria-label="Remove">${ic('close')}</button></div></div>`);
    r.onclick = () => { P.idx = i; load(); };
    r.querySelector('button').onclick = (e) => { e.stopPropagation(); P.queue.splice(i, 1); if (i < P.idx) P.idx--; else if (i === P.idx) { if (P.queue.length) load(); else audio.pause(); } renderQueue(); };
    l.appendChild(r);
  });
  l.querySelector('.cur')?.scrollIntoView({ block: 'center' });
}

// ---------- lyrics ----------
let LY = { lines: [], synced: false, active: -1, token: 0, provider: '', msg: 'Looking for lyrics…' };
const lyBoxes = () => [$('#pane-lyrics'), $('#full-lyrics')];
function drawLyrics() {
  lyBoxes().forEach((box) => {
    box.innerHTML = '';
    if (!LY.lines.length) { box.innerHTML = `<div class="ly-msg">${esc(LY.msg)}</div>`; return; }
    LY.lines.forEach((ln, i) => {
      const words = ln.words?.length > 1 && LY.synced;
      const d = el(`<div class="ly" data-i="${i}">${words ? ln.words.map((w, j) => `<span class="w" data-j="${j}">${esc(w.text)}</span>${w.spaceAfter ? ' ' : ''}`).join('') : esc(ln.text)}${ln.subLine ? `<small>${esc(ln.subLine)}</small>` : ''}</div>`);
      d.onclick = () => { if (LY.synced) audio.currentTime = ln.time; };
      box.appendChild(d);
    });
    box.appendChild(el(`<div class="ly-msg" style="margin-top:30px">Lyrics from ${esc(LY.provider || 'online')}</div>`));
  });
  LY.active = -1; tickLyrics(true);
}
async function loadLyrics(s) {
  const tok = ++LY.token; LY = { lines: [], synced: false, active: -1, token: tok, provider: '', msg: 'Looking for lyrics…' }; drawLyrics();
  try {
    const q = new URLSearchParams({ videoId: s.id, title: s.title, artist: artistNames(s), duration: s.duration || -1 });
    if (s.album?.name) q.set('album', s.album.name);
    const r = await api('/lyrics?' + q);
    if (tok !== LY.token) return;
    const ly = r.lyrics;
    if (!ly || !ly.lines?.length) { LY.msg = 'No lyrics found for this song.'; return drawLyrics(); }
    LY.lines = ly.lines; LY.synced = !!ly.isSynced; LY.provider = ly.providerName; drawLyrics();
  } catch { if (tok === LY.token) { LY.msg = 'Couldn’t load lyrics.'; drawLyrics(); } }
}
function tickLyrics(force) {
  if (!LY.synced || !LY.lines.length) return;
  const showPane = paneOpen && paneTab === 'lyrics', showFull = fullOn && fullTab === 'lyrics';
  if (!force && !showPane && !showFull) return;
  const t = audio.currentTime + 0.15; let a = -1;
  for (let i = 0; i < LY.lines.length; i++) { if (LY.lines[i].time <= t) a = i; else break; }
  const changed = a !== LY.active || force; LY.active = a;
  [[$('#pane-lyrics'), showPane], [$('#full-lyrics'), showFull]].forEach(([box, vis]) => {
    const kids = box.children; if (kids.length < LY.lines.length) return;
    if (changed) {
      for (let i = 0; i < LY.lines.length; i++) { kids[i].classList.toggle('on', i === a); kids[i].classList.toggle('past', i < a); }
      if (a >= 0 && vis) { const k = kids[a]; box.scrollTo({ top: k.offsetTop - box.clientHeight / 2 + k.clientHeight / 2, behavior: force ? 'auto' : 'smooth' }); }
    }
    if (a >= 0) { const ln = LY.lines[a]; if (ln.words?.length > 1) kids[a].querySelectorAll('.w').forEach((w, j) => w.classList.toggle('done', ln.words[j].start <= audio.currentTime)); }
  });
}

// ---------- full player ----------
let fullOn = false, fullTab = 'lyrics', idleT;
$('#f-close').innerHTML = ic('chevron'); $('#f-fs').innerHTML = ic('expand');
$('#f-prev').innerHTML = ic('prev'); $('#f-next').innerHTML = ic('next'); $('#f-shuffle').innerHTML = ic('shuffle'); $('#f-repeat').innerHTML = ic('repeat');
$('#f-tab-lyrics').innerHTML = ic('lyrics'); $('#f-tab-queue').innerHTML = ic('queue'); $('#f-mute').innerHTML = ic('volume');
function openFull() { if (!cur()) return; fullOn = true; $('#full').classList.add('on'); renderFull(); setFullTab(fullTab); wake(); }
function closeFull() { fullOn = false; $('#full').classList.remove('on'); clearTimeout(idleT); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
function setFullTab(t) {
  fullTab = t; $('#full-lyrics').classList.toggle('hidden', t !== 'lyrics'); $('#full-queue').classList.toggle('hidden', t !== 'queue');
  $('#f-tab-lyrics').classList.toggle('on', t === 'lyrics'); $('#f-tab-queue').classList.toggle('on', t === 'queue');
  renderQueue(); tickLyrics(true);
}
const tabBtn = (t) => () => { const f = $('#full'); if (matchMedia('(max-width:820px)').matches && fullTab === t && f.classList.contains('show-right')) return f.classList.remove('show-right'); setFullTab(t); f.classList.add('show-right'); };
$('#f-tab-lyrics').onclick = tabBtn('lyrics'); $('#f-tab-queue').onclick = tabBtn('queue');
$('#f-close').onclick = closeFull;
$('#f-fs').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else $('#full').requestFullscreen?.().catch(() => {}); };
$('#f-play').onclick = () => $('#b-play').click(); $('#f-next').onclick = () => next(false); $('#f-prev').onclick = prev;
$('#f-shuffle').onclick = () => $('#b-shuffle').click(); $('#f-repeat').onclick = () => $('#b-repeat').click();
function renderFull() {
  const s = cur(); if (!s) return;
  $('#f-cover').style.backgroundImage = `url('${cover(s.thumbnail, 800)}')`; $('#f-bg').style.backgroundImage = `url('${cover(s.thumbnail, 200)}')`;
  $('#f-title').textContent = s.title;
  $('#f-artist').innerHTML = (s.artists || []).map((a) => (a.id ? `<a href="#/artist/${esc(a.id)}" data-close>${esc(a.name)}</a>` : esc(a.name))).join(', ') + (s.album?.name ? ` <span style="opacity:.6">· ${esc(s.album.name)}</span>` : '');
  $('#f-artist').querySelectorAll('[data-close]').forEach((a) => a.addEventListener('click', closeFull));
  syncFullState();
}
function syncFullState() {
  const p = $('#f-play'); p.innerHTML = ic(audio.paused ? 'play' : 'pause'); p.classList.toggle('pl', !audio.paused);
  $('#full').classList.toggle('paused', audio.paused);
  $('#f-shuffle').classList.toggle('on', P.shuffle); $('#f-repeat').classList.toggle('on', P.repeat !== 'off'); $('#f-repeat').innerHTML = ic(P.repeat === 'one' ? 'repeatOne' : 'repeat');
}
function fullTime() {
  const d = audio.duration && isFinite(audio.duration) ? audio.duration : cur()?.duration || 0;
  $('#f-cur').textContent = fmt(audio.currentTime); $('#f-left').textContent = '-' + fmt(Math.max(0, d - audio.currentTime));
  if (!fScrub && d) $('#f-fill').style.width = Math.min(100, (audio.currentTime / d) * 100) + '%';
}
let fScrub = false;
(function () {
  const b = $('#f-bar'); const to = (e) => { const r = b.getBoundingClientRect(); const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); $('#f-fill').style.width = f * 100 + '%'; return f; };
  b.addEventListener('pointerdown', (e) => { fScrub = true; b.setPointerCapture(e.pointerId); to(e); });
  b.addEventListener('pointermove', (e) => { if (fScrub) { const f = to(e); const d = audio.duration || cur()?.duration || 0; $('#f-cur').textContent = fmt(f * d); $('#f-left').textContent = '-' + fmt(d - f * d); } });
  b.addEventListener('pointerup', (e) => { if (!fScrub) return; const f = to(e); fScrub = false; const d = audio.duration || cur()?.duration || 0; if (d) audio.currentTime = f * d; });
})();
$('#f-vol').value = store.get('vol', 100); audio.volume = $('#f-vol').value / 100;
$('#f-vol').oninput = (e) => { audio.volume = e.target.value / 100; audio.muted = false; store.set('vol', +e.target.value); $('#f-mute').innerHTML = ic(audio.volume === 0 ? 'mute' : 'volume'); };
$('#f-mute').onclick = () => { audio.muted = !audio.muted; $('#f-mute').innerHTML = ic(audio.muted ? 'mute' : 'volume'); };
// the buttons tuck away a few seconds after the pointer stops, while a song plays
function wake() { const f = $('#full'); f.classList.remove('idle'); clearTimeout(idleT); if (fullOn && !audio.paused) idleT = setTimeout(() => fullOn && !audio.paused && f.classList.add('idle'), 3200); }
['pointermove', 'pointerdown', 'keydown', 'touchstart'].forEach((ev) => $('#full').addEventListener(ev, wake, { passive: true }));
audio.addEventListener('play', () => { syncFullState(); wake(); }); audio.addEventListener('pause', () => { syncFullState(); wake(); });
audio.addEventListener('timeupdate', fullTime); audio.addEventListener('loadedmetadata', fullTime);

// ---------- menus ----------
function closeMenu() { document.querySelectorAll('.menu').forEach((m) => m.remove()); }
document.addEventListener('click', closeMenu);
function songMenu(e, song) {
  e.stopPropagation(); closeMenu();
  const m = el(`<div class="menu"><button data-a="next">Play next</button><button data-a="queue">Add to queue</button><button data-a="radio">Start radio</button>${song.artists?.[0]?.id ? '<button data-a="artist">Go to artist</button>' : ''}${song.album?.id ? '<button data-a="album">Go to album</button>' : ''}<hr><button data-a="new">+ New playlist with this</button>${playlists.map((p) => `<button data-pl="${p.id}">Add to ${esc(p.name)}</button>`).join('')}</div>`);
  const r = e.currentTarget.getBoundingClientRect();
  m.style.top = Math.max(8, Math.min(r.bottom, innerHeight - 360)) + 'px'; m.style.left = Math.max(8, Math.min(r.left - 170, innerWidth - 230)) + 'px';
  m.onclick = (ev) => {
    const b = ev.target.closest('button'); if (!b) return; const a = b.dataset.a;
    if (a === 'next') { P.queue.splice(P.idx + 1, 0, song); toast('Playing next'); renderQueue(); }
    else if (a === 'queue') { P.queue.push(song); toast('Added to queue'); renderQueue(); }
    else if (a === 'radio') playOne(song);
    else if (a === 'artist') location.hash = '#/artist/' + song.artists[0].id;
    else if (a === 'album') location.hash = '#/album/' + song.album.id;
    else if (a === 'new') newPlaylist(song);
    else if (b.dataset.pl) { const p = playlists.find((x) => x.id === b.dataset.pl); if (!p.songs.some((s) => s.id === song.id)) p.songs.push(song); savePlaylists(); toast('Added to ' + p.name); }
  };
  document.body.appendChild(m);
}

// ---------- rendering helpers ----------
function songRow(song, list, i, o = {}) {
  const r = el(`<div class="tr2" data-id="${esc(song.id)}">${o.rank ? `<div class="rank">${i + 1}</div>` : ''}${o.num ? `<div class="n">${i + 1}</div>` : ''}<div class="cv" style="${bg(song.thumbnail, 128)}"></div><div class="m"><div class="t">${esc(song.title)}${song.explicit ? ' <span class="muted" title="Explicit">🅴</span>' : ''}</div><div class="s">${esc(artistNames(song))}${song.album && o.album ? ' · ' + esc(song.album.name) : ''}</div></div><div class="acts"><button class="ib heart ${isLiked(song.id) ? 'on' : ''}" data-heart="${esc(song.id)}" aria-label="Like">${ic(isLiked(song.id) ? 'heartFilled' : 'heart')}</button><button class="ib" data-more aria-label="More">${ic('more')}</button></div>${o.dur && song.duration ? `<div class="d">${fmt(song.duration)}</div>` : ''}</div>`);
  r.onclick = () => (o.single ? playOne(song) : playList(list, i));
  r.querySelector('.heart').onclick = (e) => { e.stopPropagation(); toggleLike(song); };
  r.querySelector('[data-more]').onclick = (e) => songMenu(e, song);
  return r;
}
function highlightRows() { document.querySelectorAll('.tr2[data-id]').forEach((r) => r.classList.toggle('cur', r.dataset.id === cur()?.id)); }
function itemSub(it) {
  const d = it.data;
  if (it.kind === 'song') return artistNames(d);
  if (it.kind === 'album') return 'Album · ' + (d.artists || []).map((a) => a.name).join(', ') + (d.year ? ' · ' + d.year : '');
  if (it.kind === 'artist') return d.subtitle || 'Artist';
  return 'Playlist' + (d.author ? ' · ' + d.author : '');
}
function itemHref(it) { const d = it.data; return it.kind === 'album' ? '#/album/' + d.browseId : it.kind === 'artist' ? '#/artist/' + d.id : it.kind === 'playlist' ? '#/playlist/' + d.id : null; }
function itemCard(it) {
  const d = it.data, kind = it.kind;
  const c = el(`<div class="card ${kind}"><div class="cov" style="${bg(d.thumbnail, 400)}">${kind === 'song' || kind === 'album' ? `<div class="pb">${ic('play')}</div>` : ''}</div><div class="w"><div class="t">${esc(d.title)}</div><div class="s">${esc(itemSub(it))}</div></div></div>`);
  c.onclick = (e) => {
    if (kind === 'song') return playOne(d);
    if (kind === 'album' && e.target.closest('.pb')) { e.stopPropagation(); api('/album/' + d.browseId).then((a) => playList(a.songs.map((s) => ({ ...s, thumbnail: s.thumbnail || a.album.thumbnail })), 0)).catch((x) => toast(x.message)); return; }
    location.hash = itemHref(it);
  };
  return c;
}
function shelf(section) {
  const w = el(`<section><h2 class="sh">${esc(section.title)}</h2></section>`);
  const songs = section.items.filter((i) => i.kind === 'song').map((i) => i.data);
  if (songs.length >= 3 && songs.length === section.items.length) {
    const g = el('<div class="tgrid"></div>'); songs.forEach((s, i) => g.appendChild(songRow(s, songs, i))); w.appendChild(g);
  } else { const r = el('<div class="shelf"></div>'); section.items.forEach((it) => r.appendChild(itemCard(it))); w.appendChild(r); }
  return w;
}
// the home hero: a few big covers that turn by themselves
let heroTimer;
function hero(items) {
  clearInterval(heroTimer);
  const pick = items.slice(0, 6); if (!pick.length) return null;
  const h = el('<div class="hero"></div>');
  pick.forEach((it, i) => {
    const d = it.data; const href = itemHref(it);
    const s = el(`<div class="slide ${i ? '' : 'on'}"><div class="bg" style="${bg(d.thumbnail, 300)}"></div><div class="shade"></div><div class="art" style="${bg(d.thumbnail, 600)}"></div><div class="txt"><div class="kick">${esc(it.kind === 'song' ? 'Song' : it.kind)}</div><h2>${esc(d.title)}</h2><p>${esc(itemSub(it).replace(/^(Album|Playlist) · /, ''))}</p><span class="btn">${ic('play')} ${it.kind === 'song' ? 'Play' : 'Open'}</span></div></div>`);
    s.onclick = () => (it.kind === 'song' ? playOne(d) : (location.hash = href));
    h.appendChild(s);
  });
  const dots = el('<div class="dots"></div>'); let n = 0;
  const go = (k) => { n = k; h.querySelectorAll('.slide').forEach((x, i) => x.classList.toggle('on', i === k)); dots.querySelectorAll('i').forEach((x, i) => x.classList.toggle('on', i === k)); };
  pick.forEach((_, i) => { const d = el(`<i class="${i ? '' : 'on'}"></i>`); d.onclick = (e) => { e.stopPropagation(); go(i); }; dots.appendChild(d); });
  h.appendChild(dots);
  heroTimer = setInterval(() => { if (!document.body.contains(h)) return clearInterval(heroTimer); go((n + 1) % pick.length); }, 6500);
  return h;
}
const spinner = () => '<div class="spin"></div>';
const view = $('#view');
const fail = (e) => (view.innerHTML = `<div class="err">Something went wrong: ${esc(e.message)}</div>`);
const shuffled = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------- pages ----------
const pages = {
  async home() {
    view.innerHTML = spinner();
    const recent = store.get('recent', []);
    const h = await api('/home');
    view.innerHTML = '';
    const nonSong = h.sections.flatMap((s) => s.items).filter((i) => i.kind !== 'song' && i.data.thumbnail);
    const hi = hero(nonSong.length >= 3 ? nonSong : h.sections.flatMap((s) => s.items).filter((i) => i.data.thumbnail));
    if (hi) view.appendChild(hi);
    if (h.chips?.length) {
      const c = el('<div class="chips" style="margin-top:18px"></div>');
      h.chips.forEach((ch) => { const b = el(`<button class="chip">${esc(ch.title)}</button>`); b.onclick = async () => { const was = b.classList.contains('on'); c.querySelectorAll('.chip').forEach((x) => x.classList.remove('on')); if (!was) b.classList.add('on'); sec.innerHTML = spinner(); try { const r = await api('/home' + (was ? '' : '?params=' + encodeURIComponent(ch.params || ''))); sec.innerHTML = ''; r.sections.forEach((s) => sec.appendChild(shelf(s))); } catch (e) { sec.innerHTML = `<div class="err">${esc(e.message)}</div>`; } }; c.appendChild(b); });
      view.appendChild(c);
    }
    if (recent.length) view.appendChild(shelf({ title: 'Listen again', items: recent.slice(0, 12).map((d) => ({ kind: 'song', data: d })) }));
    const sec = el('<div></div>'); view.appendChild(sec);
    h.sections.forEach((s) => sec.appendChild(shelf(s)));
    highlightRows();
    let token = h.continuation, busy = false;
    view.onscroll = async () => { if (!token || busy || view.scrollTop + view.clientHeight < view.scrollHeight - 500 || !location.hash.startsWith('#/home')) return; busy = true; try { const r = await api('/home?token=' + encodeURIComponent(token)); token = r.continuation; r.sections.forEach((s) => sec.appendChild(shelf(s))); highlightRows(); } catch { token = null; } busy = false; };
  },
  async search(q) {
    q = decodeURIComponent(q || '');
    view.innerHTML = `<h1>Search</h1><div class="sbox">${ic('search')}<input class="search" id="sq" placeholder="Songs, albums, artists, playlists…" value="${esc(q)}" autocomplete="off"></div><div id="sugg" class="sugg"></div><div id="schips"></div><div id="sres"></div>`;
    const inp = $('#sq'); if (!q) inp.focus();
    let st; inp.oninput = () => { clearTimeout(st); st = setTimeout(async () => { const v = inp.value.trim(); if (!v) return ($('#sugg').innerHTML = ''); try { const r = await api('/suggest?q=' + encodeURIComponent(v)); if (inp.value.trim() !== v) return; $('#sugg').innerHTML = r.queries.slice(0, 6).map((x) => `<a href="#/search/${encodeURIComponent(x)}">${esc(x)}</a>`).join(''); } catch {} }, 200); };
    inp.onkeydown = (e) => { if (e.key === 'Enter' && inp.value.trim()) location.hash = '#/search/' + encodeURIComponent(inp.value.trim()); };
    const res = $('#sres');
    if (!q) { try { const m = await api('/moods'); m.slice(0, 3).forEach((sec) => { res.appendChild(el(`<h2 class="sh">${esc(sec.title)}</h2>`)); const g = el('<div class="chips"></div>'); sec.items.forEach((i) => { const a = el(`<a class="chip">${esc(i.title)}</a>`); a.href = '#/search/' + encodeURIComponent(i.title); g.appendChild(a); }); res.appendChild(g); }); } catch {} return; }
    $('#sugg').innerHTML = '';
    let filter = 'all'; const chips = el('<div class="chips"></div>');
    ['all', 'songs', 'albums', 'artists', 'playlists', 'videos'].forEach((f) => { const b = el(`<button class="chip ${f === filter ? 'on' : ''}">${f[0].toUpperCase() + f.slice(1)}</button>`); b.onclick = () => { filter = f; chips.querySelectorAll('.chip').forEach((x) => x.classList.remove('on')); b.classList.add('on'); run(); }; chips.appendChild(b); });
    $('#schips').appendChild(chips);
    async function run() {
      res.innerHTML = spinner();
      try {
        if (filter === 'all') {
          const r = await api('/search/summary?q=' + encodeURIComponent(q)); res.innerHTML = '';
          if (r.didYouMean) res.appendChild(el(`<p class="muted">Did you mean <a href="#/search/${encodeURIComponent(r.didYouMean)}" style="color:var(--accent)">${esc(r.didYouMean)}</a>?</p>`));
          if (r.top) { res.appendChild(el('<h2 class="sh">Top result</h2>')); const g = el('<div class="shelf"></div>'); g.appendChild(itemCard(r.top)); res.appendChild(g); }
          r.sections.forEach((s) => res.appendChild(shelf(s)));
          if (!r.top && !r.sections.length) res.innerHTML = '<p class="muted">Nothing found.</p>';
        } else {
          const r = await api(`/search?q=${encodeURIComponent(q)}&filter=${filter}`); res.innerHTML = '';
          const songs = r.items.filter((i) => i.kind === 'song').map((i) => i.data);
          if (songs.length) { const rows = el('<div class="rows"></div>'); songs.forEach((s, i) => rows.appendChild(songRow(s, songs, i, { album: true, dur: true }))); res.appendChild(rows); }
          const others = r.items.filter((i) => i.kind !== 'song'); if (others.length) { const g = el('<div class="grid"></div>'); others.forEach((i) => g.appendChild(itemCard(i))); res.appendChild(g); }
          if (!r.items.length) res.innerHTML = '<p class="muted">Nothing found.</p>';
        }
        highlightRows();
      } catch (e) { res.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
    }
    run();
  },
  async album(id) {
    view.innerHTML = spinner(); const a = await api('/album/' + id); const al = a.album;
    view.innerHTML = `<div class="hd"><div class="cov" style="${bg(al.thumbnail, 500)}"></div><div><div class="k">Album${al.year ? ' · ' + al.year : ''}</div><h1>${esc(al.title)}</h1><div class="sub">${(al.artists || []).map((x) => x.id ? `<a href="#/artist/${esc(x.id)}">${esc(x.name)}</a>` : esc(x.name)).join(', ')} · ${a.songs.length} songs</div><div class="acts"><button class="btn" id="pa">${ic('play')} Play</button><button class="btn g" id="ps">${ic('shuffle')} Shuffle</button></div></div></div><div class="rows" id="rows"></div>`;
    a.songs.forEach((s) => { s.thumbnail = al.thumbnail || s.thumbnail; if (!s.album) s.album = { name: al.title, id: al.browseId }; });
    a.songs.forEach((s, i) => $('#rows').appendChild(songRow(s, a.songs, i, { num: true, dur: true })));
    $('#pa').onclick = () => playList(a.songs, 0); $('#ps').onclick = () => playList(shuffled(a.songs), 0);
    if (a.otherVersions?.length) view.appendChild(shelf({ title: 'Other versions', items: a.otherVersions }));
    highlightRows();
  },
  async artist(id) {
    view.innerHTML = spinner(); const a = await api('/artist/' + id); const ar = a.artist;
    const first = a.sections.find((s) => s.items.some((i) => i.kind === 'song'));
    const firstSongs = first ? first.items.filter((i) => i.kind === 'song').map((i) => i.data) : [];
    view.innerHTML = `${a.banner ? `<div class="banner" style="${bg(a.banner, 1200)}"></div><div class="banner-t">` : '<div>'}<h1>${esc(ar.title)}</h1><div class="sub">${esc([a.monthlyListeners, a.subscribers && a.subscribers + ' subscribers'].filter(Boolean).join(' · '))}</div><div class="hd"><div class="acts"><button class="btn" id="pa">${ic('shuffle')} Shuffle</button><button class="btn g" id="pr">${ic('radio')} Radio</button></div></div></div>`;
    if (a.description) view.appendChild(el(`<p class="muted" style="max-width:720px;margin:0 0 8px">${esc(a.description.slice(0, 340))}${a.description.length > 340 ? '…' : ''}</p>`));
    const go = async (ep) => { const r = await api('/next?' + new URLSearchParams({ ...(ep?.videoId && { videoId: ep.videoId }), ...(ep?.playlistId && { playlistId: ep.playlistId }), ...(ep?.params && { params: ep.params }) })); if (r.items.length) playList(r.items, 0); else toast('Nothing to play'); };
    $('#pa').onclick = () => (a.shuffleEndpoint ? go(a.shuffleEndpoint).catch((e) => toast(e.message)) : firstSongs.length && playList(shuffled(firstSongs), 0));
    $('#pr').onclick = () => (a.radioEndpoint ? go(a.radioEndpoint).catch((e) => toast(e.message)) : firstSongs[0] && playOne(firstSongs[0]));
    a.sections.forEach((s) => view.appendChild(shelf(s)));
    highlightRows();
  },
  async playlist(id) {
    view.innerHTML = spinner(); const p = await api('/playlist/' + id); const pl = p.playlist; const all = p.songs.slice();
    view.innerHTML = `<div class="hd"><div class="cov" style="${bg(pl.thumbnail || all[0]?.thumbnail, 500)}"></div><div><div class="k">Playlist${pl.author ? ' · ' + esc(pl.author) : ''}</div><h1>${esc(pl.title)}</h1><div class="acts"><button class="btn" id="pa">${ic('play')} Play</button><button class="btn g" id="ps">${ic('shuffle')} Shuffle</button></div></div></div><div class="rows" id="rows"></div>`;
    const rows = $('#rows'); const add = (songs, base) => songs.forEach((s, i) => rows.appendChild(songRow(s, all, base + i, { num: true, dur: true, album: true })));
    add(all, 0); $('#pa').onclick = () => playList(all, 0); $('#ps').onclick = () => playList(shuffled(all), 0);
    let token = p.continuation, busy = false;
    view.onscroll = async () => { if (token && !busy && view.scrollTop + view.clientHeight > view.scrollHeight - 500 && location.hash.startsWith('#/playlist')) { busy = true; try { const r = await api(`/playlist/${id}?token=${encodeURIComponent(token)}`); const base = all.length; all.push(...r.songs); token = r.continuation; add(r.songs, base); highlightRows(); } catch { token = null; } busy = false; } };
    highlightRows();
  },
  library() {
    view.innerHTML = `<h1>Library</h1><div class="chips"><a class="chip" href="#/liked">${ic('heartFilled')} Liked songs · ${liked.length}</a>${playlists.map((p) => `<a class="chip" href="#/pl/${p.id}">${esc(p.name)} · ${p.songs.length}</a>`).join('')}<button class="chip" id="np">${ic('plus')} New playlist</button></div>`;
    $('#np').onclick = () => { newPlaylist(); pages.library(); };
    const recent = store.get('recent', []); if (recent.length) view.appendChild(shelf({ title: 'Recently played', items: recent.map((d) => ({ kind: 'song', data: d })) }));
    highlightRows();
  },
  liked() { localList('Liked songs', liked, null); },
  pl(id) { const p = playlists.find((x) => x.id === id); if (!p) return (view.innerHTML = '<p class="muted">Playlist not found.</p>'); localList(p.name, p.songs, p); },
};
function localList(title, songs, pl) {
  view.innerHTML = `<h1>${esc(title)}</h1><p class="sub">${songs.length} songs · saved in this browser</p><div class="acts" style="display:flex;gap:8px;margin:14px 0 18px"><button class="btn" id="pa">${ic('play')} Play</button><button class="btn g" id="ps">${ic('shuffle')} Shuffle</button>${pl ? '<button class="btn g" id="rn">Rename</button><button class="btn g" id="dl">Delete</button>' : ''}</div><div class="rows" id="rows"></div>`;
  songs.forEach((s, i) => { const r = songRow(s, songs, i, { num: true, dur: true, album: true }); if (pl) { const x = el(`<button class="ib" aria-label="Remove from playlist">${ic('close')}</button>`); x.onclick = (e) => { e.stopPropagation(); pl.songs.splice(i, 1); savePlaylists(); localList(title, pl.songs, pl); }; r.querySelector('.acts').appendChild(x); } $('#rows').appendChild(r); });
  $('#pa').onclick = () => songs.length && playList(songs, 0); $('#ps').onclick = () => songs.length && playList(shuffled(songs), 0);
  if (pl) { $('#rn').onclick = () => { const n = prompt('Rename playlist', pl.name); if (n) { pl.name = n; savePlaylists(); localList(n, pl.songs, pl); } }; $('#dl').onclick = () => { if (confirm('Delete “' + pl.name + '”?')) { playlists = playlists.filter((x) => x !== pl); savePlaylists(); location.hash = '#/library'; } }; }
  highlightRows();
}

// ---------- router ----------
let navToken = 0;
async function route() {
  const [, page = 'home', ...rest] = (location.hash || '#/home').split('/');
  view.onscroll = null; view.scrollTop = 0; clearInterval(heroTimer); renderRail();
  const fn = pages[page] || pages.home; const tok = ++navToken;
  try { await fn(rest.join('/')); } catch (e) { if (tok === navToken) fail(e); }
}
addEventListener('hashchange', route);
syncToggles(); renderPill(); route();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
