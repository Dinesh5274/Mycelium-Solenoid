/* G1516: Mycelium Solenoid
 * Single-screen 2D HTML5 Canvas/JS Pulse-Driven Arcade Game
 * Two playable levels, custom state variables, sprite collisions, HUD feedback,
 * keyboard & mouse input, clear win/lose states, and instant restart.
 */
(function () {
  'use strict';

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const sound = new window.SoundEngine();

  // Logical coordinate system (16:9)
  const W = 1280;
  const H = 720;

  // Layout geometry constants (single source of truth for draw + collisions)
  const LANE_COUNT = 4;
  const LANE_X = [340, 540, 740, 940];
  const LANE_WIDTH = 104;
  const RAIL_Y = 136;
  const COIL_TOP = 160;
  const COIL_BOTTOM = 256;
  const SHAFT_TOP = 256;
  const SHAFT_BOTTOM = 502;
  const LOCK_Y = 382;
  const SPORE_STATIC_Y = 314;
  const PLUNGER_REST_Y = 246;
  const PLUNGER_STRIKE_Y = 424;

  const CHUTE_A = { id: 'A', label: 'CHUTE A', sub: 'SPORE CAP', x: 38, y: 120, w: 98, h: 468, intakeX: 136, intakeY: 544, color: '#f5b041', glow: 'rgba(245, 176, 65, 0.55)' };
  const CHUTE_B = { id: 'B', label: 'CHUTE B', sub: 'ROOT SAP', x: 1144, y: 120, w: 98, h: 468, intakeX: 1144, intakeY: 544, color: '#2dd4bf', glow: 'rgba(45, 212, 191, 0.55)' };
  const VALVE = { x: 640, y: 558, r: 40 };

  const HUD_MUTE_BTN = { x: 1168, y: 31, w: 38, h: 36 };
  const HUD_RESTART_BTN = { x: 1214, y: 31, w: 38, h: 36 };

  // Level definitions
  const LEVELS = {
    1: {
      id: 1,
      code: 'LVL 1',
      name: 'TUTORIAL GROVE',
      targetPins: 14,
      phase2StartPin: 6, // Dormant spores begin cycling after first 6 pin-locks
      maxIntegrity: 5,
      baseBpm: 92,
      endBpm: 100,
      leadBeats: 2.8,
      goodWindow: 0.54,
      perfectWindow: 0.25,
      chuteStart: 58,
      drainPhase1: 0.65,
      drainPhase2: 2.65,
      orbFillPerfect: 17,
      orbFillGood: 14,
      otherTrickle: 2.2,
      seqLengths: [2, 2, 3, 3],
      movingSpores: 0,
      overpressureDamage: false
    },
    2: {
      id: 2,
      code: 'LVL 2',
      name: 'HIGH-PRESSURE FINALE',
      targetPins: 20,
      phase2StartPin: 0, // Active from the start
      maxIntegrity: 4,
      baseBpm: 114,
      endBpm: 128,
      leadBeats: 2.45,
      goodWindow: 0.45,
      perfectWindow: 0.21,
      chuteStart: 64,
      drainPhase1: 4.35,
      drainPhase2: 5.25,
      orbFillPerfect: 20,
      orbFillGood: 16,
      otherTrickle: 0,
      seqLengths: [3, 3, 4, 3],
      movingSpores: 2,
      overpressureDamage: true
    }
  };

  // Expose persistent best scores safely via localStorage
  const STORAGE_KEY = 'g1516_mycelium_solenoid_best_v1';
  function loadBestScores() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          level1: Number(parsed.level1) || 0,
          level2: Number(parsed.level2) || 0,
          total: Number(parsed.total) || 0
        };
      }
    } catch (_) {
      // Ignore storage errors in private/restricted browsers
    }
    return { level1: 0, level2: 0, total: 0 };
  }

  function saveBestScores(best) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(best));
    } catch (_) {
      // Ignore storage errors in private/restricted browsers
    }
  }

  // Custom game state variables (centralized for clarity and instant restart)
  const state = {
    bestScores: loadBestScores(),
    screen: 'title', // 'title' | 'playing' | 'paused' | 'levelClear' | 'victory' | 'gameOver'
    levelId: 1,
    phase: 1, // Level 1: 1 = controlled tutorial, 2 = spores cycling; Level 2: always 2
    elapsed: 0,
    levelTime: 0,
    beatPhase: 0,
    beatIndex: 0,
    lastBeatCount: -1,
    bpm: 92,
    hitstopTimer: 0,
    shakeMag: 0,
    shakeX: 0,
    shakeY: 0,
    endLockTimer: 0, // Brief guard against accidental key repeat skipping end screen

    // Player controls & solenoid alignment
    selectedLane: 1,
    carriageX: LANE_X[1],
    carriageVelX: 0,
    valveDir: 'A', // 'A' or 'B'
    valveAngle: -0.58,
    valvePulse: 0,
    inputMode: 'keyboard',
    hoveredLane: -1,
    pointerX: -1,
    pointerY: -1,

    // Progression & stats
    score: 0,
    totalScore: 0,
    pinsCleared: 0,
    pinsTarget: 14,
    integrity: 5,
    maxIntegrity: 5,
    combo: 0,
    maxCombo: 0,
    perfectCount: 0,
    goodCount: 0,
    missCount: 0,
    sporeHits: 0,
    sequencesCleared: 0,
    flowActive: false,

    // Level 1 + Level 2 cumulative summary
    cumulative: {
      score: 0,
      perfects: 0,
      goods: 0,
      misses: 0,
      sporeHits: 0,
      maxCombo: 0
    },

    // Competing Output Chutes (0..100)
    chuteA: 58,
    chuteB: 58,
    chuteAFlash: 0,
    chuteBFlash: 0,
    chuteAPressureTime: 0,
    chuteBPressureTime: 0,
    lossReason: '',
    lossSubtext: '',

    // Banner / tutorial feedback
    calloutText: '',
    calloutColor: '#6ee7b7',
    calloutTimer: 0,
    bannerFlash: 0,
    phaseWarningShown: false,

    // Entities
    lanes: [],
    pinLocks: [],
    movingSpores: [],
    supplyOrbs: [],
    particles: [],
    floatingTexts: [],
    fluxRings: [],
    ambientMotes: [],

    // Active sequence generator state
    sequenceId: 0,
    seqRemaining: 0,
    nextSpawnBeat: 1.5,
    lastSpawnLane: -1,

    // Cached clickable UI buttons for current overlay screen
    overlayButtons: []
  };

  // Offscreen static cavern background cache for crisp 60fps rendering
  let bgCanvas = null;

  function makeAmbientMotes() {
    const motes = [];
    for (let i = 0; i < 42; i++) {
      motes.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 1.2 + Math.random() * 2.4,
        vy: -8 - Math.random() * 14,
        vx: (Math.random() - 0.5) * 10,
        alpha: 0.14 + Math.random() * 0.35,
        hue: Math.random() < 0.65 ? 'teal' : 'amber',
        phase: Math.random() * Math.PI * 2
      });
    }
    return motes;
  }

  function buildBackgroundCache() {
    bgCanvas = document.createElement('canvas');
    bgCanvas.width = W;
    bgCanvas.height = H;
    const b = bgCanvas.getContext('2d');

    // Deep subterranean radial backdrop
    const baseGrad = b.createRadialGradient(W * 0.5, H * 0.44, 60, W * 0.5, H * 0.48, 760);
    baseGrad.addColorStop(0, '#162b28');
    baseGrad.addColorStop(0.45, '#0f1c1b');
    baseGrad.addColorStop(1, '#070b0b');
    b.fillStyle = baseGrad;
    b.fillRect(0, 0, W, H);

    // Subtle warm amber & cool teal cave glow behind competing chutes
    const glowA = b.createRadialGradient(110, 420, 20, 110, 420, 320);
    glowA.addColorStop(0, 'rgba(245, 176, 65, 0.16)');
    glowA.addColorStop(1, 'rgba(245, 176, 65, 0)');
    b.fillStyle = glowA;
    b.fillRect(0, 0, W * 0.5, H);

    const glowB = b.createRadialGradient(W - 110, 420, 20, W - 110, 420, 320);
    glowB.addColorStop(0, 'rgba(45, 212, 191, 0.16)');
    glowB.addColorStop(1, 'rgba(45, 212, 191, 0)');
    b.fillStyle = glowB;
    b.fillRect(W * 0.5, 0, W * 0.5, H);

    // Background organic hyphae filaments (layered depth)
    b.save();
    b.lineCap = 'round';
    const rootSeeds = [
      [180, 0, 290, 220, 190, 420, 240, 720],
      [1100, 0, 990, 210, 1080, 430, 1030, 720],
      [440, 0, 410, 180, 480, 390, 420, 720],
      [840, 0, 870, 190, 790, 410, 860, 720],
      [0, 220, 220, 170, 460, 290, 640, 230],
      [W, 240, 1060, 180, 820, 300, 640, 230],
      [0, 560, 240, 630, 500, 580, 640, 650],
      [W, 560, 1040, 630, 780, 580, 640, 650]
    ];
    rootSeeds.forEach((p, idx) => {
      b.beginPath();
      b.moveTo(p[0], p[1]);
      b.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7]);
      b.strokeStyle = idx % 2 === 0 ? 'rgba(45, 212, 191, 0.055)' : 'rgba(180, 146, 86, 0.05)';
      b.lineWidth = 4 + (idx % 3) * 3;
      b.stroke();
    });
    b.restore();

    // Distant subterranean mushroom silhouettes
    const caps = [
      { x: 218, y: 635, r: 68, h: 90, tint: '#122220' },
      { x: 1066, y: 638, r: 62, h: 86, tint: '#132022' },
      { x: 262, y: 642, r: 34, h: 52, tint: '#182b27' },
      { x: 1018, y: 642, r: 38, h: 56, tint: '#182829' },
      { x: 205, y: 120, r: 44, h: 0, tint: '#101d1c', upside: true },
      { x: 1075, y: 120, r: 46, h: 0, tint: '#101d1c', upside: true }
    ];
    caps.forEach((c) => {
      b.save();
      b.fillStyle = c.tint;
      if (c.upside) {
        b.beginPath();
        b.arc(c.x, c.y - 16, c.r, 0, Math.PI, false);
        b.fill();
      } else {
        b.beginPath();
        b.rect(c.x - c.r * 0.14, c.y - c.h, c.r * 0.28, c.h);
        b.fill();
        b.beginPath();
        b.ellipse(c.x, c.y - c.h, c.r, c.r * 0.48, 0, Math.PI, 0, false);
        b.fill();
        // Faint bioluminescent rim beneath cap
        b.strokeStyle = 'rgba(72, 214, 186, 0.18)';
        b.lineWidth = 2;
        b.beginPath();
        b.ellipse(c.x, c.y - c.h + 1, c.r * 0.92, c.r * 0.16, 0, 0, Math.PI, false);
        b.stroke();
      }
      b.restore();
    });

    // Subtle cavern ceiling & floor rocky framing
    b.fillStyle = '#090e0e';
    b.beginPath();
    b.moveTo(0, 0);
    b.lineTo(W, 0);
    b.lineTo(W, 96);
    for (let x = W; x >= 0; x -= 80) {
      const y = 84 + Math.sin(x * 0.017) * 9 + Math.cos(x * 0.043) * 5;
      b.lineTo(x, y);
    }
    b.closePath();
    b.fill();

    b.beginPath();
    b.moveTo(0, H);
    b.lineTo(W, H);
    b.lineTo(W, 636);
    for (let x = W; x >= 0; x -= 80) {
      const y = 640 + Math.cos(x * 0.019) * 7 + Math.sin(x * 0.037) * 4;
      b.lineTo(x, y);
    }
    b.closePath();
    b.fill();

    // Central brass-bordered manifold chamber plate
    b.save();
    roundRect(b, 178, 108, 924, 514, 22);
    const panelGrad = b.createLinearGradient(178, 108, 178, 622);
    panelGrad.addColorStop(0, 'rgba(13, 24, 23, 0.88)');
    panelGrad.addColorStop(0.5, 'rgba(9, 17, 17, 0.84)');
    panelGrad.addColorStop(1, 'rgba(11, 20, 19, 0.92)');
    b.fillStyle = panelGrad;
    b.fill();
    b.lineWidth = 2;
    b.strokeStyle = 'rgba(181, 142, 82, 0.34)';
    b.stroke();

    // Subtle brass grid lines inside chamber
    b.strokeStyle = 'rgba(85, 138, 128, 0.09)';
    b.lineWidth = 1;
    for (let y = 160; y < 600; y += 44) {
      b.beginPath();
      b.moveTo(196, y);
      b.lineTo(1084, y);
      b.stroke();
    }
    // Corner rivets
    const rivets = [
      [198, 126], [1082, 126], [198, 604], [1082, 604]
    ];
    rivets.forEach(([rx, ry]) => {
      b.fillStyle = '#8b6a3b';
      b.beginPath();
      b.arc(rx, ry, 5, 0, Math.PI * 2);
      b.fill();
      b.fillStyle = '#d7b06b';
      b.beginPath();
      b.arc(rx - 1.5, ry - 1.5, 1.8, 0, Math.PI * 2);
      b.fill();
    });
    b.restore();

    // Outer vignette
    const vig = b.createRadialGradient(W / 2, H / 2, 340, W / 2, H / 2, 810);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.46)');
    b.fillStyle = vig;
    b.fillRect(0, 0, W, H);
  }

  function createLanes(levelId) {
    const lanes = [];
    for (let i = 0; i < LANE_COUNT; i++) {
      lanes.push({
        index: i,
        x: LANE_X[i],
        plungerY: PLUNGER_REST_Y,
        plungerVel: 0,
        firing: false,
        fireTimer: 0,
        hasHitThisPulse: false,
        coilGlow: 0,
        flashColor: null,
        flashTimer: 0,
        lockRecoil: 0,
        // Dormant spore dead-end state for each lane
        sporeState: 'dormant', // 'dormant' | 'warning' | 'active'
        sporeTimer: 0,
        sporeExtend: 0, // 0 = tucked in alcove, 1 = fully blocking shaft
        sporeCooldown: levelId === 1 ? 1.8 + i * 0.9 : 1.0 + i * 0.7,
        sporeSeed: Math.random() * 100
      });
    }
    return lanes;
  }

  function createMovingSpores(levelId) {
    if (levelId !== 2) return [];
    return [
      {
        id: 'patrol-upper',
        y: 294,
        centerX: 640,
        ampX: 332,
        speed: 0.72,
        phase: 0.2,
        x: 640,
        r: 21,
        active: true,
        hitCooldown: 0,
        wobbleSeed: 1.7
      },
      {
        id: 'patrol-lower',
        y: 422,
        centerX: 640,
        ampX: 332,
        speed: 0.96,
        phase: Math.PI * 0.95,
        x: 640,
        r: 21,
        active: true,
        hitCooldown: 0,
        wobbleSeed: 5.3
      },
      {
        id: 'patrol-surge',
        y: 342,
        centerX: 640,
        ampX: 340,
        speed: 1.28,
        phase: Math.PI * 0.5,
        x: 640,
        r: 18,
        active: false, // Activates in the final 8 pin-locks of Level 2!
        hitCooldown: 0,
        wobbleSeed: 9.1
      }
    ];
  }

  function resetLevel(levelId, preserveCumulative) {
    const cfg = LEVELS[levelId] || LEVELS[1];
    state.levelId = cfg.id;
    state.phase = cfg.id === 1 ? 1 : 2;
    state.levelTime = 0;
    state.beatPhase = 0;
    state.beatIndex = 0;
    state.lastBeatCount = -1;
    state.bpm = cfg.baseBpm;
    state.hitstopTimer = 0;
    state.shakeMag = 0;
    state.endLockTimer = 0;

    state.selectedLane = 1;
    state.carriageX = LANE_X[1];
    state.carriageVelX = 0;
    state.valveDir = 'A';
    state.valveAngle = -0.58;
    state.valvePulse = 0;

    state.score = 0;
    state.pinsCleared = 0;
    state.pinsTarget = cfg.targetPins;
    state.integrity = cfg.maxIntegrity;
    state.maxIntegrity = cfg.maxIntegrity;
    state.combo = 0;
    state.maxCombo = 0;
    state.perfectCount = 0;
    state.goodCount = 0;
    state.missCount = 0;
    state.sporeHits = 0;
    state.sequencesCleared = 0;
    state.flowActive = false;

    if (!preserveCumulative) {
      state.cumulative = {
        score: 0,
        perfects: 0,
        goods: 0,
        misses: 0,
        sporeHits: 0,
        maxCombo: 0
      };
    }

    state.chuteA = cfg.chuteStart;
    state.chuteB = cfg.chuteStart;
    state.chuteAFlash = 0;
    state.chuteBFlash = 0;
    state.chuteAPressureTime = 0;
    state.chuteBPressureTime = 0;
    state.lossReason = '';
    state.lossSubtext = '';
    state.bannerFlash = 0;
    state.phaseWarningShown = false;

    state.lanes = createLanes(cfg.id);
    state.pinLocks = [];
    state.movingSpores = createMovingSpores(cfg.id);
    state.supplyOrbs = [];
    state.particles = [];
    state.floatingTexts = [];
    state.fluxRings = [];

    state.sequenceId = 0;
    state.seqRemaining = 0;
    state.nextSpawnBeat = 1.2;
    state.lastSpawnLane = -1;

    if (cfg.id === 1) {
      setCallout('MASTER ALIGNMENT & RHYTHM — SPORES DORMANT', '#6ee7b7', 3.4);
    } else {
      setCallout('HIGH PRESSURE! DODGE PATROLS & BALANCE CHUTES', '#fbbf24', 3.4);
    }
  }

  function startGame(levelId) {
    sound.unlock();
    const keepCum = levelId === 2 && state.screen === 'levelClear';
    resetLevel(levelId, keepCum);
    state.screen = 'playing';
  }

  function restartCurrentLevel() {
    sound.unlock();
    const keepCum = state.levelId === 2;
    resetLevel(state.levelId, keepCum);
    state.screen = 'playing';
  }

  function setCallout(text, color, duration) {
    state.calloutText = text;
    state.calloutColor = color || '#6ee7b7';
    state.calloutTimer = duration || 2.2;
  }

  // Geometric helpers
  function roundRect(c, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rad, y);
    c.arcTo(x + w, y, x + w, y + h, rad);
    c.arcTo(x + w, y + h, x, y + h, rad);
    c.arcTo(x, y + h, x, y, rad);
    c.arcTo(x, y, x + w, y, rad);
    c.closePath();
  }

  function pointInRect(px, py, r) {
    return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
  }

  function circleIntersectsRect(cx, cy, cr, rx, ry, rw, rh) {
    const closestX = Math.max(rx, Math.min(cx, rx + rw));
    const closestY = Math.max(ry, Math.min(cy, ry + rh));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy <= cr * cr;
  }

  function cubicBezier(p0, p1, p2, p3, t) {
    const u = 1 - t;
    const tt = t * t;
    const uu = u * u;
    return {
      x: uu * u * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + tt * t * p3.x,
      y: uu * u * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + tt * t * p3.y
    };
  }

  // Particles & Juice
  function spawnParticles(x, y, color, count, speedMin, speedMax, sizeMin, sizeMax, lifeMin, lifeMax) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      const life = lifeMin + Math.random() * (lifeMax - lifeMin);
      state.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        color,
        r: sizeMin + Math.random() * (sizeMax - sizeMin),
        life,
        maxLife: life,
        drag: 0.92 + Math.random() * 0.05
      });
    }
  }

  function addFloatingText(x, y, text, color, scale) {
    state.floatingTexts.push({
      x,
      y,
      vy: -56,
      text,
      color,
      scale: scale || 1,
      life: 0.95,
      maxLife: 0.95
    });
  }

  function addFluxRing(x, y, color, maxR) {
    state.fluxRings.push({
      x,
      y,
      r: 14,
      maxR: maxR || 76,
      color,
      life: 0.34,
      maxLife: 0.34
    });
  }

  function addShake(amount) {
    state.shakeMag = Math.min(18, Math.max(state.shakeMag, amount));
  }

  // Player actions
  function moveLane(dir) {
    if (state.screen !== 'playing') return;
    const next = Math.max(0, Math.min(LANE_COUNT - 1, state.selectedLane + dir));
    if (next !== state.selectedLane) {
      state.selectedLane = next;
      state.inputMode = 'keyboard';
      sound.playMove();
    }
  }

  function setLane(idx) {
    if (state.screen !== 'playing') return;
    const clamped = Math.max(0, Math.min(LANE_COUNT - 1, idx));
    if (clamped !== state.selectedLane) {
      state.selectedLane = clamped;
      sound.playMove();
    }
  }

  function setValve(dir) {
    if (state.screen !== 'playing') return;
    if (dir !== state.valveDir) {
      state.valveDir = dir;
      state.valvePulse = 1;
      sound.playValveFlip(dir);
      addFluxRing(VALVE.x, VALVE.y, dir === 'A' ? CHUTE_A.color : CHUTE_B.color, 64);
    }
  }

  function toggleValve() {
    setValve(state.valveDir === 'A' ? 'B' : 'A');
  }

  function fireSolenoid(laneIdx) {
    if (state.screen !== 'playing') return;
    sound.unlock();
    const idx = laneIdx !== undefined ? laneIdx : state.selectedLane;
    if (idx < 0 || idx >= LANE_COUNT) return;

    state.selectedLane = idx;
    const lane = state.lanes[idx];
    if (lane.fireTimer > 0.08) return; // Brief mechanical reset guard

    lane.firing = true;
    lane.fireTimer = 0.22;
    lane.hasHitThisPulse = false;
    lane.coilGlow = 1.0;
    lane.plungerY = PLUNGER_REST_Y;
    sound.playPulse();
    addFluxRing(lane.x, COIL_BOTTOM + 6, state.valveDir === 'A' ? CHUTE_A.color : CHUTE_B.color, 58);
    spawnParticles(lane.x, COIL_BOTTOM + 4, '#f8d288', 6, 40, 110, 2, 3.6, 0.14, 0.28);
  }

  // Schedule next rhythmic pin-lock
  function pickSafeLaneForPin(targetTime) {
    const candidates = [];
    for (let i = 0; i < LANE_COUNT; i++) {
      const lane = state.lanes[i];
      // Prefer lanes whose static spore won't be stuck solid
      let penalty = 0;
      if (i === state.lastSpawnLane) penalty += 3;
      if (lane.sporeState === 'active') penalty += 5;
      if (lane.sporeState === 'warning') penalty += 2;
      // Avoid duplicating an already-pending lock on the same lane too close in time
      const dup = state.pinLocks.some((p) => !p.resolved && p.lane === i && Math.abs(p.hitBeat - state.nextSpawnBeat) < 1.8);
      if (dup) penalty += 10;

      // In Level 2, slightly prefer lanes that aren't center-pinned by both moving spores at exact targetTime
      if (state.levelId === 2) {
        for (const sp of state.movingSpores) {
          if (!sp.active) continue;
          const futureX = sp.centerX + Math.sin(targetTime * sp.speed + sp.phase) * sp.ampX;
          if (Math.abs(futureX - LANE_X[i]) < sp.r + 36) penalty += 1.6;
        }
      }
      candidates.push({ i, score: penalty + Math.random() * 1.4 });
    }
    candidates.sort((a, b) => a.score - b.score);
    return candidates[0].i;
  }

  function spawnPinLocks() {
    const cfg = LEVELS[state.levelId];
    const remainingToSpawn = state.pinsTarget - state.pinsCleared - state.pinLocks.filter((p) => !p.resolved).length;
    if (remainingToSpawn <= 0) return;

    while (state.beatIndex + cfg.leadBeats >= state.nextSpawnBeat) {
      const stillLeft = state.pinsTarget - state.pinsCleared - state.pinLocks.filter((p) => !p.resolved).length;
      if (stillLeft <= 0) break;

      let seqStart = false;
      if (state.seqRemaining <= 0) {
        state.sequenceId++;
        const lenPick = cfg.seqLengths[Math.floor(Math.random() * cfg.seqLengths.length)];
        state.seqRemaining = Math.min(lenPick, stillLeft);
        seqStart = true;
      }

      const beatsPerSec = state.bpm / 60;
      const eta = Math.max(0.25, (state.nextSpawnBeat - state.beatIndex) / beatsPerSec);
      const targetTime = state.levelTime + eta;
      const laneIdx = pickSafeLaneForPin(targetTime);
      state.lastSpawnLane = laneIdx;

      const seqPos = state.seqRemaining; // Counts down
      state.pinLocks.push({
        id: Math.random(),
        lane: laneIdx,
        x: LANE_X[laneIdx],
        y: LOCK_Y,
        w: 78,
        h: 34,
        sequenceId: state.sequenceId,
        isSeqStart: seqStart,
        isSeqEnd: seqPos === 1,
        spawnBeat: state.beatIndex,
        hitBeat: state.nextSpawnBeat,
        eta,
        maxEta: eta,
        resolved: false,
        result: null, // 'perfect' | 'good' | 'miss'
        resolveTimer: 0
      });

      state.seqRemaining--;
      if (state.seqRemaining <= 0) {
        // Brief breathing gap between rhythmic sequences
        state.nextSpawnBeat += state.levelId === 1 ? 2.6 : 2.1;
      } else {
        // Rapid rhythmic beat step inside sequence
        state.nextSpawnBeat += state.levelId === 1 ? 1.5 : 1.0;
      }
    }
  }

  // Trigger supply orb traveling down hyphae conduit into selected chute
  function launchSupplyOrb(laneIdx, quality, side) {
    const cfg = LEVELS[state.levelId];
    const fillAmount = quality === 'perfect' ? cfg.orbFillPerfect : cfg.orbFillGood;
    state.supplyOrbs.push({
      laneIdx,
      side,
      stage: 0, // 0 = vertical shaft down to valve, 1 = bezier curve to chute intake
      t: 0,
      startX: LANE_X[laneIdx],
      startY: LOCK_Y + 12,
      x: LANE_X[laneIdx],
      y: LOCK_Y + 12,
      r: quality === 'perfect' ? 11 : 9,
      fillAmount,
      color: side === 'A' ? CHUTE_A.color : CHUTE_B.color
    });
  }

  function applySporeHit(lane, impactX, impactY, label) {
    sound.playSporeHit();
    state.hitstopTimer = 0.085;
    addShake(15);
    state.sporeHits++;
    state.combo = 0;
    state.flowActive = false;
    state.integrity = Math.max(0, state.integrity - 1);
    lane.flashColor = '#c084fc';
    lane.flashTimer = 0.45;
    spawnParticles(impactX, impactY, '#c084fc', 22, 90, 260, 3, 7, 0.25, 0.58);
    spawnParticles(impactX, impactY, '#fb7185', 10, 60, 180, 2, 5, 0.2, 0.45);
    addFluxRing(impactX, impactY, '#c084fc', 88);
    addFloatingText(impactX, impactY - 26, label || 'SPORE DEAD-END!', '#e879f9', 1.15);

    if (state.integrity <= 0) {
      triggerGameOver('SPORE DEAD-END OVERLOAD', 'Too many magnetic pulses struck dormant spore dead-ends.');
    }
  }

  function triggerGameOver(reason, subtext) {
    if (state.screen === 'gameOver') return;
    sound.playGameOver();
    state.lossReason = reason;
    state.lossSubtext = subtext;
    state.endLockTimer = 0.45;
    state.screen = 'gameOver';
  }

  function triggerLevelWin() {
    sound.playLevelClear();
    state.endLockTimer = 0.45;
    // Commit stats to cumulative summary
    state.cumulative.score += state.score;
    state.cumulative.perfects += state.perfectCount;
    state.cumulative.goods += state.goodCount;
    state.cumulative.misses += state.missCount;
    state.cumulative.sporeHits += state.sporeHits;
    state.cumulative.maxCombo = Math.max(state.cumulative.maxCombo, state.maxCombo);

    // Update persistent best scores
    let bestChanged = false;
    if (state.levelId === 1 && state.score > state.bestScores.level1) {
      state.bestScores.level1 = state.score;
      bestChanged = true;
    } else if (state.levelId === 2 && state.score > state.bestScores.level2) {
      state.bestScores.level2 = state.score;
      bestChanged = true;
    }
    if (state.cumulative.score > state.bestScores.total) {
      state.bestScores.total = state.cumulative.score;
      bestChanged = true;
    }
    if (bestChanged) saveBestScores(state.bestScores);

    spawnParticles(W * 0.5, H * 0.42, '#2dd4bf', 38, 120, 340, 3, 7, 0.5, 1.1);
    spawnParticles(W * 0.5, H * 0.42, '#f5b041', 34, 100, 320, 3, 6.5, 0.5, 1.0);

    if (state.levelId === 1) {
      state.screen = 'levelClear';
    } else {
      state.screen = 'victory';
    }
  }

  // Main Simulation Step
  function update(dt) {
    state.elapsed += dt;

    // Ambient floating bioluminescent dust motes
    for (const m of state.ambientMotes) {
      m.x += m.vx * dt + Math.sin(state.elapsed * 0.7 + m.phase) * 6 * dt;
      m.y += m.vy * dt;
      if (m.y < -10) {
        m.y = H + 10;
        m.x = Math.random() * W;
      }
      if (m.x < -10) m.x = W + 10;
      if (m.x > W + 10) m.x = -10;
    }

    // Decay screen shake
    if (state.shakeMag > 0.1) {
      state.shakeX = (Math.random() * 2 - 1) * state.shakeMag;
      state.shakeY = (Math.random() * 2 - 1) * state.shakeMag;
      state.shakeMag *= Math.pow(0.001, dt);
    } else {
      state.shakeMag = 0;
      state.shakeX = 0;
      state.shakeY = 0;
    }

    if (state.endLockTimer > 0) state.endLockTimer = Math.max(0, state.endLockTimer - dt);

    // Always animate particles, rings, and floating texts cleanly
    updateVisualEffects(dt);

    if (state.screen === 'title') {
      // Gentle living animation on title screen
      state.beatPhase = (state.elapsed * 1.35) % 1;
      state.carriageX = 640 + Math.sin(state.elapsed * 0.9) * 300;
      state.valveAngle = Math.sin(state.elapsed * 1.1) * 0.58;
      return;
    }

    if (state.screen !== 'playing') {
      return;
    }

    if (state.hitstopTimer > 0) {
      state.hitstopTimer = Math.max(0, state.hitstopTimer - dt);
      return;
    }

    const cfg = LEVELS[state.levelId];
    state.levelTime += dt;

    // Smooth BPM ramp across level progress
    const progress = Math.min(1, state.pinsCleared / Math.max(1, state.pinsTarget));
    state.bpm = cfg.baseBpm + (cfg.endBpm - cfg.baseBpm) * progress;

    // Activate 3rd fast spore patrol in final 8 pin-locks of Level 2
    if (state.levelId === 2 && state.movingSpores[2] && !state.movingSpores[2].active) {
      if (state.pinsCleared >= state.pinsTarget - 8) {
        state.movingSpores[2].active = true;
        sound.playPhaseWarning();
        state.bannerFlash = 0.85;
        setCallout('SURGE SPORE DETECTED — 3 PATROLS ACTIVE!', '#e879f9', 2.8);
      }
    }

    // Level 1 Phase 2 trigger (dormant spore dead-ends start cycling!)
    if (state.levelId === 1 && state.phase === 1 && state.pinsCleared >= cfg.phase2StartPin) {
      state.phase = 2;
      if (!state.phaseWarningShown) {
        state.phaseWarningShown = true;
        state.bannerFlash = 1.0;
        sound.playPhaseWarning();
        setCallout('SPORE DEAD-ENDS CYCLING! AVOID PURPLE PODS', '#e879f9', 3.6);
        // Kick off first spore telegraph cleanly
        state.lanes[0].sporeCooldown = 0.8;
        state.lanes[2].sporeCooldown = 2.6;
        state.lanes[1].sporeCooldown = 4.2;
        state.lanes[3].sporeCooldown = 5.5;
      }
    }

    // Beat clock
    const beatsPerSec = state.bpm / 60;
    state.beatIndex += dt * beatsPerSec;
    state.beatPhase = state.beatIndex % 1;
    const wholeBeat = Math.floor(state.beatIndex);
    if (wholeBeat > state.lastBeatCount) {
      state.lastBeatCount = wholeBeat;
      sound.playBeat(wholeBeat % 4 === 0, state.levelId === 2);
    }

    // Callout & flashes decay
    if (state.calloutTimer > 0) state.calloutTimer = Math.max(0, state.calloutTimer - dt);
    if (state.bannerFlash > 0) state.bannerFlash = Math.max(0, state.bannerFlash - dt * 1.4);
    if (state.chuteAFlash > 0) state.chuteAFlash = Math.max(0, state.chuteAFlash - dt * 2.2);
    if (state.chuteBFlash > 0) state.chuteBFlash = Math.max(0, state.chuteBFlash - dt * 2.2);
    if (state.valvePulse > 0) state.valvePulse = Math.max(0, state.valvePulse - dt * 3.5);

    // Smooth spring alignment carriage
    const targetCarriageX = LANE_X[state.selectedLane];
    const diffX = targetCarriageX - state.carriageX;
    state.carriageX += diffX * Math.min(1, dt * 22);

    // Smooth diverter valve rotation
    const targetAngle = state.valveDir === 'A' ? -0.58 : 0.58;
    state.valveAngle += (targetAngle - state.valveAngle) * Math.min(1, dt * 18);

    // Spawn upcoming rhythmic pin-locks
    spawnPinLocks();

    // Update moving dormant spore patrols (Level 2)
    for (const sp of state.movingSpores) {
      if (!sp.active) continue;
      sp.x = sp.centerX + Math.sin(state.levelTime * sp.speed + sp.phase) * sp.ampX;
      if (sp.hitCooldown > 0) sp.hitCooldown = Math.max(0, sp.hitCooldown - dt);
    }

    // Update lanes (plungers + cycling dormant spore dead-ends)
    const maxSimultaneousSpores = state.levelId === 1 ? 1 : 1;
    for (const lane of state.lanes) {
      if (lane.coilGlow > 0) lane.coilGlow = Math.max(0, lane.coilGlow - dt * 3.5);
      if (lane.flashTimer > 0) lane.flashTimer = Math.max(0, lane.flashTimer - dt);
      if (lane.lockRecoil > 0) lane.lockRecoil = Math.max(0, lane.lockRecoil - dt * 4.5);

      // Cycling dormant spore dead-end logic (active only in Phase 2)
      if (state.phase === 2) {
        if (lane.sporeState === 'dormant') {
          lane.sporeExtend = Math.max(0, lane.sporeExtend - dt * 4.2);
          lane.sporeCooldown -= dt;
          if (lane.sporeCooldown <= 0) {
            const busyCount = state.lanes.filter((l) => l.sporeState !== 'dormant').length;
            // Do not seal a lane that currently has an imminent pin-lock within 0.9s
            const hasSoonPin = state.pinLocks.some(
              (p) => !p.resolved && p.lane === lane.index && p.eta < 1.05
            );
            if (busyCount < maxSimultaneousSpores && !hasSoonPin) {
              lane.sporeState = 'warning';
              lane.sporeTimer = state.levelId === 1 ? 1.05 : 0.85;
            } else {
              lane.sporeCooldown = 0.85;
            }
          }
        } else if (lane.sporeState === 'warning') {
          lane.sporeExtend = Math.min(0.42, lane.sporeExtend + dt * 2.2);
          lane.sporeTimer -= dt;
          if (lane.sporeTimer <= 0) {
            lane.sporeState = 'active';
            lane.sporeTimer = state.levelId === 1 ? 2.1 : 1.75;
          }
        } else if (lane.sporeState === 'active') {
          lane.sporeExtend = Math.min(1, lane.sporeExtend + dt * 7.5);
          lane.sporeTimer -= dt;
          if (lane.sporeTimer <= 0) {
            lane.sporeState = 'dormant';
            lane.sporeCooldown = (state.levelId === 1 ? 3.2 : 2.3) + Math.random() * 1.4;
          }
        }
      } else {
        lane.sporeState = 'dormant';
        lane.sporeExtend = Math.max(0, lane.sporeExtend - dt * 4);
      }

      // Plunger firing animation + sprite collision checks
      if (lane.firing) {
        lane.fireTimer -= dt;
        const t = 1 - Math.max(0, lane.fireTimer / 0.22);
        // Fast punch down, smooth magnetic spring retract
        if (t < 0.34) {
          lane.plungerY = PLUNGER_REST_Y + (PLUNGER_STRIKE_Y - PLUNGER_REST_Y) * (t / 0.34);
        } else {
          const rT = (t - 0.34) / 0.66;
          lane.plungerY = PLUNGER_STRIKE_Y - (PLUNGER_STRIKE_Y - PLUNGER_REST_Y) * (1 - Math.pow(1 - rT, 2));
        }

        // Perform exact sprite collision check once near the downward thrust
        if (!lane.hasHitThisPulse && lane.plungerY >= SPORE_STATIC_Y - 10) {
          resolvePlungerCollisions(lane);
        }

        if (lane.fireTimer <= 0) {
          lane.firing = false;
          lane.plungerY = PLUNGER_REST_Y;
        }
      }
    }

    // Update pin-locks ETA & check timeouts (misses)
    for (let i = state.pinLocks.length - 1; i >= 0; i--) {
      const p = state.pinLocks[i];
      if (p.resolved) {
        p.resolveTimer -= dt;
        if (p.resolveTimer <= 0) state.pinLocks.splice(i, 1);
        continue;
      }

      p.eta = (p.hitBeat - state.beatIndex) / beatsPerSec;
      if (p.eta < -cfg.goodWindow * 0.65) {
        // Missed pin-lock!
        p.resolved = true;
        p.result = 'miss';
        p.resolveTimer = 0.38;
        state.missCount++;
        state.combo = 0;
        state.flowActive = false;
        sound.playMiss();
        addShake(5);
        addFloatingText(p.x, p.y - 24, 'MISSED!', '#fb7185', 1.0);
        // Pressure leak penalty across both chutes
        state.chuteA = Math.max(0, state.chuteA - 5.5);
        state.chuteB = Math.max(0, state.chuteB - 5.5);
        state.chuteAFlash = 0.55;
        state.chuteBFlash = 0.55;
        // Advance sequence tracking cleanly if this was the final pin in the sequence
        if (p.isSeqEnd) {
          state.seqRemaining = Math.max(0, state.seqRemaining);
        }
      }
    }

    // Update traveling supply orbs + chute intake mouth collision
    const pA0 = { x: VALVE.x, y: VALVE.y };
    const pA1 = { x: 420, y: VALVE.y + 42 };
    const pA2 = { x: 250, y: CHUTE_A.intakeY + 18 };
    const pA3 = { x: CHUTE_A.intakeX, y: CHUTE_A.intakeY };

    const pB0 = { x: VALVE.x, y: VALVE.y };
    const pB1 = { x: 860, y: VALVE.y + 42 };
    const pB2 = { x: 1030, y: CHUTE_B.intakeY + 18 };
    const pB3 = { x: CHUTE_B.intakeX, y: CHUTE_B.intakeY };

    for (let i = state.supplyOrbs.length - 1; i >= 0; i--) {
      const orb = state.supplyOrbs[i];
      if (orb.stage === 0) {
        orb.t += dt * 4.8;
        const clampedT = Math.min(1, orb.t);
        orb.x = orb.startX + (VALVE.x - orb.startX) * Math.pow(clampedT, 1.8);
        orb.y = orb.startY + (VALVE.y - orb.startY) * clampedT;
        if (orb.t >= 1) {
          orb.stage = 1;
          orb.t = 0;
          addFluxRing(VALVE.x, VALVE.y, orb.color, 38);
        }
      } else {
        orb.t += dt * 2.9;
        const clampedT = Math.min(1, orb.t);
        const pos = orb.side === 'A'
          ? cubicBezier(pA0, pA1, pA2, pA3, clampedT)
          : cubicBezier(pB0, pB1, pB2, pB3, clampedT);
        orb.x = pos.x;
        orb.y = pos.y;

        // Check orb sprite collision with target chute intake mouth
        const target = orb.side === 'A' ? CHUTE_A : CHUTE_B;
        const hitMouth = Math.hypot(orb.x - target.intakeX, orb.y - target.intakeY) <= 18 || orb.t >= 1;
        if (hitMouth) {
          if (orb.side === 'A') {
            state.chuteA = Math.min(100, state.chuteA + orb.fillAmount);
            state.chuteB = Math.min(100, state.chuteB + cfg.otherTrickle);
            state.chuteAFlash = 0.85;
          } else {
            state.chuteB = Math.min(100, state.chuteB + orb.fillAmount);
            state.chuteA = Math.min(100, state.chuteA + cfg.otherTrickle);
            state.chuteBFlash = 0.85;
          }
          sound.playChuteFill(orb.side);
          spawnParticles(target.intakeX, target.intakeY, orb.color, 10, 45, 130, 2, 4.5, 0.18, 0.36);
          state.supplyOrbs.splice(i, 1);
        }
      }
    }

    // Drain competing output chutes
    const baseDrain = state.phase === 1 ? cfg.drainPhase1 : cfg.drainPhase2;
    const drainMult = state.flowActive ? 0.85 : 1.0;
    const drain = baseDrain * drainMult * dt;
    state.chuteA = Math.max(0, state.chuteA - drain);
    state.chuteB = Math.max(0, state.chuteB - drain);

    // Check starvation (Lose!)
    if (state.chuteA <= 0) {
      triggerGameOver('CHUTE A STARVED', 'Spore Cap throughput dropped to zero. Flip the diverter valve earlier!');
      return;
    }
    if (state.chuteB <= 0) {
      triggerGameOver('CHUTE B STARVED', 'Root Sap throughput dropped to zero. Balance both competing chutes!');
      return;
    }

    // Overpressure warning in Level 2 (fair sustained timer, never cheap instant loss)
    if (cfg.overpressureDamage) {
      if (state.chuteA >= 99.5) {
        state.chuteAPressureTime += dt;
        if (state.chuteAPressureTime > 1.85) {
          state.chuteAPressureTime = 0;
          state.chuteA = 82;
          state.integrity = Math.max(0, state.integrity - 1);
          sound.playSporeHit();
          addShake(11);
          addFloatingText(CHUTE_A.x + CHUTE_A.w / 2, CHUTE_A.y + 80, 'OVERPRESSURE!', '#fb7185', 1.0);
          if (state.integrity <= 0) {
            triggerGameOver('CHUTE A RUPTURED', 'Sustained overpressure blew out the Chute A seal.');
            return;
          }
        }
      } else {
        state.chuteAPressureTime = Math.max(0, state.chuteAPressureTime - dt * 1.5);
      }

      if (state.chuteB >= 99.5) {
        state.chuteBPressureTime += dt;
        if (state.chuteBPressureTime > 1.85) {
          state.chuteBPressureTime = 0;
          state.chuteB = 82;
          state.integrity = Math.max(0, state.integrity - 1);
          sound.playSporeHit();
          addShake(11);
          addFloatingText(CHUTE_B.x + CHUTE_B.w / 2, CHUTE_B.y + 80, 'OVERPRESSURE!', '#fb7185', 1.0);
          if (state.integrity <= 0) {
            triggerGameOver('CHUTE B RUPTURED', 'Sustained overpressure blew out the Chute B seal.');
            return;
          }
        }
      } else {
        state.chuteBPressureTime = Math.max(0, state.chuteBPressureTime - dt * 1.5);
      }
    }

    // Check low chute gentle nudge callout
    if (state.calloutTimer <= 0 && state.phase === 2) {
      if (state.chuteA < 26 && state.valveDir !== 'A') {
        setCallout('CHUTE A LOW! PRESS Q / ↓ TO ROUTE LEFT', CHUTE_A.color, 1.3);
      } else if (state.chuteB < 26 && state.valveDir !== 'B') {
        setCallout('CHUTE B LOW! PRESS E / ↓ TO ROUTE RIGHT', CHUTE_B.color, 1.3);
      }
    }

    // Level completion check (wait briefly until final particles/pins feel clean)
    if (state.pinsCleared >= state.pinsTarget) {
      triggerLevelWin();
    }
  }

  function resolvePlungerCollisions(lane) {
    lane.hasHitThisPulse = true;
    const plungerRect = {
      x: lane.x - 24,
      y: COIL_BOTTOM,
      w: 48,
      h: Math.max(40, lane.plungerY - COIL_BOTTOM + 24)
    };

    // 1. Sprite collision vs lane static Dormant Spore Dead-End (when active)
    if (lane.sporeState === 'active' && lane.sporeExtend > 0.65) {
      const sporeR = 26;
      if (circleIntersectsRect(lane.x, SPORE_STATIC_Y, sporeR, plungerRect.x, plungerRect.y, plungerRect.w, plungerRect.h)) {
        lane.sporeState = 'dormant';
        lane.sporeCooldown = 2.6;
        applySporeHit(lane, lane.x, SPORE_STATIC_Y, 'SPORE DEAD-END!');
        return;
      }
    }

    // 2. Sprite collision vs moving Dormant Spore patrols (Level 2)
    for (const sp of state.movingSpores) {
      if (!sp.active || sp.hitCooldown > 0) continue;
      if (circleIntersectsRect(sp.x, sp.y, sp.r, plungerRect.x, plungerRect.y, plungerRect.w, plungerRect.h)) {
        sp.hitCooldown = 0.65;
        applySporeHit(lane, sp.x, sp.y, 'PATROL SPORE HIT!');
        return;
      }
    }

    // 3. Sprite collision & rhythm check vs active Pin-Locks on this lane
    const cfg = LEVELS[state.levelId];
    let bestPin = null;
    let bestAbs = Infinity;
    for (const p of state.pinLocks) {
      if (p.resolved || p.lane !== lane.index) continue;
      const absErr = Math.abs(p.eta);
      if (absErr <= cfg.goodWindow && absErr < bestAbs) {
        bestAbs = absErr;
        bestPin = p;
      }
    }

    if (bestPin) {
      const isPerfect = bestAbs <= cfg.perfectWindow;
      const quality = isPerfect ? 'perfect' : 'good';
      bestPin.resolved = true;
      bestPin.result = quality;
      bestPin.resolveTimer = 0.34;
      lane.lockRecoil = 1.0;

      const wasFlow = state.flowActive;
      state.combo++;
      if (state.combo > state.maxCombo) state.maxCombo = state.combo;
      state.flowActive = state.combo >= 4;
      if (!wasFlow && state.flowActive) {
        sound.playFlowActivate();
        addFloatingText(bestPin.x, bestPin.y - 72, 'FLOW STATE!', '#5eead4', 1.08);
        setCallout('FLOW STATE ACTIVE — CHUTE DRAIN -15%', '#5eead4', 2.0);
      }
      if (isPerfect) state.perfectCount++;
      else state.goodCount++;

      const mult = Math.min(5, 1 + Math.floor(state.combo / 3));
      const basePts = isPerfect ? 200 : 120;
      const pts = basePts * mult;
      state.score += pts;
      state.pinsCleared++;

      lane.flashColor = isPerfect ? '#6ee7b7' : '#f5b041';
      lane.flashTimer = 0.32;
      sound.playPinHit(quality, state.combo);
      addShake(isPerfect ? 6.5 : 4.0);
      addFluxRing(bestPin.x, bestPin.y, isPerfect ? '#2dd4bf' : '#f5b041', isPerfect ? 82 : 64);
      spawnParticles(
        bestPin.x,
        bestPin.y,
        isPerfect ? '#5eead4' : '#fbbf24',
        isPerfect ? 18 : 11,
        70,
        220,
        2.2,
        5,
        0.2,
        0.48
      );
      const timingLabel = isPerfect
        ? `PERFECT +${pts}`
        : (bestPin.eta > 0 ? `EARLY +${pts}` : `LATE +${pts}`);
      addFloatingText(
        bestPin.x,
        bestPin.y - 26,
        timingLabel,
        isPerfect ? '#5eead4' : '#fbbf24',
        isPerfect ? 1.12 : 0.96
      );

      // Launch supply orb down the hyphae conduit to the currently selected competing chute!
      launchSupplyOrb(lane.index, quality, state.valveDir);

      // Sequence completion celebration
      if (bestPin.isSeqEnd) {
        state.sequencesCleared++;
        const bonus = 150 * mult;
        state.score += bonus;
        sound.playSequenceComplete();
        addFloatingText(bestPin.x, bestPin.y - 54, `SEQUENCE LOCK +${bonus}`, '#fde68a', 1.05);
      }
      return;
    }

    // 4. Dry strike on empty lane (no pin-lock, no spore)
    sound.playDryClank();
    lane.flashColor = '#94a3b8';
    lane.flashTimer = 0.16;
    spawnParticles(lane.x, LOCK_Y, '#94a3b8', 6, 40, 100, 1.5, 3, 0.12, 0.25);
  }

  function updateVisualEffects(dt) {
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        state.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vy *= Math.pow(p.drag, dt * 60);
    }

    for (let i = state.fluxRings.length - 1; i >= 0; i--) {
      const r = state.fluxRings[i];
      r.life -= dt;
      if (r.life <= 0) {
        state.fluxRings.splice(i, 1);
        continue;
      }
      const p = 1 - r.life / r.maxLife;
      r.r = 14 + (r.maxR - 14) * (1 - Math.pow(1 - p, 2));
    }

    for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
      const t = state.floatingTexts[i];
      t.life -= dt;
      if (t.life <= 0) {
        state.floatingTexts.splice(i, 1);
        continue;
      }
      t.y += t.vy * dt;
      t.vy *= Math.pow(0.25, dt);
    }
  }

  // Rendering
  function render() {
    ctx.save();
    ctx.translate(state.shakeX, state.shakeY);

    // 1. Cached subterranean fungal cavern background
    if (bgCanvas) ctx.drawImage(bgCanvas, 0, 0);

    // Subtle BPM-synced manifold border pulse (intensifies during Flow State)
    if (state.screen === 'playing') {
      const bPulse = Math.max(0, 1 - state.beatPhase * 2.4);
      ctx.save();
      roundRect(ctx, 178, 108, 924, 514, 22);
      ctx.lineWidth = state.flowActive ? 3.5 : 2;
      ctx.strokeStyle = state.flowActive
        ? `rgba(45, 212, 191, ${0.28 + bPulse * 0.45})`
        : `rgba(245, 176, 65, ${0.10 + bPulse * 0.22})`;
      ctx.stroke();
      ctx.restore();
    }

    // Ambient bioluminescent dust motes
    for (const m of state.ambientMotes) {
      ctx.fillStyle = m.hue === 'teal'
        ? `rgba(74, 222, 200, ${m.alpha})`
        : `rgba(245, 190, 90, ${m.alpha * 0.85})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Flow conduits (hyphae manifold connecting lanes → Diverter Valve → Chute A & B)
    drawHyphaeManifold();

    // 3. Competing Output Chutes (Left Amber, Right Teal)
    drawChute(CHUTE_A, state.chuteA, state.chuteAFlash, state.valveDir === 'A', state.chuteAPressureTime);
    drawChute(CHUTE_B, state.chuteB, state.chuteBFlash, state.valveDir === 'B', state.chuteBPressureTime);

    // 4. Solenoid shafts, pin-locks, plungers, coils
    drawAlignmentRail();
    for (let i = 0; i < LANE_COUNT; i++) {
      drawLaneShaftAndLock(state.lanes[i]);
    }
    // Tether between upcoming consecutive pin-locks inside the same sequence
    drawSequenceTethers();

    // 5. Pin-locks on top of shafts
    for (const p of state.pinLocks) {
      drawPinLock(p);
    }

    // 6. Dormant spore dead-ends (static lane pods + Level 2 moving patrols)
    for (const lane of state.lanes) {
      drawStaticSporePod(lane);
    }
    for (const sp of state.movingSpores) {
      if (sp.active) drawMovingSpore(sp);
    }

    // 7. Magnetic Plungers & Brass Solenoid Coils
    for (const lane of state.lanes) {
      drawPlungerAndCoil(lane);
    }

    // 8. Diverter Valve Core & Supply Orbs
    drawDiverterValve();
    for (const orb of state.supplyOrbs) {
      drawSupplyOrb(orb);
    }

    // 9. Flux rings, particles, floating feedback texts
    for (const r of state.fluxRings) {
      const a = Math.max(0, r.life / r.maxLife);
      ctx.save();
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = a * 0.85;
      ctx.lineWidth = 3 * a + 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const p of state.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (0.4 + 0.6 * a), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const t of state.floatingTexts) {
      const a = Math.min(1, (t.life / t.maxLife) * 1.6);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = `800 ${Math.round(18 * t.scale)}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(7, 12, 12, 0.85)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

    // 10. Top HUD & Bottom Controls Bar
    drawHUD();
    drawFooterBar();

    // 11. Screen Warning Flash (phase transition)
    if (state.bannerFlash > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(192, 132, 252, ${state.bannerFlash * 0.16})`;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // 12. Overlays (Title, Paused, Level Clear, Victory, Game Over)
    state.overlayButtons = [];
    if (state.screen === 'title') drawTitleOverlay();
    else if (state.screen === 'paused') drawPauseOverlay();
    else if (state.screen === 'levelClear') drawLevelClearOverlay();
    else if (state.screen === 'victory') drawVictoryOverlay();
    else if (state.screen === 'gameOver') drawGameOverOverlay();

    ctx.restore();
  }

  function drawHyphaeManifold() {
    ctx.save();
    // Moving spore horizontal guide rails in Level 2
    if (state.levelId === 2) {
      const rails = state.movingSpores.filter((s) => s.active).map((s) => s.y);
      rails.forEach((ry) => {
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.16)';
        ctx.lineWidth = 5;
        ctx.setLineDash([10, 10]);
        ctx.beginPath();
        ctx.moveTo(270, ry);
        ctx.lineTo(1010, ry);
        ctx.stroke();
      });
      ctx.setLineDash([]);
    }

    // Pipes from bottom of each lane down to central Diverter Valve
    const activeColor = state.valveDir === 'A' ? CHUTE_A.color : CHUTE_B.color;
    for (let i = 0; i < LANE_COUNT; i++) {
      const lx = LANE_X[i];
      ctx.beginPath();
      ctx.moveTo(lx, SHAFT_BOTTOM - 2);
      ctx.bezierCurveTo(lx, SHAFT_BOTTOM + 44, VALVE.x, VALVE.y - 36, VALVE.x, VALVE.y);
      ctx.strokeStyle = 'rgba(30, 50, 48, 0.9)';
      ctx.lineWidth = 18;
      ctx.stroke();

      ctx.strokeStyle = i === state.selectedLane ? activeColor : 'rgba(110, 155, 146, 0.25)';
      ctx.globalAlpha = i === state.selectedLane ? 0.45 : 1;
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Left conduit: Valve → Chute A
    drawConduitPath(VALVE.x, VALVE.y, 420, VALVE.y + 42, 250, CHUTE_A.intakeY + 18, CHUTE_A.intakeX, CHUTE_A.intakeY, CHUTE_A.color, state.valveDir === 'A');
    // Right conduit: Valve → Chute B
    drawConduitPath(VALVE.x, VALVE.y, 860, VALVE.y + 42, 1030, CHUTE_B.intakeY + 18, CHUTE_B.intakeX, CHUTE_B.intakeY, CHUTE_B.color, state.valveDir === 'B');
    ctx.restore();
  }

  function drawConduitPath(x0, y0, x1, y1, x2, y2, x3, y3, color, isActive) {
    ctx.save();
    ctx.lineCap = 'round';
    // Outer brass/glass pipe
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.bezierCurveTo(x1, y1, x2, y2, x3, y3);
    ctx.strokeStyle = '#182726';
    ctx.lineWidth = 26;
    ctx.stroke();
    ctx.strokeStyle = isActive ? 'rgba(255, 255, 255, 0.22)' : 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 28;
    ctx.globalCompositeOperation = 'source-over';
    ctx.stroke();
    ctx.strokeStyle = '#12201f';
    ctx.lineWidth = 22;
    ctx.stroke();

    // Inner glowing supply channel
    ctx.strokeStyle = color;
    ctx.globalAlpha = isActive ? 0.72 : 0.18;
    ctx.lineWidth = isActive ? 10 : 6;
    ctx.stroke();

    // Animated directional flow dashes along the active conduit
    if (isActive) {
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = '#fff9e6';
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 22]);
      ctx.lineDashOffset = -(state.elapsed * 95);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  function drawChute(chute, levelPct, flash, isTargeted, pressureTime) {
    const { x, y, w, h, color } = chute;
    const isLow = levelPct < 26;
    const isHigh = levelPct > 94;
    const pulse = 0.5 + 0.5 * Math.sin(state.elapsed * 8);

    ctx.save();
    // Outer active halo if diverter points here
    if (isTargeted) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 22;
    }

    // Brass frame capsule
    roundRect(ctx, x - 6, y - 8, w + 12, h + 16, 18);
    ctx.fillStyle = '#1c201e';
    ctx.fill();
    ctx.lineWidth = isTargeted ? 3 : 2;
    ctx.strokeStyle = isTargeted ? color : 'rgba(181, 142, 82, 0.45)';
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Glass inner reservoir
    roundRect(ctx, x + 6, y + 26, w - 12, h - 54, 12);
    ctx.save();
    ctx.clip();

    ctx.fillStyle = '#091111';
    ctx.fillRect(x, y, w, h);

    // Fill liquid height
    const innerTop = y + 26;
    const innerH = h - 54;
    const fillH = innerH * Math.max(0, Math.min(1, levelPct / 100));
    const fillY = innerTop + innerH - fillH;

    const liqGrad = ctx.createLinearGradient(x, fillY, x, innerTop + innerH);
    liqGrad.addColorStop(0, isLow ? '#fb7185' : color);
    liqGrad.addColorStop(1, isLow ? '#881337' : (chute.id === 'A' ? '#92400e' : '#0f766e'));
    ctx.fillStyle = liqGrad;
    ctx.fillRect(x + 6, fillY, w - 12, fillH);

    // Animated wavy surface sheen
    if (fillH > 4) {
      ctx.beginPath();
      ctx.moveTo(x + 6, fillY + 4);
      for (let wx = 0; wx <= w - 12; wx += 8) {
        ctx.lineTo(x + 6 + wx, fillY + Math.sin(state.elapsed * 4.5 + wx * 0.14) * 3);
      }
      ctx.lineTo(x + w - 6, fillY + 12);
      ctx.lineTo(x + 6, fillY + 12);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fill();
    }

    // Measurement ticks
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.5;
    for (let t = 25; t <= 75; t += 25) {
      const ty = innerTop + innerH * (1 - t / 100);
      ctx.beginPath();
      ctx.moveTo(x + 12, ty);
      ctx.lineTo(x + 30, ty);
      ctx.stroke();
    }

    // Flash overlay on orb impact or miss leak
    if (flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${flash * 0.25})`;
      ctx.fillRect(x, y, w, h);
    }

    // Glass specular strip
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.fillRect(x + 14, innerTop, 10, innerH);
    ctx.restore();

    // Header label
    ctx.fillStyle = isTargeted ? color : '#d5dfd8';
    ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(chute.label, x + w / 2, y + 16);

    // Big percentage readout
    ctx.font = '800 22px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = isLow ? '#fda4af' : '#f8fafc';
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.lineWidth = 4;
    const pctText = `${Math.round(levelPct)}%`;
    ctx.strokeText(pctText, x + w / 2, y + h / 2 + 8);
    ctx.fillText(pctText, x + w / 2, y + h / 2 + 8);

    // Sub-label & active click prompt
    ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = isTargeted ? color : '#94a3b8';
    ctx.fillText(isTargeted ? '● RECEIVING' : `[${chute.id === 'A' ? 'Q' : 'E'}] CLICK`, x + w / 2, y + h - 10);

    // Low / Overpressure alert pill
    if (isLow) {
      roundRect(ctx, x - 2, y + h + 12, w + 4, 22, 8);
      ctx.fillStyle = `rgba(225, 29, 72, ${0.55 + pulse * 0.4})`;
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('LOW! ROUTE', x + w / 2, y + h + 27);
    } else if (isHigh && LEVELS[state.levelId].overpressureDamage) {
      roundRect(ctx, x - 2, y + h + 12, w + 4, 22, 8);
      ctx.fillStyle = `rgba(245, 158, 11, ${0.55 + pulse * 0.4})`;
      ctx.fill();
      ctx.fillStyle = '#111827';
      ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(pressureTime > 0.2 ? 'VENT! FLIP!' : 'FULL! FLIP', x + w / 2, y + h + 27);
    } else {
      ctx.fillStyle = 'rgba(203, 213, 225, 0.55)';
      ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(chute.sub, x + w / 2, y + h + 26);
    }

    // Intake nozzle collar
    ctx.fillStyle = isTargeted ? color : '#7b633c';
    ctx.beginPath();
    ctx.arc(chute.intakeX, chute.intakeY, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f1716';
    ctx.beginPath();
    ctx.arc(chute.intakeX, chute.intakeY, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawAlignmentRail() {
    ctx.save();
    // Copper magnetic rail bar
    const railGrad = ctx.createLinearGradient(250, RAIL_Y - 7, 250, RAIL_Y + 7);
    railGrad.addColorStop(0, '#c89e5c');
    railGrad.addColorStop(0.5, '#f2d393');
    railGrad.addColorStop(1, '#7c5a2c');
    roundRect(ctx, 252, RAIL_Y - 6, 776, 12, 6);
    ctx.fillStyle = railGrad;
    ctx.fill();

    // Sliding Magnetic Carriage centered at state.carriageX
    const cx = state.carriageX;
    const accent = state.valveDir === 'A' ? CHUTE_A.color : CHUTE_B.color;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 18;
    roundRect(ctx, cx - 54, RAIL_Y - 14, 108, 28, 10);
    ctx.fillStyle = '#1f2d2b';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = accent;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Indicator chevron pointing down to aligned coil
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(cx - 10, RAIL_Y + 14);
    ctx.lineTo(cx + 10, RAIL_Y + 14);
    ctx.lineTo(cx, RAIL_Y + 25);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawLaneShaftAndLock(lane) {
    const isSel = lane.index === state.selectedLane;
    const sx = lane.x - LANE_WIDTH / 2;

    ctx.save();
    // Vertical translucent hyphae shaft backdrop
    roundRect(ctx, sx + 14, SHAFT_TOP, LANE_WIDTH - 28, SHAFT_BOTTOM - SHAFT_TOP, 14);
    const shaftGrad = ctx.createLinearGradient(sx, SHAFT_TOP, sx + LANE_WIDTH, SHAFT_TOP);
    shaftGrad.addColorStop(0, 'rgba(13, 28, 27, 0.92)');
    shaftGrad.addColorStop(0.5, isSel ? 'rgba(34, 72, 68, 0.72)' : 'rgba(20, 42, 40, 0.6)');
    shaftGrad.addColorStop(1, 'rgba(13, 28, 27, 0.92)');
    ctx.fillStyle = shaftGrad;
    ctx.fill();
    ctx.lineWidth = isSel ? 2.4 : 1.4;
    ctx.strokeStyle = isSel
      ? (state.valveDir === 'A' ? 'rgba(245, 176, 65, 0.65)' : 'rgba(45, 212, 191, 0.65)')
      : 'rgba(116, 165, 154, 0.25)';
    ctx.stroke();

    // Flash glow when struck
    if (lane.flashTimer > 0 && lane.flashColor) {
      roundRect(ctx, sx + 16, SHAFT_TOP + 2, LANE_WIDTH - 32, SHAFT_BOTTOM - SHAFT_TOP - 4, 12);
      ctx.fillStyle = lane.flashColor;
      ctx.globalAlpha = lane.flashTimer * 0.45;
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Center rhythmic guide line inside shaft
    ctx.strokeStyle = 'rgba(148, 210, 196, 0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(lane.x, SHAFT_TOP + 8);
    ctx.lineTo(lane.x, SHAFT_BOTTOM - 8);
    ctx.stroke();

    // Recessed mechanical pin-lock collar frame at LOCK_Y
    const recoil = lane.lockRecoil * 5;
    ctx.fillStyle = '#252927';
    ctx.strokeStyle = 'rgba(191, 153, 94, 0.4)';
    ctx.lineWidth = 1.6;
    roundRect(ctx, lane.x - 49 - recoil, LOCK_Y - 19, 14, 38, 4);
    ctx.fill();
    ctx.stroke();
    roundRect(ctx, lane.x + 35 + recoil, LOCK_Y - 19, 14, 38, 4);
    ctx.fill();
    ctx.stroke();

    // Faint recessed lock socket circle
    ctx.strokeStyle = isSel ? 'rgba(245, 215, 145, 0.36)' : 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(lane.x, LOCK_Y, 20, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle warning strip if static spore is telegraphing
    if (lane.sporeState === 'warning') {
      const blink = 0.5 + 0.5 * Math.sin(state.elapsed * 22);
      ctx.fillStyle = `rgba(217, 70, 239, ${0.14 + blink * 0.22})`;
      roundRect(ctx, sx + 18, SHAFT_TOP + 10, LANE_WIDTH - 36, 98, 10);
      ctx.fill();
      ctx.font = '800 10px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f0abfc';
      ctx.fillText('SPORE!', lane.x, SPORE_STATIC_Y + 42);
    }

    ctx.restore();
  }

  function drawSequenceTethers() {
    const active = state.pinLocks
      .filter((p) => !p.resolved)
      .sort((a, b) => a.hitBeat - b.hitBeat);
    if (active.length < 2) return;

    ctx.save();
    for (let i = 0; i < active.length - 1; i++) {
      const a = active[i];
      const b = active[i + 1];
      if (a.sequenceId !== b.sequenceId) continue;
      ctx.strokeStyle = 'rgba(253, 230, 138, 0.42)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 7]);
      ctx.lineDashOffset = -(state.elapsed * 38);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  function drawPinLock(p) {
    const cfg = LEVELS[state.levelId];
    ctx.save();

    if (p.resolved) {
      const a = Math.max(0, p.resolveTimer / 0.34);
      ctx.globalAlpha = a;
      const col = p.result === 'perfect' ? '#2dd4bf' : (p.result === 'good' ? '#fbbf24' : '#fb7185');
      ctx.fillStyle = col;
      roundRect(ctx, p.x - 32, p.y - 12, 64, 24, 8);
      ctx.fill();
      ctx.restore();
      return;
    }

    const absEta = Math.abs(p.eta);
    const inPerfect = absEta <= cfg.perfectWindow;
    const inGood = absEta <= cfg.goodWindow;
    const progress = 1 - Math.max(0, Math.min(1, p.eta / p.maxEta));

    // Outer shrinking timing ring (crystal clear rhythm readability!)
    const ringR = 24 + Math.max(0, (1 - progress) * 44);
    ctx.strokeStyle = inPerfect
      ? '#5eead4'
      : (inGood ? '#fbbf24' : 'rgba(251, 191, 36, 0.62)');
    ctx.lineWidth = inPerfect ? 4.5 : (inGood ? 3.5 : 2.5);
    ctx.beginPath();
    ctx.arc(p.x, p.y, ringR, 0, Math.PI * 2);
    ctx.stroke();

    // Target brass pin-lock body
    const bodyCol = inPerfect ? '#14b8a6' : (inGood ? '#d97706' : '#8d6e3f');
    const rimCol = inPerfect ? '#ccfbf1' : (inGood ? '#fef3c7' : '#e2c184');
    if (inPerfect || inGood) {
      ctx.shadowColor = inPerfect ? '#2dd4bf' : '#f59e0b';
      ctx.shadowBlur = inPerfect ? 22 : 14;
    }

    // Horizontal brass tumbler pins locking inward
    const inset = inPerfect ? 2 : (inGood ? 6 : 12);
    roundRect(ctx, p.x - 36 + inset * 0.5, p.y - 14, 72 - inset, 28, 9);
    ctx.fillStyle = bodyCol;
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = rimCol;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Inner glowing core diamond
    ctx.fillStyle = inPerfect ? '#ecfeff' : (inGood ? '#fef3c7' : '#1b2625');
    ctx.beginPath();
    ctx.arc(p.x, p.y, 9.5, 0, Math.PI * 2);
    ctx.fill();

    // Crisp action badge when inside strike window
    if (inGood) {
      ctx.font = '800 10px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = inPerfect ? '#5eead4' : '#fde68a';
      ctx.fillText(inPerfect ? 'PULSE!' : 'HIT', p.x, p.y - 26);
    } else if (state.levelId === 1 && state.pinsCleared < 2) {
      ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(110, 231, 183, 0.85)';
      ctx.fillText(`LANE ${p.lane + 1}`, p.x, p.y - 26);
    }

    ctx.restore();
  }

  function drawSporeSprite(cx, cy, r, mode, seed) {
    // mode: 'dormant' | 'warning' | 'active'
    ctx.save();
    const pulse = 0.5 + 0.5 * Math.sin(state.elapsed * (mode === 'active' ? 7 : (mode === 'warning' ? 16 : 2.5)) + seed);
    const scale = mode === 'active' ? 1 + pulse * 0.08 : (mode === 'warning' ? 0.92 + pulse * 0.08 : 0.78);
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    if (mode === 'active') {
      ctx.shadowColor = '#c084fc';
      ctx.shadowBlur = 18;
    }

    // Thorny spore cilia spikes
    const spikes = 8;
    ctx.strokeStyle = mode === 'dormant' ? '#4c325e' : '#e879f9';
    ctx.lineWidth = mode === 'dormant' ? 2 : 3;
    for (let i = 0; i < spikes; i++) {
      const ang = (i / spikes) * Math.PI * 2 + state.elapsed * (mode === 'active' ? 1.1 : 0.15);
      const len = r + (mode === 'active' ? 8 + pulse * 3 : 5);
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * (r * 0.6), Math.sin(ang) * (r * 0.6));
      ctx.lineTo(Math.cos(ang) * len, Math.sin(ang) * len);
      ctx.stroke();
    }

    // Bulbous organic spore pod
    const g = ctx.createRadialGradient(-r * 0.25, -r * 0.25, 2, 0, 0, r);
    if (mode === 'dormant') {
      g.addColorStop(0, '#4b375c');
      g.addColorStop(1, '#201628');
    } else if (mode === 'warning') {
      g.addColorStop(0, '#f0abfc');
      g.addColorStop(0.55, '#9333ea');
      g.addColorStop(1, '#3b0764');
    } else {
      g.addColorStop(0, '#fbcfe8');
      g.addColorStop(0.4, '#c026d3');
      g.addColorStop(1, '#3b0764');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = mode === 'dormant' ? 'rgba(192,132,252,0.35)' : '#f5d0fe';
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Inner toxic core dots
    ctx.fillStyle = mode === 'dormant' ? 'rgba(216,180,254,0.28)' : '#fef08a';
    ctx.beginPath();
    ctx.arc(-6, -4, r * 0.16, 0, Math.PI * 2);
    ctx.arc(7, 3, r * 0.13, 0, Math.PI * 2);
    ctx.arc(-1, 8, r * 0.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawStaticSporePod(lane) {
    // Tucked inside side alcove when dormant, slides into lane center when active!
    const sideDir = lane.index % 2 === 0 ? -1 : 1;
    const alcoveX = lane.x + sideDir * 56;
    const podX = alcoveX + (lane.x - alcoveX) * lane.sporeExtend;

    ctx.save();
    // Alcove ring pocket
    ctx.fillStyle = 'rgba(28, 17, 36, 0.8)';
    ctx.strokeStyle = lane.sporeState === 'dormant' ? 'rgba(168, 85, 247, 0.25)' : 'rgba(232, 121, 249, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(alcoveX, SPORE_STATIC_Y, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Draw actual spore sprite (size scales slightly when active)
    const rad = lane.sporeState === 'active' ? 24 : 18;
    drawSporeSprite(podX, SPORE_STATIC_Y, rad, lane.sporeState, lane.sporeSeed);

    // Subtle "Zzz" / dormant tag in Level 1 Phase 1 tutorial
    if (state.levelId === 1 && state.phase === 1 && lane.sporeState === 'dormant') {
      ctx.font = '700 9px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(216, 180, 254, 0.55)';
      ctx.fillText('Zz', alcoveX, SPORE_STATIC_Y - 20);
    }
    ctx.restore();
  }

  function drawMovingSpore(sp) {
    drawSporeSprite(sp.x, sp.y, sp.r, 'active', sp.wobbleSeed);
  }

  function drawPlungerAndCoil(lane) {
    const isSel = lane.index === state.selectedLane;
    const accent = state.valveDir === 'A' ? CHUTE_A.color : CHUTE_B.color;

    ctx.save();
    // 1. Plunger steel piston shaft & glowing magnetic head
    const headY = lane.plungerY;
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(lane.x - 8, COIL_BOTTOM - 16, 16, Math.max(0, headY - (COIL_BOTTOM - 16)));
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(lane.x - 4, COIL_BOTTOM - 16, 4, Math.max(0, headY - (COIL_BOTTOM - 16)));

    // Magnetic plunger head
    if (lane.coilGlow > 0.1 || isSel) {
      ctx.shadowColor = isSel ? accent : '#f5d08a';
      ctx.shadowBlur = 10 + lane.coilGlow * 14;
    }
    roundRect(ctx, lane.x - 24, headY - 8, 48, 22, 6);
    const headGrad = ctx.createLinearGradient(lane.x - 24, headY, lane.x + 24, headY);
    headGrad.addColorStop(0, '#64748b');
    headGrad.addColorStop(0.5, '#f8fafc');
    headGrad.addColorStop(1, '#475569');
    ctx.fillStyle = headGrad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = lane.coilGlow > 0.2 ? '#fef08a' : (isSel ? accent : '#94a3b8');
    ctx.stroke();
    ctx.shadowBlur = 0;

    // glowing tip strip on plunger face
    ctx.fillStyle = lane.coilGlow > 0.2 ? '#fef08a' : (isSel ? accent : '#64748b');
    ctx.fillRect(lane.x - 16, headY + 8, 32, 4);

    // 2. Stationary Brass Solenoid Coil Housing above shaft
    const cw = 84;
    const ch = COIL_BOTTOM - COIL_TOP;
    roundRect(ctx, lane.x - cw / 2, COIL_TOP, cw, ch, 12);
    const housingGrad = ctx.createLinearGradient(lane.x - cw / 2, COIL_TOP, lane.x + cw / 2, COIL_TOP);
    housingGrad.addColorStop(0, '#2a2216');
    housingGrad.addColorStop(0.5, '#4c3b22');
    housingGrad.addColorStop(1, '#231c12');
    ctx.fillStyle = housingGrad;
    ctx.fill();
    ctx.lineWidth = isSel ? 2.6 : 1.8;
    ctx.strokeStyle = isSel ? accent : 'rgba(198, 159, 98, 0.52)';
    ctx.stroke();

    // Copper coil windings
    for (let i = 0; i < 6; i++) {
      const wy = COIL_TOP + 22 + i * 11;
      const windGrad = ctx.createLinearGradient(lane.x - 32, wy, lane.x + 32, wy);
      windGrad.addColorStop(0, '#7c431f');
      windGrad.addColorStop(0.42, lane.coilGlow > 0.25 ? '#fde68a' : '#e08e45');
      windGrad.addColorStop(1, '#6a3517');
      roundRect(ctx, lane.x - 33, wy, 66, 7.5, 4);
      ctx.fillStyle = windGrad;
      ctx.fill();
    }

    // Keycap hotkey badge (`1` `2` `3` `4`)
    roundRect(ctx, lane.x - 14, COIL_TOP + 2, 28, 17, 5);
    ctx.fillStyle = isSel ? accent : '#121918';
    ctx.fill();
    ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = isSel ? '#0f172a' : '#cbd5e1';
    ctx.fillText(String(lane.index + 1), lane.x, COIL_TOP + 14.5);

    ctx.restore();
  }

  function drawDiverterValve() {
    const color = state.valveDir === 'A' ? CHUTE_A.color : CHUTE_B.color;
    ctx.save();
    ctx.translate(VALVE.x, VALVE.y);

    // Outer pulsing ring
    ctx.shadowColor = color;
    ctx.shadowBlur = 16 + state.valvePulse * 14;
    ctx.fillStyle = '#18211f';
    ctx.strokeStyle = color;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, VALVE.r + state.valvePulse * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Rotating mechanical vane pointing toward active chute
    ctx.save();
    ctx.rotate(state.valveAngle);
    ctx.fillStyle = '#e2c07a';
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(13, 18);
    ctx.lineTo(0, 10);
    ctx.lineTo(-13, 18);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Central cap label showing direction arrow
    ctx.fillStyle = '#0d1514';
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '900 13px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = color;
    ctx.fillText(state.valveDir === 'A' ? '← A' : 'B →', 0, 4.5);

    ctx.restore();

    // Tiny caption underneath valve
    ctx.save();
    ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
    ctx.fillText('DIVERTER [Q/E · CLICK]', VALVE.x, VALVE.y + 54);
    ctx.restore();
  }

  function drawSupplyOrb(orb) {
    ctx.save();
    ctx.shadowColor = orb.color;
    ctx.shadowBlur = 16;
    ctx.fillStyle = orb.color;
    ctx.beginPath();
    ctx.arc(orb.x, orb.y, orb.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(orb.x - orb.r * 0.28, orb.y - orb.r * 0.28, orb.r * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawHUD() {
    const cfg = LEVELS[state.levelId];
    ctx.save();

    // Glassmorphic brass-rimmed top bar
    roundRect(ctx, 22, 14, W - 44, 70, 14);
    ctx.fillStyle = 'rgba(10, 18, 18, 0.88)';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(191, 153, 94, 0.34)';
    ctx.stroke();

    // LEFT: Level badge + Stage name + Integrity Cores
    roundRect(ctx, 36, 26, 70, 24, 6);
    ctx.fillStyle = state.levelId === 1 ? 'rgba(45, 212, 191, 0.22)' : 'rgba(245, 158, 11, 0.24)';
    ctx.fill();
    ctx.font = '800 12px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = state.levelId === 1 ? '#5eead4' : '#fcd34d';
    ctx.fillText(cfg.code, 71, 42);

    ctx.textAlign = 'left';
    ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#e8efe9';
    ctx.fillText(cfg.name, 116, 42);

    // Integrity cores row
    ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('INTEGRITY', 38, 68);
    for (let i = 0; i < state.maxIntegrity; i++) {
      const ix = 104 + i * 24;
      const filled = i < state.integrity;
      ctx.fillStyle = filled ? '#34d399' : '#263331';
      ctx.strokeStyle = filled ? '#a7f3d0' : '#475569';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(ix, 64, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // CENTER: Pin-lock progress + Throughput balance gauge + BPM Beat pulse
    const barX = 330;
    const barW = 300;
    ctx.textAlign = 'left';
    ctx.font = '800 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#d1fae5';
    ctx.fillText(`PIN-LOCKS ${state.pinsCleared} / ${state.pinsTarget}`, barX, 36);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`${Math.round(state.bpm)} BPM`, barX + barW, 36);

    // Pin progress track
    roundRect(ctx, barX, 44, barW, 11, 5);
    ctx.fillStyle = '#182625';
    ctx.fill();
    const prog = Math.min(1, state.pinsCleared / Math.max(1, state.pinsTarget));
    if (prog > 0) {
      roundRect(ctx, barX, 44, barW * prog, 11, 5);
      const pg = ctx.createLinearGradient(barX, 0, barX + barW, 0);
      pg.addColorStop(0, '#2dd4bf');
      pg.addColorStop(1, '#f5b041');
      ctx.fillStyle = pg;
      ctx.fill();
    }

    // Live beat metronome dots underneath
    const beatPulse = Math.max(0, 1 - state.beatPhase * 2.8);
    for (let b = 0; b < 4; b++) {
      const bx = barX + 12 + b * 24;
      const isCur = Math.floor(state.beatIndex) % 4 === b;
      ctx.fillStyle = isCur ? `rgba(253, 230, 138, ${0.45 + beatPulse * 0.55})` : 'rgba(148,163,184,0.22)';
      ctx.beginPath();
      ctx.arc(bx, 68, isCur ? 4 + beatPulse * 2 : 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Phase badge next to beat dots
    ctx.textAlign = 'left';
    ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = state.phase === 1 ? '#5eead4' : '#e879f9';
    const phaseLabel = state.levelId === 1
      ? (state.phase === 1 ? 'PHASE 1: DORMANT' : 'PHASE 2: CYCLING')
      : (state.movingSpores[2] && state.movingSpores[2].active ? '3 PATROLS ACTIVE' : '2 PATROLS ACTIVE');
    ctx.fillText(phaseLabel, barX + 114, 71);

    // Balance Seesaw Gauge (Chute A vs Chute B)
    const balX = 668;
    const balW = 240;
    ctx.textAlign = 'center';
    ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText('SUPPLY BALANCE (A ↔ B)', balX + balW / 2, 36);

    roundRect(ctx, balX, 44, balW, 13, 6);
    const bGrad = ctx.createLinearGradient(balX, 0, balX + balW, 0);
    bGrad.addColorStop(0, CHUTE_A.color);
    bGrad.addColorStop(0.5, '#1e293b');
    bGrad.addColorStop(1, CHUTE_B.color);
    ctx.fillStyle = bGrad;
    ctx.fill();

    // Safe center bracket
    const chuteDanger = state.chuteA < 26 || state.chuteB < 26 || (LEVELS[state.levelId].overpressureDamage && (state.chuteA > 94 || state.chuteB > 94));
    ctx.strokeStyle = chuteDanger
      ? `rgba(251, 113, 133, ${0.55 + 0.45 * Math.sin(state.elapsed * 12)})`
      : 'rgba(255,255,255,0.4)';
    ctx.lineWidth = chuteDanger ? 2.5 : 1.5;
    ctx.strokeRect(balX + balW * 0.3, 42, balW * 0.4, 17);

    // Needle showing (B - A) imbalance (-100..+100 mapped across bar)
    const diffNorm = Math.max(-1, Math.min(1, (state.chuteB - state.chuteA) / 80));
    const needleX = balX + balW / 2 + diffNorm * (balW * 0.44);
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, needleX - 4, 40, 8, 21, 3);
    ctx.fill();

    ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = CHUTE_A.color;
    ctx.fillText(`A:${Math.round(state.chuteA)}%`, balX, 71);
    ctx.textAlign = 'right';
    ctx.fillStyle = CHUTE_B.color;
    ctx.fillText(`B:${Math.round(state.chuteB)}%`, balX + balW, 71);

    // RIGHT: Score, Combo, Mute & Restart icon buttons
    const mult = Math.min(5, 1 + Math.floor(state.combo / 3));
    ctx.textAlign = 'right';
    ctx.font = '800 22px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(String(state.score).padStart(5, '0'), 1094, 47);

    ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = state.flowActive ? '#5eead4' : '#cbd5e1';
    ctx.fillText(state.combo > 0 ? `COMBO ${state.combo} · ×${mult}` : 'READY', 1094, 67);

    // Mini Mute Button
    drawMiniIconButton(HUD_MUTE_BTN, sound.muted ? 'M✕' : '♪', sound.muted ? '#fb7185' : '#5eead4');
    // Mini Restart Button
    drawMiniIconButton(HUD_RESTART_BTN, '↻', '#fbbf24');

    ctx.restore();
  }

  function drawMiniIconButton(r, label, accent) {
    ctx.save();
    roundRect(ctx, r.x, r.y, r.w, r.h, 8);
    ctx.fillStyle = 'rgba(22, 36, 35, 0.92)';
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(191, 153, 94, 0.42)';
    ctx.stroke();
    ctx.font = '800 14px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = accent;
    ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2 + 5);
    ctx.restore();
  }

  function drawFooterBar() {
    ctx.save();
    // Dynamic callout pill centered right above bottom edge
    if (state.screen === 'playing' && state.calloutTimer > 0 && state.calloutText) {
      ctx.save();
      const alpha = Math.min(1, state.calloutTimer * 1.4);
      ctx.globalAlpha = alpha;
      roundRect(ctx, W / 2 - 255, 626, 510, 26, 13);
      ctx.fillStyle = 'rgba(10, 18, 18, 0.92)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = state.calloutColor;
      ctx.stroke();
      ctx.font = '800 12px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = state.calloutColor;
      ctx.fillText(state.calloutText, W / 2, 643.5);
      ctx.restore();
    }

    // Subtle controls key guide bar
    ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(203, 213, 225, 0.68)';
    ctx.fillText(
      '←/→ · A/D · 1-4 · Mouse: Align   |   SPACE · Click: Pulse   |   Q/E · ↓ · Right-Click · Click Chute: Route A ↔ B   |   R: Restart   |   P: Pause   |   M: Audio',
      W / 2,
      686
    );
    ctx.restore();
  }

  // Interactive Canvas Overlay Buttons
  function drawButton(x, y, w, h, label, primary, color, actionId) {
    const hovered = pointInRect(state.pointerX, state.pointerY, { x, y, w, h });
    ctx.save();
    roundRect(ctx, x, y, w, h, 12);
    if (primary) {
      const g = ctx.createLinearGradient(x, y, x, y + h);
      g.addColorStop(0, hovered ? '#5eead4' : (color || '#2dd4bf'));
      g.addColorStop(1, hovered ? '#14b8a6' : '#0d9488');
      ctx.fillStyle = g;
      ctx.shadowColor = color || '#2dd4bf';
      ctx.shadowBlur = hovered ? 22 : 12;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.font = '900 16px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#06201d';
      ctx.fillText(label, x + w / 2, y + h / 2 + 6);
    } else {
      ctx.fillStyle = hovered ? 'rgba(38, 60, 58, 0.96)' : 'rgba(18, 30, 29, 0.92)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = hovered ? (color || '#fbbf24') : 'rgba(191, 153, 94, 0.5)';
      ctx.stroke();
      ctx.font = '800 14px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = color || '#f3e5c3';
      ctx.fillText(label, x + w / 2, y + h / 2 + 5);
    }
    ctx.restore();
    state.overlayButtons.push({ x, y, w, h, actionId });
  }

  function drawOverlayBackdrop(cardW, cardH) {
    ctx.save();
    ctx.fillStyle = 'rgba(4, 9, 9, 0.72)';
    ctx.fillRect(0, 0, W, H);

    const cx = (W - cardW) / 2;
    const cy = (H - cardH) / 2;
    roundRect(ctx, cx, cy, cardW, cardH, 22);
    const g = ctx.createLinearGradient(cx, cy, cx, cy + cardH);
    g.addColorStop(0, 'rgba(16, 30, 29, 0.97)');
    g.addColorStop(1, 'rgba(9, 17, 17, 0.98)');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = 'rgba(202, 162, 96, 0.58)';
    ctx.stroke();
    ctx.restore();
    return { cx, cy };
  }

  function drawTitleOverlay() {
    const { cx, cy } = drawOverlayBackdrop(690, 446);
    ctx.save();
    ctx.textAlign = 'center';

    // Code pill
    roundRect(ctx, W / 2 - 92, cy + 28, 184, 26, 13);
    ctx.fillStyle = 'rgba(245, 176, 65, 0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 176, 65, 0.5)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.font = '800 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#fcd34d';
    ctx.fillText('G1516 · ARCADE · HARD', W / 2, cy + 45);

    // Title
    ctx.font = '900 46px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText('MYCELIUM', W / 2, cy + 106);
    ctx.fillStyle = '#2dd4bf';
    ctx.fillText('SOLENOID', W / 2, cy + 154);

    // Concise premise
    ctx.font = '600 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('Pulse magnetic plungers in rhythm, actuate pin-locks, dodge dormant', W / 2, cy + 188);
    ctx.fillText('spore dead-ends, and balance supply across Chute A and Chute B.', W / 2, cy + 209);

    // 3 compact visual cards inside overlay
    const items = [
      { title: '1 · PULSE PIN-LOCKS', sub: '1–4 / ←→ + SPACE / Click', col: '#5eead4' },
      { title: '2 · BALANCE CHUTES', sub: 'Q / E · ↓ · Right-Click', col: '#fbbf24' },
      { title: '3 · AVOID SPORES', sub: 'Purple pods break integrity', col: '#e879f9' }
    ];
    items.forEach((it, idx) => {
      const ix = cx + 44 + idx * 204;
      const iy = cy + 236;
      roundRect(ctx, ix, iy, 192, 68, 12);
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.font = '800 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = it.col;
      ctx.fillText(it.title, ix + 96, iy + 28);
      ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(it.sub, ix + 96, iy + 49);
    });

    // Buttons
    drawButton(W / 2 - 140, cy + 328, 280, 50, 'PLAY · START LEVEL 1', true, '#2dd4bf', 'start-1');
    drawButton(W / 2 - 190, cy + 388, 178, 36, 'LVL 1: TUTORIAL', false, '#5eead4', 'start-1');
    drawButton(W / 2 + 12, cy + 388, 178, 36, 'LVL 2: FINALE', false, '#fbbf24', 'start-2');

    if (state.bestScores.total > 0 || state.bestScores.level1 > 0 || state.bestScores.level2 > 0) {
      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#fde68a';
      ctx.fillText(
        `BEST  L1: ${state.bestScores.level1}  ·  L2: ${state.bestScores.level2}  ·  TOTAL: ${state.bestScores.total}`,
        W / 2,
        cy + 438
      );
    }

    ctx.restore();
  }

  function drawPauseOverlay() {
    const { cy } = drawOverlayBackdrop(420, 250);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '900 34px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText('PAUSED', W / 2, cy + 68);
    ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('Press P or ESC to resume immediately', W / 2, cy + 96);
    drawButton(W / 2 - 130, cy + 124, 260, 44, 'RESUME', true, '#2dd4bf', 'resume');
    drawButton(W / 2 - 130, cy + 180, 124, 38, 'RESTART', false, '#fbbf24', 'restart');
    drawButton(W / 2 + 6, cy + 180, 124, 38, 'TITLE', false, '#cbd5e1', 'title');
    ctx.restore();
  }

  function drawStatGrid(cx, cy, stats) {
    stats.forEach((s, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const sx = cx + 64 + col * 224;
      const sy = cy + row * 58;
      roundRect(ctx, sx, sy, 208, 48, 10);
      ctx.fillStyle = 'rgba(255,255,255,0.045)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(s.label, sx + 14, sy + 18, 180);
      ctx.font = '800 18px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = s.color || '#f8fafc';
      ctx.fillText(s.value, sx + 14, sy + 39, 180);
    });
  }

  function calcAccuracy(perfects, goods, misses) {
    const total = perfects + goods + misses;
    if (total === 0) return 100;
    return Math.round(((perfects + goods * 0.72) / total) * 100);
  }

  function drawLevelClearOverlay() {
    const { cx, cy } = drawOverlayBackdrop(560, 390);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#5eead4';
    ctx.fillText('STAGE 1 COMPLETE', W / 2, cy + 44);

    ctx.font = '900 36px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText('TUTORIAL CLEARED', W / 2, cy + 88);

    ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('Ready for Level 2: moving spore patrols & high-pressure competing chutes.', W / 2, cy + 116);

    const acc = calcAccuracy(state.perfectCount, state.goodCount, state.missCount);
    drawStatGrid(cx, cy + 140, [
      { label: 'STAGE SCORE', value: `${state.score} (BEST ${state.bestScores.level1})`, color: '#fbbf24' },
      { label: 'ACCURACY', value: `${acc}%`, color: '#5eead4' },
      { label: 'PERFECTS', value: String(state.perfectCount), color: '#6ee7b7' },
      { label: 'MAX COMBO', value: `×${state.maxCombo}`, color: '#fde68a' }
    ]);

    drawButton(W / 2 - 140, cy + 280, 280, 48, 'NEXT: LEVEL 2 FINALE →', true, '#fbbf24', 'start-2');
    drawButton(W / 2 - 140, cy + 338, 134, 34, 'REPLAY LVL 1', false, '#5eead4', 'restart');
    drawButton(W / 2 + 6, cy + 338, 134, 34, 'TITLE', false, '#cbd5e1', 'title');
    ctx.restore();
  }

  function drawVictoryOverlay() {
    const { cx, cy } = drawOverlayBackdrop(580, 424);
    ctx.save();
    ctx.textAlign = 'center';

    const acc = calcAccuracy(state.cumulative.perfects, state.cumulative.goods, state.cumulative.misses);
    const rank = acc >= 92 && state.cumulative.sporeHits === 0 ? 'S' : (acc >= 80 ? 'A' : (acc >= 64 ? 'B' : 'C'));
    const rankCol = rank === 'S' ? '#fde68a' : (rank === 'A' ? '#5eead4' : '#cbd5e1');

    ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('G1516 · BOTH GROVES STABILIZED', W / 2, cy + 44);

    ctx.font = '900 38px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText('SYSTEM MASTERED', W / 2, cy + 88);

    // Rank badge
    roundRect(ctx, W / 2 - 58, cy + 102, 116, 40, 12);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.strokeStyle = rankCol;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.font = '900 22px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = rankCol;
    ctx.fillText(`RANK ${rank}`, W / 2, cy + 130);

    drawStatGrid(cx + 10, cy + 162, [
      { label: 'TOTAL SCORE', value: `${state.cumulative.score} (BEST ${state.bestScores.total})`, color: '#fbbf24' },
      { label: 'OVERALL ACCURACY', value: `${acc}%`, color: '#5eead4' },
      { label: 'MAX COMBO', value: `×${state.cumulative.maxCombo}`, color: '#fde68a' },
      { label: 'SPORE HITS', value: String(state.cumulative.sporeHits), color: state.cumulative.sporeHits === 0 ? '#6ee7b7' : '#e879f9' }
    ]);

    drawButton(W / 2 - 140, cy + 306, 280, 48, 'PLAY AGAIN (LEVEL 1)', true, '#2dd4bf', 'start-1');
    drawButton(W / 2 - 140, cy + 366, 134, 34, 'REPLAY LVL 2', false, '#fbbf24', 'start-2');
    drawButton(W / 2 + 6, cy + 366, 134, 34, 'TITLE', false, '#cbd5e1', 'title');
    ctx.restore();
  }

  function drawGameOverOverlay() {
    const { cx, cy } = drawOverlayBackdrop(560, 386);
    ctx.save();
    ctx.textAlign = 'center';

    ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#fb7185';
    ctx.fillText(`LEVEL ${state.levelId} · SIGNAL LOST`, W / 2, cy + 44);

    ctx.font = '900 32px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(state.lossReason || 'SOLENOID COLLAPSE', W / 2, cy + 86);

    ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#fda4af';
    ctx.fillText(state.lossSubtext || 'Restart and lock in the rhythmic sequence.', W / 2, cy + 114);

    const acc = calcAccuracy(state.perfectCount, state.goodCount, state.missCount);
    drawStatGrid(cx, cy + 140, [
      { label: 'PIN-LOCKS', value: `${state.pinsCleared} / ${state.pinsTarget}`, color: '#5eead4' },
      { label: 'SCORE', value: String(state.score), color: '#fbbf24' },
      { label: 'ACCURACY', value: `${acc}%`, color: '#cbd5e1' },
      { label: 'SPORE HITS', value: String(state.sporeHits), color: '#e879f9' }
    ]);

    drawButton(W / 2 - 140, cy + 278, 280, 48, 'INSTANT RETRY (R)', true, '#2dd4bf', 'restart');
    drawButton(W / 2 - 140, cy + 336, 134, 34, state.levelId === 1 ? 'SKIP TO LVL 2' : 'BACK TO LVL 1', false, '#fbbf24', state.levelId === 1 ? 'start-2' : 'start-1');
    drawButton(W / 2 + 6, cy + 336, 134, 34, 'TITLE', false, '#cbd5e1', 'title');
    ctx.restore();
  }

  function triggerOverlayAction(id) {
    if (id === 'start-1') startGame(1);
    else if (id === 'start-2') startGame(2);
    else if (id === 'restart') restartCurrentLevel();
    else if (id === 'resume') state.screen = 'playing';
    else if (id === 'title') {
      resetLevel(1, false);
      state.screen = 'title';
    }
  }

  // Input Handling (Keyboard + Mouse)
  function canvasCoords(evt) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (evt.clientX - rect.left) * (W / rect.width),
      y: (evt.clientY - rect.top) * (H / rect.height)
    };
  }

  window.addEventListener('keydown', (e) => {
    const key = e.key;
    const lower = key.toLowerCase();
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Spacebar'].includes(key)) {
      e.preventDefault();
    }

    sound.unlock();

    if (lower === 'm') {
      sound.toggleMute();
      return;
    }

    if (state.screen === 'title') {
      if (key === 'Enter' || key === ' ') startGame(1);
      else if (key === '1') startGame(1);
      else if (key === '2') startGame(2);
      return;
    }

    if (state.screen === 'paused') {
      if (lower === 'p' || key === 'Escape') state.screen = 'playing';
      else if (lower === 'r') restartCurrentLevel();
      return;
    }

    if (state.screen === 'levelClear') {
      if (state.endLockTimer <= 0 && (key === 'Enter' || key === ' ')) startGame(2);
      else if (lower === 'r') restartCurrentLevel();
      return;
    }

    if (state.screen === 'victory') {
      if (state.endLockTimer <= 0 && (key === 'Enter' || key === ' ')) startGame(1);
      else if (lower === 'r') restartCurrentLevel();
      return;
    }

    if (state.screen === 'gameOver') {
      if (lower === 'r' || (state.endLockTimer <= 0 && (key === 'Enter' || key === ' '))) {
        restartCurrentLevel();
      }
      return;
    }

    // Active gameplay controls
    if (lower === 'p' || key === 'Escape') {
      state.screen = 'paused';
      return;
    }
    if (lower === 'r') {
      restartCurrentLevel();
      return;
    }
    if (key === 'ArrowLeft' || lower === 'a') moveLane(-1);
    else if (key === 'ArrowRight' || lower === 'd') moveLane(1);
    else if (key === '1' || key === '2' || key === '3' || key === '4') {
      setLane(Number(key) - 1);
    } else if (key === ' ' || key === 'Enter' || lower === 'w' || key === 'ArrowUp') {
      fireSolenoid();
    } else if (lower === 'q') {
      setValve('A');
    } else if (lower === 'e') {
      setValve('B');
    } else if (lower === 's' || key === 'ArrowDown' || key === 'Shift' || key === 'Tab') {
      if (key === 'Tab') e.preventDefault();
      toggleValve();
    }
  });

  canvas.addEventListener('mousemove', (e) => {
    const pt = canvasCoords(e);
    state.pointerX = pt.x;
    state.pointerY = pt.y;

    if (state.screen !== 'playing') {
      const overBtn = state.overlayButtons.some((btn) => pointInRect(pt.x, pt.y, btn));
      const overHud = pointInRect(pt.x, pt.y, HUD_MUTE_BTN) || (state.screen !== 'title' && pointInRect(pt.x, pt.y, HUD_RESTART_BTN));
      canvas.style.cursor = overBtn || overHud ? 'pointer' : 'default';
      return;
    }

    canvas.style.cursor = 'pointer';

    // Hovering inside solenoid chamber aligns carriage to nearest lane
    if (pt.y >= 112 && pt.y <= 530 && pt.x >= 220 && pt.x <= 1060) {
      let best = -1;
      let bestDist = Infinity;
      for (let i = 0; i < LANE_COUNT; i++) {
        const d = Math.abs(pt.x - LANE_X[i]);
        if (d < bestDist && d < 96) {
          bestDist = d;
          best = i;
        }
      }
      if (best !== -1) {
        state.inputMode = 'mouse';
        state.hoveredLane = best;
        if (best !== state.selectedLane) {
          state.selectedLane = best;
        }
      }
    }
  });

  canvas.addEventListener('mousedown', (e) => {
    const pt = canvasCoords(e);
    state.pointerX = pt.x;
    state.pointerY = pt.y;
    sound.unlock();

    // Right-click flips diverter valve instantly
    if (e.button === 2) {
      if (state.screen === 'playing') toggleValve();
      return;
    }

    if (e.button !== 0) return;

    // HUD mini icon buttons (always clickable)
    if (pointInRect(pt.x, pt.y, HUD_MUTE_BTN)) {
      sound.toggleMute();
      return;
    }
    if (pointInRect(pt.x, pt.y, HUD_RESTART_BTN) && state.screen !== 'title') {
      restartCurrentLevel();
      return;
    }

    // Overlay buttons
    if (state.screen !== 'playing') {
      for (const btn of state.overlayButtons) {
        if (pointInRect(pt.x, pt.y, btn)) {
          triggerOverlayAction(btn.actionId);
          return;
        }
      }
      return;
    }

    // Click Chute A or Chute B to route diverter valve
    if (pointInRect(pt.x, pt.y, { x: CHUTE_A.x - 10, y: CHUTE_A.y - 10, w: CHUTE_A.w + 20, h: CHUTE_A.h + 44 })) {
      setValve('A');
      return;
    }
    if (pointInRect(pt.x, pt.y, { x: CHUTE_B.x - 10, y: CHUTE_B.y - 10, w: CHUTE_B.w + 20, h: CHUTE_B.h + 44 })) {
      setValve('B');
      return;
    }

    // Click Central Diverter Valve to toggle A ↔ B
    if (Math.hypot(pt.x - VALVE.x, pt.y - VALVE.y) <= VALVE.r + 14) {
      toggleValve();
      return;
    }

    // Click any solenoid lane to align & pulse immediately
    if (pt.y >= 110 && pt.y <= 530 && pt.x >= 220 && pt.x <= 1060) {
      let best = -1;
      let bestDist = Infinity;
      for (let i = 0; i < LANE_COUNT; i++) {
        const d = Math.abs(pt.x - LANE_X[i]);
        if (d < bestDist && d < 100) {
          bestDist = d;
          best = i;
        }
      }
      if (best !== -1) {
        fireSolenoid(best);
      }
    }
  });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.screen === 'playing') {
      state.screen = 'paused';
    }
  });

  // Main animation loop with clamped delta time
  let lastTs = performance.now();
  function frame(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  // Expose minimal read-only state hook for debugging / inspection if desired
  window.__MYCELIUM_SOLENOID__ = state;

  // Boot
  buildBackgroundCache();
  state.ambientMotes = makeAmbientMotes();
  resetLevel(1, false);
  state.screen = 'title';
  requestAnimationFrame(frame);
})();
