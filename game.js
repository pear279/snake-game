(function () {
  // ── Audio helper (Web Audio API) ──
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  let audioCtx = null;
  function ensureAudio() {
    if (!audioCtx) audioCtx = new AudioCtx();
  }
  function playTone(freq, duration, type, vol) {
    try {
      ensureAudio();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type || "square";
      osc.frequency.value = freq;
      gain.gain.value = vol || 0.08;
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch (_) { /* silent fallback */ }
  }
  function sfxEat() { playTone(520, 0.08, "square", 0.07); }
  function sfxDie() { playTone(180, 0.3, "sawtooth", 0.1); }
  function sfxLevelUp() { playTone(660, 0.1, "square", 0.06); setTimeout(() => playTone(880, 0.15, "square", 0.06), 100); }

  // ── Canvas setup ──
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const gridSize = 20;
  const tileCount = 20; // 20×20 grid

  // Fixed logical resolution; CSS handles responsive scaling
  canvas.width = tileCount * gridSize;
  canvas.height = tileCount * gridSize;

  // ── Game state ──
  let snake = [{ x: 10, y: 10 }];
  let food = { x: 15, y: 15 };
  let dx = 0;
  let dy = 0;
  let score = 0;
  let level = 1;
  let gameLoop = null;
  let gameOver = false;
  let paused = false;
  let started = false;
  const baseSpeed = 120;
  let foodPulse = 0; // animation counter for food
  let scorePopTimer = 0;

  // ── High score (localStorage) ──
  let highScore = parseInt(localStorage.getItem("snakeHighScore") || "0", 10);

  // ── DOM refs ──
  const scoreEl = document.getElementById("score");
  const levelEl = document.getElementById("level");
  const highScoreEl = document.getElementById("highScore");
  const finalScoreEl = document.getElementById("finalScore");
  const finalHighScoreEl = document.getElementById("finalHighScore");
  const newRecordEl = document.getElementById("newRecord");
  const gameOverEl = document.getElementById("gameOver");
  const startOverlayEl = document.getElementById("startOverlay");
  const pauseOverlayEl = document.getElementById("pauseOverlay");
  const restartBtn = document.getElementById("restartBtn");

  highScoreEl.textContent = highScore;

  // ── Food placement ──
  function randomFood() {
    let newFood;
    let attempts = 0;
    do {
      newFood = {
        x: Math.floor(Math.random() * tileCount),
        y: Math.floor(Math.random() * tileCount)
      };
      attempts++;
    } while (snake.some((s) => s.x === newFood.x && s.y === newFood.y) && attempts < 100);
    food.x = newFood.x;
    food.y = newFood.y;
  }

  // ── Drawing ──
  function drawGrid() {
    ctx.strokeStyle = "rgba(0, 255, 136, 0.04)";
    ctx.lineWidth = 0.5;
    for (let i = 0; i <= tileCount; i++) {
      ctx.beginPath();
      ctx.moveTo(i * gridSize, 0);
      ctx.lineTo(i * gridSize, canvas.height);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * gridSize);
      ctx.lineTo(canvas.width, i * gridSize);
      ctx.stroke();
    }
  }

  function drawSnake() {
    snake.forEach((seg, i) => {
      const x = seg.x * gridSize;
      const y = seg.y * gridSize;
      const r = 4; // corner radius

      // Gradient from head to tail
      const ratio = i / Math.max(snake.length - 1, 1);
      const g = Math.round(255 - ratio * 80);
      const b = Math.round(136 - ratio * 40);
      ctx.fillStyle = `rgb(0, ${g}, ${b})`;

      // Rounded rect
      ctx.beginPath();
      ctx.moveTo(x + 1 + r, y + 1);
      ctx.lineTo(x + gridSize - 1 - r, y + 1);
      ctx.quadraticCurveTo(x + gridSize - 1, y + 1, x + gridSize - 1, y + 1 + r);
      ctx.lineTo(x + gridSize - 1, y + gridSize - 1 - r);
      ctx.quadraticCurveTo(x + gridSize - 1, y + gridSize - 1, x + gridSize - 1 - r, y + gridSize - 1);
      ctx.lineTo(x + 1 + r, y + gridSize - 1);
      ctx.quadraticCurveTo(x + 1, y + gridSize - 1, x + 1, y + gridSize - 1 - r);
      ctx.lineTo(x + 1, y + 1 + r);
      ctx.quadraticCurveTo(x + 1, y + 1, x + 1 + r, y + 1);
      ctx.closePath();
      ctx.fill();

      // Head eyes
      if (i === 0) {
        ctx.fillStyle = "#fff";
        const eyeSize = 3;
        let ex1, ey1, ex2, ey2;
        const cx = x + gridSize / 2;
        const cy = y + gridSize / 2;
        if (dx === 1) { ex1 = cx + 4; ey1 = cy - 4; ex2 = cx + 4; ey2 = cy + 4; }
        else if (dx === -1) { ex1 = cx - 4; ey1 = cy - 4; ex2 = cx - 4; ey2 = cy + 4; }
        else if (dy === -1) { ex1 = cx - 4; ey1 = cy - 4; ex2 = cx + 4; ey2 = cy - 4; }
        else if (dy === 1) { ex1 = cx - 4; ey1 = cy + 4; ex2 = cx + 4; ey2 = cy + 4; }
        else { ex1 = cx + 4; ey1 = cy - 4; ex2 = cx + 4; ey2 = cy + 4; } // default right
        ctx.beginPath();
        ctx.arc(ex1, ey1, eyeSize, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ex2, ey2, eyeSize, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  function drawFood() {
    foodPulse += 0.08;
    const pulseScale = 1 + Math.sin(foodPulse) * 0.15;
    const cx = food.x * gridSize + gridSize / 2;
    const cy = food.y * gridSize + gridSize / 2;
    const baseR = gridSize / 2 - 2;
    const r = baseR * pulseScale;

    // Glow
    ctx.shadowColor = "#ff6b6b";
    ctx.shadowBlur = 12;
    ctx.fillStyle = "#ff6b6b";
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  function draw() {
    ctx.fillStyle = "#0d1b2a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    drawGrid();
    drawFood();
    drawSnake();
  }

  // ── Score animation ──
  function popScore() {
    scoreEl.classList.add("pop");
    clearTimeout(scorePopTimer);
    scorePopTimer = setTimeout(() => scoreEl.classList.remove("pop"), 200);
  }

  // ── Update ──
  function update() {
    if (gameOver || paused) return;

    const head = { x: snake[0].x + dx, y: snake[0].y + dy };

    if (head.x < 0 || head.x >= tileCount || head.y < 0 || head.y >= tileCount) {
      endGame();
      return;
    }
    if (snake.slice(1).some((s) => s.x === head.x && s.y === head.y)) {
      endGame();
      return;
    }

    snake.unshift(head);
    if (head.x === food.x && head.y === food.y) {
      const prevLevel = level;
      score += 10 * level;
      level = Math.floor(score / 50) + 1;
      scoreEl.textContent = score;
      levelEl.textContent = level;
      popScore();
      sfxEat();
      if (level > prevLevel) sfxLevelUp();
      randomFood();
    } else {
      snake.pop();
    }

    draw();
  }

  // ── End game ──
  function endGame() {
    gameOver = true;
    if (gameLoop) clearInterval(gameLoop);
    sfxDie();

    const isNewRecord = score > highScore;
    if (isNewRecord) {
      highScore = score;
      localStorage.setItem("snakeHighScore", highScore);
      highScoreEl.textContent = highScore;
    }

    finalScoreEl.textContent = score;
    finalHighScoreEl.textContent = highScore;
    newRecordEl.classList.toggle("hidden", !isNewRecord);
    gameOverEl.classList.remove("hidden");
    startOverlayEl.classList.add("hidden");
    pauseOverlayEl.classList.add("hidden");
  }

  // ── Start game ──
  function startGame() {
    snake = [{ x: 10, y: 10 }];
    dx = 0;
    dy = 0;
    score = 0;
    level = 1;
    gameOver = false;
    paused = false;
    started = true;
    foodPulse = 0;
    scoreEl.textContent = "0";
    levelEl.textContent = "1";
    randomFood();
    gameOverEl.classList.add("hidden");
    startOverlayEl.classList.add("hidden");
    pauseOverlayEl.classList.add("hidden");
    if (gameLoop) clearInterval(gameLoop);
    const speed = Math.max(50, baseSpeed - (level - 1) * 8);
    gameLoop = setInterval(update, speed);
    draw();
  }

  function runLoop() {
    if (gameLoop) clearInterval(gameLoop);
    const speed = Math.max(50, baseSpeed - (level - 1) * 8);
    gameLoop = setInterval(update, speed);
  }

  // ── Keyboard controls ──
  document.addEventListener("keydown", (e) => {
    if (startOverlayEl.classList.contains("hidden") === false) {
      e.preventDefault();
      if (e.code === "ArrowRight" || e.code === "KeyD") { dx = 1; dy = 0; }
      else if (e.code === "ArrowLeft" || e.code === "KeyA") { dx = -1; dy = 0; }
      else if (e.code === "ArrowUp" || e.code === "KeyW") { dx = 0; dy = -1; }
      else if (e.code === "ArrowDown" || e.code === "KeyS") { dx = 0; dy = 1; }
      else { dx = 1; dy = 0; }
      startGame();
      return;
    }

    if (e.code === "Space") {
      e.preventDefault();
      if (gameOver) return;
      paused = !paused;
      pauseOverlayEl.classList.toggle("hidden", !paused);
      if (!paused && !gameOver) runLoop();
      return;
    }

    if (gameOver || paused) return;

    const opposite = (dx === 1 && e.code === "ArrowLeft") || (dx === -1 && e.code === "ArrowRight") ||
      (dy === 1 && e.code === "ArrowUp") || (dy === -1 && e.code === "ArrowDown");
    if (opposite) return;

    if (e.code === "ArrowRight" || e.code === "KeyD") { dx = 1; dy = 0; }
    else if (e.code === "ArrowLeft" || e.code === "KeyA") { dx = -1; dy = 0; }
    else if (e.code === "ArrowUp" || e.code === "KeyW") { dx = 0; dy = -1; }
    else if (e.code === "ArrowDown" || e.code === "KeyS") { dx = 0; dy = 1; }
  });

  // ── Touch button controls ──
  function bindTouch(id, ddx, ddy) {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      if (!started) { dx = ddx; dy = ddy; startGame(); return; }
      if (gameOver) return;
      // Prevent opposite direction
      if (dx === -ddx && dy === -ddy && (dx !== 0 || dy !== 0)) return;
      dx = ddx;
      dy = ddy;
      if (paused) { paused = false; pauseOverlayEl.classList.add("hidden"); runLoop(); }
    });
  }
  bindTouch("btnUp", 0, -1);
  bindTouch("btnDown", 0, 1);
  bindTouch("btnLeft", -1, 0);
  bindTouch("btnRight", 1, 0);

  // ── Start overlay click ──
  startOverlayEl.addEventListener("click", () => {
    if (!started) { dx = 1; dy = 0; startGame(); }
  });

  // ── Restart button ──
  restartBtn.addEventListener("click", () => {
    startGame();
  });

  // ── Initial draw ──
  randomFood();
  draw();
  startOverlayEl.classList.remove("hidden");
})();