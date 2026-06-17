export type GameState = 'START' | 'PLAYING' | 'GAMEOVER' | 'PAUSED';

export interface Skin {
  id: string;
  name: string;
  cost: number;
  unlocked: boolean;
  colors: {
    primary: string;
    secondary: string;
    trail: string;
  };
  emoji: string;
  flavor: string;
}

export interface PlayerStats {
  score: number;
  highScore: number;
  coins: number;
  selectedSkin: string;
  gamesPlayed: number;
  bestDistance: number;
}

export type ObstacleType = 'CACTUS_S' | 'CACTUS_L' | 'PTERODACTYL' | 'PITFALL' | 'BARRIER';

export interface Obstacle {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  type: ObstacleType;
  passed: boolean;
  frame?: number;
  animSpeed?: number;
  floatOffset?: number;
}

export interface Collectible {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  value: number;
  collected: boolean;
  color: string;
  frame: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  alpha: number;
  decay: number;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  icon: string;
  unlockedAt?: string;
}

export type ModelType = 'image' | 'pose';

export interface ControllerMapping {
  jump: string;
  duck: string;
  left: string;
  right: string;
  idle: string;
}

export interface GestureControllerConfig {
  modelUrl: string;
  modelType: ModelType;
  mappings: ControllerMapping;
  minConfidence: number;
}

export interface PredictionResult {
  className: string;
  probability: number;
}
