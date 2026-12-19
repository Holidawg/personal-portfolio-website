;(() => {
  function initKoiPond() {
    const sea = document.querySelector('.koi-pond');
    if (!sea || sea.dataset.koiReady) return;
    const ctx = sea.getContext('2d');
    if (!ctx) return;
    sea.dataset.koiReady = 'true';
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    // The raised dorsal fin, rounded belly and trailing lower fin form a side profile.
    const silhouette = [
      '              /|',
      '           __/||___',
      '  ~~     /::::::::::--',
      '    ~~__/:::::::::::::-',
      '     ~~~:::::::::::::::)',
      '    ~~  ::::::://::::-',
      '  ~~     ----://:---',
      '             //'
    ];
    const palettes = [
      ['#c69d80', '#d66344'],
      ['#bda57f', '#d89637'],
      ['#abb2ac', '#bc604d']
    ];
    const fish = Array.from({length: 16}, (_, i) => ({ id: i, dir: i % 2 ? -1 : 1, food: null }));
    function drawKoi(f, x, y, direction, phase) {
      const [pearl, vermilion] = palettes[f.id % palettes.length];
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(direction, 1);
      ctx.rotate(0.16 * Math.cos(phase));
      const scale = 0.72 + (f.id % 3) * 0.11;
      ctx.scale(scale, scale);
      ctx.font = '8px monospace';
      silhouette.forEach((line, row) => {
        for (let col = 0; col < line.length; col++) {
          const mark = line[col];
          if (mark === ' ') continue;
          const tail = (25 - col) / 25;
          const bend = 14 * tail ** 1.6 * Math.sin(phase * 4.5 - tail * 4);
          const patch = Math.sin(col * 0.7 + f.id + row * 0.4) + 0.5 * Math.cos(row * 1.2);
          ctx.fillStyle = patch > 0.15 && mark === ':' ? vermilion : pearl;
          ctx.fillText(mark === ':' && patch > 0.15 ? '+' : mark, (col - 13) * 4, (row - 4) * 3.5 + bend);
        }
      });
      ctx.restore();
    }
    let width, height, time = 0, last = 0, frame = 0, visible = true;
    let pointer = null;
    let ripples = [];
    let bubbles = [];
    let nextBubble = 0;
    function drawBubbles() {
      if (reduced.matches) { bubbles = []; return; }
      if (pointer && time >= nextBubble) {
        bubbles.push({ ...pointer, start: time, drift: Math.random() * 6, mark: Math.random() < 0.35 ? 'O' : 'o' });
        nextBubble = time + 0.16;
      }
      bubbles = bubbles.filter(b => time - b.start < 1.6);
      for (const b of bubbles) {
        const age = time - b.start;
        ctx.fillStyle = 'rgba(53,143,151,' + (0.78 * (1 - age / 1.6)) + ')';
        ctx.fillText(b.mark, b.x + 4 * Math.sin(age * 4 + b.drift), b.y - 5 - age * 36);
      }
    }
    const kelp = ['  )   (', ' (  )  )', '  ) ( (', ' (   ) )', '  ) / /', '   | /'];
    const coral = ['  Y    y', '   Y  /  Y', ' y  |/  /', '  \\ |  Y', '   \\| /', '    |/'];
    function drawGarden() {
      ctx.save();
      ctx.font = '10px monospace';
      for (const [pos, plant] of [[0.06, kelp], [0.28, coral], [0.6, kelp], [0.86, coral]]) {
        ctx.fillStyle = plant === kelp ? '#a5c3b4' : '#d2aba0';
        plant.forEach((line, i) => {
          const sway = plant === kelp ? (5 - i) * 0.55 * Math.sin(time + pos * 9) : 0;
          ctx.fillText(line, pos * width + sway, height - 21 - (5 - i) * 7);
        });
      }
      ctx.restore();
    }
    function wrap(value, span) { return ((value % span) + span) % span; }
    function school() {
      return fish.slice(0, Math.max(6, Math.ceil(width / 84)));
    }

    function feed({ x, y }) {
      // Give the two closest available fish one pellet each.
      const distance = f => Math.hypot(f.x - x, f.y - y);
      const nearby = school().filter(f => !f.food).sort((a, b) => distance(a) - distance(b));
      nearby.slice(0, 2).forEach((f, i) => {
        f.food = { x, y: Math.max(4, Math.min(height - 4, y + (i ? 6 : -6))) };
        f.dir = x < 45 ? -1 : x > width - 45 || x > f.x ? 1 : -1;
      });
      if (!reduced.matches) ripples.push({ x, y, start: time });
      schedule();
    }

    function swim(f, dt, phase) {
      if (f.food) {
        f.food.y = Math.min(height - 4, f.food.y + 10 * dt);
        // Aim the mouth at the pellet, accounting for the size of each fish.
        const dx = f.food.x - f.dir * 41 * (0.72 + (f.id % 3) * 0.11) - f.x;
        const dy = f.food.y - f.y;
        const distance = Math.hypot(dx, dy);
        const step = reduced.matches ? 1 : Math.min(1, dt * (48 + distance * 0.28) / (distance || 1));
        f.x += dx * step;
        f.y += dy * step;
        if (step === 1) f.food = null;
        return;
      }

      const lane = height * (0.2 + 0.15 * (f.id % 5)) + 12 * Math.sin(phase);
      f.y += (lane - f.y) * (1 - Math.exp(-dt * 0.8));
      f.x += f.dir * dt * (10 + f.id % 4);
      if (pointer) {
        const dx = f.x - pointer.x;
        const dy = f.y - pointer.y;
        const distance = Math.hypot(dx, dy);
        const push = Math.max(0, 85 - distance) * dt / Math.max(distance, 1);
        f.x += dx * push;
        f.y = Math.max(8, Math.min(height - 8, f.y + dy * push));
      }
      f.x = wrap(f.x + 60, width + 120) - 60;
    }

    function paint(now) {
      frame = 0;
      const dt = reduced.matches ? 0 : Math.min((now - (last || now)) / 1000, 0.07);
      last = now;
      time += dt;
      ctx.clearRect(0, 0, width, height);
      ctx.font = '12px monospace';
      for (let x = 4; x < width; x += 13) {
        for (let row = 0; row < 3; row++) {
          const y = height - 8 - row * 7 - 4 * Math.sin(x / 55 + row + time * 0.35);
          ctx.fillStyle = ['#8ab6a9', '#a8cac0', '#b5d4cb'][row];
          ctx.fillText(row === 2 ? '·' : '~', x, y);
        }
      }
      drawGarden();
      for (const f of school()) {
        const phase = time * 0.42 + f.id * 2.4;
        swim(f, dt, phase);
        drawKoi(f, f.x, f.y, f.dir, phase);
        if (f.food) {
          ctx.fillStyle = '#aa5523';
          ctx.beginPath();
          ctx.arc(f.food.x, f.food.y, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ripples = ripples.filter(r => time - r.start < 1);
      for (const r of ripples) {
        const age = time - r.start;
        ctx.fillStyle = 'rgba(67,143,157,' + (1 - age) + ')';
        for (let i = 0; i < 20; i++) {
          const a = i * Math.PI / 10;
          ctx.fillText('·', r.x + Math.cos(a) * age * 65, r.y + Math.sin(a) * age * 30);
        }
      }
      drawBubbles();
      if (!reduced.matches) schedule();
    }
    function schedule() {
      if (visible && !document.hidden && !frame) frame = requestAnimationFrame(paint);
    }
    function layout() {
      if (width === sea.clientWidth && height === sea.clientHeight) return;
      width = sea.clientWidth;
      height = sea.clientHeight;
      const group = school();
      for (const f of group) {
        f.x = width * (f.id + 0.5) / group.length;
        f.y = height * (0.2 + 0.15 * (f.id % 5));
        f.food = null;
      }
      const scale = Math.min(devicePixelRatio || 1, 2);
      sea.width = Math.round(width * scale); sea.height = Math.round(height * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      schedule();
    }
    function point(e) {
      const box = sea.getBoundingClientRect();
      return {x: e.clientX - box.left, y: e.clientY - box.top};
    }
    sea.addEventListener('pointerenter', e => { pointer = point(e); });
    sea.addEventListener('pointermove', e => { pointer = point(e); });
    sea.addEventListener('pointerleave', () => { pointer = null; });
    sea.addEventListener('pointercancel', () => { pointer = null; });
    sea.addEventListener('click', e => {
      pointer = null;
      feed(e.detail ? point(e) : { x: width / 2, y: height / 2 });
    });
    sea.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      if (!e.repeat) feed({ x: width / 2, y: height / 2 });
    });
    new ResizeObserver(layout).observe(sea);
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; schedule(); }).observe(sea);
    reduced.addEventListener('change', schedule);
    document.addEventListener('visibilitychange', schedule);
    layout();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initKoiPond, { once: true });
  } else {
    initKoiPond();
  }
})();
