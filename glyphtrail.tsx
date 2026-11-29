import * as React from "react"
import { useEffect, useRef, useState } from "react"
import { addPropertyControls, ControlType, useIsStaticRenderer } from "framer"

// ---------- Threshold matrices (ordered multi-level dither) ----------

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(
    (v) => (v + 0.5) / 16
)

const BAYER8 = [
    0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36,
    14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41,
    51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55,
    23, 61, 29, 53, 21,
].map((v) => (v + 0.5) / 64)

// ---------- Glyph shapes ----------
// Each shape is a test on normalized cell coords (u, v in -1..1).
// t is a minimum stroke half-width so thin strokes stay visible at small sizes.

type Shape = (u: number, v: number, t: number) => boolean

const disc =
    (r: number): Shape =>
    (u, v) =>
        u * u + v * v < r * r
const ring =
    (r: number, w: number): Shape =>
    (u, v, t) => {
        const d = Math.sqrt(u * u + v * v)
        return Math.abs(d - r) < Math.max(w, t)
    }
const plus =
    (len: number, w = 0): Shape =>
    (u, v, t) => {
        const h = Math.max(w, t)
        return (
            (Math.abs(u) < h && Math.abs(v) < len) ||
            (Math.abs(v) < h && Math.abs(u) < len)
        )
    }
const cross =
    (len: number, w = 0): Shape =>
    (u, v, t) => {
        const h = Math.max(w, t) * 1.4
        return (
            Math.abs(u) < len &&
            Math.abs(v) < len &&
            (Math.abs(u - v) < h || Math.abs(u + v) < h)
        )
    }
const diamond =
    (r: number): Shape =>
    (u, v) =>
        Math.abs(u) + Math.abs(v) < r
const square =
    (r: number): Shape =>
    (u, v) =>
        Math.abs(u) < r && Math.abs(v) < r
const hollowSquare =
    (r: number): Shape =>
    (u, v, t) =>
        Math.max(Math.abs(u), Math.abs(v)) < r &&
        Math.max(Math.abs(u), Math.abs(v)) > r - Math.max(0.2, t * 2)
const diagonal =
    (w: number): Shape =>
    (u, v, t) =>
        Math.abs(u + v) < Math.max(w, t)
const either =
    (...s: Shape[]): Shape =>
    (u, v, t) =>
        s.some((f) => f(u, v, t))

// Ink glyph sets, lightest to darkest (level 0 = empty cell)
const INK_SETS: Record<string, Shape[]> = {
    mixed: [
        disc(0.26),
        plus(0.6),
        cross(0.6),
        ring(0.58, 0.12),
        diamond(0.95),
        square(0.8),
    ],
    circles: [
        disc(0.2),
        disc(0.34),
        disc(0.48),
        disc(0.62),
        disc(0.76),
        disc(0.92),
    ],
    lines: [
        diagonal(0.1),
        diagonal(0.22),
        diagonal(0.36),
        diagonal(0.52),
        diagonal(0.7),
        diagonal(0.95),
    ],
    crosses: [
        plus(0.3),
        plus(0.55),
        plus(0.8),
        plus(0.85, 0.2),
        plus(0.9, 0.34),
        plus(0.95, 0.5),
    ],
}

// Trail glyph sets, faint to strong
const TRAIL_SETS: Record<string, Shape[]> = {
    beads: [disc(0.22), ring(0.5, 0.12), disc(0.6), disc(0.85)],
    stars: [
        disc(0.2),
        plus(0.55),
        either(plus(0.75), cross(0.6)),
        either(plus(0.9, 0.14), cross(0.75, 0.1)),
    ],
    frames: [
        square(0.2),
        hollowSquare(0.55),
        hollowSquare(0.85),
        either(hollowSquare(0.9), square(0.4)),
    ],
}

function buildMasks(shapes: Shape[], cell: number): Uint8Array[] {
    const t = 1.1 / cell
    return shapes.map((shape) => {
        const m = new Uint8Array(cell * cell)
        for (let y = 0; y < cell; y++) {
            const v = ((y + 0.5) / cell) * 2 - 1
            for (let x = 0; x < cell; x++) {
                const u = ((x + 0.5) / cell) * 2 - 1
                m[y * cell + x] = shape(u, v, t) ? 1 : 0
            }
        }
        return m
    })
}

// ---------- Color helpers ----------

let colorCtx: CanvasRenderingContext2D | null = null

