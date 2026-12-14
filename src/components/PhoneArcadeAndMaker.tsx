import { useEffect, useRef, useState } from 'react';
import { Gamepad2, Play, RotateCcw, Save, Trash2 } from 'lucide-react';
import { soundFX } from '../utils/audio';

export type BlockType = 'empty' | 'ground' | 'coin' | 'spike' | 'enemy' | 'flag' | 'start';

export interface SavedMarioLevel {
  id: string;
  title: string;
  grid: BlockType[][]; // 8 rows x 14 cols
  createdAt: string;
}

const ROWS = 8;
const COLS = 14;

export function createStarterMarioGrid(): BlockType[][] {
  const g: BlockType[][] = Array.from({ length: ROWS }, () =>
    Array.from({ length: COLS }, () => 'empty' as BlockType)
  );
  for (let c = 0; c < COLS; c++) {
    if (c !== 6 && c !== 7) g[7][c] = 'ground';
  }
  g[6][1] = 'start';
  g[5][4] = 'ground';
  g[5][5] = 'ground';
  g[4][4] = 'coin';
  g[4][5] = 'coin';
  g[6][6] = 'ground';
  g[6][7] = 'ground';
  g[6][9] = 'spike';
  g[6][11] = 'enemy';
  g[6][13] = 'flag';
  return g;
}

const BLOCK_META: Record<BlockType, { label: string; emoji: string; bg: string }> = {
  ground: { label: 'طوب', emoji: '🟫', bg: 'bg-amber-800 border-amber-600' },
  coin: { label: 'عملة', emoji: '🪙', bg: 'bg-yellow-500/30 border-yellow-400' },
  spike: { label: 'شوكة', emoji: '🔺', bg: 'bg-rose-600/35 border-rose-400' },
  enemy: { label: 'عدو', emoji: '👾', bg: 'bg-purple-600/40 border-purple-400' },
  flag: { label: 'علم الفوز', emoji: '🚩', bg: 'bg-emerald-600/40 border-emerald-400' },
  start: { label: 'البداية', emoji: '🏃', bg: 'bg-sky-600/40 border-sky-400' },
  empty: { label: 'مسح', emoji: '🧹', bg: 'bg-slate-900 border-slate-700' },
};

