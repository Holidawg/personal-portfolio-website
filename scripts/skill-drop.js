(() => {
  const list = document.querySelector('.skill-drop');
  if (!list || !window.Matter) return;

  const { Bodies, Body, Composite, Engine, Sleeping } = window.Matter;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const labels = Array.from(list.children);
  const step = 1000 / 60;
  let events;
  let lastWidth;

  function layout(animate) {
    events?.abort();
    list.classList.remove('falling');
    labels.forEach(label => label.style.removeProperty('transform'));
    lastWidth = list.clientWidth;
    if (motion.matches || lastWidth < 240) return;

    // The origin is the landing line. Negative y extends above the page.
    list.classList.add('falling');
    const height = list.getBoundingClientRect().top + window.scrollY;
    const engine = Engine.create({ enableSleeping: true });
    engine.gravity.y = 2.4;
    const width = lastWidth;
    const wallHeight = height + 1200;
    const wall = { isStatic: true };
    const lanes = [0.16, 0.51, 0.85, 0.34, 0.72, 0.12, 0.56, 0.83];
    const pills = labels.map((label, i) => {
      const w = label.offsetWidth;
      const h = label.offsetHeight;
      const x = Math.max(w / 2 + 6, Math.min(width - w / 2 - 6, width * lanes[i]));
      const body = Bodies.rectangle(x, -height - 48 - i * 124, w + 2, h + 2, {
        chamfer: { radius: h * 0.46 },
        angle: i % 2 ? 0.14 : -0.19,
        friction: 0.55,
        restitution: 0.28,
      });
      return { label, body, w, h };
    });
    Composite.add(engine.world, [
      Bodies.rectangle(width / 2, 40, width + 160, 80, wall),
      Bodies.rectangle(-40, -wallHeight / 2, 80, wallHeight, wall),
      Bodies.rectangle(width + 40, -wallHeight / 2, 80, wallHeight, wall),
      ...pills.map(pill => pill.body),
    ]);

    let drag;
    function advance() {
      if (drag) {
        const { body, x, y } = drag;
        Sleeping.set(body, false);
        // Limit speed so a fast pointer cannot push a pill through the walls.
        const dx = x - body.position.x;
        const dy = y - body.position.y;
        const scale = Math.min(0.4, 14 / Math.max(1, Math.hypot(dx, dy)));
        Body.setVelocity(body, { x: dx * scale, y: dy * scale - engine.gravity.y * 0.001 * step ** 2 });
      }
      Engine.update(engine, step);
      for (const { body } of pills) {
        // Keep labels readable even after off-center collisions.
        if (Math.abs(body.angle) > 0.45) {
          Body.setAngle(body, Math.sign(body.angle) * 0.45);
          Body.setAngularVelocity(body, 0);
        }
      }
    }

    function paint() {
      for (const { label, body, w, h } of pills) {
        const { x, y } = body.position;
        label.style.transform = `translate(${x - w / 2}px, ${y - h / 2}px) rotate(${body.angle}rad)`;
      }
    }

    let frame;
    let previous = performance.now();
    let elapsed = 0;
    let ticks = 0;
    function tick(now) {
      elapsed += Math.min(now - previous, 100);
      previous = now;
      while (elapsed >= step && ticks < 240) {
        advance();
        if (!drag) ticks++;
        elapsed -= step;
      }
      paint();
      frame = null;
      if (drag || (ticks < 240 && pills.some(({ body }) => !body.isSleeping))) {
        frame = requestAnimationFrame(tick);
      }
    }

    events = new AbortController();
    const { signal } = events;
    signal.addEventListener('abort', () => {
      cancelAnimationFrame(frame);
      if (drag?.label.hasPointerCapture(drag.id)) drag.label.releasePointerCapture(drag.id);
    });

    list.addEventListener('pointerdown', event => {
      const pill = pills.find(item => item.label === event.target);
      if (!pill || drag || event.button !== 0) return;
      const { body } = pill;
      const { x, y } = body.position;
      drag = {
        ...pill, x, y, id: event.pointerId,
        offsetX: event.clientX - x,
        offsetY: event.clientY - y,
      };
      pill.label.setPointerCapture(drag.id);
      pills.forEach(item => Sleeping.set(item.body, false));
      ticks = 0;
      if (frame === null) {
        previous = performance.now();
        frame = requestAnimationFrame(tick);
      }
    }, { signal });

    list.addEventListener('pointermove', event => {
      if (event.pointerId !== drag?.id) return;
      const { w, h, offsetX, offsetY } = drag;
      drag.x = Math.max(w / 2, Math.min(width - w / 2, event.clientX - offsetX));
      drag.y = Math.max(-list.parentElement.clientHeight + h, Math.min(-h / 2, event.clientY - offsetY));
    }, { signal });

    // Pointer capture ends on release or cancellation, even outside the hero.
    list.addEventListener('lostpointercapture', event => {
      if (event.pointerId === drag?.id) drag = null;
    }, { signal });

    // Reflow straight to the resting positions on resize.
    if (!animate) elapsed = step * 241;
    tick(previous);
  }

  layout(true);
  motion.addEventListener('change', () => layout(false));
  new ResizeObserver(() => {
    if (list.clientWidth !== lastWidth) layout(false);
  }).observe(list);
})();
