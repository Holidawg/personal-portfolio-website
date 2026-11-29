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
    const fish = Array.from({length: 16}, (_, i) => ({ id: i, dx: 0, dy: 0 }));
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
      const count = Math.min(fish.length, Math.max(6, Math.ceil(width / 84)));
      for (const f of fish.slice(0, count)) {
        const dir = f.id % 2 ? -1 : 1;
        const phase = time * 0.42 + f.id * 2.4;
        const x = wrap((width + 120) * (f.id + 0.5) / count + dir * time * (10 + f.id % 4), width + 120) - 60;
        const y = height * (0.20 + 0.15 * (f.id % 5)) + 12 * Math.sin(phase);
        const vx = pointer ? x - pointer.x : 0;
        const vy = pointer ? y - pointer.y : 0;
        const distance = Math.hypot(vx, vy);
        const push = pointer ? Math.max(0, 1 - distance / 85) * 46 / Math.max(distance, 1) : 0;
        const ease = 1 - Math.exp(-dt * 8);
        f.dx += (push * vx - f.dx) * ease;
        f.dy += (push * vy - f.dy) * ease;
        drawKoi(f, x + f.dx, y + f.dy, dir, phase);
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
      width = sea.clientWidth; height = sea.clientHeight;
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
    sea.addEventListener('click', e => { if (!reduced.matches) ripples.push({...point(e), start: time}); });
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