export function PhoneArcadeGames({
  highScore,
  onNewHighScore,
}: {
  highScore: number;
  onNewHighScore: (score: number) => void;
}) {
  const [selectedGame, setSelectedGame] = useState<'penalty' | 'runner' | 'fc26'>('penalty');
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [running, setRunning] = useState(false);
  const [statusText, setStatusText] = useState('اضغط ابدأ للعب!');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const jumpRequestRef = useRef(false);
  const kickRequestRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!running) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let curScore = 0;
    let curLives = 3;
    const startTs = performance.now();

    if (selectedGame === 'penalty') {
      let keeperX = 160;
      let keeperDir = 1;
      let ball: { x: number; y: number; tx: number; ty: number; active: boolean } = {
        x: 160,
        y: 195,
        tx: 160,
        ty: 195,
        active: false,
      };
      let targetX = 90 + Math.random() * 140;

      const loop = (now: number) => {
        raf = requestAnimationFrame(loop);
        const speed = 1.8 + Math.min(3.5, curScore * 0.25);
        keeperX += keeperDir * speed;
        if (keeperX > 250) {
          keeperX = 250;
          keeperDir = -1;
        } else if (keeperX < 70) {
          keeperX = 70;
          keeperDir = 1;
        }

        if (kickRequestRef.current && !ball.active) {
          ball = {
            x: 160,
            y: 195,
            tx: kickRequestRef.current.x,
            ty: kickRequestRef.current.y,
            active: true,
          };
          kickRequestRef.current = null;
          soundFX.playKick();
        }

        if (ball.active) {
          ball.x += (ball.tx - ball.x) * 0.22;
          ball.y += (ball.ty - ball.y) * 0.22;
          if (Math.hypot(ball.x - ball.tx, ball.y - ball.ty) < 6) {
            ball.active = false;
            const insideGoal = ball.tx >= 45 && ball.tx <= 275 && ball.ty >= 24 && ball.ty <= 95;
            const saved = Math.abs(ball.tx - keeperX) < 28 && ball.ty >= 30 && ball.ty <= 96;
            if (insideGoal && !saved) {
              const bonus = Math.abs(ball.tx - targetX) < 26 ? 2 : 1;
              curScore += bonus;
              setScore(curScore);
              setStatusText(bonus === 2 ? '🔥 هدف زاوية (+2)!' : '⚽ جوووول! (+1)');
              soundFX.playGoalCheer();
              if (curScore > highScore) onNewHighScore(curScore);
              targetX = 65 + Math.random() * 190;
            } else {
              curLives -= 1;
              setLives(curLives);
              setStatusText(saved ? '🧤 تصدى لها الحارس!' : '❌ خارج المرمى!');
              if (curLives <= 0) {
                setRunning(false);
                setStatusText(`انتهت المحاولات! مجموعك: ${curScore}`);
                return;
              }
            }
            ball.x = 160;
            ball.y = 195;
          }
        }

        // Draw Penalty Pitch
        ctx.fillStyle = '#064e3b';
        ctx.fillRect(0, 0, 320, 220);
        // Goal Frame
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 4;
        ctx.strokeRect(45, 22, 230, 74);
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(45, 22, 230, 74);

        // Bonus Target Ring
        ctx.beginPath();
        ctx.arc(targetX, 55, 14, 0, Math.PI * 2);
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Goalkeeper
        ctx.fillStyle = '#f97316';
        ctx.fillRect(keeperX - 18, 42, 36, 46);
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.arc(keeperX, 34, 9, 0, Math.PI * 2);
        ctx.fill();

        // Ball
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.stroke();
      };
      raf = requestAnimationFrame(loop);
    } else if (selectedGame === 'runner') {
      // 2D Mario-style Runner
      let py = 155;
      let pvy = 0;
      const groundY = 175;
      const obstacles: Array<{ x: number; w: number; h: number }> = [{ x: 340, w: 22, h: 28 }];
      const coins: Array<{ x: number; y: number; taken: boolean }> = [{ x: 250, y: 120, taken: false }];
      let spawnTimer = 0;

      const loop = (now: number) => {
        raf = requestAnimationFrame(loop);
        const worldSpeed = 3.2 + Math.min(3.5, (now - startTs) / 10000);

        if (jumpRequestRef.current && py >= groundY - 2) {
          pvy = -9.6;
          soundFX.playClick();
        }
        jumpRequestRef.current = false;

        pvy += 0.52;
        py += pvy;
        if (py > groundY) {
          py = groundY;
          pvy = 0;
        }

        spawnTimer += 1;
        if (spawnTimer % 65 === 0) {
          obstacles.push({ x: 330, w: 18 + Math.random() * 14, h: 22 + Math.random() * 18 });
        }
        if (spawnTimer % 48 === 0) {
          coins.push({ x: 330, y: 105 + Math.random() * 45, taken: false });
        }

        ctx.fillStyle = '#0c4a6e';
        ctx.fillRect(0, 0, 320, 220);
        ctx.fillStyle = '#15803d';
        ctx.fillRect(0, groundY + 20, 320, 40);

        // Player
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(48, py - 8, 22, 28);
        ctx.fillStyle = '#fde68a';
        ctx.fillRect(51, py - 18, 16, 12);

        for (let i = obstacles.length - 1; i >= 0; i--) {
          const ob = obstacles[i];
          ob.x -= worldSpeed;
          ctx.fillStyle = '#f43f5e';
          ctx.fillRect(ob.x, groundY + 20 - ob.h, ob.w, ob.h);
          if (ob.x < 70 && ob.x + ob.w > 48 && py + 20 > groundY + 20 - ob.h) {
            curLives -= 1;
            setLives(curLives);
            obstacles.splice(i, 1);
            setStatusText('💥 اصطدمت بعائق!');
            if (curLives <= 0) {
              setRunning(false);
              setStatusText(`انتهت اللعبة! نقاطك: ${curScore}`);
              return;
            }
          } else if (ob.x + ob.w < 0) {
            obstacles.splice(i, 1);
          }
        }

        for (let i = coins.length - 1; i >= 0; i--) {
          const c = coins[i];
          c.x -= worldSpeed;
          if (!c.taken) {
            ctx.fillStyle = '#facc15';
            ctx.beginPath();
            ctx.arc(c.x, c.y, 8, 0, Math.PI * 2);
            ctx.fill();
            if (Math.abs(c.x - 59) < 18 && Math.abs(c.y - py) < 22) {
              c.taken = true;
              curScore += 1;
              setScore(curScore);
              soundFX.playChime();
              if (curScore > highScore) onNewHighScore(curScore);
            }
          }
          if (c.x < -20) coins.splice(i, 1);
        }
      };
      raf = requestAnimationFrame(loop);
    } else if (selectedGame === 'fc26') {
      let playerX = 65;
      let playerY = 110;
      let ballX = 82;
      let ballY = 110;
      let ballVx = 0;
      let ballVy = 0;
      let oppX = 215;
      let oppY = 110;
      let keeperY = 110;
      let keeperDir = 1;
      const loop = () => {
        raf = requestAnimationFrame(loop);
        ctx.fillStyle = '#0f5132';
        ctx.fillRect(0, 0, 320, 220);
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 2;
        ctx.strokeRect(10, 14, 300, 192);
        ctx.beginPath();
        ctx.moveTo(160, 14);
        ctx.lineTo(160, 206);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(160, 110, 26, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 4;
        ctx.strokeRect(298, 72, 14, 76);

        keeperY += keeperDir * 1.9;
        if (keeperY > 142 || keeperY < 78) keeperDir *= -1;

        oppX += (playerX + 45 - oppX) * 0.025;
        oppY += (playerY - oppY) * 0.035;

        if (kickRequestRef.current) {
          const target = kickRequestRef.current;
          kickRequestRef.current = null;
          const dx = target.x - ballX;
          const dy = target.y - ballY;
          const len = Math.max(1, Math.hypot(dx, dy));
          ballVx = (dx / len) * 6.5;
          ballVy = (dy / len) * 6.5;
        }

        if (Math.abs(ballVx) > 0.1 || Math.abs(ballVy) > 0.1) {
          ballX += ballVx;
          ballY += ballVy;
          ballVx *= 0.985;
          ballVy *= 0.985;
        } else {
          playerX = Math.min(265, Math.max(25, playerX + 0.9));
          if (Math.sin(performance.now() * 0.004) > 0) playerY = Math.min(185, playerY + 0.4);
          else playerY = Math.max(35, playerY - 0.4);
          ballX = playerX + 14;
          ballY = playerY;
        }

        if (ballX >= 294 && ballY >= 72 && ballY <= 148) {
          if (Math.abs(ballY - keeperY) < 16) {
            curLives -= 1;
            setLives(curLives);
            setStatusText('🧤 تصدى الحارس لتسديدتك في FC!');
            ballVx = -3;
            if (curLives <= 0) {
              setRunning(false);
              setStatusText(`انتهت مباراة FC! أهدافك: ${curScore}`);
              return;
            }
          } else {
            curScore += 1;
            setScore(curScore);
            setStatusText('⚽ قووول في FC / FIFA! +1');
            soundFX.playChime();
            if (curScore > highScore) onNewHighScore(curScore);
            playerX = 65;
            playerY = 110;
            ballVx = 0;
            ballVy = 0;
          }
        } else if (ballX > 318 || ballX < 4 || ballY < 6 || ballY > 214 || Math.hypot(ballX - oppX, ballY - oppY) < 14) {
          curLives -= 1;
          setLives(curLives);
          setStatusText('💨 افتك المدافع الكرة!');
          playerX = 65;
          playerY = 110;
          ballVx = 0;
          ballVy = 0;
          if (curLives <= 0) {
            setRunning(false);
            setStatusText(`انتهت مباراة FC! أهدافك: ${curScore}`);
            return;
          }
        }

        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(playerX, playerY, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(oppX, oppY, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#facc15';
        ctx.fillRect(292, keeperY - 12, 8, 24);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ballX, ballY, 6, 0, Math.PI * 2);
        ctx.fill();
      };
      raf = requestAnimationFrame(loop);
    }

    return () => cancelAnimationFrame(raf);
  }, [running, selectedGame, highScore, onNewHighScore]);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/55 border border-white/10">
        <button
          type="button"
          onClick={() => {
            setRunning(false);
            setSelectedGame('penalty');
          }}
          className={`py-1.5 rounded-lg text-[11px] font-extrabold ${
            selectedGame === 'penalty' ? 'bg-emerald-600 text-white' : 'text-slate-300'
          }`}
        >
          ⚽ ركلات الترجيح
        </button>
        <button
          type="button"
          onClick={() => {
            setRunning(false);
            setSelectedGame('runner');
          }}
          className={`py-1.5 rounded-lg text-[11px] font-extrabold ${
            selectedGame === 'runner' ? 'bg-sky-600 text-white' : 'text-slate-300'
          }`}
        >
          🏃 مغامرة البطل
        </button>
        <button
          type="button"
          onClick={() => {
            setRunning(false);
            setSelectedGame('fc26');
          }}
          className={`py-1.5 rounded-lg text-[11px] font-extrabold ${
            selectedGame === 'fc26' ? 'bg-amber-500 text-slate-950' : 'text-slate-300'
          }`}
        >
          🎮 FC / FIFA
        </button>
      </div>

      <div className="p-2.5 rounded-xl bg-black/55 border border-white/10 flex items-center justify-between text-xs">
        <span>النقاط: <strong className="text-emerald-400 font-mono-num">{score}</strong></span>
        <span>المحاولات: <strong className="text-rose-400">{'❤️'.repeat(Math.max(0, lives))}</strong></span>
        <span>الأعلى: <strong className="text-amber-300 font-mono-num">{highScore}</strong></span>
      </div>

      <div className="relative rounded-2xl overflow-hidden border-2 border-emerald-500/40 bg-black">
        <canvas
          ref={canvasRef}
          width={320}
          height={220}
          onClick={(e) => {
            if (!running) return;
            if (selectedGame === 'penalty' || selectedGame === 'fc26') {
              const rect = e.currentTarget.getBoundingClientRect();
              const x = ((e.clientX - rect.left) / rect.width) * 320;
              const y = ((e.clientY - rect.top) / rect.height) * 220;
              kickRequestRef.current = { x, y };
            } else {
              jumpRequestRef.current = true;
            }
          }}
          className="w-full h-52 cursor-pointer touch-none block"
        />
        {!running && (
          <div className="absolute inset-0 bg-black/75 flex flex-col items-center justify-center p-4 text-center space-y-2.5">
            <Gamepad2 className="w-8 h-8 text-emerald-400" />
            <div className="text-xs font-extrabold text-white">{statusText}</div>
            <button
              type="button"
              onClick={() => {
                setScore(0);
                setLives(3);
                setStatusText(selectedGame === 'penalty' ? 'اضغط على المرمى للتسديد!' : 'اضغط للقفز وجمع العملات!');
                setRunning(true);
              }}
              className="px-5 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold"
            >
              ابدأ اللعب الآن
            </button>
          </div>
        )}
      </div>

      {running && selectedGame === 'runner' && (
        <button
          type="button"
          onPointerDown={() => {
            jumpRequestRef.current = true;
          }}
          className="w-full py-2.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-extrabold"
        >
          ⬆️ قفز
        </button>
      )}
    </div>
  );
}