function toPacked(color: string, fallback: string): number {
    if (typeof document === "undefined") return 0xff000000
    if (!colorCtx) {
        const c = document.createElement("canvas")
        c.width = 1
        c.height = 1
        colorCtx = c.getContext("2d", { willReadFrequently: true })
    }
    const ctx = colorCtx
    if (!ctx) return 0xff000000

    let value = color || fallback
    // Framer color tokens arrive as var(--token, #hex): use the fallback inside
    const varMatch = /^var\([^,]+,\s*(.+)\)$/.exec(value.trim())
    if (varMatch) value = varMatch[1]

    ctx.clearRect(0, 0, 1, 1)
    ctx.fillStyle = fallback
    ctx.fillStyle = value
    ctx.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
    return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0
}

function clamp01(v: number) {
    return v < 0 ? 0 : v > 1 ? 1 : v
}

interface Palette {
    background?: string
    ink?: string
    trail?: string
}

const DEFAULT_DARK: Required<Palette> = {
    background: "#141413",
    ink: "#7A7975",
    trail: "#F2F2F0",
}
const DEFAULT_LIGHT: Required<Palette> = {
    background: "#FFFFFF",
    ink: "#1A1A1A",
    trail: "#5EB8F2",
}

// Auto theme follows the visitor; dark until we know, so the server render matches
function usePrefersDark() {
    const [dark, setDark] = useState(true)
    useEffect(() => {
        if (typeof window === "undefined" || !window.matchMedia) return
        const m = window.matchMedia("(prefers-color-scheme: dark)")
        const on = () => setDark(m.matches)
        on()
        m.addEventListener?.("change", on)
        return () => m.removeEventListener?.("change", on)
    }, [])
    return dark
}

// no continuous drift for reduced motion or on touch screens (battery, scrolling)
function useStill() {
    const [still, setStill] = useState(false)
    useEffect(() => {
        if (typeof window === "undefined" || !window.matchMedia) return
        const ms = [
            window.matchMedia("(prefers-reduced-motion: reduce)"),
            window.matchMedia("(hover: none)"),
        ]
        const on = () => setStill(ms.some((m) => m.matches))
        on()
        ms.forEach((m) => m.addEventListener?.("change", on))
        return () => ms.forEach((m) => m.removeEventListener?.("change", on))
    }, [])
    return still
}

/**
 * @framerDisableUnlink
 * @framerIntrinsicWidth 800
 * @framerIntrinsicHeight 600
 *
 * @framerSupportedLayoutWidth fixed
 * @framerSupportedLayoutHeight fixed
 */
