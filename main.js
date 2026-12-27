(() => {
  'use strict';

  const config = window.SITE_CONFIG || {};
  const $ = (selector) => document.querySelector(selector);

  /* Sections */

  const sections = [...document.querySelectorAll('main section')];

  function showSection() {
    const id = location.hash.slice(1);
    const current = sections.find((s) => s.id === id) || sections[0];
    for (const s of sections) s.classList.toggle('current', s === current);
    for (const a of document.querySelectorAll('nav a')) {
      if (a.hash === '#' + current.id) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    const heading = current.querySelector('h1, h2').textContent;
    document.title = current === sections[0] ? heading : `${heading} · Shaikh Haris Jamal`;
  }

  addEventListener('hashchange', () => { showSection(); scrollTo(0, 0); });
  showSection();

  /* Dark mode */

  const root = document.documentElement;
  const themeButton = $('.theme');

  function setTheme(dark) {
    root.classList.toggle('dark', dark);
    themeButton.setAttribute('aria-pressed', dark);
  }

  setTheme(root.classList.contains('dark'));

  themeButton.addEventListener('click', () => {
    const dark = !root.classList.contains('dark');
    try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch {}

    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setTheme(dark);
      return;
    }

    // Light spreads out of the button, and goes back into it when the page turns dark.
    const box = themeButton.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const circles = [`circle(0 at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`];
    const change = document.startViewTransition(() => setTheme(dark));
    change.ready.then(() => {
      const animation = root.animate({ clipPath: dark ? circles.reverse() : circles }, {
        duration: 600,
        easing: 'ease-in-out',
        fill: 'forwards',
        pseudoElement: `::view-transition-${dark ? 'old' : 'new'}(root)`, // always the light page
      });
      change.finished.then(() => animation.cancel()); // or it would play again next time
    }).catch(() => {}); // clicked again before it began: the colours still change
  });

  /* The record in the browser tab spins, at the 33⅓ turns a minute of a real one. */

  function spinRecord() {
    const FRAMES = 24;
    const TURN = 60_000 / (100 / 3); // ms
    const SIZE = 64;
    const link = $('link[rel="icon"]');
    const record = new Image();
    record.src = link.href;
    record.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = SIZE;
      const ctx = canvas.getContext('2d');
      const half = SIZE / 2;
      const frames = Array.from({ length: FRAMES }, (_, i) => {
        ctx.clearRect(0, 0, SIZE, SIZE);
        ctx.save();
        ctx.translate(half, half);
        ctx.rotate(i / FRAMES * Math.PI * 2);
        ctx.drawImage(record, -half, -half, SIZE, SIZE);
        ctx.restore();
        return canvas.toDataURL();
      });
      setInterval(() => {
        // Browsers slow hidden tabs down, which would make it stutter.
        if (!document.hidden) link.href = frames[Math.floor(performance.now() % TURN / TURN * FRAMES)];
      }, TURN / FRAMES);
    };
  }

  if (matchMedia('(prefers-reduced-motion: no-preference)').matches) spinRecord();

  /* Listening bar */

  const REFRESH = 60_000;
  const api = `https://api.listenbrainz.org/1/user/${encodeURIComponent(config.listenBrainzUser)}/`;
  const profile = `https://listenbrainz.org/user/${encodeURIComponent(config.listenBrainzUser)}/`;
  const bar = $('#listening');
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const mbid = (value) => (/^[0-9a-f-]{36}$/i.test(value) ? value : null);

  let blockedUntil = 0; // set from the rate-limit headers
  let nextRefresh = 0;
  let refreshing = false;
  let timer;
  let coverUrl;

  async function getListen(path) {
    await sleep(Math.max(0, blockedUntil - Date.now()));
    const res = await fetch(api + path, { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
    const remaining = res.headers.get('X-RateLimit-Remaining');
    if (res.status === 429 || remaining === '0') {
      const seconds = Number(res.headers.get('X-RateLimit-Reset-In')) || 60;
      blockedUntil = Date.now() + seconds * 1000;
    }
    if (!res.ok) throw new Error(`ListenBrainz: ${res.status}`);
    return (await res.json()).payload.listens[0];
  }

  function coverFor(mapping, info) {
    const release = mbid(mapping.caa_release_mbid);
    if (release && Number.isInteger(mapping.caa_id)) {
      return `https://coverartarchive.org/release/${release}/${mapping.caa_id}-250.jpg`;
    }
    const fallback = mbid(mapping.release_mbid) || mbid(info.release_mbid);
    return fallback && `https://coverartarchive.org/release/${fallback}/front-250`;
  }

  function showTrack(listen, status) {
    const track = listen.track_metadata;
    const mapping = track.mbid_mapping || {};
    const info = track.additional_info || {};
    const recording = mbid(mapping.recording_mbid) || mbid(info.recording_mbid);

    $('.track-name').textContent = $('.track-name').title = track.track_name;
    $('.track-artist').textContent = $('.track-artist').title = track.artist_name;
    $('.track-status').textContent = status;

    const play = $('.play');
    play.href = recording ? `https://listenbrainz.org/track/${recording}/` : profile;
    play.setAttribute('aria-label', recording
      ? `${track.track_name} by ${track.artist_name} on ListenBrainz`
      : 'My ListenBrainz profile');

    const url = coverFor(mapping, info);
    if (url !== coverUrl) {
      coverUrl = url;
      $('.cover').replaceChildren();
      if (url) {
        const img = new Image();
        img.alt = '';
        // Added only once loaded, so a missing cover stays a grey square.
        img.onload = () => { if (coverUrl === url) $('.cover').replaceChildren(img); };
        img.src = url;
      }
    }
    bar.hidden = false;
  }

  async function refresh() {
    clearTimeout(timer);
    if (refreshing || document.hidden) return;
    const wait = Math.max(nextRefresh, blockedUntil) - Date.now();
    if (wait > 0) {
      timer = setTimeout(refresh, wait);
      return;
    }
    refreshing = true;
    nextRefresh = Date.now() + REFRESH;
    try {
      const playing = await getListen('playing-now');
      if (playing) {
        showTrack(playing, 'Playing now');
      } else {
        // Nothing is playing, so don't keep saying so if the next call fails.
        $('.track-status').textContent = 'Last played';
        const last = await getListen('listens?count=1');
        if (last) showTrack(last, 'Last played');
      }
    } catch {
      // Keep the last good track. With none yet, the bar is still hidden.
    }
    refreshing = false;
    refresh(); // schedules the next one
  }

  document.addEventListener('visibilitychange', refresh);
  refresh();

  /* Portrait printed in dots that lean away from the pointer.
     Adapted from halftone-portrait.tsx in https://github.com/CaliCastle/cali.so
     Copyright (c) 2022-2026 Cali Castle, MIT License (see licenses/cali.so.txt). */

  function drawPortrait(canvas) {
    const CELL = 2.5; // px between dots
    const FAINTEST = 0.22; // so dark hair still shows on a dark page
    const REACH = 150; // how far the pointer is felt, in px
    const PUSH = 3; // how far a dot can move, in px
    const SWELL = 0.08; // how much a dot can grow

    const ctx = canvas.getContext('2d');
    const photo = new Image();
    const away = -1e4;
    const pointer = { x: away, y: away };
    const target = { x: away, y: away };
    let size = 0;
    let dots = [];
    let frame = 0;

    // Read the photo at one pixel per dot.
    function sample() {
      dots = [];
      const count = Math.round(size / CELL);
      if (!count || !photo.naturalWidth) return;
      const small = document.createElement('canvas');
      small.width = small.height = count;
      const pen = small.getContext('2d', { willReadFrequently: true });
      pen.imageSmoothingQuality = 'high';
      const scale = Math.max(count / photo.naturalWidth, count / photo.naturalHeight);
      const w = photo.naturalWidth * scale;
      const h = photo.naturalHeight * scale;
      pen.drawImage(photo, (count - w) / 2, (count - h) / 2, w, h);
      const { data } = pen.getImageData(0, 0, count, count);

      const light = [];
      for (let i = 0; i < data.length; i += 4) {
        light.push((0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255);
      }
      // Stretch the contrast of what’s left in the photo, ignoring the extremes.
      const sorted = light.filter((_, i) => data[i * 4 + 3] > 127).sort((a, b) => a - b);
      const low = sorted[Math.floor(sorted.length * 0.05)];
      const range = Math.max(0.05, sorted[Math.floor(sorted.length * 0.95)] - low);

      const dark = root.classList.contains('dark');
      light.forEach((value, i) => {
        const level = Math.min(1, Math.max(0, (value - low) / range));
        const x = (i % count + 0.5) * CELL;
        const y = (Math.floor(i / count) + 0.5) * CELL;
        // Dark ink on a light page, light ink on a dark one.
        const tone = Math.max(FAINTEST, dark ? level ** 0.55 : (1 - level) ** 0.95);
        const solid = data[i * 4 + 3] / 255; // nothing is printed where the photo is cut out
        if (solid > 0.1) dots.push({ x, y, tone: tone * solid });
      });
    }

    function draw() {
      const density = devicePixelRatio || 1;
      ctx.setTransform(density, 0, 0, density, 0, 0);
      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = getComputedStyle(canvas).color;
      ctx.beginPath();
      for (const dot of dots) {
        let { x, y } = dot;
        let radius = dot.tone * CELL * 0.52;
        const dx = x - pointer.x;
        const dy = y - pointer.y;
        const distance = Math.hypot(dx, dy);
        if (distance < REACH) {
          const t = 1 - distance / REACH;
          const pull = t * t * (3 - 2 * t);
          radius *= 1 + SWELL * pull;
          x += dx * PUSH * pull / (distance || 1);
          y += dy * PUSH * pull / (distance || 1);
        }
        ctx.moveTo(x + radius, y);
        ctx.arc(x, y, radius, 0, Math.PI * 2);
      }
      ctx.fill();
    }

    function follow() {
      frame = 0;
      const dx = target.x - pointer.x;
      const dy = target.y - pointer.y;
      pointer.x += dx * 0.16;
      pointer.y += dy * 0.16;
      draw();
      if (Math.hypot(dx, dy) > 0.5) frame = requestAnimationFrame(follow);
    }

    function point(x, y) {
      // Start at the edge the pointer came in by, not from far away.
      if (pointer.x < away / 2) Object.assign(pointer, { x, y });
      Object.assign(target, { x, y });
      frame ||= requestAnimationFrame(follow);
    }

    function print() { sample(); draw(); }

    photo.onload = print;
    photo.src = canvas.dataset.src;
    new ResizeObserver(() => {
      size = canvas.clientWidth;
      canvas.width = canvas.height = Math.round(size * (devicePixelRatio || 1));
      print();
    }).observe(canvas);
    new MutationObserver(print).observe(root, { attributeFilter: ['class'] });

    if (matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches) {
      canvas.addEventListener('pointermove', (event) => point(event.offsetX, event.offsetY));
      canvas.addEventListener('pointerleave', () => point(-REACH * 2, target.y));
    }
  }

  drawPortrait($('.portrait'));

  /* Album covers on the about page. Without them the page is only text. */

  async function showAlbums() {
    const SHOWN = 8;
    const url = `https://api.listenbrainz.org/1/stats/user/${encodeURIComponent(config.listenBrainzUser)}/release-groups?range=month&count=30`;
    const response = await fetch(url);
    if (response.status !== 200) return; // 204 means there are no statistics yet
    const { payload } = await response.json();

    // The same album can be listed twice, as different editions.
    const seen = new Set();
    const albums = payload.release_groups.filter((album) => {
      const name = album.release_group_name.toLowerCase().replace(/\(.*?\)/g, '').trim();
      if (!album.caa_id || !mbid(album.release_group_mbid) || !coverFor(album, {}) || seen.has(name)) return false;
      return seen.add(name);
    });
    if (albums.length < SHOWN) return;

    const spares = albums.slice(SHOWN);
    function fill(item, album) {
      const label = `${album.release_group_name} by ${album.artist_name}`;
      const link = document.createElement('a');
      link.href = `https://listenbrainz.org/album/${album.release_group_mbid}/`;
      link.title = label;
      const img = new Image(500, 500);
      img.alt = label;
      img.onload = () => img.classList.add('loaded');
      img.onerror = () => { if (spares.length) fill(item, spares.shift()); };
      img.src = coverFor(album, {}).replace('-250', '-500'); // sharp on dense screens
      link.append(img);
      item.replaceChildren(link);
    }
    $('.albums ul').replaceChildren(...albums.slice(0, SHOWN).map((album) => {
      const item = document.createElement('li');
      fill(item, album);
      return item;
    }));
    $('.albums').hidden = false;
  }

  showAlbums().catch(() => {});

  /* Pull requests. index.html holds a copy; this brings it up to date. */

  const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

  function pullItem(pull) {
    const link = document.createElement('a');
    link.href = pull.html_url;
    // Drop ticket numbers and prefixes such as "LB-123:" and "fix(trace):".
    link.textContent = pull.title
      .replace(/^(LB-\d+|(feat|fix|docs|refactor|test|chore|ci|perf|build|style)(\([^)]*\))?!?):\s*/, '')
      .replace(/^./, (letter) => letter.toUpperCase());
    const title = document.createElement('h4');
    title.append(link);
    const time = document.createElement('time');
    time.dateTime = pull.date.slice(0, 10);
    // Some browsers write "Sept".
    time.textContent = (pull.state === 'open' ? 'since ' : '') + day.format(new Date(time.dateTime)).replace('Sept', 'Sep');
    const item = document.createElement('li');
    item.className = 'pull';
    item.append(title, ' ', time);
    return item;
  }

  function showPulls(box, pulls) {
    const list = document.createElement('ul');
    list.append(...pulls.map(pullItem));
    const old = box.querySelector('ul');
    // Leave the page alone when nothing changed, so keyboard focus isn't lost.
    if (list.innerHTML === old.innerHTML) return;
    old.replaceWith(list);
    const kind = box.classList.contains('open') ? 'open' : 'merged';
    box.querySelector('h4').textContent = `${pulls.length} ${kind} pull request${pulls.length === 1 ? '' : 's'}`;
    box.hidden = !pulls.length;
  }

  async function loadPulls() {
    const query = `author:${config.githubUser} type:pr org:metabrainz org:jaegertracing`;
    const pulls = [];
    let total;
    do {
      const page = pulls.length / 100 + 1;
      const res = await fetch(`https://api.github.com/search/issues?per_page=100&page=${page}&q=${encodeURIComponent(query)}`,
        { signal: AbortSignal.timeout(15_000) });
      const data = await res.json();
      if (!res.ok || data.incomplete_results || !data.items.length) throw new Error('GitHub: no full answer');
      pulls.push(...data.items);
      total = data.total_count;
    } while (pulls.length < total && pulls.length % 100 === 0);

    for (const pull of pulls) pull.date = pull.pull_request.merged_at || pull.created_at;
    pulls.sort((a, b) => b.date.localeCompare(a.date));

    for (const org of document.querySelectorAll('[data-org]')) {
      const mine = pulls.filter((p) => p.repository_url.includes(`/repos/${org.dataset.org}/`));
      showPulls(org.querySelector('.open'), mine.filter((p) => p.state === 'open'));
      showPulls(org.querySelector('.merged'), mine.filter((p) => p.pull_request.merged_at));
    }
  }

  let pullsLoaded = false;
  function openSourceShown() {
    if (pullsLoaded || !$('#open-source').classList.contains('current')) return;
    pullsLoaded = true;
    loadPulls().catch(() => { pullsLoaded = false; }); // keep the copy, retry next visit
  }
  addEventListener('hashchange', openSourceShown);
  openSourceShown();

  /* Guestbook */

  const form = $('#sign');
  const status = $('#sign-status');
  const note = $('#guestbook-note');

  function guestbook(query, options = {}) {
    return fetch(`${config.supabaseUrl.replace(/\/+$/, '')}/rest/v1/guestbook${query}`, {
      ...options,
      headers: { apikey: config.supabaseKey, ...options.headers },
      signal: AbortSignal.timeout(15_000),
    });
  }

  function renderMessage({ message, name, created_at }) {
    const li = document.createElement('li');
    const text = document.createElement('p');
    text.className = 'message';
    text.dir = 'auto';
    text.textContent = message;
    const by = document.createElement('p');
    if (name) {
      const who = document.createElement('i');
      who.textContent = `${name}, `;
      by.append(who);
    }
    const d = new Date(created_at);
    const pad = (n) => String(n).padStart(2, '0');
    by.append(`${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`);
    li.append(text, by);
    return li;
  }

  async function loadMessages() {
    try {
      const res = await guestbook('?select=message,name,created_at&order=created_at.desc');
      if (!res.ok) throw new Error(`Guestbook: ${res.status}`);
      $('#messages').replaceChildren(...(await res.json()).map(renderMessage));
    } catch {
      note.textContent = 'Messages couldn’t be loaded right now.';
    }
  }

  let sending = false;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (sending) return;
    const message = form.message.value.trim();
    const name = form.elements.name.value.trim() || null;
    const email = form.email.value.trim() || null;
    if (!message) {
      status.textContent = 'Please write a message first.';
      return;
    }
    sending = true;
    status.textContent = 'Sending…';
    try {
      if (form.topic.value) throw new Error('Honeypot filled');
      const res = await guestbook('', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ message, name, email }),
      });
      if (!res.ok) throw new Error(`Guestbook: ${res.status}`);
      form.reset();
      status.textContent = 'Thanks. It’ll appear once I’ve approved it.';
    } catch {
      status.textContent = 'It didn’t send. Your message is still here, so please try again in a minute.';
    }
    sending = false;
  });

  if (config.supabaseUrl && config.supabaseKey) {
    form.hidden = false;
    loadMessages();
  } else {
    note.textContent = 'The guestbook isn’t set up yet.';
  }
})();