const LEVELS_STORAGE_KEY = 'psk_mario_block_levels_v1';

export function MarioBlockGameMaker() {
  const [title, setTitle] = useState('مرحلة البطل 1');
  const [brush, setBrush] = useState<BlockType>('ground');
  const [grid, setGrid] = useState<BlockType[][]>(() => createStarterMarioGrid());
  const [savedLevels, setSavedLevels] = useState<SavedMarioLevel[]>(() => {
    try {
      const raw = localStorage.getItem(LEVELS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SavedMarioLevel[]) : [];
    } catch {
      return [];
    }
  });
  const [playing, setPlaying] = useState(false);
  const [playMsg, setPlayMsg] = useState('وصل للعلم 🚩 واجمع العملات!');
  const [coinsLeft, setCoinsLeft] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inputRef = useRef({ left: false, right: false, jump: false });

  const saveCurrentLevel = () => {
    const next: SavedMarioLevel = {
      id: `lvl_${Date.now()}`,
      title: title.trim() || 'مرحلة 2D',
      grid: grid.map((r) => [...r]),
      createdAt: new Date().toISOString(),
    };
    const updated = [next, ...savedLevels].slice(0, 10);
    setSavedLevels(updated);
    try {
      localStorage.setItem(LEVELS_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }
    soundFX.playChime();
    setPlayMsg(`✅ تم حفظ "${next.title}"!`);
  };

  useEffect(() => {
    if (!playing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const TILE = 24;
    const level = grid.map((r) => [...r]);
    let startX = 24;
    let startY = 120;
    let totalCoins = 0;
    const enemies: Array<{ x: number; y: number; dir: number; alive: boolean }> = [];

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (level[r][c] === 'start') {
          startX = c * TILE + 2;
          startY = r * TILE;
        } else if (level[r][c] === 'coin') {
          totalCoins++;
        } else if (level[r][c] === 'enemy') {
          enemies.push({ x: c * TILE + 2, y: r * TILE + 4, dir: 1, alive: true });
        }
      }
    }
    setCoinsLeft(totalCoins);

    let px = startX;
    let py = startY;
    let vx = 0;
    let vy = 0;
    let grounded = false;
    let won = false;
    let dead = false;
    let raf = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') inputRef.current.left = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') inputRef.current.right = true;
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') inputRef.current.jump = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') inputRef.current.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') inputRef.current.right = false;
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') inputRef.current.jump = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const isSolid = (r: number, c: number) =>
      r >= 0 && r < ROWS && c >= 0 && c < COLS && level[r][c] === 'ground';

    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (!won && !dead) {
        vx = (inputRef.current.right ? 2.6 : 0) - (inputRef.current.left ? 2.6 : 0);
        if (inputRef.current.jump && grounded) {
          vy = -6.8;
          grounded = false;
          soundFX.playClick();
        }
        vy = Math.min(7, vy + 0.36);

        // Horizontal move + tile collision
        px = Math.max(0, Math.min(COLS * TILE - 18, px + vx));
        const rTop = Math.floor((py + 2) / TILE);
        const rBot = Math.floor((py + 18) / TILE);
        const cLeft = Math.floor(px / TILE);
        const cRight = Math.floor((px + 18) / TILE);
        if (vx > 0 && (isSolid(rTop, cRight) || isSolid(rBot, cRight))) {
          px = cRight * TILE - 19;
        } else if (vx < 0 && (isSolid(rTop, cLeft) || isSolid(rBot, cLeft))) {
          px = (cLeft + 1) * TILE + 1;
        }

        // Vertical move + tile collision
        py += vy;
        grounded = false;
        const cL = Math.floor((px + 2) / TILE);
        const cR = Math.floor((px + 16) / TILE);
        const rT = Math.floor(py / TILE);
        const rB = Math.floor((py + 20) / TILE);
        if (vy > 0 && (isSolid(rB, cL) || isSolid(rB, cR))) {
          py = rB * TILE - 20;
          vy = 0;
          grounded = true;
        } else if (vy < 0 && (isSolid(rT, cL) || isSolid(rT, cR))) {
          py = (rT + 1) * TILE;
          vy = 0;
        }
        if (py > ROWS * TILE + 10) {
          dead = true;
          setPlayMsg('💀 سقطت في الحفرة! أعد المحاولة');
        }

        // Check tiles touched
        const cr = Math.floor((py + 10) / TILE);
        const cc = Math.floor((px + 9) / TILE);
        if (cr >= 0 && cr < ROWS && cc >= 0 && cc < COLS) {
          const cell = level[cr][cc];
          if (cell === 'coin') {
            level[cr][cc] = 'empty';
            totalCoins = Math.max(0, totalCoins - 1);
            setCoinsLeft(totalCoins);
            soundFX.playChime();
          } else if (cell === 'spike') {
            dead = true;
            setPlayMsg('💥 لمست الشوكة! حاول مرة أخرى');
          } else if (cell === 'flag') {
            won = true;
            soundFX.playGoalCheer();
            setPlayMsg('🏆 فزت بالمرحلة بنجاح!');
          }
        }

        // Enemies patrol
        enemies.forEach((en) => {
          if (!en.alive) return;
          en.x += en.dir * 0.9;
          const ec = Math.floor((en.x + (en.dir > 0 ? 18 : 0)) / TILE);
          const er = Math.floor(en.y / TILE);
          if (ec < 0 || ec >= COLS || isSolid(er, ec) || !isSolid(er + 1, ec)) {
            en.dir *= -1;
          }
          if (Math.abs(px - en.x) < 16 && Math.abs(py - en.y) < 16) {
            if (vy > 0 && py < en.y) {
              en.alive = false;
              vy = -5.5;
              soundFX.playChime();
            } else {
              dead = true;
              setPlayMsg('👾 اصطدمت بالعدو!');
            }
          }
        });
      }

      // Render 2D Level
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(0, 0, COLS * TILE, ROWS * TILE);

      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const t = level[r][c];
          const x = c * TILE;
          const y = r * TILE;
          if (t === 'ground') {
            ctx.fillStyle = '#92400e';
            ctx.fillRect(x, y, TILE, TILE);
            ctx.fillStyle = '#16a34a';
            ctx.fillRect(x, y, TILE, 5);
          } else if (t === 'coin') {
            ctx.fillStyle = '#facc15';
            ctx.beginPath();
            ctx.arc(x + 12, y + 12, 7, 0, Math.PI * 2);
            ctx.fill();
          } else if (t === 'spike') {
            ctx.fillStyle = '#f43f5e';
            ctx.beginPath();
            ctx.moveTo(x + 2, y + TILE);
            ctx.lineTo(x + 12, y + 4);
            ctx.lineTo(x + 22, y + TILE);
            ctx.fill();
          } else if (t === 'flag') {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(x + 10, y + 2, 3, TILE - 2);
            ctx.fillStyle = '#10b981';
            ctx.fillRect(x + 13, y + 2, 10, 8);
          }
        }
      }

      enemies.forEach((en) => {
        if (!en.alive) return;
        ctx.fillStyle = '#9333ea';
        ctx.fillRect(en.x, en.y, 18, 18);
      });

      // Player Mario sprite
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(px, py + 6, 18, 14);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(px + 2, py, 14, 8);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [playing, grid]);

  return (
    <div className="space-y-2.5">
      <div className="p-2.5 rounded-2xl bg-black/60 border border-emerald-500/35 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="اسم المرحلة..."
            className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#0d1522] border border-slate-700 text-xs text-white"
          />
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className={`px-3 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1 ${
              playing ? 'bg-rose-600 text-white' : 'bg-emerald-500 text-slate-950'
            }`}
          >
            {playing ? <RotateCcw className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {playing ? 'إيقاف وتعديل' : 'العب الآن'}
          </button>
        </div>

        {!playing ? (
          <>
            <div className="flex flex-wrap gap-1">
              {(Object.keys(BLOCK_META) as BlockType[]).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBrush(b)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
                    brush === b
                      ? 'bg-white text-black border-white'
                      : 'bg-black/50 text-slate-200 border-white/15'
                  }`}
                >
                  {BLOCK_META[b].emoji} {BLOCK_META[b].label}
                </button>
              ))}
            </div>

            {/* 14x8 Tap-to-place Block Grid */}
            <div dir="ltr" className="grid grid-cols-14 gap-0.5 bg-sky-950/60 p-1 rounded-xl border border-white/15">
              {grid.map((row, r) =>
                row.map((cell, c) => (
                  <button
                    key={`${r}_${c}`}
                    type="button"
                    onClick={() => {
                      setGrid((prev) =>
                        prev.map((rr, ri) =>
                          rr.map((cc, ci) => {
                            if (ri === r && ci === c) return brush;
                            if (brush === 'start' && cc === 'start') return 'empty';
                            if (brush === 'flag' && cc === 'flag') return 'empty';
                            return cc;
                          })
                        )
                      );
                    }}
                    className={`aspect-square rounded-[3px] border text-[10px] flex items-center justify-center ${BLOCK_META[cell].bg}`}
                  >
                    {cell === 'empty' ? '' : BLOCK_META[cell].emoji}
                  </button>
                ))
              )}
            </div>

            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={saveCurrentLevel}
                className="flex-1 py-1.5 rounded-lg bg-sky-600 text-white text-[11px] font-bold flex items-center justify-center gap-1"
              >
                <Save className="w-3.5 h-3.5" /> حفظ المرحلة
              </button>
              <button
                type="button"
                onClick={() => setGrid(createStarterMarioGrid())}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-[11px] font-bold"
              >
                إعادة ضبط
              </button>
            </div>
          </>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] text-amber-300 font-bold">
              <span>{playMsg}</span>
              <span>🪙 متبقي: {coinsLeft}</span>
            </div>
            <canvas
              ref={canvasRef}
              width={COLS * 24}
              height={ROWS * 24}
              className="w-full rounded-xl border border-white/20 bg-sky-600 block"
            />
            <div dir="ltr" className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onPointerDown={() => (inputRef.current.left = true)}
                onPointerUp={() => (inputRef.current.left = false)}
                onPointerLeave={() => (inputRef.current.left = false)}
                className="py-2.5 rounded-xl bg-slate-800 text-white font-extrabold text-sm touch-none"
              >
                ◀ يسار
              </button>
              <button
                type="button"
                onPointerDown={() => (inputRef.current.jump = true)}
                onPointerUp={() => (inputRef.current.jump = false)}
                onPointerLeave={() => (inputRef.current.jump = false)}
                className="py-2.5 rounded-xl bg-amber-500 text-slate-950 font-extrabold text-sm touch-none"
              >
                ⬆️ قفز
              </button>
              <button
                type="button"
                onPointerDown={() => (inputRef.current.right = true)}
                onPointerUp={() => (inputRef.current.right = false)}
                onPointerLeave={() => (inputRef.current.right = false)}
                className="py-2.5 rounded-xl bg-slate-800 text-white font-extrabold text-sm touch-none"
              >
                يمين ▶
              </button>
            </div>
          </div>
        )}
      </div>

      {savedLevels.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-bold text-slate-300">مراحل محفوظة ({savedLevels.length})</div>
          {savedLevels.map((lvl) => (
            <div
              key={lvl.id}
              className="p-2 rounded-xl bg-black/50 border border-white/10 flex items-center justify-between gap-2"
            >
              <span className="text-xs font-bold text-white truncate">{lvl.title}</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setTitle(lvl.title);
                    setGrid(lvl.grid.map((r) => [...r]));
                    setPlaying(true);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-bold"
                >
                  ▶ لعب
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = savedLevels.filter((x) => x.id !== lvl.id);
                    setSavedLevels(next);
                    localStorage.setItem(LEVELS_STORAGE_KEY, JSON.stringify(next));
                  }}
                  className="p-1 rounded-lg bg-rose-600/30 text-rose-300"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