export default function GlyphTrail(props: any) {
    const {
        image,
        cellSize = 10,
        glyphs = "mixed",
        theme = "Dark",
        pattern = "8",
        tone,
        trail,
        speed = 1,
    } = props

    const isStatic = useIsStaticRenderer()
    const rootRef = useRef<HTMLDivElement>(null)
    const canvasRef = useRef<HTMLCanvasElement>(null)

    // Live settings the loop reads without restarting (keeps the trail alive)
    const live = useRef({ trail, speed, still: false })

    const hasImage =
        image !== undefined &&
        image !== null &&
        typeof image === "object" &&
        typeof image.src === "string" &&
        image.src.length > 0
    const src = hasImage ? image.src : null

    const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null)

    useEffect(() => {
        if (!src) {
            setImgEl(null)
            return
        }
        let mounted = true
        const img = new Image()
        img.crossOrigin = "anonymous"
        img.onload = () => mounted && setImgEl(img)
        img.onerror = () => mounted && setImgEl(null)
        img.src = src
        return () => {
            mounted = false
        }
    }, [src])

    const prefersDark = usePrefersDark()
    const still = useStill()
    const isLight = theme === "Light" || (theme === "Auto" && !prefersDark)
    const base = isLight ? DEFAULT_LIGHT : DEFAULT_DARK
    const pal = { ...base, ...((isLight ? props.light : props.dark) || {}) }
    const bg = pal.background || base.background
    const ink = pal.ink || base.ink
    const trailCol = pal.trail || base.trail
    const contrast = tone?.contrast ?? 1
    const brightness = tone?.brightness ?? 0
    const invert = tone?.invert ?? false
    const trailShape = trail?.shape ?? "beads"
    const drifting = (speed ?? 1) > 0 && !still
    live.current = { trail, speed, still }

    useEffect(() => {
        const root = rootRef.current
        const canvas = canvasRef.current
        if (!root || !canvas) return
        const ctx = canvas.getContext("2d")
        if (!ctx) return

        const cell = Math.max(4, Math.round(cellSize || 10))
        // draw each cell at device resolution (capped) so glyph edges stay crisp on retina
        const dpr =
            typeof window === "undefined"
                ? 1
                : Math.min(3, Math.max(1, window.devicePixelRatio || 1))
        const px = Math.max(cell, Math.round(cell * dpr))
        const matrix = pattern === "4" ? BAYER4 : BAYER8
        const mSize = pattern === "4" ? 4 : 8
        const mMask = mSize - 1
        const half = mSize >> 1

        const BG = toPacked(bg, "#FFFFFF")
        const INK = toPacked(ink, "#1A1A1A")
        // glyphs carry the ink, so dense areas read as the ink's tone: with light ink on a dark
        // background, bright parts of the source get the most glyphs
        const lumOf = (c: number) =>
            0.2126 * (c & 255) +
            0.7152 * ((c >>> 8) & 255) +
            0.0722 * ((c >>> 16) & 255)
        const lightInk = lumOf(INK) > lumOf(BG)
        const TRAIL = toPacked(trailCol, "#5EB8F2")

        const inkMasks = buildMasks(INK_SETS[glyphs] || INK_SETS.mixed, px)
        const trailMasks = buildMasks(
            TRAIL_SETS[trailShape] || TRAIL_SETS.beads,
            px
        )
        const inkLevels = inkMasks.length
        const trailLevels = trailMasks.length

        let cols = 0
        let rows = 0
        let W = 0
        let dark = new Float32Array(0)
        let field = new Float32Array(0)
        let next = new Float32Array(0)
        let imgData: ImageData | null = null
        let buf: Uint32Array | null = null
        let usingImage = false
        let time = 0

        const shape = (d: number) => {
            let v = (d - 0.5) * contrast + 0.5 - brightness
            if (invert) v = 1 - v
            return clamp01(v)
        }

        const sampleProcedural = () => {
            const h = Math.max(1, rows * cell)
            for (let y = 0; y < rows; y++) {
                const py = y * cell
                for (let x = 0; x < cols; x++) {
                    const px = x * cell
                    // slow, broad folds with the full tonal range, so every glyph level shows up
                    const d =
                        0.46 +
                        0.27 * Math.sin((px + py) * 0.005 + time * 0.3) +
                        0.17 * Math.sin((px * 0.45 - py) * 0.008 - time * 0.2) +
                        0.08 * Math.sin((px + py * 1.3) * 0.016 + time * 0.25) +
                        (py / h - 0.5) * 0.12
                    dark[y * cols + x] = shape(d)
                }
            }
        }

        const sampleImage = (): boolean => {
            if (!imgEl) return false
            try {
                const off = document.createElement("canvas")
                off.width = cols
                off.height = rows
                const octx = off.getContext("2d", { willReadFrequently: true })
                if (!octx) return false
                octx.imageSmoothingEnabled = true
                octx.imageSmoothingQuality = "high"
                const iw = imgEl.naturalWidth
                const ih = imgEl.naturalHeight
                const s = Math.max(cols / iw, rows / ih)
                const dw = iw * s
                const dh = ih * s
                octx.drawImage(imgEl, (cols - dw) / 2, (rows - dh) / 2, dw, dh)
                const px = octx.getImageData(0, 0, cols, rows).data
                for (let i = 0; i < cols * rows; i++) {
                    const a = px[i * 4 + 3] / 255
                    const r = px[i * 4] * a + 255 * (1 - a)
                    const g = px[i * 4 + 1] * a + 255 * (1 - a)
                    const b = px[i * 4 + 2] * a + 255 * (1 - a)
                    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
                    dark[i] = shape(lightInk ? lum : 1 - lum)
                }
                return true
            } catch {
                // Cross-origin image without CORS: fall back to gradient
                return false
            }
        }

        const blit = (
            cx: number,
            cy: number,
            mask: Uint8Array,
            col: number
        ) => {
            if (!buf) return
            let o = cy * px * W + cx * px
            let m = 0
            for (let y = 0; y < px; y++) {
                for (let x = 0; x < px; x++) {
                    if (mask[m++]) buf[o + x] = col
                }
                o += W
            }
        }

        const draw = () => {
            if (!buf || !imgData) return
            buf.fill(BG)
            for (let y = 0; y < rows; y++) {
                const row = (y & mMask) * mSize
                const row2 = ((y + 1) & mMask) * mSize
                const base = y * cols
                for (let x = 0; x < cols; x++) {
                    const i = base + x
                    const th = matrix[row + (x & mMask)]
                    // Offset lookup so the trail doesn't lock onto the ink pattern
                    const th2 = matrix[row2 + ((x + half) & mMask)]

                    const tl = Math.min(
                        trailLevels,
                        Math.floor(clamp01(field[i]) * trailLevels + th2 - 0.25)
                    )
                    if (tl > 0) {
                        blit(x, y, trailMasks[tl - 1], TRAIL)
                        continue
                    }
                    const il = Math.min(
                        inkLevels,
                        Math.floor(dark[i] * inkLevels + th)
                    )
                    if (il > 0) blit(x, y, inkMasks[il - 1], INK)
                }
            }
            ctx.putImageData(imgData, 0, 0)
        }

        const resize = () => {
            const w = root.offsetWidth
            const h = root.offsetHeight
            const nc = Math.max(1, Math.ceil(w / cell))
            const nr = Math.max(1, Math.ceil(h / cell))
            if (nc === cols && nr === rows && imgData) return
            cols = nc
            rows = nr
            W = cols * px
            canvas.width = W
            canvas.height = rows * px
            canvas.style.width = `${cols * cell}px`
            canvas.style.height = `${rows * cell}px`
            dark = new Float32Array(cols * rows)
            field = new Float32Array(cols * rows)
            next = new Float32Array(cols * rows)
            imgData = ctx.createImageData(W, rows * px)
            buf = new Uint32Array(imgData.data.buffer)
            usingImage = sampleImage()
            if (!usingImage) sampleProcedural()
            draw()
        }

        resize()

        const ro = new ResizeObserver(resize)
        ro.observe(root)

        // Static renderer (editor canvas, export): one frame, no loop
        if (isStatic) {
            return () => ro.disconnect()
        }

        // ---------- Pointer ----------
        let ax: number | null = null
        let ay: number | null = null
        let qx: number | null = null
        let qy: number | null = null

        const onMove = (e: PointerEvent) => {
            // Skip finger/stylus input when the trail is hidden on touch
            if (e.pointerType !== "mouse" && !live.current.trail?.touch) return
            const rect = root.getBoundingClientRect()
            const sx = rect.width / (root.offsetWidth || 1)
            const sy = rect.height / (root.offsetHeight || 1)
            qx = (e.clientX - rect.left) / sx / cell
            qy = (e.clientY - rect.top) / sy / cell
        }
        const onLeave = () => {
            ax = ay = qx = qy = null
        }
        window.addEventListener("pointermove", onMove, { passive: true })
        document.addEventListener("pointerleave", onLeave)
        window.addEventListener("blur", onLeave)

        const stamp = (x: number, y: number, r: number, strength: number) => {
            const r2 = r * r
            const x0 = Math.max(0, Math.floor(x - r))
            const x1 = Math.min(cols - 1, Math.ceil(x + r))
            const y0 = Math.max(0, Math.floor(y - r))
            const y1 = Math.min(rows - 1, Math.ceil(y + r))
            if (x0 > x1 || y0 > y1) return
            for (let yy = y0; yy <= y1; yy++) {
                const dy = yy - y
                for (let xx = x0; xx <= x1; xx++) {
                    const dx = xx - x
                    const d = (dx * dx + dy * dy) / r2
                    if (d >= 1) continue
                    const v = strength * (1 - d) * (1 - d)
                    const i = yy * cols + xx
                    if (v > field[i]) field[i] = v
                }
            }
        }

        let raf = 0
        let last = performance.now()
        let alive = false
        let onScreen = true

        // run frames only while visible and while something moves
        const kick = () => {
            if (raf || !onScreen || document.hidden) return
            last = performance.now()
            raf = requestAnimationFrame(tick)
        }
        const io =
            typeof IntersectionObserver !== "undefined"
                ? new IntersectionObserver(([en]) => {
                      onScreen = !!en?.isIntersecting
                      if (onScreen) kick()
                  })
                : null
        io?.observe(root)
        const onVis = () => kick()
        document.addEventListener("visibilitychange", onVis)

        const tick = (now: number) => {
            raf = 0
            if (!onScreen || document.hidden) return
            const dt = Math.min(0.05, (now - last) / 1000)
            last = now
            const t = live.current.trail || {}
            const radius = Math.max(1, (t.radius ?? 50) / cell)
            const strength = t.strength ?? 0.75
            const duration = Math.max(0.1, t.duration ?? 1.6)
            const spread = t.spread ?? 0.2

            let dirty = false

            // Stamp along the path since last frame so fast moves stay continuous
            if (qx !== null && qy !== null) {
                if (ax === null || ay === null) {
                    stamp(qx, qy, radius, strength)
                } else if (qx !== ax || qy !== ay) {
                    const dx = qx - ax
                    const dy = qy - ay
                    const dist = Math.hypot(dx, dy)
                    const steps = Math.max(1, Math.ceil(dist / (radius * 0.3)))
                    for (let s = 1; s <= steps; s++) {
                        stamp(
                            ax + (dx * s) / steps,
                            ay + (dy * s) / steps,
                            radius,
                            strength
                        )
                    }
                }
                if (ax !== qx || ay !== qy) {
                    alive = true
                    dirty = true
                }
                ax = qx
                ay = qy
            }

            // Diffuse + decay
            if (alive) {
                const decay = Math.pow(0.03, dt / duration)
                const s = Math.min(1, spread * dt * 60 * 0.5)
                let max = 0
                for (let y = 0; y < rows; y++) {
                    const up = y > 0 ? -cols : 0
                    const down = y < rows - 1 ? cols : 0
                    for (let x = 0; x < cols; x++) {
                        const i = y * cols + x
                        const c = field[i]
                        const l = x > 0 ? field[i - 1] : c
                        const r = x < cols - 1 ? field[i + 1] : c
                        const avg =
                            (l + r + field[i + up] + field[i + down]) * 0.25
                        const v = (c + (avg - c) * s) * decay
                        next[i] = v
                        if (v > max) max = v
                    }
                }
                const tmp = field
                field = next
                next = tmp
                if (max < 0.004) {
                    field.fill(0)
                    alive = false
                }
                dirty = true
            }

            const sp = live.current.speed ?? 1
            const drift = sp > 0 && !usingImage && !live.current.still
            if (drift) {
                time += dt * sp
                sampleProcedural()
                dirty = true
            }

            if (dirty) draw()
            if (drift || alive) raf = requestAnimationFrame(tick)
        }
        const onWake = () => kick()
        window.addEventListener("pointermove", onWake, { passive: true })
        kick()

        return () => {
            cancelAnimationFrame(raf)
            raf = 0
            io?.disconnect()
            document.removeEventListener("visibilitychange", onVis)
            window.removeEventListener("pointermove", onWake)
            ro.disconnect()
            window.removeEventListener("pointermove", onMove)
            document.removeEventListener("pointerleave", onLeave)
            window.removeEventListener("blur", onLeave)
        }
    }, [
        isStatic,
        imgEl,
        cellSize,
        glyphs,
        pattern,
        bg,
        ink,
        trailCol,
        trailShape,
        contrast,
        brightness,
        invert,
        drifting,
    ])

    return (
        <div
            ref={rootRef}
            style={{
                width: "100%",
                height: "100%",
                position: "relative",
                overflow: "hidden",
                backgroundColor: bg,
                pointerEvents: "none",
                fontSize: 0,
                lineHeight: 0,
            }}
        >
            <canvas
                ref={canvasRef}
                style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    display: "block",
                }}
            />
        </div>
    )
}

