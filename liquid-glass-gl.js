/**
 * JavaScript-Driven SDF Liquid Glass Engine for Floating Navbar
 * Generates per-pixel Signed Distance Field (SDF) convex-lens normal maps on an
 * offscreen 2D canvas, wires them into SVG filters via createElementNS (for exact
 * camelCase node & attribute preservation), and drives spring refraction physics
 * + directional specular glare CSS variables at 60fps.
 */
(function () {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const XLINK_NS = 'http://www.w3.org/1999/xlink';

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  /**
   * Exact 2D rounded-box SDF centered at (0, 0) with half-extents (bx, by) and corner radius r.
   */
  function sdRoundBox(px, py, bx, by, r) {
    const rx = Math.min(r, bx, by);
    const qx = Math.abs(px) - bx + rx;
    const qy = Math.abs(py) - by + rx;
    const ox = Math.max(qx, 0);
    const oy = Math.max(qy, 0);
    return Math.min(Math.max(qx, qy), 0) + Math.hypot(ox, oy) - rx;
  }

  /**
   * Generates a curved 3D convex-lens + inner meniscus SDF normal/displacement PNG map.
   * R channel encodes X displacement, G channel encodes Y displacement (128 = neutral).
   */
  function generateSDFNormalMapPNG(width, height, radius, bezel) {
    const w = Math.max(2, Math.round(width));
    const h = Math.max(2, Math.round(height));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const imgData = ctx.createImageData(w, h);
    const data = imgData.data;

    const halfW = w * 0.5;
    const halfH = h * 0.5;
    const r = Math.min(radius, halfW, halfH);
    const effBezel = Math.max(2, Math.min(bezel, r));
    const eps = 0.75;

    for (let y = 0; y < h; y++) {
      const py = (y + 0.5) - halfH;
      for (let x = 0; x < w; x++) {
        const px = (x + 0.5) - halfW;
        const d = sdRoundBox(px, py, halfW, halfH, r);
        const idx = (y * w + x) * 4;

        let nx = 0;
        let ny = 0;

        if (d <= 0.5) {
          // Analytical SDF gradient via central finite differences (outward normal)
          const gx = sdRoundBox(px + eps, py, halfW, halfH, r) - sdRoundBox(px - eps, py, halfW, halfH, r);
          const gy = sdRoundBox(px, py + eps, halfW, halfH, r) - sdRoundBox(px, py - eps, halfW, halfH, r);
          const gLen = Math.hypot(gx, gy) || 1;
          const dirX = gx / gLen;
          const dirY = gy / gLen;

          if (d >= -effBezel) {
            // Convex bevel meniscus: smooth S-curve rising toward the rim
            const t = clamp(1 - Math.max(0, -d) / effBezel, 0, 1);
            const convex = Math.sin(t * Math.PI * 0.5);
            const slope = convex * (0.45 + 0.55 * t * t);
            nx = -dirX * slope;
            ny = -dirY * slope;
          } else {
            // Gentle interior dome magnification from center toward meniscus
            const radX = px / Math.max(1, halfW);
            const radY = py / Math.max(1, halfH);
            nx = -radX * 0.14;
            ny = -radY * 0.14;
          }
        }

        data[idx] = Math.round(clamp(128 + nx * 127, 0, 255));
        data[idx + 1] = Math.round(clamp(128 + ny * 127, 0, 255));
        data[idx + 2] = 128;
        data[idx + 3] = 255;
      }
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL('image/png');
  }

  function createSvgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(k => {
        el.setAttribute(k, String(attrs[k]));
      });
    }
    return el;
  }

  /**
   * Builds an SVG displacement + RGB chromatic aberration filter strictly via createElementNS.
   * Returns controller metadata with references to the 3 feDisplacementMap nodes for live animation.
   */
  function buildSvgDisplacementFilter(filterId, width, height, radius, bezel, strength, aberration) {
    const filterEl = document.getElementById(filterId);
    if (!filterEl) return null;

    const w = Math.max(2, Math.round(width));
    const h = Math.max(2, Math.round(height));
    filterEl.setAttribute('x', '0');
    filterEl.setAttribute('y', '0');
    filterEl.setAttribute('width', String(w));
    filterEl.setAttribute('height', String(h));
    filterEl.setAttribute('filterUnits', 'userSpaceOnUse');
    filterEl.setAttribute('primitiveUnits', 'userSpaceOnUse');
    filterEl.setAttribute('color-interpolation-filters', 'sRGB');

    while (filterEl.firstChild) {
      filterEl.removeChild(filterEl.firstChild);
    }

    const pngUrl = generateSDFNormalMapPNG(w, h, radius, bezel);

    const feImg = createSvgEl('feImage', {
      x: 0,
      y: 0,
      width: w,
      height: h,
      preserveAspectRatio: 'none',
      result: 'displacementMapRaw'
    });
    feImg.setAttribute('href', pngUrl);
    feImg.setAttributeNS(XLINK_NS, 'xlink:href', pngUrl);

    const feSmooth = createSvgEl('feGaussianBlur', {
      in: 'displacementMapRaw',
      stdDeviation: '0.6',
      result: 'displacementMap'
    });

    const dispR = createSvgEl('feDisplacementMap', {
      in: 'SourceGraphic',
      in2: 'displacementMap',
      scale: strength + aberration * 2,
      xChannelSelector: 'R',
      yChannelSelector: 'G',
      result: 'dispRraw'
    });
    const matR = createSvgEl('feColorMatrix', {
      in: 'dispRraw',
      type: 'matrix',
      values: '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0',
      result: 'displacedR'
    });

    const dispG = createSvgEl('feDisplacementMap', {
      in: 'SourceGraphic',
      in2: 'displacementMap',
      scale: strength + aberration,
      xChannelSelector: 'R',
      yChannelSelector: 'G',
      result: 'dispGraw'
    });
    const matG = createSvgEl('feColorMatrix', {
      in: 'dispGraw',
      type: 'matrix',
      values: '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0',
      result: 'displacedG'
    });

    const dispB = createSvgEl('feDisplacementMap', {
      in: 'SourceGraphic',
      in2: 'displacementMap',
      scale: strength,
      xChannelSelector: 'R',
      yChannelSelector: 'G',
      result: 'dispBraw'
    });
    const matB = createSvgEl('feColorMatrix', {
      in: 'dispBraw',
      type: 'matrix',
      values: '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0',
      result: 'displacedB'
    });

    const blendRG = createSvgEl('feBlend', {
      in: 'displacedR',
      in2: 'displacedG',
      mode: 'screen',
      result: 'rgBlend'
    });
    const blendRGB = createSvgEl('feBlend', {
      in: 'rgBlend',
      in2: 'displacedB',
      mode: 'screen'
    });

    [feImg, feSmooth, dispR, matR, dispG, matG, dispB, matB, blendRG, blendRGB].forEach(node => {
      filterEl.appendChild(node);
    });

    return {
      dispR,
      dispG,
      dispB,
      baseStrength: strength,
      aberration
    };
  }

  class LiquidGlassController {
    constructor() {
      this.navbar = document.querySelector('.floating-navbar');
      this.pill = document.getElementById('navPill');
      this.pillGlass = document.getElementById('navPillGlass');
      this.ind = document.getElementById('navGlassIndicator');
      this.fab = document.getElementById('navAddBtn');
      this.webglCanvas = document.getElementById('navGlassCanvas');

      if (!this.navbar || !this.pill || !this.pillGlass || !this.ind || !this.fab) return;

      // Ensure native backdrop-filter stays active (never suppressed by stale webgl-active state)
      this.navbar.classList.remove('webgl-active');
      if (this.webglCanvas) {
        this.webglCanvas.style.display = 'none';
      }

      // SVG url(#...) inside backdrop-filter is Chromium/Blink-only; WebKit/Safari breaks if applied
      const ua = navigator.userAgent || '';
      this.supportsSvgBackdrop = /Chrome\/|Chromium\//i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
      document.documentElement.classList.toggle('lg-svg-backdrop', this.supportsSvgBackdrop);

      this.filters = {};
      this.targetDrag = 0;
      this.dragSpring = 0;
      this.dragVel = 0;
      this.glareX = 28;
      this.glareY = 20;
      this.targetGlareX = 28;
      this.targetGlareY = 20;
      this.angle = 135;
      this.targetAngle = 135;
      this.lastPointerX = null;
      this.rafId = null;

      this.bindPointerPhysics();
      this.refresh();

      window.addEventListener('resize', () => this.refresh(), { passive: true });
      this.wakeLoop();
    }

    refresh() {
      if (!this.supportsSvgBackdrop) return;

      const pillW = Math.round(this.pill.clientWidth || 320);
      const pillH = Math.round(this.pill.clientHeight || 54);
      if (pillW > 0 && pillH > 0) {
        this.filters.pill = buildSvgDisplacementFilter('lg-pill', pillW, pillH, pillH * 0.5, 11, 34, 2);
      }

      const indW = Math.round(this.ind.clientWidth || 100);
      const indH = Math.round(this.ind.clientHeight || 44);
      if (indW > 0 && indH > 0) {
        this.filters.indicator = buildSvgDisplacementFilter('lg-indicator', indW, indH, indH * 0.5, 12, 52, 3);
      }

      const fabW = Math.round(this.fab.clientWidth || 54);
      const fabH = Math.round(this.fab.clientHeight || 54);
      if (fabW > 0 && fabH > 0) {
        this.filters.fab = buildSvgDisplacementFilter('lg-fab', fabW, fabH, Math.min(fabW, fabH) * 0.5, 11, 40, 2);
      }
      this.wakeLoop();
    }

    wakeLoop() {
      if (this.rafId === null) {
        this.rafId = requestAnimationFrame(() => this.rafLoop());
      }
    }

    setDragIntensity(val) {
      this.targetDrag = clamp(Number(val) || 0, 0, 1.5);
      this.wakeLoop();
    }

    updateGlareFromPointer(el, clientX, clientY) {
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const gx = clamp(((clientX - rect.left) / rect.width) * 100, 5, 95);
      const gy = clamp(((clientY - rect.top) / rect.height) * 100, 5, 95);
      this.targetGlareX = gx;
      this.targetGlareY = gy;
      const dx = (gx - 50) * 0.6;
      const dy = (gy - 50) * 0.6;
      this.targetAngle = Math.round(135 + dx - dy * 0.5);
      this.wakeLoop();
    }

    bindPointerPhysics() {
      const onPillDown = e => {
        this.lastPointerX = e.clientX;
        this.targetDrag = 1;
        this.updateGlareFromPointer(this.pill, e.clientX, e.clientY);
      };

      const onPillMove = e => {
        this.updateGlareFromPointer(this.pill, e.clientX, e.clientY);
        if (this.lastPointerX !== null && this.ind.classList.contains('dragging')) {
          const speed = Math.abs(e.clientX - this.lastPointerX);
          this.lastPointerX = e.clientX;
          this.targetDrag = clamp(0.85 + speed * 0.025, 0.85, 1.35);
          this.wakeLoop();
        }
      };

      const onPillUp = () => {
        this.lastPointerX = null;
        this.targetDrag = 0;
        this.wakeLoop();
      };

      this.pill.addEventListener('pointerdown', onPillDown);
      this.pill.addEventListener('pointermove', onPillMove);
      window.addEventListener('pointerup', onPillUp);
      window.addEventListener('pointercancel', onPillUp);

      this.fab.addEventListener('pointerdown', e => {
        this.targetDrag = Math.max(this.targetDrag, 0.7);
        this.updateGlareFromPointer(this.fab, e.clientX, e.clientY);
      });
      this.fab.addEventListener('pointermove', e => {
        this.updateGlareFromPointer(this.fab, e.clientX, e.clientY);
      });
    }

    applyFilterScale(filterRef, strength, aberration) {
      if (!filterRef) return;
      filterRef.dispR.setAttribute('scale', (strength + aberration * 2).toFixed(2));
      filterRef.dispG.setAttribute('scale', (strength + aberration).toFixed(2));
      filterRef.dispB.setAttribute('scale', strength.toFixed(2));
    }

    setGlassVars(el, stretchX, stretchY) {
      if (!el) return;
      el.style.setProperty('--lg-glare-x', `${this.glareX.toFixed(1)}%`);
      el.style.setProperty('--lg-glare-y', `${this.glareY.toFixed(1)}%`);
      el.style.setProperty('--lg-angle', `${this.angle.toFixed(1)}deg`);
      el.style.setProperty('--lg-stretch-x', stretchX.toFixed(4));
      el.style.setProperty('--lg-stretch-y', stretchY.toFixed(4));
    }

    rafLoop() {
      this.rafId = null;

      // Damped harmonic spring for Liquid Glass refraction & stretch
      const stiffness = 0.22;
      const damping = 0.72;
      const force = (this.targetDrag - this.dragSpring) * stiffness;
      this.dragVel = (this.dragVel + force) * damping;
      this.dragSpring += this.dragVel;

      this.glareX += (this.targetGlareX - this.glareX) * 0.18;
      this.glareY += (this.targetGlareY - this.glareY) * 0.18;
      this.angle += (this.targetAngle - this.angle) * 0.16;

      const s = this.dragSpring;
      if (this.supportsSvgBackdrop) {
        const indStrength = 52 + s * 33; // 52 at rest -> ~85 when pressed/dragged
        const pillStrength = 34 + s * 10;
        const fabStrength = 40 + s * 16;

        this.applyFilterScale(this.filters.indicator, indStrength, 3 + s * 2);
        this.applyFilterScale(this.filters.pill, pillStrength, 2);
        this.applyFilterScale(this.filters.fab, fabStrength, 2 + s * 1.5);
      }

      const stretchX = 1 + Math.min(0.14, Math.abs(s) * 0.08 + Math.abs(this.dragVel) * 0.15);
      const stretchY = 1 + Math.min(0.14, Math.abs(s) * 0.09);

      this.setGlassVars(this.pillGlass, 1, 1);
      this.setGlassVars(this.ind, stretchX, stretchY);
      this.setGlassVars(this.fab, 1 + s * 0.04, 1 + s * 0.04);

      const settled =
        Math.abs(this.targetDrag - this.dragSpring) < 0.002 &&
        Math.abs(this.dragVel) < 0.002 &&
        Math.abs(this.targetGlareX - this.glareX) < 0.08 &&
        Math.abs(this.targetGlareY - this.glareY) < 0.08 &&
        Math.abs(this.targetAngle - this.angle) < 0.08;

      if (!settled) {
        this.rafId = requestAnimationFrame(() => this.rafLoop());
      }
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    window.LiquidGlassJS = new LiquidGlassController();
  });
})();
