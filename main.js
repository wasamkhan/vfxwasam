/* Wasam — portfolio scripts
   1. Video player (opens over the page when a thumbnail is clicked)
   2. Reveal: things pop in as you scroll to them
   3. Hero: background reel, parallax on scroll and pointer
   4. Video cards tilt toward the pointer
   5. Timeline dock: animated with scroll
*/

const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const FINE_POINTER = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/* ---------- 1. Video player ---------- */
(() => {
  const box = document.querySelector('#lightbox');
  if (!box || typeof box.showModal !== 'function') return; // old browser: links just open YouTube

  const player = box.querySelector('#lb-player');
  const title = box.querySelector('#lb-title');
  const views = box.querySelector('#lb-views');
  const channel = box.querySelector('#lb-channel');

  function open(link) {
    const d = link.dataset;

    title.textContent = d.title;
    views.hidden = !d.views;
    views.querySelector('.views-num').textContent = d.views;

    channel.textContent = '';
    if (d.avatar) {
      const img = document.createElement('img');
      img.src = d.avatar;
      img.alt = '';
      img.width = 36;
      img.height = 36;
      channel.appendChild(img);
    }
    channel.appendChild(document.createTextNode(d.channel));
    if (d.subs) {
      const subs = document.createElement('span');
      subs.className = 'subs';
      subs.textContent = d.subs;
      channel.appendChild(subs);
    }

    const iframe = document.createElement('iframe');
    iframe.src = `https://www.youtube-nocookie.com/embed/${d.yt}?autoplay=1&rel=0`;
    iframe.title = d.title;
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    player.replaceChildren(iframe);

    box.showModal();
  }

  // Closing (button, Esc, or a click outside) stops the video.
  box.addEventListener('close', () => player.replaceChildren());
  box.addEventListener('click', (event) => {
    if (event.target === box) box.close();
  });

  document.querySelectorAll('a.yt[data-yt]').forEach((link) => {
    link.addEventListener('click', (event) => {
      // Let cmd/ctrl/shift/middle click open YouTube in a new tab as normal.
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
      event.preventDefault();
      open(link);
    });
  });
})();

/* ---------- 2. Reveal on scroll ---------- */
(() => {
  // Headings join in from here, so the page is complete without JavaScript.
  document.querySelectorAll('.ask, .answer, .after-wall, .hire .lead, .hire .btn')
    .forEach((el) => el.classList.add('reveal'));

  const items = document.querySelectorAll('.reveal');
  if (REDUCED || !('IntersectionObserver' in window)) {
    items.forEach((el) => el.classList.add('in'));
    return;
  }

  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('in');
      io.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.1 });

  items.forEach((el) => io.observe(el));
})();

/* ---------- 3. Hero: reel + parallax ---------- */
(() => {
  const top = document.querySelector('.top');
  const video = document.querySelector('.hero-video');
  if (!top) return;

  if (video) {
    if (REDUCED) {
      // Still frame only.
      video.removeAttribute('autoplay');
      video.pause();
    } else if ('IntersectionObserver' in window) {
      // Only play while the hero is on screen.
      new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting) video.play().catch(() => {});
        else video.pause();
      }).observe(top);
    }
  }

  if (REDUCED) return;

  let sy = 0, mx = 0, my = 0, queued = false;
  function apply() {
    queued = false;
    top.style.setProperty('--sy', sy.toFixed(1));
    top.style.setProperty('--mx', mx.toFixed(3));
    top.style.setProperty('--my', my.toFixed(3));
  }
  function queue() {
    if (!queued) {
      queued = true;
      requestAnimationFrame(apply);
    }
  }

  window.addEventListener('scroll', () => {
    sy = Math.min(window.scrollY, top.offsetHeight);
    queue();
  }, { passive: true });

  if (FINE_POINTER) {
    top.addEventListener('pointermove', (event) => {
      const r = top.getBoundingClientRect();
      mx = ((event.clientX - r.left) / r.width - 0.5) * 2;
      my = ((event.clientY - r.top) / r.height - 0.5) * 2;
      queue();
    });
  }
})();

/* ---------- 4. Card tilt ---------- */
(() => {
  if (REDUCED || !FINE_POINTER) return;

  document.querySelectorAll('.vid .frame').forEach((frame) => {
    frame.addEventListener('pointermove', (event) => {
      const r = frame.getBoundingClientRect();
      const x = (event.clientX - r.left) / r.width - 0.5;
      const y = (event.clientY - r.top) / r.height - 0.5;
      frame.style.setProperty('--rx', `${(-y * 8).toFixed(2)}deg`);
      frame.style.setProperty('--ry', `${(x * 10).toFixed(2)}deg`);
    });
    frame.addEventListener('pointerleave', () => {
      frame.style.setProperty('--rx', '0deg');
      frame.style.setProperty('--ry', '0deg');
    });
  });
})();

