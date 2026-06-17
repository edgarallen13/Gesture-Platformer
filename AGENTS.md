# Developer Agent Manual: Gesture Platformer

## 🎮 Project Overview
The **Gesture Platformer** is an 8-bit retro arcade-style endless runner. The unique hook is **hybrid control input**: it supports classic physical keyboard inputs AND real-time camera-based body gesture recognition (pose/image classification) using **TensorFlow.js** and **Google Teachable Machine** models loaded dynamically via CDNs.

---

## 🛠️ Tech Stack & Dependencies
Refer to [package.json](file:///c:/Users/Admin/Desktop/DICT/Gesture-Platformer/package.json) for the full list:
- **Framework**: React 19 + TypeScript + Vite.
- **Styling**: Tailwind CSS v4 (configured via `@tailwindcss/vite`).
- **Icons**: `lucide-react` for retro UI iconography.
- **Animation**: `motion` (Framer Motion) for custom animations.
- **AI Libraries**: Injected dynamically at runtime via CDN scripts in [GestureController.tsx](file:///c:/Users/Admin/Desktop/DICT/Gesture-Platformer/src/components/GestureController.tsx) (TensorFlow.js and Teachable Machine libraries) to keep the core application bundle lightweight.
- **Audio**: Procedurally generated synth sound effects and looping background tracks using the browser's Web Audio API in [audio.ts](file:///c:/Users/Admin/Desktop/DICT/Gesture-Platformer/src/utils/audio.ts).

---

## 📂 Codebase Architecture & File Links

Here is the directory structure layout pointing directly to code files:

### 1. Core Configuration & Types
- **[types.ts](file:///c:/Users/Admin/Desktop/DICT/Gesture-Platformer/src/types.ts)**: Contains the essential type definitions including:
  - `GameState`: Union of states (`START`, `PLAYING`, `GAMEOVER`, `PAUSED`).
  - `Skin`: Interface representing player skins, costs, and color tokens.
  - `PlayerStats`: Stores high scores, total coin balances, and unlock progress.
  - `Obstacle`, `Collectible`, `Particle`: Game loop entity interfaces.
  - `ControllerMapping`: Custom strings mapping trained poses to game triggers.

### 2. Main Entrypoint & UI Shell
- **[App.tsx](file:///c:/Users/Admin/Desktop/DICT/Gesture-Platformer/src/App.tsx)**: 
  - Manages the general global state (`score`, `coins`, current active skin selection, game states).
  - Handles local persistence (`localStorage`) for stats (`player_stats_data`), unlocked skins catalog (`purchased_skins_catalog`), and achievements list (`unlocked_achievements_matrix`).
  - Implements the HUD layouts (shop tab, achievements matrix, rules guide) styled with Tailwind.

### 3. Core Components
- **[GameCanvas.tsx](file:///c:/Users/Admin/Desktop/DICT/Gesture-Platformer/src/components/GameCanvas.tsx)**:
  - Handles HTML5 `<canvas>` rendering, physics math, entity spawners (obstacles, coins, starry skies), AABB collision boxes, and particle systems.
- **[GestureController.tsx](file:///c:/Users/Admin/Desktop/DICT/Gesture-Platformer/src/components/GestureController.tsx)**:
  - Connects to the user's webcam, injects script tags for TensorFlow.js and Teachable Machine libraries from standard CDNs, downloads metadata and weights from a Teachable Machine model URL, estimates poses, and translates predictions into JUMP/DUCK/LEFT/RIGHT actions.
  - Includes a fallback Virtual Controller simulation for testing without webcam access.

### 4. Audio Engine
- **[audio.ts](file:///c:/Users/Admin/Desktop/DICT/Gesture-Platformer/src/utils/audio.ts)**:
  - A procedural audio engine class `RetroAudioEngine` that runs pure browser oscillators, lowpass filters, and exponential gain ramps. Generates jumps, ducking, coin chimes, explosions, menu clicks, and background melodies.

---

## ⚡ Core Patterns & Guidelines for Agents

When editing code, pay close attention to the following design patterns:

### 🚀 Optimization Pattern: Avoiding React State Lag
To keep the HTML5 Canvas loop smooth at 60 FPS, **do not write state-variable ticks in React**.
- In [GameCanvas.tsx](file:///c:/Users/Admin/Desktop/DICT/Gesture-Platformer/src/components/GameCanvas.tsx), we maintain a React reference `varsRef` to store real-time positions, speed, obstacles, collectibles, particles, and time trackers.
- Direct game loop operations (physics updates, canvas drawing, collision checks) interact only with `varsRef.current`.
- Real-time parent callback updates (e.g., scoring metrics or coins earned) are selectively throttled or fired only when values change, minimizing React re-renders.

### 📐 Physics and Virtual Coordinates
- The engine uses a fixed virtual resolution of **1000 x 450** pixels, with a fixed floor height at `GROUND_Y = 370`.
- During the `tick()` function in the canvas, everything is drawn and recalculated using relative scale coefficients:
  ```typescript
  const scaleX = canvas.width / VIRTUAL_WIDTH;
  const scaleY = canvas.height / VIRTUAL_HEIGHT;
  ctx.scale(scaleX, scaleY);
  ```
- Make sure that if you add obstacles, collectibles, or player sizing changes, you calculate their sizing and positions using this 1000x450 virtual coordinate coordinate system.

### 🔌 Teachable Machine Model Mappings
- Models can be uploaded as a Pose or Image model. Poses are standard and recommended.
- The model URL expects custom labels named: `Idle`, `Jump`, `Duck`, `Left`, `Right`.
- [GestureController.tsx](file:///c:/Users/Admin/Desktop/DICT/Gesture-Platformer/src/components/GestureController.tsx) automatically attempts to map label permutations matching string substrings (e.g., mapping `"crouch"` or `"down"` to the `"duck"` action).

---

## 🛠️ CLI Development Commands
You can propose running the following commands from the workspace root:

- **Install Dependencies**:
  ```powershell
  npm install
  ```
- **Run Locally (Development Dev Server)**:
  ```powershell
  npm run dev
  ```
  *(Launches the app on http://localhost:3000)*
- **Validate Type Checking**:
  ```powershell
  npm run lint
  ```
- **Build Production Bundle**:
  ```powershell
  npm run build
  ```

---

## 💡 Future Roadmap & Implementation Ideas for Agents
If the user asks you to expand the game or build new features, here are excellent ideas ready for agentic implementation:

1. **Integrated LLM Features via Gemini API (`@google/genai`)**:
   - Create a generative level system where the background environment, obstacles, skin flavor texts, or dialog is dynamically hallucinated/designed based on player mood or prompt parameters.
   - Use Gemini to analyze the player's run logs or stats to generate retro pixel badges or dynamic commentary.
2. **New Skins / Store Items**:
   - Define custom skins in `SKINS_DATABASE` inside [App.tsx](file:///c:/Users/Admin/Desktop/DICT/Gesture-Platformer/src/App.tsx) with custom primary/secondary color schemes, matching emojis, and flavor details.
3. **Advanced Obstacles / Hazards**:
   - Add new types of `ObstacleType` in [types.ts](file:///c:/Users/Admin/Desktop/DICT/Gesture-Platformer/src/types.ts).
   - Implement custom procedural render drawings in `GameCanvas.tsx` for your new hazard (e.g. glowing grid barriers, dynamic meteor falls, or crawling traps).
4. **Calibrator Wizard**:
   - Add a step-by-step modal guide that prompts players to hold an "Idle" pose, then a "Jump" pose, measuring average confidence threshold limits to calibrate confidence bounds dynamically!