GlyphTrail.displayName = "Glyph Trail"

const paletteControls = (d: Required<Palette>): Record<string, any> => ({
    background: {
        type: ControlType.Color,
        title: "Background",
        defaultValue: d.background,
        description: "Color behind the glyphs.",
    },
    ink: {
        type: ControlType.Color,
        title: "Ink",
        defaultValue: d.ink,
        description: "Color of the pattern glyphs.",
    },
    trail: {
        type: ControlType.Color,
        title: "Trail",
        defaultValue: d.trail,
        description: "Color of the glyphs the cursor leaves behind.",
    },
})

addPropertyControls(GlyphTrail, {
    // ---------- Content ----------
    image: {
        type: ControlType.ResponsiveImage,
        title: "Image",
        description:
            "Source image turned into glyphs. Leave empty to use the built-in drifting gradient.",
    },

    // ---------- Appearance ----------
    cellSize: {
        type: ControlType.Number,
        title: "Cell Size",
        min: 4,
        max: 32,
        step: 1,
        unit: "px",
        displayStepper: true,
        defaultValue: 10,
        description: "Size of each glyph cell. Shapes read best from 8px up.",
    },

    glyphs: {
        type: ControlType.Enum,
        title: "Glyphs",
        options: ["mixed", "circles", "lines", "crosses"],
        optionTitles: ["Mixed", "Circles", "Lines", "Crosses"],
        displaySegmentedControl: true,
        segmentedControlDirection: "vertical",
        defaultValue: "mixed",
        description:
            "Shape family used for tones. Mixed steps through dot, plus, cross, ring, diamond and square as areas get darker.",
    },
    theme: {
        type: ControlType.Enum,
        title: "Theme",
        options: ["Dark", "Light", "Auto"],
        defaultValue: "Dark",
        displaySegmentedControl: true,
        description: "Auto follows the visitor's light or dark setting.",
    },
    dark: {
        type: ControlType.Object,
        title: "Dark",
        buttonTitle: "Colors",
        controls: paletteControls(DEFAULT_DARK),
        hidden: (p: any) => p.theme === "Light",
    },
    light: {
        type: ControlType.Object,
        title: "Light",
        buttonTitle: "Colors",
        controls: paletteControls(DEFAULT_LIGHT),
        hidden: (p: any) => p.theme === "Dark" || !p.theme,
    },
    pattern: {
        type: ControlType.Enum,
        title: "Matrix",
        options: ["8", "4"],
        optionTitles: ["8×8", "4×4"],
        displaySegmentedControl: true,
        defaultValue: "8",
        description:
            "How shapes are mixed between tones. 8×8 blends smoother, 4×4 gives a more repetitive rhythm.",
    },
    tone: {
        type: ControlType.Object,
        title: "Tone",
        buttonTitle: "Contrast & brightness",
        description:
            "Adjusts how dark the source reads before it becomes glyphs.",
        controls: {
            contrast: {
                type: ControlType.Number,
                title: "Contrast",
                min: 0,
                max: 3,
                step: 0.05,
                defaultValue: 1,
                description: "Pushes tones apart. Higher means harder shapes.",
            },
            brightness: {
                type: ControlType.Number,
                title: "Brightness",
                min: -1,
                max: 1,
                step: 0.05,
                defaultValue: 0,
                description: "Positive values lighten, negative darken.",
            },
            invert: {
                type: ControlType.Boolean,
                title: "Invert",
                defaultValue: false,
                description: "Swaps light and dark areas.",
            },
        },
    },

    // ---------- Behaviour ----------
    trail: {
        type: ControlType.Object,
        title: "Trail",
        buttonTitle: "Cursor trail",
        icon: "effect",
        description: "How the cursor paints and how the paint fades.",
        controls: {
            shape: {
                type: ControlType.Enum,
                title: "Shape",
                options: ["beads", "stars", "frames"],
                optionTitles: ["Beads", "Stars", "Frames"],
                displaySegmentedControl: true,
                segmentedControlDirection: "vertical",
                defaultValue: "beads",
                description:
                    "Glyphs the trail grows through. Beads go dot to ring to disc, Stars go plus to asterisk, Frames go outline to filled square.",
            },
            radius: {
                type: ControlType.Number,
                title: "Radius",
                min: 10,
                max: 300,
                step: 1,
                unit: "px",
                defaultValue: 50,
                description: "Brush size of the trail.",
            },
            strength: {
                type: ControlType.Number,
                title: "Strength",
                min: 0.1,
                max: 1.5,
                step: 0.05,
                defaultValue: 0.75,
                description:
                    "How bold the trail glyphs get. Lower keeps it subtle, above 1 fills the core.",
            },
            duration: {
                type: ControlType.Number,
                title: "Duration",
                min: 0.2,
                max: 10,
                step: 0.1,
                unit: "s",
                defaultValue: 1.6,
                description: "Roughly how long the trail takes to disappear.",
            },
            spread: {
                type: ControlType.Number,
                title: "Spread",
                min: 0,
                max: 1,
                step: 0.05,
                defaultValue: 0.2,
                description:
                    "How much the trail blooms outward as it fades. 0 keeps a crisp line.",
            },
            touch: {
                type: ControlType.Boolean,
                title: "On Touch",
                enabledTitle: "Show",
                disabledTitle: "Hide",
                defaultValue: false,
                description:
                    "Whether finger drags on phones and tablets paint the trail. Hide keeps mobile static while desktop hover still works.",
            },
        },
    },
    speed: {
        type: ControlType.Number,
        title: "Drift",
        min: 0,
        max: 5,
        step: 0.1,
        defaultValue: 1,
        description:
            "Drift speed of the built-in gradient. 0 keeps it still. Stays still when an image is set, on touch screens, and for visitors who prefer reduced motion.",
    },
})
