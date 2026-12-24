(() => {
  'use strict';

  /* ========================================================================
   * 1. CONFIG — Geometry, Physics & Colors
   * ======================================================================== */
  const CONFIG = {
    svgNS: 'http://www.w3.org/2000/svg',
    viewBoxW: 360,
    viewBoxH: 560,

    // Bow geometry at rest (matches index.html SVG coordinates)
    bow: {
      centerX: 180,
      leftTipX: 68,
      rightTipX: 292,
      tipBaseY: 378,
      ctrlLeftX: 122,
      ctrlRightX: 238,
      ctrlBaseY: 316,
      gripBaseY: 310,
      maxPullSvg: 102,      // Clamped inside viewBox (378 + 102 = 480 < 560)
      maxTipFlexX: 13,      // Limbs pull slightly inward under tension
      maxTipFlexY: 22,      // Limbs bend downward under tension
      maxGripFlexY: 6,
      tapThresholdPx: 10,   // Movement below this counts as a tap
      tapPullRatio: 0.62,   // Quick draw-back ratio for tap shots
    },

    // Arrow geometry & target impact
    arrow: {
      restTipY: 234,
      targetTipY: 126,      // Center of the glossy rose heart
      impactY: 124,         // Particle burst & ring origin
      flightDurationMs: 250,
    },

    // Impact particle palette (rose & gold)
    particles: {
      count: 24,
      colors: ['#d6336c', '#ff758f', '#ffb3c1', '#e9b84a', '#fae49c'],
    },

    // Scene transition timings
    transitions: {
      toScene2DelayMs: 650,           // After arrow impact pulse + burst
      scene2HoldBeforeScene3Ms: 3000, // Wait ~3s on Scene 2 before fading to Scene 3
      treeCaptionDelayMs: 1150,       // Fade/slide caption in once blossoms appear
    },

    // Scene 3: Blooming Heart Tree
    tree: {
      coreBlossomCount: 620,
      rimBlossomCount: 140,
      maxDriftingPetals: 98,
      trunkDurationSec: 0.85,
      blossomStartSec: 0.62,
      blossomEndSec: 2.35,
      petalStartSec: 1.9,
      blossomPalette: [
        '#ff758f',
        '#ff4d6d',
        '#d6336c',
        '#ffb3c1',
        '#e9b84a',
        '#c9184a',
        '#ff9ebb',
      ],
    },
  };

  // Shared timer & RAF registries so Replay cancels everything cleanly
  const timers = [];
  let treeRafId = null;

  function schedule(fn, delayMs) {
    const id = window.setTimeout(() => {
      const idx = timers.indexOf(id);
      if (idx !== -1) timers.splice(idx, 1);
      fn();
    }, delayMs);
    timers.push(id);
    return id;
  }

  function clearAllTimers() {
    while (timers.length > 0) {
      window.clearTimeout(timers.pop());
    }
  }

  function setSceneActive(scene, active) {
    if (!scene) return;
    scene.classList.toggle('is-active', active);
    scene.setAttribute('aria-hidden', String(!active));
    if (active) {
      scene.removeAttribute('inert');
    } else {
      scene.setAttribute('inert', '');
    }
  }

  /* ========================================================================
   * 2. DOM References
   * ======================================================================== */
  const dom = {
    music: document.getElementById('bg-music'),
    soundBtn: document.getElementById('sound-btn'),
    replayBtn: document.getElementById('replay-btn'),
    bowStage: document.getElementById('bow-stage'),
    svg: document.getElementById('scene-svg'),
    heart: document.getElementById('heart-target'),
    bowString: document.getElementById('bow-string'),
    bowWood: document.getElementById('bow-wood'),
    bowHighlight: document.getElementById('bow-highlight'),
    bowGrip: document.getElementById('bow-grip'),
    tipLeft: document.getElementById('tip-left'),
    tipRight: document.getElementById('tip-right'),
    arrowGroup: document.getElementById('arrow-group'),
    ringOuter: document.getElementById('ring-outer'),
    ringInner: document.getElementById('ring-inner'),
    entryGlint: document.getElementById('entry-glint'),
    particlesLayer: document.getElementById('particles-layer'),
    pullPrompt: document.getElementById('pull-prompt'),

    // Scene 2: Editorial Banner
    sceneTwo: document.getElementById('scene-two'),
    bannerSwoosh: document.getElementById('banner-swoosh'),

    // Scene 3: Blooming Heart Tree
    sceneThree: document.getElementById('scene-three'),
    treeCanvas: document.getElementById('treeCanvas'),
    treeCanvasWrap: document.querySelector('.tree-canvas-wrap'),
    treeCaption: document.getElementById('tree-caption'),
    openCardBtn: document.getElementById('open-card-btn'),

    // Scene 4: Birthday Letter
    sceneFour: document.getElementById('scene-four'),
    continueBtn: document.getElementById('continue-btn'),

    // Scene 5: Keepsake
    sceneFive: document.getElementById('scene-five'),
    keepsakeVideo: document.getElementById('keepsake-video'),
  };

  /* ========================================================================
   * 3. AudioController — Safe Unlock & Missing ./music.mp3 Fallback
   * ======================================================================== */
  const AudioController = (() => {
    let muted = false;
    let audioMissing = false;

    function syncUI() {
      dom.soundBtn.classList.toggle('is-muted', muted);
      dom.soundBtn.setAttribute('aria-pressed', String(muted));
      dom.soundBtn.setAttribute(
        'aria-label',
        muted ? 'Unmute sound' : 'Mute sound'
      );
    }

    function unlockAndPlay() {
      if (!dom.music || audioMissing) return;
      dom.music.muted = muted;

      try {
        const result = dom.music.play();
        if (result && typeof result.catch === 'function') {
          result.catch(() => {
            // Gracefully ignore missing ./music.mp3 or blocked playback
          });
        }
      } catch (_err) {
        // Never block animation on audio errors
      }
    }

    function toggle() {
      if (!muted && dom.music && !audioMissing && dom.music.paused) {
        unlockAndPlay();
        syncUI();
        return;
      }

      muted = !muted;
      if (dom.music) {
        dom.music.muted = muted;
        if (!muted && !audioMissing && dom.music.paused) {
          unlockAndPlay();
        }
      }
      syncUI();
    }

    function resetForReplay() {
      if (!dom.music) return;
      dom.music.pause();
      dom.music.currentTime = 0;
    }

    function init() {
      if (dom.music) {
        dom.music.loop = true;
        dom.music.addEventListener('error', () => {
          audioMissing = true;
        });
      }
      dom.soundBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        toggle();
      });
      syncUI();
    }

    return { init, unlockAndPlay, resetForReplay };
  })();

  /* ========================================================================
   * 4. GeometryHelpers — Dynamic SVG Bow, String & Arrow Updates
   * ======================================================================== */
  const BowRig = (() => {
    const B = CONFIG.bow;

    /**
     * Updates the wooden bow curvature, limb tips, grip, and dynamic string.
     * @param {number} pullNorm  0 = rest, 0..1 = drawn back, negative = snap overshoot
     * @param {number} stringExtraOffsetY  Additional string displacement for vibration
     */
    function renderBow(pullNorm, stringExtraOffsetY = 0) {
      const p = Math.max(-0.28, Math.min(1, pullNorm));
      const flexX = p * B.maxTipFlexX;
      const flexY = p * B.maxTipFlexY;
      const gripY = B.gripBaseY + p * B.maxGripFlexY;
      const ctrlY = B.ctrlBaseY + p * (B.maxTipFlexY * 0.48);

      const lx = B.leftTipX + flexX;
      const rx = B.rightTipX - flexX;
      const tipY = B.tipBaseY + flexY;

      // Update main wooden bow curve
      dom.bowWood.setAttribute(
        'd',
        `M${lx.toFixed(1)} ${tipY.toFixed(1)} Q${B.ctrlLeftX} ${ctrlY.toFixed(1)} ${B.centerX} ${gripY.toFixed(1)} Q${B.ctrlRightX} ${ctrlY.toFixed(1)} ${rx.toFixed(1)} ${tipY.toFixed(1)}`
      );

      // Update wood top highlight rim
      dom.bowHighlight.setAttribute(
        'd',
        `M${(lx + 10).toFixed(1)} ${(tipY - 9).toFixed(1)} Q${(B.ctrlLeftX + 5)} ${(ctrlY - 3).toFixed(1)} ${B.centerX} ${(gripY - 3).toFixed(1)} Q${(B.ctrlRightX - 5)} ${(ctrlY - 3).toFixed(1)} ${(rx - 10).toFixed(1)} ${(tipY - 9).toFixed(1)}`
      );

      // Update gold tip nocks & center grip
      dom.tipLeft.setAttribute('cx', lx.toFixed(1));
      dom.tipLeft.setAttribute('cy', tipY.toFixed(1));
      dom.tipRight.setAttribute('cx', rx.toFixed(1));
      dom.tipRight.setAttribute('cy', tipY.toFixed(1));
      dom.bowGrip.setAttribute('transform', `translate(0, ${(p * B.maxGripFlexY).toFixed(1)})`);

      // Update dynamic bowstring vertices
      const nockY = B.tipBaseY + p * B.maxPullSvg + stringExtraOffsetY;
      dom.bowString.setAttribute(
        'points',
        `${lx.toFixed(1)},${tipY.toFixed(1)} ${B.centerX},${nockY.toFixed(1)} ${rx.toFixed(1)},${tipY.toFixed(1)}`
      );
    }

    function setArrow(offsetY, angleDeg = 0) {
      dom.arrowGroup.setAttribute(
        'transform',
        `translate(0, ${offsetY.toFixed(2)}) rotate(${angleDeg.toFixed(2)} ${B.centerX} ${CONFIG.arrow.restTipY})`
      );
    }

    function resetArrow() {
      dom.arrowGroup.setAttribute('transform', 'translate(0, 0)');
    }

    function setHeartScale(scale) {
      dom.heart.style.transform = scale === 1 ? '' : `scale(${scale.toFixed(4)})`;
    }

    return { renderBow, setArrow, resetArrow, setHeartScale };
  })();

  /* ========================================================================
   * 5. ParticleSystem — Rose & Gold Impact Burst Inside SVG Stage
   * ======================================================================== */
  const ParticleSystem = (() => {
    let activeParticles = [];

    function clear() {
      activeParticles = [];
      dom.particlesLayer.innerHTML = '';
      dom.ringOuter.setAttribute('opacity', '0');
      dom.ringInner.setAttribute('opacity', '0');
      dom.ringOuter.setAttribute('r', '46');
      dom.ringInner.setAttribute('r', '38');
      dom.entryGlint.setAttribute('opacity', '0');
      dom.entryGlint.setAttribute('r', '0');
    }

    function createSparklePath(size) {
      const i = size * 0.34;
      return `M0 ${-size} L${i} ${-i} L${size} 0 L${i} ${i} L0 ${size} L${-i} ${i} L${-size} 0 L${-i} ${-i} Z`;
    }

    function createMiniHeartPath(size) {
      const s = size * 0.55;
      return `M0 ${s} C${-s * 1.4} ${s * 0.1} ${-s * 1.3} ${-s * 1.1} 0 ${-s * 0.35} C${s * 1.3} ${-s * 1.1} ${s * 1.4} ${s * 0.1} 0 ${s} Z`;
    }

    function spawnBurst() {
      clear();
      const ox = CONFIG.bow.centerX;
      const oy = CONFIG.arrow.impactY;
      const count = CONFIG.particles.count;

      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
        const speed = 72 + Math.random() * 112;
        const size = 4 + Math.random() * 5.2;
        const color = CONFIG.particles.colors[Math.floor(Math.random() * CONFIG.particles.colors.length)];
        const kindRoll = Math.random();
        let el;

        if (kindRoll < 0.36) {
          el = document.createElementNS(CONFIG.svgNS, 'path');
          el.setAttribute('d', createSparklePath(size * 1.15));
        } else if (kindRoll < 0.65) {
          el = document.createElementNS(CONFIG.svgNS, 'path');
          el.setAttribute('d', createMiniHeartPath(size * 1.35));
        } else {
          el = document.createElementNS(CONFIG.svgNS, 'circle');
          el.setAttribute('r', (size * 0.58).toFixed(2));
        }

        el.setAttribute('fill', color);
        el.setAttribute('opacity', '1');
        dom.particlesLayer.appendChild(el);

        activeParticles.push({
          el,
          x: ox,
          y: oy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 12,
          rotation: Math.random() * 360,
          spin: (Math.random() - 0.5) * 260,
          life: 0,
          maxLife: 0.62 + Math.random() * 0.48,
        });
      }
    }

    function update(dt) {
      for (let i = activeParticles.length - 1; i >= 0; i--) {
        const p = activeParticles[i];
        p.life += dt;

        if (p.life >= p.maxLife) {
          p.el.remove();
          activeParticles.splice(i, 1);
          continue;
        }

        const t = p.life / p.maxLife;
        p.vx *= Math.pow(0.18, dt);
        p.vy = p.vy * Math.pow(0.24, dt) + 86 * dt; // Gentle gravity arc
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rotation += p.spin * dt;

        const scale = Math.max(0.2, 1 - t * 0.58);
        const alpha = Math.max(0, 1 - Math.pow(t, 1.45));

        p.el.setAttribute(
          'transform',
          `translate(${p.x.toFixed(1)}, ${p.y.toFixed(1)}) rotate(${p.rotation.toFixed(1)}) scale(${scale.toFixed(2)})`
        );
        p.el.setAttribute('opacity', alpha.toFixed(3));
      }

      return activeParticles.length > 0;
    }

    return { spawnBurst, update, clear };
  })();

  /* ========================================================================
   * 6. Scene2Controller — Editorial Banner Wipe & Gold Swoosh Underline
   * ======================================================================== */
  const Scene2Controller = (() => {
    let swooshLength = 320;
    let enterRafId = null;

    function measureSwoosh() {
      if (!dom.bannerSwoosh) return;
      swooshLength = Math.ceil(dom.bannerSwoosh.getTotalLength());
      dom.bannerSwoosh.style.strokeDasharray = `${swooshLength}`;
      dom.bannerSwoosh.style.strokeDashoffset = `${swooshLength}`;
    }

    function enter(onScene3Ready) {
      if (!dom.sceneTwo) return;

      // Trigger circular clip-path wipe and swoosh draw together on next frame
      if (enterRafId !== null) window.cancelAnimationFrame(enterRafId);
      enterRafId = window.requestAnimationFrame(() => {
        enterRafId = null;
        setSceneActive(dom.sceneTwo, true);
        if (dom.bannerSwoosh) {
          dom.bannerSwoosh.style.strokeDashoffset = '0';
        }
      });

      // Smoothly transition into Scene 3 after ~3s on Scene 2
      schedule(() => {
        dom.sceneTwo.classList.add('is-fading-out');
        if (typeof onScene3Ready === 'function') onScene3Ready();
      }, CONFIG.transitions.scene2HoldBeforeScene3Ms);
    }

    function resetInstant() {
      if (!dom.sceneTwo) return;

      if (enterRafId !== null) {
        window.cancelAnimationFrame(enterRafId);
        enterRafId = null;
      }

      // Snap clip-path and swoosh back immediately with no reverse wipe
      dom.sceneTwo.style.transition = 'none';
      dom.sceneTwo.classList.remove('is-fading-out');
      dom.sceneTwo.style.opacity = '';
      setSceneActive(dom.sceneTwo, false);

      if (dom.bannerSwoosh) {
        dom.bannerSwoosh.style.transition = 'none';
        dom.bannerSwoosh.style.strokeDasharray = `${swooshLength}`;
        dom.bannerSwoosh.style.strokeDashoffset = `${swooshLength}`;
      }

      // Flush styles so subsequent transitions animate cleanly
      void dom.sceneTwo.offsetWidth;
      dom.sceneTwo.style.transition = '';
      if (dom.bannerSwoosh) {
        dom.bannerSwoosh.style.transition = '';
      }
    }

    function init() {
      measureSwoosh();
      resetInstant();
    }

    return { init, enter, resetInstant };
  })();

  /* ========================================================================
   * 7. Scene3Controller — High-DPI Blooming Heart Tree & Drifting Petals
   * ======================================================================== */
  const Scene3Controller = (() => {
    const ctx = dom.treeCanvas ? dom.treeCanvas.getContext('2d') : null;
    const T = CONFIG.tree;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let active = false;
    let startTime = 0;
    let lastTime = 0;
    let spawnAccumulator = 0;
    let enterRafId = null;
    let resizeObserver = null;

    let blossoms = [];
    let petals = [];

    // Cached layout metrics recalculated on resize
    let layout = {
      baseX: 0,
      baseY: 0,
      crownX: 0,
      crownY: 0,
      heartScale: 10,
    };

    function rand(min, max) {
      return min + Math.random() * (max - min);
    }

    function pickBlossomColor() {
      // Subtle weighting so pinks/roses dominate with luminous gold accents
      const r = Math.random();
      if (r < 0.08) return '#e9b84a';
      return T.blossomPalette[Math.floor(Math.random() * T.blossomPalette.length)];
    }

    function easeOutCubic(t) {
      return 1 - Math.pow(1 - t, 3);
    }

    function easeOutBack(t) {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }

    function resizeTreeCanvas() {
      if (!dom.treeCanvas || !ctx) return false;
      const wrap = dom.treeCanvasWrap || dom.treeCanvas.parentElement || dom.treeCanvas;
      const rect = wrap.getBoundingClientRect();

      const nextW = rect.width > 1 ? rect.width : Math.min(window.innerWidth, 520);
      const nextH =
        rect.height > 1
          ? rect.height
          : Math.max(320, Math.min(window.innerHeight * 0.72, 580));

      width = Math.max(1, nextW);
      height = Math.max(1, nextH);
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      dom.treeCanvas.width = Math.round(width * dpr);
      dom.treeCanvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Compute safe heart & trunk bounds so nothing clips on mobile or desktop
      const maxScaleX = (width * 0.84) / 32;
      const maxScaleY = (height * 0.56) / 29;
      const heartScale = Math.max(4, Math.min(maxScaleX, maxScaleY));

      const topPad = 14;
      const bottomPad = 18;
      const crownX = width * 0.5;
      const crownY = Math.max(
        topPad + 12.2 * heartScale,
        Math.min(height * 0.39, height * 0.56 - 12 * heartScale)
      );
      const baseX = width * 0.5;
      const baseY = Math.min(
        height - bottomPad,
        Math.max(crownY + 17.2 * heartScale + 34, height * 0.9)
      );

      layout = { baseX, baseY, crownX, crownY, heartScale };
      return rect.width > 1 && rect.height > 1;
    }

    function easeOutSpring(t) {
      // Smooth spring overshoot: 0 -> ~1.15 -> 1.0
      if (t <= 0) return 0;
      if (t >= 1) return 1;
      const c1 = 2.15;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }

    function heartPoint(t) {
      return {
        x: 16 * Math.pow(Math.sin(t), 3),
        y: -(
          13 * Math.cos(t) -
          5 * Math.cos(2 * t) -
          2 * Math.cos(3 * t) -
          Math.cos(4 * t)
        ),
      };
    }

    function generateBlossoms() {
      blossoms = [];
      const windowSpan = T.blossomEndSec - T.blossomStartSec;

      function pushBlossom(hx, hy, r, isRim) {
        const color = pickBlossomColor();
        const isGold = color === '#e9b84a';
        const shapeRoll = Math.random();
        let shape = 'fivePetal';
        if (isGold) {
          shape = Math.random() < 0.5 ? 'sparkle' : 'circle';
        } else if (shapeRoll < 0.44) {
          shape = 'fivePetal';
        } else if (shapeRoll < 0.72) {
          shape = 'heart';
        } else {
          shape = 'circle';
        }

        const delaySec =
          T.blossomStartSec +
          (isRim ? 0.55 + Math.random() * 0.45 : r * 0.68 + Math.random() * 0.32) * windowSpan;

        blossoms.push({
          nx: hx * r,
          ny: hy * r,
          size: isGold
            ? rand(3.0, 5.4)
            : isRim
              ? rand(5.4, 8.8)
              : rand(5.0, 9.8),
          color,
          isGold,
          shape,
          rotation: rand(-0.75, 0.75),
          alpha: isRim ? rand(0.84, 0.98) : rand(0.74, 0.95),
          startSec: delaySec,
          popDurSec: rand(0.32, 0.54),
          swayPhase: rand(0, Math.PI * 2),
          swaySpeed: rand(0.85, 1.5),
          swayAmp: rand(0.65, 1.9),
          layer: isGold ? 2 : isRim ? 1 : Math.random() < 0.45 ? 0 : 1,
        });
      }

      // 1. Dense inner core using r = Math.sqrt(Math.random()) * 0.92
      for (let i = 0; i < T.coreBlossomCount; i++) {
        const t = Math.random() * Math.PI * 2;
        const pt = heartPoint(t);
        const r = Math.sqrt(Math.random()) * 0.92;
        pushBlossom(pt.x, pt.y, r, false);
      }

      // 2. Crisp outline rim ring sampled evenly around the heart + small jitter
      for (let i = 0; i < T.rimBlossomCount; i++) {
        const t = (Math.PI * 2 * i) / T.rimBlossomCount + rand(-0.028, 0.028);
        const pt = heartPoint(t);
        const r = rand(0.92, 1.01);
        pushBlossom(pt.x + rand(-0.35, 0.35), pt.y + rand(-0.35, 0.35), r, true);
      }

      // Paint deeper core blossoms first, rim & gold accents on top
      blossoms.sort((a, b) => a.layer - b.layer);
    }

    function evalCubic(p0, p1, p2, p3, u) {
      const m = 1 - u;
      return {
        x: m * m * m * p0.x + 3 * m * m * u * p1.x + 3 * m * u * u * p2.x + u * u * u * p3.x,
        y: m * m * m * p0.y + 3 * m * m * u * p1.y + 3 * m * u * u * p2.y + u * u * u * p3.y,
      };
    }

    function drawTaperedBranch(p0, p1, p2, p3, progress, startW, endW, color) {
      if (progress <= 0) return;
      const steps = 26;
      const maxStep = Math.max(1, Math.ceil(steps * progress));
      let prev = p0;

      ctx.strokeStyle = color;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      for (let i = 1; i <= maxStep; i++) {
        const u = Math.min(progress, i / steps);
        const pt = evalCubic(p0, p1, p2, p3, u);
        ctx.lineWidth = startW + (endW - startW) * u;
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
        prev = pt;
      }
    }

    function drawGroundShadow(progress) {
      const alpha = Math.min(1, progress * 2) * 0.16;
      ctx.save();
      ctx.fillStyle = `rgba(61, 35, 29, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(
        layout.baseX,
        layout.baseY + 2,
        Math.max(46, layout.heartScale * 7.2) * Math.min(1, progress * 1.4),
        Math.max(8, layout.heartScale * 1.15),
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.restore();
    }

    function drawTreeStructure(elapsedSec) {
      const rawTrunk = Math.min(1, Math.max(0, elapsedSec / T.trunkDurationSec));
      const trunkP = easeOutCubic(rawTrunk);
      const { baseX, baseY, crownX, crownY, heartScale: hs } = layout;

      // Ground shadow at base of trunk
      drawGroundShadow(rawTrunk);

      // Subtle root flare at base
      const rootP = easeOutCubic(Math.min(1, rawTrunk * 1.9));
      if (rootP > 0) {
        drawTaperedBranch(
          { x: baseX - hs * 0.35, y: baseY - hs * 1.3 },
          { x: baseX - hs * 1.1, y: baseY - hs * 0.4 },
          { x: baseX - hs * 2.2, y: baseY + 1 },
          { x: baseX - hs * 3.2, y: baseY + 3 },
          rootP,
          Math.max(8, hs * 0.92),
          Math.max(3.2, hs * 0.32),
          '#3d231d'
        );
        drawTaperedBranch(
          { x: baseX + hs * 0.35, y: baseY - hs * 1.3 },
          { x: baseX + hs * 1.2, y: baseY - hs * 0.35 },
          { x: baseX + hs * 2.3, y: baseY + 1 },
          { x: baseX + hs * 3.3, y: baseY + 3 },
          rootP,
          Math.max(8, hs * 0.92),
          Math.max(3.2, hs * 0.32),
          '#3d231d'
        );
      }

      // Thicker, slightly tapered curved main bark trunk
      const t0 = { x: baseX, y: baseY + 1 };
      const t1 = { x: baseX - hs * 1.15, y: baseY - (baseY - crownY) * 0.32 };
      const t2 = { x: baseX + hs * 0.95, y: baseY - (baseY - crownY) * 0.66 };
      const t3 = { x: crownX, y: crownY + hs * 3.4 };
      drawTaperedBranch(
        t0,
        t1,
        t2,
        t3,
        Math.min(1, trunkP * 1.32),
        Math.max(18, hs * 2.3),
        Math.max(7.2, hs * 0.85),
        '#3d231d'
      );

      // 6 curved secondary branches fanning up into the heart canopy (~14px -> ~3-5px)
      const branchP = easeOutCubic(Math.max(0, Math.min(1, (rawTrunk - 0.24) / 0.76)));
      if (branchP > 0) {
        const splitLowL = evalCubic(t0, t1, t2, t3, 0.52);
        const splitLowR = evalCubic(t0, t1, t2, t3, 0.55);
        const splitMidL = evalCubic(t0, t1, t2, t3, 0.72);
        const splitMidR = evalCubic(t0, t1, t2, t3, 0.74);
        const splitTop = evalCubic(t0, t1, t2, t3, 0.88);

        const baseW = Math.max(11, Math.min(14, hs * 1.25));
        const tipW = Math.max(3.2, Math.min(5, hs * 0.42));

        // 1. Lower left sweeping bough
        drawTaperedBranch(
          splitLowL,
          { x: splitLowL.x - hs * 3.2, y: splitLowL.y - hs * 1.8 },
          { x: crownX - hs * 6.8, y: crownY + hs * 2.8 },
          { x: crownX - hs * 9.8, y: crownY + hs * 0.2 },
          branchP,
          baseW,
          tipW,
          '#3d231d'
        );

        // 2. Lower right sweeping bough
        drawTaperedBranch(
          splitLowR,
          { x: splitLowR.x + hs * 3.2, y: splitLowR.y - hs * 1.8 },
          { x: crownX + hs * 7.0, y: crownY + hs * 2.6 },
          { x: crownX + hs * 10.0, y: crownY - hs * 0.2 },
          branchP,
          baseW,
          tipW,
          '#3d231d'
        );

        // 3. Mid left upward branch
        drawTaperedBranch(
          splitMidL,
          { x: splitMidL.x - hs * 2.6, y: splitMidL.y - hs * 2.4 },
          { x: crownX - hs * 5.2, y: crownY - hs * 0.6 },
          { x: crownX - hs * 6.8, y: crownY - hs * 4.4 },
          branchP,
          baseW * 0.78,
          tipW * 0.88,
          '#3d231d'
        );

        // 4. Mid right upward branch
        drawTaperedBranch(
          splitMidR,
          { x: splitMidR.x + hs * 2.6, y: splitMidR.y - hs * 2.4 },
          { x: crownX + hs * 5.4, y: crownY - hs * 0.8 },
          { x: crownX + hs * 7.0, y: crownY - hs * 4.6 },
          branchP,
          baseW * 0.78,
          tipW * 0.88,
          '#3d231d'
        );

        // 5. Upper inner left crown twig
        drawTaperedBranch(
          splitTop,
          { x: splitTop.x - hs * 1.4, y: splitTop.y - hs * 2.4 },
          { x: crownX - hs * 2.6, y: crownY - hs * 4.2 },
          { x: crownX - hs * 3.6, y: crownY - hs * 6.8 },
          branchP,
          baseW * 0.62,
          tipW * 0.78,
          '#3d231d'
        );

        // 6. Upper inner right crown twig
        drawTaperedBranch(
          splitTop,
          { x: splitTop.x + hs * 1.5, y: splitTop.y - hs * 2.4 },
          { x: crownX + hs * 2.7, y: crownY - hs * 4.2 },
          { x: crownX + hs * 3.8, y: crownY - hs * 6.6 },
          branchP,
          baseW * 0.62,
          tipW * 0.78,
          '#3d231d'
        );
      }
    }

    function drawMiniHeart(x, y, size, rotation, color, alpha) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rotation);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;

      const s = size * 0.56;
      ctx.beginPath();
      ctx.moveTo(0, s * 0.95);
      ctx.bezierCurveTo(-s * 1.4, s * 0.08, -s * 1.3, -s * 1.1, 0, -s * 0.38);
      ctx.bezierCurveTo(s * 1.3, -s * 1.1, s * 1.4, s * 0.08, 0, s * 0.95);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function drawFivePetalFlower(x, y, size, rotation, color, alpha) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rotation);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;

      const petalDist = size * 0.36;
      const petalR = size * 0.33;
      for (let i = 0; i < 5; i++) {
        const a = (Math.PI * 2 * i) / 5;
        ctx.beginPath();
        ctx.ellipse(
          Math.cos(a) * petalDist,
          Math.sin(a) * petalDist,
          petalR,
          petalR * 0.72,
          a,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      // Subtle soft gold/cream flower center
      ctx.fillStyle = 'rgba(255, 245, 232, 0.75)';
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawGoldSparkle(x, y, size, rotation, color, alpha) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rotation);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;

      const inner = size * 0.32;
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.lineTo(inner, -inner);
      ctx.lineTo(size, 0);
      ctx.lineTo(inner, inner);
      ctx.lineTo(0, size);
      ctx.lineTo(-inner, inner);
      ctx.lineTo(-size, 0);
      ctx.lineTo(-inner, -inner);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function drawBlossoms(elapsedSec) {
      const { crownX, crownY, heartScale: hs } = layout;

      for (let i = 0; i < blossoms.length; i++) {
        const b = blossoms[i];
        const local = elapsedSec - b.startSec;
        if (local <= 0) continue;

        const p = Math.min(1, local / b.popDurSec);
        const scale = p < 1 ? easeOutSpring(p) : 1;
        const alpha = b.alpha * Math.min(1, p * 1.6);
        const swayX = Math.sin(elapsedSec * b.swaySpeed + b.swayPhase) * b.swayAmp;
        const swayY = Math.cos(elapsedSec * b.swaySpeed * 0.75 + b.swayPhase) * (b.swayAmp * 0.4);

        const x = crownX + b.nx * hs + swayX;
        const y = crownY + b.ny * hs + swayY;
        const size = b.size * Math.max(0.76, hs / 10.2) * scale;
        const rot = b.rotation + Math.sin(elapsedSec * 0.8 + b.swayPhase) * 0.08;

        if (b.shape === 'sparkle') {
          const twinkle = 0.72 + 0.28 * Math.sin(elapsedSec * 2.8 + b.swayPhase);
          drawGoldSparkle(x, y, size * 0.85, rot, b.color, alpha * twinkle);
        } else if (b.shape === 'fivePetal') {
          drawFivePetalFlower(x, y, size, rot, b.color, alpha);
        } else if (b.shape === 'heart') {
          drawMiniHeart(x, y, size, rot, b.color, alpha);
        } else {
          ctx.save();
          ctx.globalAlpha = alpha * 0.86;
          ctx.fillStyle = b.color;
          ctx.beginPath();
          ctx.arc(x, y, size * 0.48, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    function spawnPetalFromCanopy() {
      if (blossoms.length === 0 || petals.length >= T.maxDriftingPetals) return;
      const src = blossoms[Math.floor(Math.random() * blossoms.length)];
      const isSparkle = Math.random() < 0.14;
      petals.push({
        x: layout.crownX + src.nx * layout.heartScale,
        y: layout.crownY + src.ny * layout.heartScale,
        rx: isSparkle ? rand(2.2, 3.6) : rand(3.0, 6.2),
        ry: isSparkle ? rand(2.2, 3.6) : rand(1.8, 3.8),
        vy: isSparkle ? rand(24, 46) : rand(34, 68),
        vx: rand(-20, 16),
        swayAmp: rand(16, 36),
        swayFreq: rand(1.0, 2.1),
        phase: rand(0, Math.PI * 2),
        rotation: rand(0, Math.PI * 2),
        spin: rand(-2.6, 2.6),
        color: isSparkle ? '#e9b84a' : src.color,
        alpha: isSparkle ? rand(0.7, 0.96) : rand(0.48, 0.92),
        isSparkle,
      });
    }

    function updateAndDrawPetals(elapsedSec, dt) {
      if (elapsedSec >= T.petalStartSec && petals.length < T.maxDriftingPetals) {
        spawnAccumulator += dt;
        if (spawnAccumulator >= 0.055) {
          spawnAccumulator = 0;
          spawnPetalFromCanopy();
        }
      }

      for (let i = petals.length - 1; i >= 0; i--) {
        const p = petals[i];
        p.phase += p.swayFreq * dt;
        p.x += (p.vx + Math.sin(p.phase) * p.swayAmp) * dt;
        p.y += p.vy * dt;
        p.rotation += p.spin * dt;

        // Remove once past the bottom edge
        if (p.y > height + 18) {
          petals.splice(i, 1);
          continue;
        }

        const bottomFade = Math.max(0, Math.min(1, (height - p.y) / (height * 0.14)));
        if (p.isSparkle) {
          const twinkle = 0.65 + 0.35 * Math.sin(elapsedSec * 5 + p.phase);
          drawGoldSparkle(p.x, p.y, p.rx, p.rotation, p.color, p.alpha * bottomFade * twinkle);
        } else {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.globalAlpha = p.alpha * bottomFade;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.rx, p.ry, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    function frame(now) {
      if (!active || !ctx) return;

      try {
        // Ensure canvas always has valid dimensions before drawing
        if (width < 2 || height < 2) {
          resizeTreeCanvas();
        }

        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        const elapsedSec = (now - startTime) / 1000;

        ctx.clearRect(0, 0, width, height);
        drawTreeStructure(elapsedSec);
        drawBlossoms(elapsedSec);
        updateAndDrawPetals(elapsedSec, dt);

        treeRafId = window.requestAnimationFrame(frame);
      } catch (err) {
        console.error('[Scene 3 draw error]', err);
        active = false;
        treeRafId = null;
      }
    }

    function enter() {
      if (!dom.sceneThree || !ctx) return;
      resetInstant();

      setSceneActive(dom.sceneTwo, false);
      setSceneActive(dom.sceneThree, true);

      // Defer sizing & loop start by one animation frame so layout width/height are non-zero
      enterRafId = window.requestAnimationFrame(() => {
        enterRafId = null;
        if (!dom.sceneThree.classList.contains('is-active')) return;

        resizeTreeCanvas();
        generateBlossoms();

        active = true;
        spawnAccumulator = 0;
        startTime = performance.now();
        lastTime = startTime;
        treeRafId = window.requestAnimationFrame(frame);

        schedule(() => {
          if (active && dom.treeCaption) {
            dom.treeCaption.classList.add('is-visible');
            if (dom.openCardBtn) dom.openCardBtn.classList.add('is-visible');
          }
        }, CONFIG.transitions.treeCaptionDelayMs);
      });
    }

    function resetInstant() {
      active = false;
      if (enterRafId !== null) {
        window.cancelAnimationFrame(enterRafId);
        enterRafId = null;
      }
      if (treeRafId !== null) {
        window.cancelAnimationFrame(treeRafId);
        treeRafId = null;
      }

      petals = [];
      blossoms = [];
      spawnAccumulator = 0;

      if (ctx && width > 0 && height > 0) {
        ctx.clearRect(0, 0, width, height);
      } else if (ctx && dom.treeCanvas) {
        ctx.clearRect(0, 0, dom.treeCanvas.width, dom.treeCanvas.height);
      }

      if (dom.treeCaption) {
        dom.treeCaption.classList.remove('is-visible');
      }
      if (dom.openCardBtn) {
        dom.openCardBtn.classList.remove('is-visible');
      }

      if (dom.sceneThree) {
        dom.sceneThree.style.transition = 'none';
        setSceneActive(dom.sceneThree, false);
        void dom.sceneThree.offsetWidth;
        dom.sceneThree.style.transition = '';
      }
    }

    function init() {
      resetInstant();

      if (typeof ResizeObserver !== 'undefined' && dom.treeCanvasWrap) {
        resizeObserver = new ResizeObserver(() => {
          if (active || (dom.sceneThree && dom.sceneThree.classList.contains('is-active'))) {
            resizeTreeCanvas();
          }
        });
        resizeObserver.observe(dom.treeCanvasWrap);
      }

      window.addEventListener('resize', () => {
        if (active || (dom.sceneThree && dom.sceneThree.classList.contains('is-active'))) {
          resizeTreeCanvas();
        }
      });
    }

    return { init, enter, resetInstant };
  })();

  function createSimpleSceneController(scene) {
    function enter() {
      setSceneActive(scene, true);
    }

    function resetInstant() {
      if (!scene) return;
      scene.style.transition = 'none';
      setSceneActive(scene, false);
      void scene.offsetWidth;
      scene.style.transition = '';
    }

    return { enter, resetInstant };
  }

  const Scene4Controller = createSimpleSceneController(dom.sceneFour);
  const Scene5Controller = (() => {
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');

    if (dom.keepsakeVideo && dom.sceneFive) {
      dom.keepsakeVideo.addEventListener('playing', () => {
        dom.sceneFive.classList.add('has-playing-video');
      });
      ['pause', 'waiting', 'error'].forEach((eventName) => {
        dom.keepsakeVideo.addEventListener(eventName, () => {
          dom.sceneFive.classList.remove('has-playing-video');
        });
      });
    }

    function playVideo() {
      if (!dom.keepsakeVideo || motionPreference.matches) return;
      const playback = dom.keepsakeVideo.play();
      if (playback && typeof playback.catch === 'function') {
        playback.catch((error) => {
          if (error.name !== 'AbortError') {
            console.error('Unable to play the Scene 5 video.', error);
          }
        });
      }
    }

    function enter() {
      setSceneActive(dom.sceneFive, true);
      playVideo();
    }

    function resetInstant() {
      if (dom.sceneFive) dom.sceneFive.classList.remove('has-playing-video');
      if (dom.keepsakeVideo) {
        dom.keepsakeVideo.pause();
        dom.keepsakeVideo.currentTime = 0;
      }
      if (!dom.sceneFive) return;
      dom.sceneFive.style.transition = 'none';
      setSceneActive(dom.sceneFive, false);
      void dom.sceneFive.offsetWidth;
      dom.sceneFive.style.transition = '';
    }

    function preload() {
      if (!dom.keepsakeVideo || motionPreference.matches) return;
      dom.keepsakeVideo.preload = 'auto';
      dom.keepsakeVideo.load();
    }

    motionPreference.addEventListener('change', () => {
      if (motionPreference.matches) {
        if (dom.keepsakeVideo) dom.keepsakeVideo.pause();
      } else if (dom.sceneFive && dom.sceneFive.classList.contains('is-active')) {
        playVideo();
      }
    });

    return { enter, resetInstant, preload };
  })();

  /* ========================================================================
   * 8. SceneController — Pointer Pull, Launch, Impact & Replay
   * ======================================================================== */
  const SceneController = (() => {
    let state = 'idle'; // 'idle' | 'dragging' | 'tapDraw' | 'flying' | 'impact'
    let pointerId = null;
    let startY = 0;
    let startX = 0;
    let currentPullNorm = 0;
    let releasePullNorm = 0;

    let rafId = null;
    let lastTime = 0;
    let phaseTime = 0;
    let impactElapsed = 0;
    let particlesAlive = false;

    function clientToSvgScale() {
      const rect = dom.svg.getBoundingClientRect();
      if (!rect.height) return 1;
      return CONFIG.viewBoxH / rect.height;
    }

    function ensureLoop() {
      if (rafId !== null) return;
      lastTime = performance.now();
      rafId = window.requestAnimationFrame(tick);
    }

    function stopLoop() {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    function fireArrow(fromPullNorm) {
      AudioController.unlockAndPlay();
      state = 'flying';
      releasePullNorm = Math.max(0.32, fromPullNorm);
      phaseTime = 0;
      dom.bowStage.classList.remove('is-dragging');
      dom.bowStage.classList.add('is-launched');
      dom.heart.classList.remove('is-idle');
      dom.pullPrompt.classList.add('is-hidden');
      ensureLoop();
    }

    function triggerImpact() {
      state = 'impact';
      impactElapsed = 0;
      particlesAlive = true;
      ParticleSystem.spawnBurst();

      // Transition into Scene 2 after heart pulse + burst settle (~650ms)
      schedule(() => {
        if (state === 'impact') {
          Scene2Controller.enter(() => {
            Scene3Controller.enter();
          });
        }
      }, CONFIG.transitions.toScene2DelayMs);
    }

    function tick(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      phaseTime += dt;

      if (state === 'tapDraw') {
        const dur = 0.14;
        const p = Math.min(1, phaseTime / dur);
        const eased = 1 - Math.pow(1 - p, 2);
        currentPullNorm = eased * CONFIG.bow.tapPullRatio;
        BowRig.renderBow(currentPullNorm);
        BowRig.setArrow(currentPullNorm * CONFIG.bow.maxPullSvg);

        if (p >= 1) {
          fireArrow(currentPullNorm);
        }
      } else if (state === 'flying') {
        const flightDur = CONFIG.arrow.flightDurationMs / 1000;
        const t = Math.min(1, phaseTime / flightDur);

        // Bowstring snaps forward with damped harmonic oscillation
        const decay = Math.exp(-phaseTime * 11.5);
        const wobble = Math.cos(phaseTime * 42) * decay;
        BowRig.renderBow(releasePullNorm * wobble * 0.34, releasePullNorm * wobble * 36);

        // Arrow launches swiftly from drawn position into center of the heart
        const startOffsetY = releasePullNorm * CONFIG.bow.maxPullSvg;
        const targetOffsetY = CONFIG.arrow.targetTipY - CONFIG.arrow.restTipY; // Negative (upward)
        const easedArrow = 1 - Math.pow(1 - t, 3);
        const offsetY = startOffsetY + (targetOffsetY - startOffsetY) * easedArrow;
        BowRig.setArrow(offsetY);

        if (t >= 1) {
          triggerImpact();
        }
      } else if (state === 'impact') {
        impactElapsed += dt;

        // Continue settling the bowstring vibration smoothly
        const totalSnapTime = (CONFIG.arrow.flightDurationMs / 1000) + impactElapsed;
        const decay = Math.exp(-totalSnapTime * 11.5);
        if (decay > 0.01) {
          const wobble = Math.cos(totalSnapTime * 42) * decay;
          BowRig.renderBow(releasePullNorm * wobble * 0.3, releasePullNorm * wobble * 30);
        } else {
          BowRig.renderBow(0, 0);
        }

        // Subtle arrow thud recoil wobble embedded in heart center
        const targetOffsetY = CONFIG.arrow.targetTipY - CONFIG.arrow.restTipY;
        const arrowWobble = Math.exp(-impactElapsed * 8) * Math.sin(impactElapsed * 38) * 2.2;
        BowRig.setArrow(targetOffsetY, arrowWobble);

        // Heart scale-pulse on impact (1 -> 1.15 -> 0.97 -> 1.03 -> 1)
        const pulse =
          1 + Math.exp(-impactElapsed * 6.5) * Math.sin(impactElapsed * 20) * 0.16;
        BowRig.setHeartScale(impactElapsed < 0.95 ? pulse : 1);

        // Expanding shockwave rings
        const ringT = Math.min(1, impactElapsed / 0.62);
        const ringEase = 1 - Math.pow(1 - ringT, 3);
        dom.ringOuter.setAttribute('r', (44 + ringEase * 68).toFixed(1));
        dom.ringOuter.setAttribute('opacity', ((1 - ringT) * 0.72).toFixed(3));
        dom.ringInner.setAttribute('r', (34 + ringEase * 52).toFixed(1));
        dom.ringInner.setAttribute('opacity', ((1 - ringT) * 0.58).toFixed(3));

        // Brief white entry glint at impact center
        const glintT = Math.min(1, impactElapsed / 0.28);
        dom.entryGlint.setAttribute('r', (14 * Math.sin(glintT * Math.PI)).toFixed(1));
        dom.entryGlint.setAttribute('opacity', ((1 - glintT) * 0.85).toFixed(3));

        // Update rose/gold burst particles
        particlesAlive = ParticleSystem.update(dt);

        if (!particlesAlive && impactElapsed > 1.15) {
          BowRig.renderBow(0, 0);
          BowRig.setArrow(targetOffsetY, 0);
          BowRig.setHeartScale(1);
          stopLoop();
          return;
        }
      }

      rafId = window.requestAnimationFrame(tick);
    }

    function onPointerDown(event) {
      if (state !== 'idle') return;
      if (event.button !== undefined && event.button !== 0) return;

      pointerId = event.pointerId;
      startX = event.clientX;
      startY = event.clientY;
      currentPullNorm = 0;
      state = 'dragging';

      dom.bowStage.classList.add('is-dragging');
      dom.heart.classList.remove('is-idle');

      try {
        dom.bowStage.setPointerCapture(pointerId);
      } catch (_err) {
        // Safe ignore
      }
    }

    function onPointerMove(event) {
      if (state !== 'dragging' || event.pointerId !== pointerId) return;

      const dyClient = Math.max(0, event.clientY - startY);
      const dySvg = dyClient * clientToSvgScale();
      // Slightly cushioned resistance & safe viewport clamp (0..1)
      currentPullNorm = Math.min(1, (dySvg * 0.92) / CONFIG.bow.maxPullSvg);

      BowRig.renderBow(currentPullNorm);
      BowRig.setArrow(currentPullNorm * CONFIG.bow.maxPullSvg);
    }

    function releasePointer() {
      if (pointerId === null) return;
      try {
        if (dom.bowStage.hasPointerCapture(pointerId)) {
          dom.bowStage.releasePointerCapture(pointerId);
        }
      } catch (_err) {
        // Safe ignore
      }
      pointerId = null;
    }

    function onPointerUp(event) {
      if (state !== 'dragging' || event.pointerId !== pointerId) return;

      const movedDist = Math.hypot(event.clientX - startX, event.clientY - startY);
      releasePointer();

      if (movedDist < CONFIG.bow.tapThresholdPx || currentPullNorm < 0.14) {
        // Simple tap: crisp quick auto draw-back then fire
        state = 'tapDraw';
        phaseTime = 0;
        dom.bowStage.classList.remove('is-dragging');
        dom.bowStage.classList.add('is-launched');
        dom.pullPrompt.classList.add('is-hidden');
        ensureLoop();
      } else {
        fireArrow(currentPullNorm);
      }
    }

    function onPointerCancel(event) {
      if (state !== 'dragging' || event.pointerId !== pointerId) return;
      releasePointer();
      reset();
    }

    function onKeyDown(event) {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      if (state !== 'idle') return;
      event.preventDefault();

      state = 'tapDraw';
      phaseTime = 0;
      dom.bowStage.classList.add('is-launched');
      dom.heart.classList.remove('is-idle');
      dom.pullPrompt.classList.add('is-hidden');
      ensureLoop();
    }

    function reset() {
      clearAllTimers();
      stopLoop();
      releasePointer();
      Scene5Controller.resetInstant();
      Scene4Controller.resetInstant();
      Scene3Controller.resetInstant();
      Scene2Controller.resetInstant();
      AudioController.resetForReplay();

      state = 'idle';
      currentPullNorm = 0;
      releasePullNorm = 0;
      phaseTime = 0;
      impactElapsed = 0;
      particlesAlive = false;

      BowRig.renderBow(0, 0);
      BowRig.resetArrow();
      BowRig.setHeartScale(1);
      ParticleSystem.clear();

      dom.bowStage.classList.remove('is-dragging', 'is-launched');
      dom.heart.classList.add('is-idle');
      dom.pullPrompt.classList.remove('is-hidden');
    }

    function advanceToSceneFour() {
      clearAllTimers();
      stopLoop();
      Scene3Controller.resetInstant();
      Scene2Controller.resetInstant();
      Scene4Controller.enter();
      Scene5Controller.preload();
    }

    function advanceToSceneFive() {
      clearAllTimers();
      stopLoop();
      Scene4Controller.resetInstant();
      Scene5Controller.enter();
    }

    function init() {
      reset();
      dom.bowStage.addEventListener('pointerdown', onPointerDown);
      dom.bowStage.addEventListener('pointermove', onPointerMove);
      dom.bowStage.addEventListener('pointerup', onPointerUp);
      dom.bowStage.addEventListener('pointercancel', onPointerCancel);
      dom.bowStage.addEventListener('keydown', onKeyDown);
      dom.replayBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        reset();
      });
      dom.openCardBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        advanceToSceneFour();
      });
      dom.continueBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        advanceToSceneFive();
      });
    }

    return { init, reset };
  })();

  /* ========================================================================
   * 9. Boot
   * ======================================================================== */
  function init() {
    AudioController.init();
    Scene2Controller.init();
    Scene3Controller.init();
    SceneController.init();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
