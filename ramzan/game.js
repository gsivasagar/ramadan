// ===== RAMADAN DODGE GAME — v2 with Day/Night, Health, Music =====

(() => {
  // --- DOM ---
  const startScreen = document.getElementById('start-screen');
  const gameScreen = document.getElementById('game-screen');
  const gameoverScreen = document.getElementById('gameover-screen');
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const scoreDisplay = document.getElementById('score-display');
  const levelDisplay = document.getElementById('level-display');
  const finalScoreEl = document.getElementById('final-score');
  const highScoreEl = document.getElementById('high-score');
  const pauseOverlay = document.getElementById('pause-overlay');
  const healthBarFill = document.getElementById('health-bar-fill');
  const periodBanner = document.getElementById('period-banner');
  const periodIcon = document.getElementById('period-icon');
  const periodText = document.getElementById('period-text');
  const periodTimerFill = document.getElementById('period-timer-fill');
  const periodTransition = document.getElementById('period-transition');
  const transitionEmoji = document.getElementById('transition-emoji');
  const transitionText = document.getElementById('transition-text');
  const brideDisplay = document.getElementById('bride-display');
  const childrenDisplay = document.getElementById('children-display');

  // --- STARS ---
  function createStars(containerId, count = 80) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = '';
    for (let i = 0; i < count; i++) {
      const star = document.createElement('div');
      star.className = 'star';
      star.style.left = Math.random() * 100 + '%';
      star.style.top = Math.random() * 100 + '%';
      star.style.setProperty('--dur', (2 + Math.random() * 3) + 's');
      star.style.animationDelay = Math.random() * 3 + 's';
      star.style.width = star.style.height = (1.5 + Math.random() * 2.5) + 'px';
      container.appendChild(star);
    }
  }
  createStars('stars-start');
  createStars('stars-game', 60);
  createStars('stars-over');

  // --- GAME STATE ---
  let difficulty = 'easy';
  let score = 0;
  let health = 100;
  let maxHealth = 100;
  let level = 1;
  let paused = false;
  let gameRunning = false;
  let animFrame = null;
  let lastTime = 0;
  let spawnTimer = 0;
  let scoreTimer = 0;
  let foodItems = [];
  let particles = [];
  let highScore = parseInt(localStorage.getItem('ramadanDodgeHigh') || '0');

  // --- BURKHA & CHILDREN ---
  let burkhaItems = [];     // falling burkha characters
  let collectedBrides = 0;  // how many collected (3 = spawn child)
  let children = [];        // auto-playing child characters
  let burkhaSpawnTimer = 0;
  const BURKHA_SPAWN_INTERVAL = 8000; // ms between burkha spawns

  // --- DAY/NIGHT CYCLE ---
  // Periods: FASTING (day) -> IFTAR (sunset eating) -> NIGHT -> SUHOOR (pre-dawn eating) -> repeat
  const PERIODS = {
    FASTING: 'fasting',
    IFTAR: 'iftar',
    SUHOOR: 'suhoor',
  };

  let currentPeriod = PERIODS.FASTING;
  let periodTimer = 0;       // time elapsed in current period
  let periodDuration = 0;    // total duration of current period
  let dayNightT = 0;         // 0 = night, 1 = full day — smooth interpolation target
  let dayNightCurrent = 0;   // current interpolated value

  const PERIOD_DURATIONS = {
    easy:   { fasting: 22, iftar: 14, suhoor: 14 },
    medium: { fasting: 25, iftar: 12, suhoor: 12 },
    hard:   { fasting: 30, iftar: 10, suhoor: 10 },
  };

  function isEatingPeriod() {
    return currentPeriod === PERIODS.IFTAR || currentPeriod === PERIODS.SUHOOR;
  }

  // --- DIFFICULTY ---
  const DIFFICULTY_SETTINGS = {
    easy:   { spawnInterval: 1200, baseSpeed: 1.8, speedInc: 0.12, maxItems: 8,  hitDamage: 12, healAmount: 8 },
    medium: { spawnInterval: 900,  baseSpeed: 2.5, speedInc: 0.18, maxItems: 12, hitDamage: 15, healAmount: 6 },
    hard:   { spawnInterval: 600,  baseSpeed: 3.2, speedInc: 0.25, maxItems: 18, hitDamage: 20, healAmount: 5 },
  };

  // --- FOOD EMOJIS ---
  const FOOD_EMOJIS = [
    '🍕', '🍔', '🌮', '🍟', '🍩', '🍰', '🧁', '🍪',
    '🍗', '🥪', '🌯', '🍦', '🎂', '🥧', '🍿', '🥤',
    '🍎', '🍉', '🍇', '🥘', '🍱', '🍣', '🥮', '☕',
    '🧃', '🍫', '🍬', '🍭', '🥐', '🥨'
  ];

  // --- PLAYER ---
  const player = {
    x: 0,
    y: 0,
    width: 56,
    height: 72,
    speed: 360,
    dx: 0,
  };

  // --- INPUT ---
  const keys = {};
  window.addEventListener('keydown', (e) => {
    keys[e.key] = true;
    if (e.key === 'Escape' && gameRunning) togglePause();
    if (e.key === ' ' && gameRunning) togglePause();
  });
  window.addEventListener('keyup', (e) => {
    keys[e.key] = false;
  });

  // --- TOUCH INPUT ---
  let touchStartX = null;
  canvas.addEventListener('touchstart', (e) => {
    touchStartX = e.touches[0].clientX;
  });
  canvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
    if (touchStartX !== null) {
      const touchX = e.touches[0].clientX;
      const diff = touchX - touchStartX;
      if (Math.abs(diff) > 10) {
        keys['ArrowLeft'] = diff < 0;
        keys['ArrowRight'] = diff > 0;
        touchStartX = touchX;
      }
    }
  }, { passive: false });
  canvas.addEventListener('touchend', () => {
    touchStartX = null;
    keys['ArrowLeft'] = false;
    keys['ArrowRight'] = false;
  });

  // --- RESIZE ---
  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    player.y = canvas.height - player.height - 50;
    if (player.x === 0) player.x = canvas.width / 2 - player.width / 2;
  }
  window.addEventListener('resize', resize);
  resize();

  // ===================================================================
  // MUSIC — Web Audio API (Arabic/Middle-Eastern inspired melody)
  // ===================================================================
  let audioCtx = null;
  let musicGain = null;
  let musicPlaying = false;
  let musicNodes = [];

  function initAudio() {
    if (audioCtx) return;
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    musicGain = audioCtx.createGain();
    musicGain.gain.value = 0;
    musicGain.connect(audioCtx.destination);
  }

  // Arabic Maqam Hijaz-like scale: C, Db, E, F, G, Ab, B
  const SCALE_FREQS = [
    261.63, // C4
    277.18, // Db4
    329.63, // E4
    349.23, // F4
    392.00, // G4
    415.30, // Ab4
    493.88, // B4
    523.25, // C5
    554.37, // Db5
    659.25, // E5
  ];

  const MELODY_PATTERN = [
    { note: 0, dur: 0.5 },
    { note: 2, dur: 0.5 },
    { note: 3, dur: 0.75 },
    { note: 4, dur: 0.5 },
    { note: 3, dur: 0.5 },
    { note: 2, dur: 0.75 },
    { note: 1, dur: 0.5 },
    { note: 0, dur: 1.0 },
    { note: 4, dur: 0.5 },
    { note: 5, dur: 0.5 },
    { note: 7, dur: 0.75 },
    { note: 6, dur: 0.5 },
    { note: 4, dur: 0.5 },
    { note: 3, dur: 0.75 },
    { note: 2, dur: 0.5 },
    { note: 0, dur: 1.0 },
  ];

  let melodyTimeout = null;

  function startMusic() {
    if (musicPlaying) return;
    initAudio();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    musicPlaying = true;

    // Fade in
    musicGain.gain.cancelScheduledValues(audioCtx.currentTime);
    musicGain.gain.setValueAtTime(musicGain.gain.value, audioCtx.currentTime);
    musicGain.gain.linearRampToValueAtTime(0.12, audioCtx.currentTime + 1.0);

    playMelodyLoop();
  }

  function stopMusic() {
    if (!musicPlaying) return;
    musicPlaying = false;

    if (melodyTimeout) {
      clearTimeout(melodyTimeout);
      melodyTimeout = null;
    }

    // Fade out
    if (musicGain) {
      musicGain.gain.cancelScheduledValues(audioCtx.currentTime);
      musicGain.gain.setValueAtTime(musicGain.gain.value, audioCtx.currentTime);
      musicGain.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 1.5);
    }

    // Stop all oscillators after fade
    setTimeout(() => {
      musicNodes.forEach(n => { try { n.stop(); } catch(e) {} });
      musicNodes = [];
    }, 1600);
  }

  function playMelodyLoop() {
    if (!musicPlaying) return;

    let time = audioCtx.currentTime + 0.05;

    for (const step of MELODY_PATTERN) {
      if (!musicPlaying) return;
      const freq = SCALE_FREQS[step.note];
      const dur = step.dur * 0.9; // slight gap between notes

      // Main tone (sine)
      const osc = audioCtx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, time);

      const noteGain = audioCtx.createGain();
      noteGain.gain.setValueAtTime(0, time);
      noteGain.gain.linearRampToValueAtTime(0.7, time + 0.04);
      noteGain.gain.setValueAtTime(0.7, time + dur * 0.6);
      noteGain.gain.linearRampToValueAtTime(0, time + dur);

      osc.connect(noteGain);
      noteGain.connect(musicGain);
      osc.start(time);
      osc.stop(time + dur + 0.01);
      musicNodes.push(osc);

      // Soft harmony (triangle, octave below at lower volume)
      const osc2 = audioCtx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(freq * 0.5, time);

      const noteGain2 = audioCtx.createGain();
      noteGain2.gain.setValueAtTime(0, time);
      noteGain2.gain.linearRampToValueAtTime(0.2, time + 0.05);
      noteGain2.gain.setValueAtTime(0.2, time + dur * 0.5);
      noteGain2.gain.linearRampToValueAtTime(0, time + dur);

      osc2.connect(noteGain2);
      noteGain2.connect(musicGain);
      osc2.start(time);
      osc2.stop(time + dur + 0.01);
      musicNodes.push(osc2);

      time += step.dur;
    }

    // Total melody duration
    const totalDur = MELODY_PATTERN.reduce((sum, s) => sum + s.dur, 0);
    melodyTimeout = setTimeout(() => {
      // Clean up old nodes
      musicNodes = musicNodes.filter(n => {
        try { n.stop(); } catch(e) {}
        return false;
      });
      playMelodyLoop();
    }, totalDur * 1000);
  }

  // Play a quick collect sound
  function playCollectSound() {
    if (!audioCtx) initAudio();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const osc = audioCtx.createOscillator();
    osc.type = 'sine';
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.15, audioCtx.currentTime);
    g.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 0.2);
    osc.frequency.setValueAtTime(600, audioCtx.currentTime);
    osc.frequency.linearRampToValueAtTime(900, audioCtx.currentTime + 0.1);
    osc.connect(g);
    g.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.2);
  }

  // Play a hit sound
  function playHitSound() {
    if (!audioCtx) initAudio();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const osc = audioCtx.createOscillator();
    osc.type = 'sawtooth';
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.1, audioCtx.currentTime);
    g.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 0.25);
    osc.frequency.setValueAtTime(200, audioCtx.currentTime);
    osc.frequency.linearRampToValueAtTime(80, audioCtx.currentTime + 0.2);
    osc.connect(g);
    g.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.25);
  }

  // ===================================================================
  // SKY COLORS — Interpolated palettes
  // ===================================================================
  const SKY_NIGHT = [
    { pos: 0, r: 10, g: 14, b: 39 },
    { pos: 0.5, r: 20, g: 25, b: 55 },
    { pos: 1, r: 26, g: 31, b: 61 },
  ];

  const SKY_DAY = [
    { pos: 0, r: 65, g: 155, b: 240 },
    { pos: 0.4, r: 110, g: 190, b: 250 },
    { pos: 0.75, r: 170, g: 215, b: 255 },
    { pos: 1, r: 210, g: 235, b: 255 },
  ];

  const SKY_SUNSET = [
    { pos: 0, r: 30, g: 30, b: 80 },
    { pos: 0.3, r: 120, g: 50, b: 80 },
    { pos: 0.6, r: 230, g: 100, b: 60 },
    { pos: 0.85, r: 255, g: 170, b: 80 },
    { pos: 1, r: 255, g: 210, b: 130 },
  ];

  const SKY_DAWN = [
    { pos: 0, r: 15, g: 20, b: 50 },
    { pos: 0.35, r: 60, g: 50, b: 100 },
    { pos: 0.65, r: 160, g: 100, b: 120 },
    { pos: 0.85, r: 230, g: 160, b: 120 },
    { pos: 1, r: 250, g: 200, b: 150 },
  ];

  function lerpColor(c1, c2, t) {
    return {
      r: Math.round(c1.r + (c2.r - c1.r) * t),
      g: Math.round(c1.g + (c2.g - c1.g) * t),
      b: Math.round(c1.b + (c2.b - c1.b) * t),
    };
  }

  function getSkyPalette() {
    // Blend based on period
    if (currentPeriod === PERIODS.FASTING) {
      return SKY_DAY;
    } else if (currentPeriod === PERIODS.IFTAR) {
      return SKY_SUNSET;
    } else {
      return SKY_DAWN;
    }
  }

  function drawSkyGradient(targetPalette) {
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    for (const stop of targetPalette) {
      grad.addColorStop(stop.pos, `rgb(${stop.r}, ${stop.g}, ${stop.b})`);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  // Smooth sky transition using blended rendering
  let currentSkyPalette = SKY_NIGHT;
  let targetSkyPalette = SKY_NIGHT;
  let skyTransitionT = 1; // 0..1, 1 = fully at target

  function updateSkyTransition(dt) {
    if (skyTransitionT < 1) {
      skyTransitionT = Math.min(1, skyTransitionT + dt * 0.5); // ~2s transition
    }
  }

  function renderSky() {
    if (skyTransitionT >= 1) {
      drawSkyGradient(targetSkyPalette);
    } else {
      // Draw old sky
      drawSkyGradient(currentSkyPalette);
      // Draw new sky on top with alpha
      ctx.save();
      ctx.globalAlpha = skyTransitionT;
      drawSkyGradient(targetSkyPalette);
      ctx.restore();
    }
  }

  function transitionSkyTo(palette) {
    currentSkyPalette = targetSkyPalette;
    targetSkyPalette = palette;
    skyTransitionT = 0;
  }

  // ===================================================================
  // CELESTIAL BODIES — Sun & Moon
  // ===================================================================
  function drawSun(x, y, radius) {
    // Glow
    const glow = ctx.createRadialGradient(x, y, radius * 0.3, x, y, radius * 3);
    glow.addColorStop(0, 'rgba(255, 220, 80, 0.6)');
    glow.addColorStop(0.5, 'rgba(255, 180, 50, 0.15)');
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(x - radius * 3, y - radius * 3, radius * 6, radius * 6);

    // Sun body
    const sunGrad = ctx.createRadialGradient(x, y, 0, x, y, radius);
    sunGrad.addColorStop(0, '#fff8e0');
    sunGrad.addColorStop(0.5, '#ffe066');
    sunGrad.addColorStop(1, '#ffb833');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawMoon(x, y, radius) {
    // Moon glow
    const glow = ctx.createRadialGradient(x, y, radius * 0.5, x, y, radius * 3);
    glow.addColorStop(0, 'rgba(200, 210, 255, 0.25)');
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(x - radius * 3, y - radius * 3, radius * 6, radius * 6);

    // Moon body
    ctx.fillStyle = '#e8e8f0';
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();

    // Crescent shadow
    ctx.fillStyle = getSkyPalette() === SKY_DAY
      ? 'rgba(65, 155, 240, 0.9)'
      : `rgb(${targetSkyPalette[0].r}, ${targetSkyPalette[0].g}, ${targetSkyPalette[0].b})`;
    ctx.beginPath();
    ctx.arc(x + radius * 0.4, y - radius * 0.1, radius * 0.85, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawCelestialBodies() {
    ctx.save();
    const cw = canvas.width;
    const progress = periodTimer / periodDuration;

    if (currentPeriod === PERIODS.FASTING) {
      // Sun arcs across the sky
      const sunX = cw * 0.15 + progress * cw * 0.7;
      const sunY = 80 + Math.sin(progress * Math.PI) * -40 + (1 - Math.sin(progress * Math.PI)) * 60;
      drawSun(sunX, sunY, 30);
    } else if (currentPeriod === PERIODS.IFTAR) {
      // Sunset — sun sinking on the right
      const sunX = cw * 0.75 + progress * cw * 0.15;
      const sunY = 100 + progress * (canvas.height * 0.5);
      ctx.globalAlpha = Math.max(0, 1 - progress * 1.5);
      drawSun(sunX, sunY, 28);
      ctx.globalAlpha = 1;

      // Moon appearing
      if (progress > 0.3) {
        const moonAlpha = (progress - 0.3) / 0.7;
        ctx.globalAlpha = moonAlpha;
        drawMoon(cw * 0.2, 80, 20);
        ctx.globalAlpha = 1;
      }
    } else {
      // Suhoor — Moon + pre-dawn
      const moonFade = Math.min(1, 1 - progress * 0.8);
      ctx.globalAlpha = moonFade;
      drawMoon(cw * 0.3 - progress * cw * 0.1, 70, 20);
      ctx.globalAlpha = 1;

      // Hint of upcoming sun
      if (progress > 0.6) {
        const sunAlpha = (progress - 0.6) / 0.4 * 0.4;
        ctx.globalAlpha = sunAlpha;
        drawSun(cw * 0.8, canvas.height * 0.25, 25);
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();
  }

  // ===================================================================
  // PERIOD MANAGEMENT
  // ===================================================================
  function getNextPeriod() {
    switch (currentPeriod) {
      case PERIODS.FASTING: return PERIODS.IFTAR;
      case PERIODS.IFTAR: return PERIODS.SUHOOR;
      case PERIODS.SUHOOR: return PERIODS.FASTING;
    }
  }

  function setPeriod(period) {
    currentPeriod = period;
    const durations = PERIOD_DURATIONS[difficulty];

    switch (period) {
      case PERIODS.FASTING:
        periodDuration = durations.fasting;
        periodIcon.textContent = '☀️';
        periodText.textContent = 'Fasting';
        periodBanner.className = 'period-banner fasting';
        transitionSkyTo(SKY_DAY);
        stopMusic();
        showTransition('🕌', 'Fasting Begins!');
        break;
      case PERIODS.IFTAR:
        periodDuration = durations.iftar;
        periodIcon.textContent = '🌅';
        periodText.textContent = 'Iftar — Eat!';
        periodBanner.className = 'period-banner eating';
        transitionSkyTo(SKY_SUNSET);
        startMusic();
        showTransition('🍽️', 'Iftar Time!');
        break;
      case PERIODS.SUHOOR:
        periodDuration = durations.suhoor;
        periodIcon.textContent = '🌙';
        periodText.textContent = 'Suhoor — Eat!';
        periodBanner.className = 'period-banner eating';
        transitionSkyTo(SKY_DAWN);
        startMusic();
        showTransition('🥣', 'Suhoor Time!');
        break;
    }

    periodTimer = 0;
  }

  function showTransition(emoji, text) {
    transitionEmoji.textContent = emoji;
    transitionText.textContent = text;
    periodTransition.classList.remove('hidden');
    periodTransition.classList.add('visible');

    setTimeout(() => {
      periodTransition.classList.remove('visible');
      periodTransition.classList.add('hidden');
    }, 2000);
  }

  function updatePeriod(dt) {
    periodTimer += dt;

    // Update timer bar
    const progress = Math.max(0, 1 - periodTimer / periodDuration);
    periodTimerFill.style.width = (progress * 100) + '%';

    // Check for period end
    if (periodTimer >= periodDuration) {
      const next = getNextPeriod();
      // Level up when completing a full cycle (after suhoor)
      if (currentPeriod === PERIODS.SUHOOR) {
        level++;
        levelDisplay.textContent = level;
        spawnScoreParticle(canvas.width / 2, canvas.height / 2 - 40, '⬆️ Level ' + level + '!');
      }
      setPeriod(next);
    }
  }

  // ===================================================================
  // HEALTH BAR
  // ===================================================================
  function updateHealthBar() {
    const pct = Math.max(0, Math.min(100, health));
    healthBarFill.style.width = pct + '%';

    healthBarFill.classList.remove('healthy', 'warning', 'critical');
    if (pct > 60) {
      healthBarFill.classList.add('healthy');
    } else if (pct > 30) {
      healthBarFill.classList.add('warning');
    } else {
      healthBarFill.classList.add('critical');
    }
  }

  // ===================================================================
  // DRAW PLAYER
  // ===================================================================
  function drawPlayer() {
    const cx = player.x + player.width / 2;
    const baseY = player.y;

    // Shadow
    ctx.save();
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(cx, baseY + player.height + 4, 28, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Body (thobe)
    const bodyGrad = ctx.createLinearGradient(cx - 18, baseY + 22, cx + 18, baseY + player.height);
    bodyGrad.addColorStop(0, '#e8e8f0');
    bodyGrad.addColorStop(1, '#c8c8d8');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 16, baseY + 26);
    ctx.lineTo(cx + 16, baseY + 26);
    ctx.lineTo(cx + 20, baseY + player.height);
    ctx.lineTo(cx - 20, baseY + player.height);
    ctx.closePath();
    ctx.fill();

    // Arms
    ctx.strokeStyle = '#c8c8d8';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 14, baseY + 32);
    ctx.lineTo(cx - 26, baseY + 48);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 14, baseY + 32);
    ctx.lineTo(cx + 26, baseY + 48);
    ctx.stroke();

    // Head
    ctx.fillStyle = '#d4a574';
    ctx.beginPath();
    ctx.arc(cx, baseY + 16, 14, 0, Math.PI * 2);
    ctx.fill();

    // Beard
    ctx.fillStyle = '#2a2a2a';
    ctx.beginPath();
    ctx.moveTo(cx - 9, baseY + 20);
    ctx.quadraticCurveTo(cx - 10, baseY + 32, cx, baseY + 34);
    ctx.quadraticCurveTo(cx + 10, baseY + 32, cx + 9, baseY + 20);
    ctx.fill();

    // Eyes
    ctx.fillStyle = '#1a1a2e';
    ctx.beginPath();
    ctx.arc(cx - 5, baseY + 13, 2, 0, Math.PI * 2);
    ctx.arc(cx + 5, baseY + 13, 2, 0, Math.PI * 2);
    ctx.fill();

    // Smile
    ctx.strokeStyle = '#1a1a2e';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, baseY + 18, 4, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();

    // Topi
    const topiGrad = ctx.createLinearGradient(cx - 14, baseY - 2, cx + 14, baseY + 10);
    topiGrad.addColorStop(0, '#f5f5f5');
    topiGrad.addColorStop(1, '#e0e0e0');
    ctx.fillStyle = topiGrad;
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 6, 15, 8, 0, Math.PI, 0);
    ctx.closePath();
    ctx.fill();

    // Topi pattern
    ctx.strokeStyle = 'rgba(200, 180, 130, 0.5)';
    ctx.lineWidth = 0.8;
    for (let i = -10; i <= 10; i += 5) {
      ctx.beginPath();
      ctx.moveTo(cx + i, baseY + 5);
      ctx.lineTo(cx + i * 0.6, baseY - 1);
      ctx.stroke();
    }

    // Topi border
    ctx.strokeStyle = '#c4b078';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 6, 15, 3, 0, Math.PI, 0);
    ctx.stroke();

    // During eating period, draw a subtle green aura
    if (isEatingPeriod()) {
      ctx.save();
      ctx.globalAlpha = 0.15 + Math.sin(Date.now() / 300) * 0.08;
      const aura = ctx.createRadialGradient(cx, baseY + 36, 10, cx, baseY + 36, 55);
      aura.addColorStop(0, 'rgba(34, 197, 94, 0.4)');
      aura.addColorStop(1, 'transparent');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, baseY + 36, 55, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // ===================================================================
  // FOOD
  // ===================================================================
  function spawnFood() {
    const settings = DIFFICULTY_SETTINGS[difficulty];
    if (foodItems.length >= settings.maxItems) return;

    const emoji = FOOD_EMOJIS[Math.floor(Math.random() * FOOD_EMOJIS.length)];
    const size = 28 + Math.random() * 16;
    const x = Math.random() * (canvas.width - size * 2) + size;
    const speed = settings.baseSpeed + (level - 1) * settings.speedInc + Math.random() * 0.8;
    const wobbleSpeed = 1 + Math.random() * 2;
    const wobbleAmount = 15 + Math.random() * 25;

    foodItems.push({
      x, y: -size,
      size, emoji, speed,
      wobbleSpeed, wobbleAmount,
      wobbleOffset: Math.random() * Math.PI * 2,
      rotation: 0,
      rotSpeed: (Math.random() - 0.5) * 2,
      baseX: x,
    });
  }

  // ===================================================================
  // BURKHA CHARACTERS (falling collectibles)
  // ===================================================================
  function spawnBurkha() {
    const size = 50;
    const x = Math.random() * (canvas.width - size * 2) + size;
    const settings = DIFFICULTY_SETTINGS[difficulty];
    const speed = settings.baseSpeed * 0.7 + Math.random() * 0.5;

    burkhaItems.push({
      x, y: -size,
      size,
      speed,
      baseX: x,
      wobbleOffset: Math.random() * Math.PI * 2,
      wobbleSpeed: 0.8 + Math.random() * 1.2,
      wobbleAmount: 20 + Math.random() * 15,
      bobOffset: Math.random() * Math.PI * 2,
    });
  }

  function drawBurkhaCharacter(x, y, size, bobPhase) {
    ctx.save();
    const cx = x;
    const baseY = y - size / 2;
    const scale = size / 50; // normalize to a 50px reference
    const bob = Math.sin(bobPhase) * 2;

    ctx.translate(0, bob);

    // Glow aura (pink/purple)
    ctx.globalAlpha = 0.2 + Math.sin(Date.now() / 400) * 0.1;
    const aura = ctx.createRadialGradient(cx, baseY + 20 * scale, 5, cx, baseY + 20 * scale, 35 * scale);
    aura.addColorStop(0, 'rgba(219, 112, 219, 0.4)');
    aura.addColorStop(1, 'transparent');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, baseY + 20 * scale, 35 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Body (burkha/abaya - flowing dark garment)
    const bodyGrad = ctx.createLinearGradient(cx - 14 * scale, baseY + 10 * scale, cx + 14 * scale, baseY + 48 * scale);
    bodyGrad.addColorStop(0, '#1a1a2e');
    bodyGrad.addColorStop(1, '#0f0f1e');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 14 * scale, baseY + 14 * scale);
    ctx.lineTo(cx + 14 * scale, baseY + 14 * scale);
    ctx.lineTo(cx + 18 * scale, baseY + 48 * scale);
    ctx.lineTo(cx - 18 * scale, baseY + 48 * scale);
    ctx.closePath();
    ctx.fill();

    // Head covering (hijab)
    ctx.fillStyle = '#1a1a2e';
    ctx.beginPath();
    ctx.arc(cx, baseY + 10 * scale, 12 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Face (niqab opening - just eyes visible)
    ctx.fillStyle = '#d4a574';
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 10 * scale, 8 * scale, 4 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eyes
    ctx.fillStyle = '#1a1a2e';
    ctx.beginPath();
    ctx.arc(cx - 3 * scale, baseY + 10 * scale, 1.8 * scale, 0, Math.PI * 2);
    ctx.arc(cx + 3 * scale, baseY + 10 * scale, 1.8 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Eye sparkle
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(cx - 2.2 * scale, baseY + 9.2 * scale, 0.6 * scale, 0, Math.PI * 2);
    ctx.arc(cx + 3.8 * scale, baseY + 9.2 * scale, 0.6 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Heart icon floating above
    ctx.font = `${14 * scale}px serif`;
    ctx.textAlign = 'center';
    ctx.fillText('💕', cx, baseY - 4 * scale);

    ctx.restore();
  }

  // ===================================================================
  // CHILDREN (auto-playing bots)
  // ===================================================================
  function spawnChild() {
    const childWidth = 36;
    const childHeight = 48;
    const childX = player.x + (Math.random() - 0.5) * 100;

    children.push({
      x: Math.max(childWidth, Math.min(canvas.width - childWidth, childX)),
      y: canvas.height - childHeight - 50,
      width: childWidth,
      height: childHeight,
      speed: 180 + Math.random() * 80,
      targetX: null,
      idleTimer: 0,
      collectCooldown: 0,
      bobPhase: Math.random() * Math.PI * 2,
      // Randomize appearance
      skinTone: ['#d4a574', '#c69c6d', '#8d6e4c', '#b08968'][Math.floor(Math.random() * 4)],
      topiColor: ['#f5f5f5', '#e8d5b7', '#c4dce8', '#d4e8c4'][Math.floor(Math.random() * 4)],
    });

    childrenDisplay.textContent = children.length;
  }

  function drawChild(child) {
    const cx = child.x + child.width / 2;
    const baseY = child.y;
    const bob = Math.sin(child.bobPhase) * 2;
    const s = 0.65; // scale factor (smaller than player)

    ctx.save();
    ctx.translate(0, bob);

    // Shadow
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(cx, baseY + child.height + 3, 18, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Body (small thobe)
    const bodyGrad = ctx.createLinearGradient(cx - 10, baseY + 14, cx + 10, baseY + child.height);
    bodyGrad.addColorStop(0, '#e8e8f0');
    bodyGrad.addColorStop(1, '#d0d0e0');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 10, baseY + 17);
    ctx.lineTo(cx + 10, baseY + 17);
    ctx.lineTo(cx + 13, baseY + child.height);
    ctx.lineTo(cx - 13, baseY + child.height);
    ctx.closePath();
    ctx.fill();

    // Arms
    ctx.strokeStyle = '#d0d0e0';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 9, baseY + 22);
    ctx.lineTo(cx - 17, baseY + 32);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 9, baseY + 22);
    ctx.lineTo(cx + 17, baseY + 32);
    ctx.stroke();

    // Head
    ctx.fillStyle = child.skinTone;
    ctx.beginPath();
    ctx.arc(cx, baseY + 10, 9, 0, Math.PI * 2);
    ctx.fill();

    // Eyes (big cute eyes)
    ctx.fillStyle = '#1a1a2e';
    ctx.beginPath();
    ctx.arc(cx - 3, baseY + 9, 1.8, 0, Math.PI * 2);
    ctx.arc(cx + 3, baseY + 9, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // Eye sparkles
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(cx - 2.3, baseY + 8.3, 0.7, 0, Math.PI * 2);
    ctx.arc(cx + 3.7, baseY + 8.3, 0.7, 0, Math.PI * 2);
    ctx.fill();

    // Smile
    ctx.strokeStyle = '#1a1a2e';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(cx, baseY + 12, 3, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();

    // Small topi
    ctx.fillStyle = child.topiColor;
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 4, 10, 5, 0, Math.PI, 0);
    ctx.closePath();
    ctx.fill();

    // Topi border
    ctx.strokeStyle = 'rgba(180, 160, 120, 0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 4, 10, 2, 0, Math.PI, 0);
    ctx.stroke();

    ctx.restore();
  }

  function updateChildren(dt) {
    for (const child of children) {
      child.bobPhase += dt * 5;
      child.collectCooldown = Math.max(0, child.collectCooldown - dt);

      // Find nearest food item to chase
      let nearestFood = null;
      let nearestDist = Infinity;
      for (const food of foodItems) {
        // Only chase food that's within the lower portion of the screen
        if (food.y < canvas.height * 0.4) continue;
        const dx = food.x - (child.x + child.width / 2);
        const dy = food.y - (child.y + child.height / 2);
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < nearestDist) {
          nearestDist = dist;
          nearestFood = food;
        }
      }

      if (nearestFood && nearestDist < 300) {
        // Move toward food
        const dx = nearestFood.x - (child.x + child.width / 2);
        if (Math.abs(dx) > 5) {
          child.x += Math.sign(dx) * child.speed * dt;
        }
      } else {
        // Idle wandering
        child.idleTimer += dt;
        if (child.idleTimer > 2) {
          child.idleTimer = 0;
          child.targetX = Math.random() * (canvas.width - child.width * 2) + child.width;
        }
        if (child.targetX !== null) {
          const dx = child.targetX - child.x;
          if (Math.abs(dx) > 5) {
            child.x += Math.sign(dx) * child.speed * 0.5 * dt;
          } else {
            child.targetX = null;
          }
        }
      }

      // Clamp position
      child.x = Math.max(0, Math.min(canvas.width - child.width, child.x));

      // Check collision with food
      if (child.collectCooldown <= 0) {
        for (let i = foodItems.length - 1; i >= 0; i--) {
          const food = foodItems[i];
          const fc = { x: food.x, y: food.y };
          const cc = { x: child.x + child.width / 2, y: child.y + child.height / 2 };
          const dist = Math.sqrt((fc.x - cc.x) ** 2 + (fc.y - cc.y) ** 2);

          if (dist < child.width / 2 + food.size / 2) {
            if (isEatingPeriod()) {
              // Child eats during eating period — bonus score
              score += 10;
              scoreDisplay.textContent = score;
              spawnParticles(food.x, food.y, food.emoji, '#22c55e');
              spawnScoreParticle(food.x, food.y - 20, '+10 👶');
              playCollectSound();
            } else {
              // Child accidentally touches food during fasting — small penalty
              score = Math.max(0, score - 2);
              scoreDisplay.textContent = score;
              spawnParticles(food.x, food.y, food.emoji, '#fbbf24');
            }
            foodItems.splice(i, 1);
            child.collectCooldown = 0.3;
            break;
          }
        }
      }
    }
  }

  function updateBrideDisplay() {
    const filled = collectedBrides % 3;
    const hearts = '💚'.repeat(filled) + '🤍'.repeat(3 - filled);
    brideDisplay.textContent = hearts;
  }

  // ===================================================================
  // PARTICLES
  // ===================================================================
  function spawnParticles(x, y, emoji, color) {
    for (let i = 0; i < 8; i++) {
      particles.push({
        x, y,
        vx: (Math.random() - 0.5) * 6,
        vy: -Math.random() * 5 - 2,
        life: 1,
        decay: 0.02 + Math.random() * 0.02,
        emoji: emoji,
        size: 12 + Math.random() * 10,
        rotation: Math.random() * Math.PI * 2,
      });
    }
    // Colored sparkles
    for (let i = 0; i < 6; i++) {
      particles.push({
        x, y,
        vx: (Math.random() - 0.5) * 8,
        vy: -Math.random() * 6 - 1,
        life: 1,
        decay: 0.03 + Math.random() * 0.02,
        size: 3 + Math.random() * 4,
        isSparkle: true,
        color: color || '#f5c842',
      });
    }
  }

  function spawnScoreParticle(x, y, text) {
    particles.push({
      x, y,
      vx: 0,
      vy: -1.5,
      life: 1,
      decay: 0.012,
      text: text,
      size: 20,
      isText: true,
    });
  }

  // ===================================================================
  // COLLISION
  // ===================================================================
  function checkCollision(food) {
    const foodCx = food.x;
    const foodCy = food.y;
    const foodR = food.size / 2 - 4;

    const px = player.x;
    const py = player.y;
    const pw = player.width;
    const ph = player.height;

    const closestX = Math.max(px, Math.min(foodCx, px + pw));
    const closestY = Math.max(py, Math.min(foodCy, py + ph));
    const dx = foodCx - closestX;
    const dy = foodCy - closestY;
    return (dx * dx + dy * dy) < (foodR * foodR);
  }

  // ===================================================================
  // MOSQUE SILHOUETTE
  // ===================================================================
  function drawMosqueSilhouette() {
    ctx.save();
    const isDayish = currentPeriod === PERIODS.FASTING;
    ctx.fillStyle = isDayish ? 'rgba(0, 0, 0, 0.08)' : 'rgba(10, 10, 30, 0.5)';
    const baseY = canvas.height - 16;
    const midX = canvas.width / 2;

    ctx.beginPath();
    ctx.moveTo(midX - 80, baseY);
    ctx.quadraticCurveTo(midX, baseY - 90, midX + 80, baseY);
    ctx.fill();

    ctx.fillRect(midX - 120, baseY - 100, 14, 100);
    ctx.beginPath();
    ctx.moveTo(midX - 124, baseY - 100);
    ctx.lineTo(midX - 113, baseY - 120);
    ctx.lineTo(midX - 102, baseY - 100);
    ctx.fill();

    ctx.fillRect(midX + 106, baseY - 100, 14, 100);
    ctx.beginPath();
    ctx.moveTo(midX + 102, baseY - 100);
    ctx.lineTo(midX + 113, baseY - 120);
    ctx.lineTo(midX + 124, baseY - 100);
    ctx.fill();

    // Crescent on dome
    const crescentAlpha = isDayish ? 0.15 : 0.35;
    ctx.fillStyle = `rgba(245, 200, 66, ${crescentAlpha})`;
    ctx.beginPath();
    ctx.arc(midX, baseY - 85, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isDayish ? 'rgba(110, 190, 250, 0.9)' : ctx.fillStyle;
    if (!isDayish) ctx.fillStyle = `rgba(${targetSkyPalette[0].r}, ${targetSkyPalette[0].g}, ${targetSkyPalette[0].b}, 0.9)`;
    ctx.beginPath();
    ctx.arc(midX + 4, baseY - 85, 7, 0, Math.PI * 2);
    ctx.fill();

    // Stars on minarets
    ctx.fillStyle = `rgba(245, 200, 66, ${isDayish ? 0.1 : 0.3})`;
    ctx.beginPath();
    ctx.arc(midX - 113, baseY - 118, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(midX + 113, baseY - 118, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // ===================================================================
  // GROUND
  // ===================================================================
  function drawGround() {
    ctx.save();
    const isDayish = currentPeriod === PERIODS.FASTING;
    // Ground area
    ctx.fillStyle = isDayish ? 'rgba(180, 160, 120, 0.15)' : 'rgba(20, 25, 50, 0.3)';
    ctx.fillRect(0, canvas.height - 18, canvas.width, 18);

    // Ground line
    ctx.strokeStyle = isDayish ? 'rgba(200, 180, 100, 0.2)' : 'rgba(245, 200, 66, 0.15)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, canvas.height - 18);
    ctx.lineTo(canvas.width, canvas.height - 18);
    ctx.stroke();
    ctx.restore();
  }

  // ===================================================================
  // UPDATE
  // ===================================================================
  function update(dt) {
    if (paused) return;

    const settings = DIFFICULTY_SETTINGS[difficulty];

    // Update period
    updatePeriod(dt);

    // Update sky transition
    updateSkyTransition(dt);

    // Player movement
    player.dx = 0;
    if (keys['ArrowLeft'] || keys['a'] || keys['A']) player.dx = -1;
    if (keys['ArrowRight'] || keys['d'] || keys['D']) player.dx = 1;
    player.x += player.dx * player.speed * dt;
    player.x = Math.max(0, Math.min(canvas.width - player.width, player.x));

    // Spawn food
    spawnTimer += dt * 1000;
    const interval = Math.max(300, settings.spawnInterval - (level - 1) * 40);
    if (spawnTimer >= interval) {
      spawnTimer = 0;
      spawnFood();
    }

    // Spawn burkha characters
    burkhaSpawnTimer += dt * 1000;
    if (burkhaSpawnTimer >= BURKHA_SPAWN_INTERVAL) {
      burkhaSpawnTimer = 0;
      spawnBurkha();
    }

    // Update burkha items
    for (let i = burkhaItems.length - 1; i >= 0; i--) {
      const b = burkhaItems[i];
      b.y += b.speed * (60 * dt);
      b.wobbleOffset += b.wobbleSpeed * dt;
      b.x = b.baseX + Math.sin(b.wobbleOffset) * b.wobbleAmount;
      b.bobOffset += dt * 3;

      // Off screen
      if (b.y > canvas.height + 60) {
        burkhaItems.splice(i, 1);
        continue;
      }

      // Collision with player
      const bCx = b.x;
      const bCy = b.y;
      const bR = b.size / 2;
      const px = player.x;
      const py = player.y;
      const pw = player.width;
      const ph = player.height;
      const closestX = Math.max(px, Math.min(bCx, px + pw));
      const closestY = Math.max(py, Math.min(bCy, py + ph));
      const dx = bCx - closestX;
      const dy = bCy - closestY;

      if ((dx * dx + dy * dy) < (bR * bR)) {
        burkhaItems.splice(i, 1);
        collectedBrides++;
        updateBrideDisplay();
        score += 25;
        scoreDisplay.textContent = score;
        spawnParticles(bCx, bCy, '💕', '#db70db');
        spawnScoreParticle(bCx, bCy - 30, '💕 +25');
        playCollectSound();

        // Check if we should spawn a child
        if (collectedBrides % 3 === 0) {
          spawnChild();
          showTransition('👶', 'A child is born!');
          spawnScoreParticle(canvas.width / 2, canvas.height / 2 + 40, '🎉 New family member!');
        }
      }
    }

    // Score over time
    scoreTimer += dt * 1000;
    if (scoreTimer >= 100) {
      scoreTimer = 0;
      score += 1;
      scoreDisplay.textContent = score;
    }

    // Slow health drain during fasting (hunger)
    if (currentPeriod === PERIODS.FASTING) {
      health -= dt * 0.8; // very slow drain
      if (health <= 0) {
        health = 0;
        updateHealthBar();
        endGame();
        return;
      }
    }

    // Update food
    for (let i = foodItems.length - 1; i >= 0; i--) {
      const food = foodItems[i];
      food.y += food.speed * (60 * dt);
      food.wobbleOffset += food.wobbleSpeed * dt;
      food.x = food.baseX + Math.sin(food.wobbleOffset) * food.wobbleAmount;
      food.rotation += food.rotSpeed * dt;

      // Off screen
      if (food.y > canvas.height + 50) {
        foodItems.splice(i, 1);
        if (!isEatingPeriod()) {
          score += 5; // bonus for dodging during fasting
          scoreDisplay.textContent = score;
        }
        continue;
      }

      // Collision
      if (checkCollision(food)) {
        if (isEatingPeriod()) {
          // EATING PERIOD — Collect food = heal + score
          health = Math.min(maxHealth, health + settings.healAmount);
          score += 15;
          scoreDisplay.textContent = score;
          updateHealthBar();
          spawnParticles(food.x, food.y, food.emoji, '#22c55e');
          spawnScoreParticle(food.x, food.y - 20, '+' + settings.healAmount + ' ❤️');
          playCollectSound();

          gameScreen.classList.remove('heal-flash');
          void gameScreen.offsetWidth; // trigger reflow
          gameScreen.classList.add('heal-flash');
          setTimeout(() => gameScreen.classList.remove('heal-flash'), 400);
        } else {
          // FASTING PERIOD — Getting hit = damage
          health -= settings.hitDamage;
          updateHealthBar();
          spawnParticles(food.x, food.y, food.emoji, '#ef4444');
          playHitSound();

          gameScreen.classList.remove('hit-flash');
          void gameScreen.offsetWidth;
          gameScreen.classList.add('hit-flash');
          setTimeout(() => gameScreen.classList.remove('hit-flash'), 400);

          if (health <= 0) {
            health = 0;
            updateHealthBar();
            endGame();
            return;
          }
        }
        foodItems.splice(i, 1);
      }
    }

    updateHealthBar();

    // Update children
    updateChildren(dt);

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      if (!p.isText) p.vy += 0.15;
      p.life -= p.decay;
      if (p.life <= 0) particles.splice(i, 1);
    }
  }

  // ===================================================================
  // RENDER
  // ===================================================================
  function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Sky
    renderSky();

    // Stars (only during night-ish periods, faded during day)
    const starsEl = document.getElementById('stars-game');
    if (starsEl) {
      starsEl.style.opacity = currentPeriod === PERIODS.FASTING ? '0.1' : '0.7';
    }

    // Celestial bodies
    drawCelestialBodies();

    // Mosque silhouette
    drawMosqueSilhouette();

    // Ground
    drawGround();

    // Ensure clean state for food rendering
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000000';
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;

    // Food items
    for (const food of foodItems) {
      ctx.save();
      ctx.translate(food.x, food.y);
      ctx.rotate(food.rotation);
      ctx.font = `${food.size}px serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Glow — green during eating, orange during fasting
      if (isEatingPeriod()) {
        ctx.shadowColor = 'rgba(34, 197, 94, 0.4)';
      } else {
        ctx.shadowColor = 'rgba(255, 100, 50, 0.3)';
      }
      ctx.shadowBlur = 12;

      ctx.fillText(food.emoji, 0, 0);
      ctx.restore();
    }

    // Burkha characters
    for (const b of burkhaItems) {
      drawBurkhaCharacter(b.x, b.y, b.size, b.bobOffset);
    }

    // Player
    drawPlayer();

    // Children
    for (const child of children) {
      drawChild(child);
    }

    // Particles
    for (const p of particles) {
      ctx.save();
      ctx.globalAlpha = p.life;
      if (p.isText) {
        ctx.font = `bold ${p.size}px 'Outfit', sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#f5c842';
        ctx.shadowColor = 'rgba(245, 200, 66, 0.5)';
        ctx.shadowBlur = 15;
        ctx.fillText(p.text, p.x, p.y);
      } else if (p.isSparkle) {
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.font = `${p.size}px serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(p.emoji, 0, 0);
      }
      ctx.restore();
    }
  }

  // ===================================================================
  // GAME LOOP
  // ===================================================================
  function gameLoop(timestamp) {
    if (!gameRunning) return;

    const dt = Math.min((timestamp - lastTime) / 1000, 0.05);
    lastTime = timestamp;

    update(dt);
    render();

    animFrame = requestAnimationFrame(gameLoop);
  }

  // ===================================================================
  // GAME CONTROLS
  // ===================================================================
  function startGame() {
    initAudio();

    score = 0;
    health = maxHealth;
    level = 1;
    foodItems = [];
    particles = [];
    burkhaItems = [];
    collectedBrides = 0;
    children = [];
    burkhaSpawnTimer = 0;
    spawnTimer = 0;
    scoreTimer = 0;
    paused = false;

    scoreDisplay.textContent = '0';
    levelDisplay.textContent = '1';
    childrenDisplay.textContent = '0';
    updateBrideDisplay();
    updateHealthBar();

    player.x = canvas.width / 2 - player.width / 2;
    player.y = canvas.height - player.height - 50;

    // Start with fasting
    currentSkyPalette = SKY_NIGHT;
    targetSkyPalette = SKY_DAY;
    skyTransitionT = 0;
    setPeriod(PERIODS.FASTING);

    showScreen(gameScreen);
    gameRunning = true;
    lastTime = performance.now();
    animFrame = requestAnimationFrame(gameLoop);
  }

  function endGame() {
    gameRunning = false;
    if (animFrame) cancelAnimationFrame(animFrame);
    stopMusic();

    if (score > highScore) {
      highScore = score;
      localStorage.setItem('ramadanDodgeHigh', highScore.toString());
    }

    finalScoreEl.textContent = score;
    highScoreEl.textContent = highScore;
    showScreen(gameoverScreen);
  }

  function togglePause() {
    paused = !paused;
    pauseOverlay.classList.toggle('hidden', !paused);
    if (paused) {
      stopMusic();
    } else {
      lastTime = performance.now();
      if (isEatingPeriod()) startMusic();
    }
  }

  function showScreen(screen) {
    [startScreen, gameScreen, gameoverScreen].forEach(s => s.classList.remove('active'));
    screen.classList.add('active');
  }

  // --- BUTTON EVENTS ---
  document.getElementById('start-btn').addEventListener('click', startGame);
  document.getElementById('restart-btn').addEventListener('click', startGame);
  document.getElementById('menu-btn').addEventListener('click', () => {
    stopMusic();
    showScreen(startScreen);
  });
  document.getElementById('resume-btn').addEventListener('click', togglePause);

  // Difficulty buttons
  document.querySelectorAll('.diff-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.diff-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      difficulty = btn.dataset.diff;
    });
  });
})();
