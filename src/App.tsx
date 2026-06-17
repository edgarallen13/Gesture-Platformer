import { useState, useEffect } from 'react';
import { Sparkles, Trophy, ShoppingBag, Eye, Keyboard, HelpCircle, Gamepad2, Play, Coins, UserCheck, AlertCircle, RefreshCw } from 'lucide-react';
import { GameState, Skin, PlayerStats, Achievement } from './types';
import GameCanvas from './components/GameCanvas';
import GestureController from './components/GestureController';
import { retroAudio } from './utils/audio';

// Default custom blocky retro skin options
const SKINS_DATABASE: Skin[] = [
  { id: 'classic', name: 'Classic Dino', cost: 0, unlocked: true, colors: { primary: '#10b981', secondary: '#f97316', trail: '#f97316' }, emoji: '🦖', flavor: 'The OG digital desert legend.' },
  { id: 'cyber', name: 'Neon CyberDino', cost: 25, unlocked: false, colors: { primary: '#06b6d4', secondary: '#ec4899', trail: '#ec4899' }, emoji: '🤖', flavor: 'Futuristic glowing grid-hacker build.' },
  { id: 'golden', name: 'Superstar Gold', cost: 75, unlocked: false, colors: { primary: '#eab308', secondary: '#ffffff', trail: '#fffbeb' }, emoji: '👑', flavor: 'Made from raw sparkly 18k pixel block-bars.' },
  { id: 'cosmic', name: 'Astronaut Dino', cost: 150, unlocked: false, colors: { primary: '#6366f1', secondary: '#10b981', trail: '#6366f1' }, emoji: '👨‍🚀', flavor: 'Sealed suit ready for deep low-grav crawls.' },
];

// Achievements list database
const ACHIEVEMENTS_DATABASE: Achievement[] = [
  { id: 'first_run', title: 'Grid Crawler', description: 'Boot up and play your very first runner game', unlocked: false, icon: '🎮' },
  { id: 'high_score_100', title: 'Bronze Runner', description: 'Reach a distance score of 100 meters', unlocked: false, icon: '🥉' },
  { id: 'high_score_550', title: 'Gold Champion', description: 'Surpass a distance score of 550 meters', unlocked: false, icon: '🥇' },
  { id: 'coin_pockets', title: 'Shiny Shards', description: 'Amass over 15 gold coins total', unlocked: false, icon: '💰' },
  { id: 'all_skins', title: 'Fashion Icon', description: 'Unlock all 4 custom retro custom outfits', unlocked: false, icon: '🎖️' },
];

