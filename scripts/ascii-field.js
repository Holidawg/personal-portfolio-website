/*
 * Home page ASCII background
 *
 * Characters       Edit glyphs below to change the available symbols.
 * Motion and glow  In draw(), change 12 for wave height, 1850 for timing
 *                  (larger is slower), or 130 for the pointer glow radius.
 * Color and size   In draw(), edit the RGB values in fillStyle or the font.
 * Spacing and shape  In layout(), the x and y loop steps set column and row
 *                    spacing. Extra rows cover the vertical wave motion.
 *
 * The canvas sits behind the Home hero text. Its placement is set by
 * .ascii-field in styles.css.
 */
const hero = document.querySelector('.home .hero');
const field = hero.querySelector('canvas');
const ctx = field.getContext('2d');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const glyphs = '.,:;+*=/~';
let width, height, cells, frame, lastTime;
let pointer = null;

// Draw one frame and ease the glow toward its target brightness.
function draw(time) {
  const elapsed = lastTime ? Math.min(time - lastTime, 80) : 16;
  lastTime = time;
  const attack = 1 - Math.exp(-elapsed / 45);
  const release = 1 - Math.exp(-elapsed / 160);
  ctx.clearRect(0, 0, width, height);
  ctx.font = '12px monospace';
  const phase = time / 1850;
  for (const cell of cells) {
    const y = reduced.matches ? cell.y : cell.y + 12 * Math.sin(cell.phase - phase);
    const dx = pointer ? cell.x - pointer.x : 0;
    const dy = pointer ? y - pointer.y : 0;
    const distance = pointer ? Math.hypot(dx, dy) : Infinity;
    const light = Math.max(0, 1 - distance / 130);
    // Measure from the original position so the push stays stable at rest.
    const push = 36 * light ** 2 / Math.max(1, distance);
    const ease = reduced.matches ? 1 : light > cell.light ? attack : release;
    cell.offsetX += (dx * push - cell.offsetX) * ease;
    cell.offsetY += (dy * push - cell.offsetY) * ease;
    cell.light += (light - cell.light) * ease;
    ctx.fillStyle = 'rgba(40, 100, 72,' + (0.075 + 0.72 * cell.light) + ')';
    ctx.fillText(cell.glyph, cell.x + cell.offsetX, y + cell.offsetY);
  }
  frame = reduced.matches ? 0 : requestAnimationFrame(draw);
}

// Queue a frame if one is not already pending.
function schedule() {
  if (!frame) {
    lastTime = 0;
    frame = requestAnimationFrame(draw);
  }
}

// Rebuild the character grid when the hero changes size.
function layout() {
  width = hero.clientWidth;
  height = hero.clientHeight;
  // Scale the canvas for sharper text on high-density screens.
  const scale = Math.min(devicePixelRatio || 1, 2);
  field.width = Math.round(width * scale);
  field.height = Math.round(height * scale);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  cells = [];
  for (let y = -4; y < height + 24; y += 16) {
    for (let x = 6; x < width; x += 12) {
      const index = Math.floor(4 + 3 * Math.sin(x / 46 + y / 33) + Math.cos(y / 16));
      cells.push({ x, y, offsetX: 0, offsetY: 0, light: 0, phase: x / 95 + y / 160, glyph: glyphs[index] });
    }
  }
  schedule();
}

// Fade out the glow when the pointer leaves or a touch ends.
function fade() {
  pointer = null;
  schedule();
}
// Convert the pointer position to coordinates inside the hero.
function illuminate(event) {
  if (reduced.matches) return;
  const bounds = hero.getBoundingClientRect();
  pointer = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  schedule();
}

if (ctx) {
  layout();
  new ResizeObserver(layout).observe(hero);
  hero.addEventListener('pointermove', illuminate);
  hero.addEventListener('pointerdown', illuminate);
  hero.addEventListener('pointerup', event => {
    if (event.pointerType === 'touch') fade();
  });
  hero.addEventListener('pointercancel', fade);
  hero.addEventListener('pointerleave', fade);
  reduced.addEventListener('change', fade);
}
