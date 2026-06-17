import { useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Volume2, VolumeX, Shield, Award, Sparkles } from 'lucide-react';
import { GameState, Obstacle, Collectible, Particle, Skin } from '../types';
import { retroAudio } from '../utils/audio';

interface GameCanvasProps {
  gameState: GameState;
  selectedSkin: Skin;
  activeAction: 'JUMP' | 'DUCK' | 'LEFT' | 'RIGHT' | 'NONE';
  onScoreUpdate: (score: number) => void;
  onCoinsCollected: (coins: number) => void;
  onGameOver: (score: number, coinsEarned: number) => void;
  onStartGame: () => void;
  onRestartGame: () => void;
}

// Fixed target virtual coordinates for resolution-independent physics!
const VIRTUAL_WIDTH = 1000;
const VIRTUAL_HEIGHT = 450;
const GROUND_Y = 370;
const GRAVITY = 0.65;
const JUMP_FORCE = -14.5;
const BASE_SPEED = 6.2;
const MAX_SPEED = 14.5;

export default function GameCanvas({
  gameState,
  selectedSkin,
  activeAction,
  onScoreUpdate,
  onCoinsCollected,
  onGameOver,
  onStartGame,
  onRestartGame,
}: GameCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const requestRef = useRef<number | null>(null);
  const [muted, setMuted] = useState<boolean>(retroAudio.isMuted());

  // Game variable references to bypass React state re-render lag
  const varsRef = useRef({
    gameState: 'START',
    score: 0,
    coinsEarned: 0,
    speed: BASE_SPEED,
    activeSkin: selectedSkin,
    prevAction: 'NONE',

    // Player metrics
    player: {
      x: 150,
      y: GROUND_Y - 50,
      width: 44,
      height: 52,
      vy: 0,
      isJumping: false,
      isDucking: false,
      runFrame: 0,
      runAnimTimer: 0,
      targetX: 150, // For horizontal movement
      headingLeft: false,
    },

    // Collections
    obstacles: [] as Obstacle[],
    collectibles: [] as Collectible[],
    particles: [] as Particle[],
    bgElements: [] as Array<{ x: number; y: number; s: number; w: number; h: number; type: string }>,
    
    // Spawning timers
    obstacleSpawnTimer: 0,
    collectibleSpawnTimer: 0,
    bgSpawnTimer: 0,
    
    // Game statistics
    totalTime: 0,
  });

  // Track outer changes instantly in refs
  useEffect(() => {
    varsRef.current.gameState = gameState;
  }, [gameState]);

  useEffect(() => {
    varsRef.current.activeSkin = selectedSkin;
  }, [selectedSkin]);

  // Sync mute state
  const handleToggleMute = () => {
    const nextMuted = retroAudio.toggleMute();
    setMuted(nextMuted);
  };

  // Keyboard controls listener
  useEffect(() => {
    const keysPressed: { [key: string]: boolean } = {};

    const handleKeyDown = (e: KeyboardEvent) => {
      // Prevent scrolling with arrows/space during gameplay
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyS', 'KeyA', 'KeyD'].includes(e.code) && varsRef.current.gameState === 'PLAYING') {
        e.preventDefault();
      }

      keysPressed[e.code] = true;

      if (varsRef.current.gameState !== 'PLAYING') return;

      const p = varsRef.current.player;

      // Map Jump keys (W, Up, Space)
      if ((keysPressed['ArrowUp'] || keysPressed['KeyW'] || keysPressed['Space']) && !p.isJumping && !p.isDucking) {
        p.vy = JUMP_FORCE;
        p.isJumping = true;
        p.runFrame = 0;
        retroAudio.playJump();
        // Landing dust particles
        spawnDustBurst(p.x + p.width/2, GROUND_Y);
      }

      // Map Duck keys (S, Down)
      if (keysPressed['ArrowDown'] || keysPressed['KeyS']) {
        if (!p.isDucking && !p.isJumping) {
          retroAudio.playDuck();
          p.isDucking = true;
          p.height = 34; // Squished
          p.y = GROUND_Y - 34;
        }
      }

      // Left-Right slides
      if (keysPressed['ArrowLeft'] || keysPressed['KeyA']) {
        p.targetX = Math.max(50, p.targetX - 70);
        p.headingLeft = true;
      }
      if (keysPressed['ArrowRight'] || keysPressed['KeyD']) {
        p.targetX = Math.min(600, p.targetX + 70);
        p.headingLeft = false;
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keysPressed[e.code] = false;

      if (varsRef.current.gameState !== 'PLAYING') return;

      const p = varsRef.current.player;

      // Release Ducking
      if ((e.code === 'ArrowDown' || e.code === 'KeyS') && p.isDucking) {
        p.isDucking = false;
        p.height = 52; // Original height
        p.y = GROUND_Y - 52;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  // Map real-time Pose Estimation API movements from parent Prop triggers!
  useEffect(() => {
    if (gameState !== 'PLAYING') return;

    const p = varsRef.current.player;

    if (activeAction === 'JUMP' && !p.isJumping && !p.isDucking) {
      p.vy = JUMP_FORCE;
      p.isJumping = true;
      p.runFrame = 0;
      retroAudio.playJump();
      spawnDustBurst(p.x + p.width/2, GROUND_Y);
    } else if (activeAction === 'DUCK') {
      if (!p.isDucking && !p.isJumping) {
        retroAudio.playDuck();
        p.isDucking = true;
        p.height = 34;
        p.y = GROUND_Y - 34;
      }
    } else if (activeAction === 'LEFT') {
      // Direct slide movement leftwards
      p.targetX = Math.max(50, p.targetX - 90);
      p.headingLeft = true;
    } else if (activeAction === 'RIGHT') {
      // Direct slide movement rightwards
      p.targetX = Math.min(600, p.targetX + 90);
      p.headingLeft = false;
    } else if (activeAction === 'NONE' || activeAction === null) {
      // Release Duck if transitioning to idle
      if (p.isDucking) {
        p.isDucking = false;
        p.height = 52;
        p.y = GROUND_Y - 52;
      }
    }
  }, [activeAction, gameState]);

  // Particle creators
  const spawnDustBurst = (x: number, y: number, qty: number = 8) => {
    const { particles } = varsRef.current;
    const skinColor = varsRef.current.activeSkin.colors.trail;
    for (let i = 0; i < qty; i++) {
      particles.push({
        x,
        y: y - 2,
        vx: (Math.random() - 0.5) * 4 - 3, // Drift leftwards
        vy: -Math.random() * 2 - 1,
        color: Math.random() > 0.4 ? '#475569' : skinColor,
        size: Math.random() * 4 + 2,
        alpha: 1.0,
        decay: 0.03 + Math.random() * 0.02,
      });
    }
  };

  const spawnCoinExplosion = (x: number, y: number) => {
    const { particles } = varsRef.current;
    for (let i = 0; i < 12; i++) {
      particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 8,
        vy: (Math.random() - 0.5) * 8 - 2,
        color: Math.random() > 0.3 ? '#fbbf24' : '#ffffff', // Glowing Gold retro dust
        size: Math.random() * 5 + 3,
        alpha: 1.0,
        decay: 0.04 + Math.random() * 0.03,
      });
    }
  };

  const spawnHitExplosion = (x: number, y: number) => {
    const { particles } = varsRef.current;
    const colors = ['#ef4444', '#f97316', '#ffedd5', varsRef.current.activeSkin.colors.primary];
    for (let i = 0; i < 35; i++) {
      particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 14,
        vy: (Math.random() - 0.5) * 14 - 3,
        color: colors[Math.floor(Math.random() * colors.length)],
        size: Math.random() * 7 + 3,
        alpha: 1.0,
        decay: 0.02 + Math.random() * 0.02,
      });
    }
  };

  // Canvas context drawer helper functions
  const drawDino = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, isDucking: boolean, headingLeft: boolean, skin: Skin, frame: number) => {
    ctx.save();
    
    // Position flip if sliding left
    if (headingLeft) {
      ctx.translate(x + w, y);
      ctx.scale(-1, 1);
    } else {
      ctx.translate(x, y);
    }

    const primaryColor = skin.colors.primary;
    const accentColor = skin.colors.secondary;

    // Draw retro 8-bit blocky dinosaur body
    ctx.fillStyle = primaryColor;

    if (!isDucking) {
      // 1. STANDARD STANDING DINO
      // Body tail & spine base
      ctx.fillRect(0, 16, 28, 20); // main gut
      ctx.fillRect(8, 6, 24, 12);  // chest-neck
      ctx.fillRect(16, 0, 20, 10); // head snout
      
      // Dino back plates / spikes
      ctx.fillStyle = accentColor;
      ctx.fillRect(0, 12, 4, 4);
      ctx.fillRect(4, 4, 4, 4);
      ctx.fillRect(10, 0, 4, 4);

      // Eye
      ctx.fillStyle = '#0f172a'; // Deep eye
      ctx.fillRect(28, 2, 4, 4);

      // Underbelly accent block
      ctx.fillStyle = accentColor;
      ctx.fillRect(14, 18, 10, 12);

      // Running pixel legs
      ctx.fillStyle = primaryColor;
      if (frame === 0) {
        ctx.fillRect(6, 36, 6, 12); // Left leg down
        ctx.fillRect(20, 36, 6, 6);  // Right leg curved up
      } else {
        ctx.fillRect(6, 36, 6, 6);   // Left leg curved up
        ctx.fillRect(20, 36, 6, 12); // Right leg down
      }
    } else {
      // 2. SQUISHED DUCKING DINO
      h = 34; // Adjusted
      // Compressed long body
      ctx.fillRect(0, 12, 38, 14); // main body flat
      ctx.fillRect(18, 2, 24, 12); // head squished forward

      // Spikes
      ctx.fillStyle = accentColor;
      ctx.fillRect(0, 8, 4, 4);
      ctx.fillRect(8, 8, 4, 4);
      ctx.fillRect(16, 2, 4, 4);

      // Eye
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(34, 4, 4, 4);

      // Flat underbelly
      ctx.fillStyle = accentColor;
      ctx.fillRect(12, 16, 14, 8);

      // Duck crawling crawling state leg toggle
      ctx.fillStyle = primaryColor;
      if (frame === 0) {
        ctx.fillRect(6, 26, 8, 6);
        ctx.fillRect(24, 26, 4, 6);
      } else {
        ctx.fillRect(6, 26, 4, 6);
        ctx.fillRect(24, 26, 8, 6);
      }
    }

    ctx.restore();
  };

  // Set initial elements backdrops
  const resetGameEnvironment = () => {
    const vars = varsRef.current;
    vars.score = 0;
    vars.coinsEarned = 0;
    vars.speed = BASE_SPEED;
    vars.obstacles = [];
    vars.collectibles = [];
    vars.particles = [];
    vars.totalTime = 0;

    // Reset player position coordinates
    vars.player.x = 150;
    vars.player.targetX = 150;
    vars.player.y = GROUND_Y - 52;
    vars.player.height = 52;
    vars.player.vy = 0;
    vars.player.isJumping = false;
    vars.player.isDucking = false;

    // Spawn initial far elements (mountains and clouds)
    vars.bgElements = [];
    for (let i = 0; i < 4; i++) {
      vars.bgElements.push({
        x: i * 300 + Math.random() * 80,
        y: 120 + Math.random() * 60,
        s: 0.15, // Speed multiplier
        w: 120 + Math.random() * 80,
        h: 40 + Math.random() * 30,
        type: 'cloud',
      });
    }

    for (let i = 0; i < 3; i++) {
      vars.bgElements.push({
        x: i * 450 + Math.random() * 100,
        y: GROUND_Y - 120,
        s: 0.4, // Medium speed mountain
        w: 180 + Math.random() * 100,
        h: 120 + Math.random() * 50,
        type: 'mountain',
      });
    }
  };

  // CORE TICK RENDER LOOP
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    // Setup scaling factors to keep full game responsive!
    const handleSizing = () => {
      const parent = containerRef.current;
      if (!parent) return;
      
      const width = parent.clientWidth;
      const height = parent.clientHeight || 450;
      
      canvas.width = width;
      canvas.height = height;
    };

    handleSizing();

    const resizeObserver = new ResizeObserver(handleSizing);
    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    // Tick Game Loop function
    const tick = () => {
      const vars = varsRef.current;
      const p = vars.player;
      
      // Calculate drawing scale coordinates based on design ratios
      const scaleX = canvas.width / VIRTUAL_WIDTH;
      const scaleY = canvas.height / VIRTUAL_HEIGHT;

      // Make backgrounds crisp by resetting context transforms
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = false; // Retain 8-bit crisp look

      ctx.save();
      ctx.scale(scaleX, scaleY);

      // DRAW DYNAMIC ARCADE RETRO ATMOSPHERE SKY
      const skyGrad = ctx.createLinearGradient(0, 0, 0, VIRTUAL_HEIGHT);
      skyGrad.addColorStop(0, '#090d16'); // Galactic Space blue
      skyGrad.addColorStop(0.6, '#111827');
      skyGrad.addColorStop(1, '#1f2937'); // Warm horizon
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);

      // Handle custom parallax background ticks and drawings
      vars.bgElements.forEach((el) => {
        // Scroll backwards
        if (vars.gameState === 'PLAYING') {
          el.x -= vars.speed * el.s;
        }

        // Warp loop
        if (el.x + el.w < 0) {
          el.x = VIRTUAL_WIDTH + Math.random() * 100;
        }

        // Painter
        if (el.type === 'cloud') {
          // Semi-transparent pixel blocks for retro clouds
          ctx.fillStyle = 'rgba(241, 245, 249, 0.12)';
          ctx.fillRect(el.x, el.y, el.w, el.h);
          ctx.fillRect(el.x + el.w*0.1, el.y - 8, el.w * 0.8, 8);
          ctx.fillRect(el.x + el.w*0.25, el.y + el.h, el.w * 0.5, 6);
        } else if (el.type === 'mountain') {
          // Jagged vector pixel triangles for background peaks
          ctx.fillStyle = el.h > 150 ? '#1b2330' : '#141a24';
          ctx.beginPath();
          ctx.moveTo(el.x, GROUND_Y);
          ctx.lineTo(el.x + el.w / 2, el.y);
          ctx.lineTo(el.x + el.w, GROUND_Y);
          ctx.fill();

          // Spiky ridge accent
          ctx.fillStyle = '#222d3d';
          ctx.beginPath();
          ctx.moveTo(el.x + el.w / 2, el.y);
          ctx.lineTo(el.x + el.w * 0.6, GROUND_Y);
          ctx.lineTo(el.x + el.w * 0.45, GROUND_Y);
          ctx.fill();
        }
      });

      // DRAW STARRY SKY STARS
      ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
      const starSeeds = [12, 45, 120, 480, 290, 800, 912, 600, 310, 750];
      starSeeds.forEach((sd, idx) => {
        const starX = (sd + (vars.gameState === 'PLAYING' ? -vars.totalTime * 0.05 * (idx+1) : 0)) % VIRTUAL_WIDTH;
        const starY = (sd * 3.7) % 200;
        ctx.fillRect(starX, starY, 3, 3);
      });

      // DRAW GROUND LAYER FLOOR
      ctx.fillStyle = '#0f172a'; // Deepest ground fill
      ctx.fillRect(0, GROUND_Y, VIRTUAL_WIDTH, VIRTUAL_HEIGHT - GROUND_Y);

      // Floor highlight retro grid line
      ctx.fillStyle = '#312e81'; // Cyan-indigo line
      ctx.fillRect(0, GROUND_Y, VIRTUAL_WIDTH, 4);

      // Moving ground crack particles / debris
      if (vars.gameState === 'PLAYING') {
        varsRef.current.totalTime++;
      }
      ctx.fillStyle = '#1e1b4b';
      const groundTicks = [20, 180, 320, 500, 680, 820, 950];
      groundTicks.forEach((offsetX) => {
        const tickX = (offsetX - (vars.gameState === 'PLAYING' ? vars.totalTime * vars.speed : 0) % VIRTUAL_WIDTH + VIRTUAL_WIDTH) % VIRTUAL_WIDTH;
        ctx.fillRect(tickX, GROUND_Y + 12, 22, 3);
        ctx.fillRect(tickX + 40, GROUND_Y + 35, 12, 3);
      });

      // PHYSICS UPDATE FOR PLAYER (Only run if ACTIVE)
      if (vars.gameState === 'PLAYING') {
        // Accelerate speed slowly over time
        if (vars.speed < MAX_SPEED) {
          vars.speed += 0.0012;
        }

        // Apply visual score upgrade
        vars.score += Math.floor(vars.speed * 0.1);
        onScoreUpdate(vars.score);

        // Standard gravity physics calculations
        p.vy += GRAVITY;
        p.y += p.vy;

        // Collision bounds relative to Floor
        const currentGroundY = GROUND_Y - p.height;
        if (p.y >= currentGroundY) {
          p.y = currentGroundY;
          p.vy = 0;
          if (p.isJumping) {
            p.isJumping = false;
            // Spawn crisp landing particles
            spawnDustBurst(p.x + p.width/2, GROUND_Y, 7);
          }
        }

        // Smoothly interpolate current X position towards target track horizontally (pose estimation dodging)
        if (Math.abs(p.x - p.targetX) > 2) {
          p.x += (p.targetX - p.x) * 0.15;
          // Spawn slight drift trail particles
          if (Math.random() > 0.4 && !p.isJumping) {
            spawnDustBurst(p.x + p.width/2, GROUND_Y, 2);
          }
        }

        // Steps running sprite animation increments
        p.runAnimTimer += vars.speed;
        if (p.runAnimTimer > 50) {
          p.runFrame = p.runFrame === 0 ? 1 : 0;
          p.runAnimTimer = 0;
          // Soft dust particle tail standard runner emission
          if (!p.isJumping && !p.isDucking) {
            spawnDustBurst(p.x, GROUND_Y, 1);
          }
        }

        // GENERATE AND MANAGE GAME SPINES: OBSTACLES
        vars.obstacleSpawnTimer += 1;
        if (vars.obstacleSpawnTimer > Math.max(55, 110 - vars.speed * 4)) {
          // Decide custom randomly generated obstacle
          const rand = Math.random();
          let type: Obstacle['type'] = 'CACTUS_S';
          let oW = 20, oH = 40;
          let oY = GROUND_Y - oH;

          if (rand < 0.35) {
            type = 'CACTUS_S';
            oW = 22; oH = 38; oY = GROUND_Y - oH;
          } else if (rand < 0.65) {
            type = 'CACTUS_L';
            oW = 34; oH = 50; oY = GROUND_Y - oH;
          } else if (rand < 0.85) {
            type = 'PTERODACTYL';
            oW = 40; oH = 32;
            // Dynamic flying levels constraints
            const heights = [GROUND_Y - 45, GROUND_Y - 80]; // Low (duck or slide) or High (duck or wait)
            oY = heights[Math.floor(Math.random() * heights.length)];
          } else {
            type = 'PITFALL';
            oW = 45; oH = 10;
            oY = GROUND_Y; // Ground level fissure
          }

          vars.obstacles.push({
            id: String(Math.random()),
            x: VIRTUAL_WIDTH + 50,
            y: oY,
            width: oW,
            height: oH,
            type,
            passed: false,
            frame: 0,
            animSpeed: 0.15,
            floatOffset: 0,
          });

          // Reset timer with dynamic spacing
          vars.obstacleSpawnTimer = -Math.floor(Math.random() * 40);
        }

        // COINS & STARS COLLECTIBLES SPAWNING TRACKER
        vars.collectibleSpawnTimer += 1;
        if (vars.collectibleSpawnTimer > 90) {
          const coinH = 20, coinW = 20;
          const coinY = GROUND_Y - 60 - Math.random() * 80; // Fly aboveground

          vars.collectibles.push({
            id: String(Math.random()),
            x: VIRTUAL_WIDTH + 40,
            y: coinY,
            width: coinW,
            height: coinH,
            value: 1,
            collected: false,
            color: '#fbbf24',
            frame: 0,
          });
          vars.collectibleSpawnTimer = 0;
        }

        // COLLISION CHECKING & ENTITIES UPDATES
        vars.obstacles = vars.obstacles.filter((obs) => {
          obs.x -= vars.speed;

          // Bird wing flap animation tick
          if (obs.type === 'PTERODACTYL' && obs.frame !== undefined) {
            obs.frame = (obs.frame + 0.15) % 2;
          }

          // AABB Collision Box boundaries calculation with margins (for comfortable hitboxes!)
          const pxPadding = 4;
          const isColliding = 
            p.x + pxPadding < obs.x + obs.width &&
            p.x + p.width - pxPadding > obs.x &&
            p.y + pxPadding < obs.y + obs.height &&
            p.y + p.height - pxPadding > obs.y;

          if (isColliding) {
            // Check if player failed on ground pit or bumped solid
            retroAudio.playHit();
            spawnHitExplosion(p.x + p.width/2, p.y + p.height/2);
            vars.gameState = 'GAMEOVER';
            onGameOver(vars.score, vars.coinsEarned);
          }

          return obs.x + obs.width > -100;
        });

        // Collectibles collision ticks
        vars.collectibles = vars.collectibles.filter((coin) => {
          coin.x -= vars.speed;
          coin.frame = (coin.frame + 0.2) % 4; // Coin wobble spin animation

          const isColliding = 
            p.x < coin.x + coin.width &&
            p.x + p.width > coin.x &&
            p.y < coin.y + coin.height &&
            p.y + p.height > coin.y;

          if (isColliding && !coin.collected) {
            coin.collected = true;
            vars.coinsEarned += coin.value;
            onCoinsCollected(vars.coinsEarned);
            retroAudio.playCoin();
            spawnCoinExplosion(coin.x + coin.width/2, coin.y + coin.height/2);
          }

          return coin.x + coin.width > -100 && !coin.collected;
        });
      }

      // DRAW ACTIVE OBSTACLES IN CRISP PIXEL CODE
      vars.obstacles.forEach((obs) => {
        ctx.save();
        if (obs.type === 'CACTUS_S') {
          // Sharp pixel trunk
          ctx.fillStyle = '#10b981'; // Green cactus
          ctx.fillRect(obs.x + 6, obs.y, 10, obs.height);
          // Arms
          ctx.fillRect(obs.x, obs.y + 10, 6, 6);
          ctx.fillRect(obs.x, obs.y + 4, 6, 12);
          ctx.fillRect(obs.x + 16, obs.y + 16, 6, 6);
          ctx.fillRect(obs.x + 16, obs.y + 10, 6, 12);
        } else if (obs.type === 'CACTUS_L') {
          // Giant spiked saguaro
          ctx.fillStyle = '#047857';
          ctx.fillRect(obs.x + 10, obs.y, 14, obs.height);
          // Spiky branches
          ctx.fillRect(obs.x + 2, obs.y + 14, 8, 8);
          ctx.fillRect(obs.x + 2, obs.y + 6, 8, 16);
          ctx.fillRect(obs.x + 24, obs.y + 22, 10, 8);
          ctx.fillRect(obs.x + 24, obs.y + 14, 10, 16);
          // Retro needles detail
          ctx.fillStyle = '#10b981';
          ctx.fillRect(obs.x + 15, obs.y - 4, 4, 4);
        } else if (obs.type === 'PTERODACTYL') {
          // Flying blocky wings dragon
          ctx.fillStyle = '#fb7185'; // Soft red
          ctx.fillRect(obs.x + 10, obs.y + 6, 20, 12); // main beak
          ctx.fillRect(obs.x, obs.y + 12, 10, 6); // beak front tip
          ctx.fillRect(obs.x + 14, obs.y, 6, 6); // crest head
          
          // flapping wing
          ctx.fillStyle = '#e11d48';
          const isWingUp = Math.floor(obs.frame || 0) === 0;
          if (isWingUp) {
            ctx.fillRect(obs.x + 16, obs.y - 12, 8, 12); // Wing up high
          } else {
            ctx.fillRect(obs.x + 16, obs.y + 18, 8, 12); // Wing down low
          }
        } else if (obs.type === 'PITFALL') {
          ctx.fillStyle = '#111827'; // Dark deep pit
          ctx.fillRect(obs.x, GROUND_Y, obs.width, 26);
          ctx.fillStyle = '#f43f5e'; // Warning red spikes highlighting below!
          ctx.fillRect(obs.x + 4, GROUND_Y + 12, 4, 4);
          ctx.fillRect(obs.x + 16, GROUND_Y + 14, 4, 4);
          ctx.fillRect(obs.x + 28, GROUND_Y + 11, 4, 4);
        }
        ctx.restore();
      });

      // DRAW COLLECTIBLE SPINNING GOLD 8-BIT COINS
      vars.collectibles.forEach((coin) => {
        ctx.save();
        ctx.fillStyle = '#f59e0b'; // Outline dark amber
        ctx.fillRect(coin.x, coin.y, coin.width, coin.height);

        // Core gold sparkle frame alternation
        const spinAlternation = Math.floor(coin.frame || 0);
        ctx.fillStyle = '#fbbf24'; // Mid gold
        if (spinAlternation === 0) {
          ctx.fillRect(coin.x + 2, coin.y + 2, coin.width - 4, coin.height - 4);
          ctx.fillStyle = '#fffbeb'; // Highlights shiny white
          ctx.fillRect(coin.x + 4, coin.y + 4, 4, 4);
        } else if (spinAlternation === 1) {
          ctx.fillRect(coin.x + 4, coin.y + 2, coin.width - 8, coin.height - 4);
        } else if (spinAlternation === 2) {
          ctx.fillRect(coin.x + 8, coin.y + 2, coin.width - 16, coin.height - 4);
        } else {
          ctx.fillRect(coin.x + 4, coin.y + 2, coin.width - 8, coin.height - 4);
        }
        ctx.restore();
      });

      // UPDATE AND DRAW ACTIVE RETRO PARTICLES
      vars.particles = vars.particles.filter((pt) => {
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.alpha -= pt.decay;

        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.alpha);
        ctx.fillStyle = pt.color;
        ctx.fillRect(pt.x, pt.y, pt.size, pt.size);
        ctx.restore();

        return pt.alpha > 0;
      });

      // DRAW DINO / HERO CHARACTER WITH CUSTOM ANIM CONFIGS
      drawDino(
        ctx,
        p.x,
        p.y,
        p.width,
        p.height,
        p.isDucking,
        p.headingLeft,
        vars.activeSkin,
        p.runFrame
      );

      ctx.restore(); // Restore design transformations ratio

      // Loop animation frame if playing
      requestRef.current = requestAnimationFrame(tick);
    };

    // Trigger start environment setup
    resetGameEnvironment();
    requestRef.current = requestAnimationFrame(tick);

    return () => {
      if (requestRef.current) {
        cancelAnimationFrame(requestRef.current);
      }
      resizeObserver.disconnect();
    };
  }, [gameState, onGameOver, onScoreUpdate, onCoinsCollected]);

  // Restart trigger handler
  const handleStartRestart = () => {
    retroAudio.playClick();
    if (gameState === 'GAMEOVER') {
      onRestartGame();
    } else {
      onStartGame();
    }
  };

  return (
    <div ref={containerRef} id="canvas-wrapper-frame" className="w-full h-[320px] md:h-[412px] bg-slate-950 rounded-xl overflow-hidden relative border border-slate-800 shadow-xl">
      {/* Primary HTML Canvas Target */}
      <canvas
        ref={canvasRef}
        className="w-full h-full block"
        id="game-canvas-element"
      />

      {/* Floating interactive game HUD overlays (Mute and Actions guide) */}
      <div id="game-controls-huds" className="absolute top-4 right-4 flex items-center space-x-2">
        <button
          onClick={handleToggleMute}
          className="p-2 rounded-lg bg-slate-900/80 hover:bg-slate-800/80 border border-slate-700/60 text-slate-300 transition-all cursor-pointer shadow-md"
          id="btn-play-mute"
          title={muted ? "Unmute Retro Sounds" : "Mute Sound Settings"}
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Overlay: START SCREEN MENU */}
      {gameState === 'START' && (
        <div id="start-screen-overlay" className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center animate-fadeIn">
          <div className="space-y-4 max-w-md">
            {/* Retro title blocks */}
            <div className="space-y-1">
              <span className="font-mono text-xs uppercase tracking-widest text-slate-400 font-bold block animate-pulse">gesture estimation arcade</span>
              <h1 className="font-sans font-black text-4xl md:text-5xl tracking-tight text-white uppercase drop-shadow-lg flex items-center justify-center gap-1">
                GESTURE RUNNER <Sparkles className="w-6 h-6 text-yellow-400 rotate-12" />
              </h1>
            </div>

            <p className="font-mono text-xs text-slate-400 leading-relaxed max-w-sm mx-auto">
              Jump and duck using deep horizontal leanings or real-time camera movements. Stand back {`~`}4 feet to track complete pose bounds!
            </p>

            {/* Retro Action keys map */}
            <div className="bg-slate-900 border border-slate-800 rounded p-3 grid grid-cols-2 gap-2 text-left font-mono text-[10px] text-slate-400">
              <div><strong className="text-slate-100">↑ Arrow / WASD</strong>: JUMP Up</div>
              <div><strong className="text-slate-100">↓ Arrow / Crouch</strong>: DUCK low</div>
              <div><strong className="text-slate-100">← Arrow / Lean</strong>: Dodge Left</div>
              <div><strong className="text-slate-100">→ Arrow / Lean</strong>: Slide Right</div>
            </div>

            {/* Launch button */}
            <button
              onClick={handleStartRestart}
              className="w-full bg-indigo-650 hover:bg-indigo-600 active:translate-y-0.5 border border-indigo-400/30 text-white font-mono text-sm uppercase tracking-wider py-3.5 px-6 rounded-lg cursor-pointer flex items-center justify-center gap-2 transition-all shadow-md font-bold"
              id="btn-trigger-launch"
            >
              <Play className="w-4 h-4 fill-current" /> Start Gameplay
            </button>
          </div>
        </div>
      )}

      {/* Overlay: GAME OVER SCREEN */}
      {gameState === 'GAMEOVER' && (
        <div id="gameover-screen-overlay" className="absolute inset-0 bg-red-950/80 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center animate-fadeIn">
          <div className="space-y-5 max-w-md">
            <div className="space-y-1">
              <span className="font-mono text-xs text-red-400 font-extrabold uppercase tracking-widest block">system grid offline</span>
              <h2 className="font-sans font-black text-4xl md:text-5xl text-rose-100 uppercase tracking-tight">GAME OVER</h2>
            </div>

            {/* Final metrics summary */}
            <div className="grid grid-cols-2 gap-2 bg-slate-950 border border-slate-800 rounded-lg p-4 font-mono">
              <div className="text-left border-r border-slate-800/80 pr-2">
                <span className="text-[10px] text-slate-500 uppercase block">Distance Score</span>
                <span className="text-2xl font-bold text-slate-200">{varsRef.current.score} m</span>
              </div>
              <div className="text-left pl-2">
                <span className="text-[10px] text-slate-500 uppercase block">Total Coins</span>
                <span className="text-2xl font-bold text-yellow-500">+{varsRef.current.coinsEarned}</span>
              </div>
            </div>

            <button
              onClick={handleStartRestart}
              className="w-full bg-rose-600 hover:bg-rose-500 active:translate-y-0.5 text-white font-mono text-sm uppercase tracking-widest py-3.5 px-6 rounded-lg cursor-pointer flex items-center justify-center gap-2.5 transition-all shadow-md font-bold"
              id="btn-restart-gameover"
            >
              <RotateCcw className="w-4 h-4" /> Run Grid Again
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