export default function App() {
  // Game states
  const [gameState, setGameState] = useState<GameState>('START');
  const [score, setScore] = useState<number>(0);
  const [coinsCollectedThisRun, setCoinsCollectedThisRun] = useState<number>(0);
  const [activeAction, setActiveAction] = useState<'JUMP' | 'DUCK' | 'LEFT' | 'RIGHT' | 'NONE'>('NONE');
  
  // Save/Load States
  const [playerStats, setPlayerStats] = useState<PlayerStats>({
    score: 0,
    highScore: 0,
    coins: 0,
    selectedSkin: 'classic',
    gamesPlayed: 0,
    bestDistance: 0,
  });

  const [skins, setSkins] = useState<Skin[]>(SKINS_DATABASE);
  const [achievements, setAchievements] = useState<Achievement[]>(ACHIEVEMENTS_DATABASE);

  // Status flags
  const [activeTab, setActiveTab] = useState<'shop' | 'achievements' | 'guide'>('shop');
  const [cameraStatus, setCameraStatus] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  const [isWebcamActive, setIsWebcamActive] = useState<boolean>(false);
  const [showUnlockBadge, setShowUnlockBadge] = useState<string | null>(null);

  // Initial load hook
  useEffect(() => {
    // 1. Load general stats
    const savedStats = localStorage.getItem('player_stats_data');
    if (savedStats) {
      try {
        setPlayerStats(JSON.parse(savedStats));
      } catch (e) {
        console.warn('Stale player metrics ignored');
      }
    }

    // 2. Load skin purchase catalog
    const savedSkins = localStorage.getItem('purchased_skins_catalog');
    if (savedSkins) {
      try {
        const parsed: string[] = JSON.parse(savedSkins);
        setSkins(prev => prev.map(s => parsed.includes(s.id) ? { ...s, unlocked: true } : s));
      } catch (e) {
        // Safe bypass to default
      }
    }

    // 3. Load unlocks achievements
    const savedAch = localStorage.getItem('unlocked_achievements_matrix');
    if (savedAch) {
      try {
        const parsed: string[] = JSON.parse(savedAch);
        setAchievements(prev => prev.map(a => parsed.includes(a.id) ? { ...a, unlocked: true } : a));
      } catch (e) {
        // Safe bypass
      }
    }
  }, []);

  // Sync update save data helper
  const saveUserData = (nextStats: PlayerStats, nextSkins: Skin[], nextAch: Achievement[]) => {
    setPlayerStats(nextStats);
    setSkins(nextSkins);
    setAchievements(nextAch);

    localStorage.setItem('player_stats_data', JSON.stringify(nextStats));
    localStorage.setItem('purchased_skins_catalog', JSON.stringify(nextSkins.filter(s => s.unlocked).map(s => s.id)));
    localStorage.setItem('unlocked_achievements_matrix', JSON.stringify(nextAch.filter(a => a.unlocked).map(a => a.id)));
  };

  // Trigger skin purchase or select
  const handleSelectOrBuySkin = (skin: Skin) => {
    retroAudio.playClick();
    if (skin.unlocked) {
      // Direct select
      const updatedStats = { ...playerStats, selectedSkin: skin.id };
      saveUserData(updatedStats, skins, achievements);
    } else {
      // Spend coins
      if (playerStats.coins >= skin.cost) {
        const nextCoins = playerStats.coins - skin.cost;
        const nextSkins = skins.map(s => s.id === skin.id ? { ...s, unlocked: true } : s);
        const updatedStats = { ...playerStats, coins: nextCoins, selectedSkin: skin.id };
        
        // Trigger success chime
        retroAudio.playSuccess();
        
        // Check for all skins achievement
        let updatedAch = [...achievements];
        const allUnlocked = nextSkins.every(s => s.unlocked);
        if (allUnlocked) {
          updatedAch = triggerUnlockAchievement('all_skins', updatedAch);
        }

        saveUserData(updatedStats, nextSkins, updatedAch);
      } else {
        // Error chirp
        retroAudio.playDuck();
        alert('Insufficient gold coins! Complete runs on the grid to earn more coins.');
      }
    }
  };

  // Trigger achievement unlock animation toast
  const triggerUnlockAchievement = (id: string, currentAch: Achievement[]): Achievement[] => {
    const matched = currentAch.find(a => a.id === id);
    if (matched && !matched.unlocked) {
      setShowUnlockBadge(matched.title);
      retroAudio.playSuccess();
      setTimeout(() => setShowUnlockBadge(null), 4500);

      return currentAch.map(a => a.id === id ? { ...a, unlocked: true, unlockedAt: new Date().toLocaleDateString() } : a);
    }
    return currentAch;
  };

  // Game actions hooks
  const handleStartGame = () => {
    setGameState('PLAYING');
    setScore(0);
    setCoinsCollectedThisRun(0);
    retroAudio.startBgm();
  };

  const handleRestartGame = () => {
    setGameState('PLAYING');
    setScore(0);
    setCoinsCollectedThisRun(0);
    retroAudio.startBgm();
  };

  const handleGameOver = (finalScore: number, coinsEarned: number) => {
    setGameState('GAMEOVER');
    retroAudio.stopBgm();

    // Compile new statistics metrics
    const totalCoinsAccrued = playerStats.coins + coinsEarned;
    const statsUpdated = {
      score: finalScore,
      highScore: Math.max(playerStats.highScore, finalScore),
      coins: totalCoinsAccrued,
      selectedSkin: playerStats.selectedSkin,
      gamesPlayed: playerStats.gamesPlayed + 1,
      bestDistance: Math.max(playerStats.bestDistance, finalScore),
    };

    // Calculate Achievement triggers
    let updatedAch = [...achievements];
    // Achievement: Grid Crawler
    updatedAch = triggerUnlockAchievement('first_run', updatedAch);
    
    // Achievement: Bronze Runner
    if (finalScore >= 100) {
      updatedAch = triggerUnlockAchievement('high_score_100', updatedAch);
    }
    
    // Achievement: Gold Champion
    if (finalScore >= 550) {
      updatedAch = triggerUnlockAchievement('high_score_550', updatedAch);
    }

    // Achievement: Shiny Shards
    if (totalCoinsAccrued >= 15) {
      updatedAch = triggerUnlockAchievement('coin_pockets', updatedAch);
    }

    saveUserData(statsUpdated, skins, updatedAch);
  };

  // Fetch selected skin color previews
  const activeSkinObj = skins.find(s => s.id === playerStats.selectedSkin) || skins[0];

  return (
    <div className="min-h-screen bg-[#070b12] text-slate-100 flex flex-col justify-between">
      {/* Dynamic Pop-up Achievement Toast Overlay */}
      {showUnlockBadge && (
        <div id="toast-achievement" className="fixed top-5 right-5 z-50 bg-gradient-to-r from-emerald-550 to-indigo-650 text-slate-50 border border-emerald-400 p-4 rounded-xl shadow-2xl flex items-center space-x-3.5 animate-bounce font-sans">
          <div className="text-3xl">🏆</div>
          <div className="font-mono text-xs">
            <span className="text-[10px] uppercase font-black text-emerald-200 tracking-widest block">achievement unlocked!</span>
            <strong className="text-sm font-bold text-white">{showUnlockBadge}</strong>
          </div>
        </div>
      )}

      {/* Main Container Header */}
      <header id="arcade-header" className="border-b border-slate-900 bg-slate-950/40 backdrop-blur px-6 py-4">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          {/* Logo brand */}
          <div className="flex items-center space-x-3">
            <div className="bg-gradient-to-br from-indigo-550 to-green-400 p-2 rounded-xl border border-indigo-400/20">
              <Gamepad2 className="w-6 h-6 text-slate-950" />
            </div>
            <div>
              <h1 className="font-sans font-black tracking-tight text-xl text-slate-100 flex items-center gap-1.5 uppercase">
                Gesture Platformer <span className="bg-indigo-950 text-indigo-400 px-1.5 py-0.5 rounded text-[10px] font-mono lowercase tracking-normal">v1.2</span>
              </h1>
              <p className="font-mono text-[9px] uppercase tracking-wider text-slate-500">Teachable Machine pose-input grid console</p>
            </div>
          </div>

          {/* Quick HUD Metrics */}
          <div className="flex flex-wrap items-center justify-center gap-3 md:gap-5">
            <div className="bg-slate-950/60 border border-slate-900 px-3 py-1.5 rounded-lg flex items-center space-x-2.5">
              <Trophy className="w-4 h-4 text-amber-400" />
              <div className="font-mono text-xs">
                <span className="text-[9px] text-slate-500 block uppercase">High Score</span>
                <span className="font-bold text-slate-200">{playerStats.highScore} m</span>
              </div>
            </div>

            <div className="bg-slate-950/60 border border-slate-900 px-3 py-1.5 rounded-lg flex items-center space-x-2.5">
              <Coins className="w-4 h-4 text-yellow-400" />
              <div className="font-mono text-xs">
                <span className="text-[9px] text-slate-500 block uppercase">Gold Coins</span>
                <span className="font-bold text-yellow-400">{playerStats.coins}</span>
              </div>
            </div>

            {/* Input System Banner Status */}
            <div className="bg-slate-950/60 border border-slate-900 px-3 py-1.5 rounded-lg flex items-center space-x-2">
              <div className={`w-2 h-2 rounded-full ${isWebcamActive ? 'bg-green-400 animate-pulse' : 'bg-amber-400'}`} />
              <div className="font-mono text-xs">
                <span className="text-[9px] text-slate-500 block uppercase">Tracking Link</span>
                <span className="font-bold text-slate-300">
                  {isWebcamActive ? 'WBCAM_POSE' : 'KEYBOARD_DEFAULT'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main dashboard content area */}
      <main id="dashboard-body" className="flex-1 max-w-7xl w-full mx-auto p-4 md:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* LEFT COLUMN: Main Game Console (7 cols) */}
        <div id="dashboard-col-left" className="lg:col-span-7 space-y-6 flex flex-col">
          {/* Custom retro game container box */}
          <div className="flex-1 min-h-[380px] md:min-h-[440px] flex flex-col justify-between">
            <GameCanvas
              gameState={gameState}
              selectedSkin={activeSkinObj}
              activeAction={activeAction}
              onScoreUpdate={setScore}
              onCoinsCollected={setCoinsCollectedThisRun}
              onGameOver={handleGameOver}
              onStartGame={handleStartGame}
              onRestartGame={handleRestartGame}
            />
          </div>

          {/* Interactive tabs details box (Skins shop, Achievements list, controls guide) */}
          <div id="tabs-deck-frame" className="bg-slate-950/35 border border-slate-900 rounded-xl overflow-hidden shadow-lg flex flex-col">
            <div className="flex bg-slate-950/90 border-b border-slate-900 p-1">
              <button
                onClick={() => { retroAudio.playClick(); setActiveTab('shop'); }}
                className={`flex-1 py-2 font-mono text-[10px] uppercase tracking-wider rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'shop' ? 'bg-slate-900 text-slate-100 border border-slate-800' : 'text-slate-400 hover:text-slate-200'
                }`}
                id="tab-btn-shop"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-indigo-400" /> Coin Skin Vault
              </button>
              <button
                onClick={() => { retroAudio.playClick(); setActiveTab('achievements'); }}
                className={`flex-1 py-2 font-mono text-[10px] uppercase tracking-wider rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'achievements' ? 'bg-slate-900 text-slate-100 border border-slate-800' : 'text-slate-400 hover:text-slate-200'
                }`}
                id="tab-btn-ach"
              >
                <Trophy className="w-3.5 h-3.5 text-yellow-400" /> Grid Badges
              </button>
              <button
                onClick={() => { retroAudio.playClick(); setActiveTab('guide'); }}
                className={`flex-1 py-2 font-mono text-[10px] uppercase tracking-wider rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'guide' ? 'bg-slate-900 text-slate-100 border border-slate-800' : 'text-slate-400 hover:text-slate-200'
                }`}
                id="tab-btn-guide"
              >
                <HelpCircle className="w-3.5 h-3.5 text-sky-400" /> Controls Guide
              </button>
            </div>

            <div className="p-5 flex-1 select-none">
              {/* TAB 1: RETRO DINO SKIN CATALOG SHOP */}
              {activeTab === 'shop' && (
                <div id="tab-skin-shop-layout" className="space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-850 pb-2">
                    <span className="font-mono text-[10px] text-slate-500 uppercase font-bold">dino customization customizer</span>
                    <span className="font-mono text-[10px] text-yellow-500">Balance: {playerStats.coins} Gold Coins</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {skins.map((skin) => {
                      const isSelected = playerStats.selectedSkin === skin.id;
                      return (
                        <div
                          key={skin.id}
                          onClick={() => handleSelectOrBuySkin(skin)}
                          className={`border rounded-lg p-3.5 cursor-pointer transition-all flex items-center justify-between gap-3 ${
                            isSelected
                              ? 'border-indigo-500 bg-indigo-950/20 shadow-[0_0_8px_rgba(99,102,241,0.15)]'
                              : 'border-slate-800/85 hover:border-slate-700 hover:bg-slate-900/40 bg-slate-950/20'
                          }`}
                          id={`shop-skin-item-${skin.id}`}
                        >
                          <div className="flex items-center space-x-3">
                            <span className="text-3xl">{skin.emoji}</span>
                            <div>
                              <strong className="font-sans text-xs font-bold text-slate-100 block">{skin.name}</strong>
                              <span className="font-mono text-[9px] text-slate-450 leading-tight block mt-0.5 max-w-[150px]">{skin.flavor}</span>
                            </div>
                          </div>

                          <div>
                            {isSelected ? (
                              <span className="bg-indigo-950 text-indigo-400 border border-indigo-800 px-2.5 py-0.5 rounded text-[9px] font-mono uppercase font-bold flex items-center gap-1">
                                <UserCheck className="w-3 h-3" /> Selected
                              </span>
                            ) : skin.unlocked ? (
                              <span className="bg-slate-900 text-slate-400 border border-slate-800 px-2.5 py-0.5 rounded text-[9px] font-mono uppercase font-bold hover:text-slate-200">
                                Equitably
                              </span>
                            ) : (
                              <span className="bg-yellow-950 text-yellow-300 border border-yellow-800 font-bold px-2.5 py-0.5 rounded text-[9px] font-mono uppercase flex items-center gap-1 hover:bg-yellow-900 transition-colors">
                                <Coins className="w-3 h-3 text-yellow-400" /> {skin.cost}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 2: GRID ACHIEVEMENTS MATRIX */}
              {activeTab === 'achievements' && (
                <div id="tab-achievements-layout" className="space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-850 pb-2">
                    <span className="font-mono text-[10px] text-slate-500 uppercase font-bold">completion metrics</span>
                    <span className="font-mono text-[10px] text-emerald-400">
                      Unlocks: {achievements.filter(a => a.unlocked).length} / {achievements.length}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {achievements.map((ach) => (
                      <div
                        key={ach.id}
                        className={`border rounded-lg p-3 flex items-center justify-between gap-3.5 ${
                          ach.unlocked
                            ? 'border-emerald-800/60 bg-emerald-950/5'
                            : 'border-slate-850 bg-slate-950/10 opacity-60'
                        }`}
                        id={`ach-item-${ach.id}`}
                      >
                        <div className="flex items-center space-x-3">
                          <span className="text-2xl filter grayscale-0">{ach.icon}</span>
                          <div>
                            <strong className="font-sans text-xs font-semibold text-slate-100 block">{ach.title}</strong>
                            <span className="font-mono text-[9px] text-slate-450 mt-0.5 block">{ach.description}</span>
                          </div>
                        </div>

                        <div>
                          {ach.unlocked ? (
                            <span className="text-[9px] font-mono text-emerald-400 font-bold uppercase tracking-wider bg-emerald-950/40 border border-emerald-900 px-2 py-0.5 rounded">
                              Unlocked {ach.unlockedAt && `on ${ach.unlockedAt}`}
                            </span>
                          ) : (
                            <span className="text-[9px] font-mono text-slate-500 uppercase tracking-wider">
                              Locked
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 3: CONTROLS & PHYSICAL PLAY INSTRUCTIONS */}
              {activeTab === 'guide' && (
                <div id="tab-guide-layout" className="font-mono text-[11px] text-slate-400 space-y-3.5 leading-relaxed">
                  <div className="flex items-center justify-between border-b border-slate-850 pb-2">
                    <span className="text-[10px] text-slate-500 uppercase font-bold">how to control dino</span>
                  </div>

                  <p>
                    This arcade game offers hybrid input. The character reacts instantly to both classic physical keys AND deep webcam gestures estimated using TFJS Pose models:
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                    {/* Keyboard column */}
                    <div className="space-y-1.5">
                      <span className="text-slate-200 font-bold uppercase flex items-center gap-1 text-[10px]">
                        <Keyboard className="w-3.5 h-3.5 text-indigo-400" /> Keyboard Triggers
                      </span>
                      <ul className="list-disc pl-4 space-y-1 text-slate-450">
                        <li><strong className="text-slate-350">Space / W / ↑ Up</strong>: Jump over obstacles</li>
                        <li><strong className="text-slate-350">S / ↓ Down (Hold)</strong>: Duck low to squeeze</li>
                        <li><strong className="text-slate-350">A / ← Left (Slide)</strong>: Dodge backwards on grid</li>
                        <li><strong className="text-slate-350">D / → Right (Slide)</strong>: Dodge forward on grid</li>
                      </ul>
                    </div>

                    {/* Camera column */}
                    <div className="space-y-1.5">
                      <span className="text-slate-200 font-bold uppercase flex items-center gap-1 text-[10px]">
                        <Eye className="w-3.5 h-3.5 text-green-400" /> Camera Body Gestures
                      </span>
                      <ul className="list-disc pl-4 space-y-1 text-slate-450">
                        <li><strong className="text-slate-350">Jump Up (Stand Up tall)</strong>: Player jumps higher</li>
                        <li><strong className="text-slate-350">Squat (Duck level low)</strong>: Player crawls under birds</li>
                        <li><strong className="text-slate-350">Lean Left (Tilt torso left)</strong>: Moves player backwards</li>
                        <li><strong className="text-slate-350">Lean Right (Tilt torso right)</strong>: Slides player forwards</li>
                      </ul>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Pose Estimation Terminal Controls (5 cols) */}
        <div id="dashboard-col-right" className="lg:col-span-5 h-full flex flex-col">
          <GestureController
            onAction={setActiveAction}
            onModelStatusChange={setCameraStatus}
            onWebcamActiveChange={setIsWebcamActive}
          />
        </div>

      </main>

      {/* Grid footer block */}
      <footer id="arcade-footer" className="border-t border-slate-900 bg-slate-950/20 py-4 text-center select-none">
        <p className="font-mono text-[9px] uppercase tracking-wider text-slate-500">
          POWERED BY DEEP TENSORFLOW.JS MODELS & BULLSEYE POSE ENGINES • NO PRIVACY CONTENT TRACKED OR SAVED OUTSIDE LOCALSPACE
        </p>
      </footer>
    </div>
  );
}
