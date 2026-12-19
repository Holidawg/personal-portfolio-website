(() => {
  const section = document.querySelector('#experiments');
  const stage = section.querySelector('.studies');
  const layouts = section.querySelector('.layouts');
  const viewer = document.querySelector('.study-viewer');
  const artwork = viewer.querySelector('img');
  const caption = viewer.querySelector('figcaption');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const cards = [...stage.children].map(image => {
    const card = document.createElement('button');
    card.className = 'study';
    card.dataset.title = image.dataset.title;
    card.type = 'button';
    card.setAttribute('aria-haspopup', 'dialog');
    card.setAttribute('aria-label', image.dataset.title);
    image.replaceWith(card);
    card.append(image);
    return card;
  });

  let active = null;

  let layout = 'flat';
  let transitions = [];
  let visible = false;
  let position = 0;
  let width, height, size, frame, lastTime;

  function draw() {
    const count = cards.length;
    cards.forEach((card, index) => {
      const offset = (index - position + count * 1.5) % count - count / 2;
      const angle = offset * 2 * Math.PI / count;
      const depth = Math.cos(angle);
      const radius = Math.min(width, height) * 0.34;
      let x = Math.sin(angle) * radius;
      let y = depth * radius;
      let scale = 1;

      if (layout === 'zoom') {
        // Flat starts at six o’clock. Keep its top arc in left-to-right order.
        const topOffset = (position - index + count) % count - count / 2;
        x = topOffset * width / 3;
        y = height * (0.12 * topOffset ** 2 - 0.06);
      } else if (layout === 'ring') {
        x = Math.sin(angle) * width * 0.355;
        y = depth * height * 0.21 - x / width * height * 0.48;
        scale = 1 + depth * 0.34;
      }

      if (card === active) {
        // Convert the radial shift to local pixels before the perspective scale.
        const distance = Math.min(size * 0.13, 16) / (Math.hypot(x, y) * scale || 1);
        card.style.setProperty('--dx', x * distance + 'px');
        card.style.setProperty('--dy', y * distance + 'px');
        card.style.setProperty('--label-scale', 1 / scale);
      }
      card.style.zIndex = card === active ? 101 : Math.round(100 * depth);
      card.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px) scale(${scale})`;
    });
  }

  function resize() {
    width = stage.clientWidth;
    height = stage.clientHeight;
    size = Math.min(width, height) * 0.19;
    if (layout === 'zoom') size = Math.min(width * 0.29, height * 0.5);
    if (layout === 'ring') size = Math.min(width * 0.19, height * 0.21);
    stage.style.setProperty('--size', size + 'px');
    draw();
  }

  function animate(time) {
    position = (position + Math.min(time - lastTime, 64) / 2400) % cards.length;
    lastTime = time;
    draw();
    frame = requestAnimationFrame(animate);
  }

  function syncPlayback() {
    cancelAnimationFrame(frame);
    if (visible && !transitions.length && !reduced.matches && !active && !viewer.open) {
      lastTime = performance.now();
      frame = requestAnimationFrame(animate);
    }
  }

  function selectLayout(value) {
    // Capture the visible positions, even halfway through another switch.
    const animateSwitch = value !== layout && !reduced.matches && visible;
    const before = animateSwitch ? cards.map(card => card.getBoundingClientRect()) : null;
    transitions.forEach(animation => animation.cancel());
    transitions = [];
    layout = value;
    for (const button of layouts.children) {
      button.setAttribute('aria-pressed', button.dataset.layout === value);
    }
    resize();
    if (before) {
      const after = cards.map(card => card.getBoundingClientRect());
      transitions = cards.map((card, index) => {
        const from = before[index];
        const to = after[index];
        const dx = from.left - to.left + (from.width - to.width) / 2;
        const dy = from.top - to.top + (from.height - to.height) / 2;
        // Translate in screen pixels before applying the destination transform.
        const end = card.style.transform;
        const start = `translate(${dx}px, ${dy}px) ${end} scale(${from.width / to.width})`;
        return card.animate([{ transform: start }, { transform: end }], {
          duration: 650,
          easing: 'cubic-bezier(.22, .75, .25, 1)',
        });
      });
      transitions[0].onfinish = () => {
        transitions = [];
        syncPlayback();
      };
    }
    syncPlayback();
  }

  function preview(card) {
    if (active === card) return;
    active?.classList.remove('active');
    active = card;
    active?.classList.add('active');
    draw();
    syncPlayback();
  }

  cards.forEach((card, index) => {
    card.onpointerenter = event => {
      if (event.pointerType !== 'touch') preview(card);
    };
    card.onpointerleave = event => {
      if (event.pointerType !== 'touch' && active === card) preview(null);
    };
    card.onclick = () => {
      const image = card.querySelector('img');
      artwork.src = image.currentSrc || image.src;
      artwork.alt = image.alt;
      caption.textContent = card.dataset.title;
      viewer.showModal();
      syncPlayback();
    };
    card.onfocus = () => {
      if (!card.matches(':focus-visible')) return;
      if (layout === 'zoom') position = (index + cards.length / 2) % cards.length;
      preview(card);
    };
    card.onblur = () => {
      if (active === card) preview(null);
    };
    card.onkeydown = event => {
      if (event.key === 'Escape') preview(null);
    };
  });
  viewer.querySelector('button').onclick = () => viewer.close();
  viewer.onclick = event => {
    if (event.target === viewer) viewer.close();
  };
  viewer.onclose = syncPlayback;

  stage.classList.add('moving');
  layouts.hidden = false;
  for (const button of layouts.children) {
    button.onclick = () => selectLayout(button.dataset.layout);
  }
  reduced.addEventListener('change', () => selectLayout(layout));
  new ResizeObserver(resize).observe(stage);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncPlayback();
  }).observe(stage);
  selectLayout(layout);
})();
