/*
 * Home page ASCII background
 *
 * Characters       Edit glyphs below to change the available symbols.
 * Motion and glow  In draw(), change 12 for wave height, 1850 for timing
 *                  (larger is slower), or 110 for the pointer glow radius.
 * Color and size   In draw(), edit the RGB values in fillStyle or the font.
 * Spacing and shape  In layout(), the x and y loop steps set column and row
 *                    spacing. The band and edge values shape the pattern.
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
let strength = 0;
let target = 0;

// Draw one frame and ease the glow toward its target brightness.
function draw(time) {
  const elapsed = lastTime ? Math.min(time - lastTime, 80) : 16;
  lastTime = time;
  strength += (target - strength) * (1 - Math.exp(-elapsed / 75));
  if (Math.abs(target - strength) < 0.01) strength = target;
  ctx.clearRect(0, 0, width, height);
  ctx.font = '12px monospace';
  const phase = time / 1850;
  for (const cell of cells) {
    const y = reduced.matches ? cell.y : cell.y + 12 * Math.sin(cell.phase - phase);
    const distance = pointer ? Math.hypot(cell.x - pointer.x, y - pointer.y) : Infinity;
    const light = strength * Math.max(0, 1 - distance / 110) ** 1.4;
    ctx.fillStyle = 'rgba(40, 100, 72,' + cell.visibility * (0.15 + 0.85 * light) + ')';
    ctx.fillText(cell.glyph, cell.x, y);
  }
  // With reduced motion, stop requesting frames once the glow settles.
  frame = reduced.matches && strength === target ? 0 : requestAnimationFrame(draw);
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
  for (let y = 12; y < height; y += 16) {
    for (let x = 6; x < width; x += 12) {
      // Use positions from 0 to 1 so the pattern fits any hero size.
      const u = x / width;
      const v = y / height;
      const wave = 0.5 + 0.18 * Math.sin(7 * u + v);
      // Concentrate characters near the wave and fade them toward the center.
      const band = Math.exp(-((v - wave) ** 2) / 0.065);
      const edge = Math.min(1, Math.abs(u - 0.5) * 2.7);
      const visibility = band * edge ** 2;
      if (visibility < 0.1) continue;
      const index = Math.floor(4 + 3 * Math.sin(x / 46 + y / 33) + Math.cos(y / 16));
      cells.push({ x, y, phase: x / 95 + y / 160, glyph: glyphs[index], visibility });
    }
  }
  schedule();
}

// Fade out the glow when the pointer leaves or a touch ends.
function fade() {
  target = 0;
  schedule();
}
// Convert the pointer position to coordinates inside the hero.
function illuminate(event) {
  if (reduced.matches) return;
  const bounds = hero.getBoundingClientRect();
  pointer = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  target = 1;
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