/* ---------- 5. Timeline dock ---------- */
(() => {
  const dock = document.querySelector('.dock');
  if (!dock) return;

  const sections = [...document.querySelectorAll('[data-clip]')];
  const clips = [...dock.querySelectorAll('.clip')];
  const playhead = dock.querySelector('.playhead');
  const ruler = dock.querySelector('.ruler');
  const timecode = dock.querySelector('.timecode');
  const now = dock.querySelector('.now');
  const canvas = dock.querySelector('.wave');
  const ctx = canvas.getContext('2d');
  if (!sections.length || !clips.length) return;

  const FPS = 30;
  const RUNTIME = 8 * 60;      // the page "runs" 8:00, a normal upload length
  const BAR = 5;               // waveform: 3px bar + 2px gap
  const UNPLAYED = '#3b3180';
  const colours = clips.map((clip) => getComputedStyle(clip).getPropertyValue('--c').trim() || '#9b7bff');
  const pad = (n) => String(n).padStart(2, '0');

  let target = 0;      // where the scroll is, 0 to 1
  let current = 0;     // where the playhead is; it eases toward target
  let energy = 0;      // how hard the page is being scrolled, 0 to 1
  let active = -1;
  let changedAt = 0;
  let running = false;
  let last = 0;
  let width = 0, height = 0, dpr = 1, bars = [];

  // Size things: canvas for the screen, clips by how tall their sections are.
  function measure() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = canvas.getBoundingClientRect();
    width = r.width;
    height = r.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    // A fixed, natural-looking waveform (same every visit).
    bars = Array.from({ length: Math.floor(width / BAR) }, (_, i) => {
      const n = Math.sin(i * 0.73) * Math.sin(i * 0.31 + 1.7) + 0.35 * Math.sin(i * 2.1);
      return 0.25 + 0.6 * Math.abs(n);
    });

    sections.forEach((section, i) => {
      if (clips[i]) clips[i].style.setProperty('--grow', Math.max(1, section.offsetHeight));
    });
  }

  function readScroll() {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    target = max > 0 ? clamp(window.scrollY / max, 0, 1) : 0;
  }

  function drawWave(x, time) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const edges = clips.map((clip) => [clip.offsetLeft, clip.offsetLeft + clip.offsetWidth]);

    for (let i = 0; i < bars.length; i++) {
      const bx = i * BAR + 1;
      let h = bars[i];

      // Bars near the playhead jump with scroll speed.
      const dist = Math.abs(bx - x);
      if (dist < 80 && energy > 0.01) {
        h *= 1 + energy * (1 - dist / 80) * (1 + 0.6 * Math.sin(time * 0.02 + i * 1.3));
      }
      h = Math.max(2, Math.min(1, h) * height);

      // Played bars take the colour of the clip above them.
      let colour = UNPLAYED;
      if (bx <= x) {
        let k = edges.findIndex(([from, to]) => bx >= from && bx < to);
        if (k < 0) k = Math.max(0, active);
        colour = colours[k];
      }
      ctx.fillStyle = colour;
      const y = (height - h) / 2;
      if (ctx.roundRect) {
        ctx.beginPath();
        ctx.roundRect(bx, y, 3, h, 1.5);
        ctx.fill();
      } else {
        ctx.fillRect(bx, y, 3, h);
      }
    }
  }

  function render(time) {
    const docHeight = document.documentElement.scrollHeight;
    const point = current * docHeight; // the spot on the page the playhead is "over"

    let a = 0;
    sections.forEach((section, i) => {
      if (point >= section.offsetTop) a = i;
    });

    // Entering a new section: its clip widens and bounces, the label swaps.
    if (a !== active) {
      active = a;
      changedAt = time;
      clips.forEach((clip, i) => {
        clip.classList.toggle('is-active', i === a);
        clip.classList.toggle('is-done', i < a);
        if (i === a) clip.setAttribute('aria-current', 'true');
        else clip.removeAttribute('aria-current');
      });
      const clip = clips[a];
      clip.classList.remove('pop');
      void clip.offsetWidth;
      clip.classList.add('pop');
      if (now) {
        now.textContent = clip.textContent;
        now.style.color = colours[a];
        now.classList.remove('swap');
        void now.offsetWidth;
        now.classList.add('swap');
      }
    }

    // How far through this section we are fills its clip and places the playhead.
    const section = sections[a];
    const through = clamp((point - section.offsetTop) / section.offsetHeight, 0, 1);
    clips.forEach((clip, i) => {
      const p = i < a ? 100 : i === a ? through * 100 : 0;
      clip.style.setProperty('--p', `${p.toFixed(1)}%`);
    });

    const clip = clips[a];
    const x = clip.offsetLeft + through * clip.offsetWidth;
    playhead.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
    ruler.style.backgroundPositionX = `${(-current * 720).toFixed(1)}px`;

    if (timecode) {
      const frames = Math.round(current * RUNTIME * FPS);
      const s = Math.floor(frames / FPS);
      timecode.textContent = `00:${pad(Math.floor(s / 60))}:${pad(s % 60)}:${pad(frames % FPS)}`;
    }

    drawWave(x, time);
  }

  function frame(time) {
    const dt = clamp(time - last, 1, 50);
    last = time;

    const before = current;
    if (REDUCED) {
      current = target;
    } else {
      current += (target - current) * (1 - Math.pow(0.001, dt / 380));
      if (Math.abs(target - current) < 0.0002) current = target;
    }

    const speed = Math.abs(current - before) * document.documentElement.scrollHeight / dt; // px per ms
    energy = REDUCED ? 0 : Math.max(energy * Math.pow(0.9, dt / 16), Math.min(1, speed / 2.2));

    render(time);

    // Keep going while anything is still moving (playhead, waveform, a clip resizing).
    if (current !== target || energy > 0.02 || time - changedAt < 800) {
      requestAnimationFrame(frame);
    } else {
      running = false;
    }
  }

  function kick() {
    readScroll();
    if (!running) {
      running = true;
      last = performance.now();
      requestAnimationFrame(frame);
    }
  }

  function refresh() {
    measure();
    changedAt = performance.now(); // clips may be resizing
    kick();
  }

  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', refresh);
  window.addEventListener('load', refresh);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(refresh);
  refresh();
})();
