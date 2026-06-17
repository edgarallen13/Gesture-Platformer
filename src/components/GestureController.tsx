import { useState, useEffect, useRef } from 'react';
import { Camera, RefreshCw, Layers, ShieldCheck, Cpu, AlertCircle, HelpCircle, ArrowRight, Check } from 'lucide-react';
import { ModelType, ControllerMapping, PredictionResult } from '../types';
import { retroAudio } from '../utils/audio';

interface GestureControllerProps {
  onAction: (action: 'JUMP' | 'DUCK' | 'LEFT' | 'RIGHT' | 'NONE') => void;
  onModelStatusChange: (status: 'idle' | 'loading' | 'loaded' | 'error') => void;
  onWebcamActiveChange: (active: boolean) => void;
}

// Default class labels mapped to actions
const DEFAULT_MAPPINGS: ControllerMapping = {
  jump: 'Jump',
  duck: 'Duck',
  left: 'Left',
  right: 'Right',
  idle: 'Idle',
};

export default function GestureController({
  onAction,
  onModelStatusChange,
  onWebcamActiveChange,
}: GestureControllerProps) {
  // Config state
  const [modelUrl, setModelUrl] = useState<string>('https://teachablemachine.withgoogle.com/models/orM6qFcxY/'); // Standard placeholder
  const [modelType, setModelType] = useState<ModelType>('pose');
  const [minConfidence, setMinConfidence] = useState<number>(0.75);
  const [mappings, setMappings] = useState<ControllerMapping>(DEFAULT_MAPPINGS);

  // Status & UI States
  const [libsReady, setLibsReady] = useState<boolean>(false);
  const [loadingLibs, setLoadingLibs] = useState<boolean>(false);
  const [modelStatus, setModelStatus] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  const [isWebcamActive, setIsWebcamActive] = useState<boolean>(false);
  const [predictions, setPredictions] = useState<PredictionResult[]>([]);
  const [activeAction, setActiveAction] = useState<string>('NONE');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [infoOpen, setInfoOpen] = useState<boolean>(false);

  // Simulation mode
  const [simulationActive, setSimulationActive] = useState<boolean>(true);

  // References
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const modelRef = useRef<any>(null); // TM model instance
  const tmWebcamRef = useRef<any>(null); // TM webcam wrapper if used

  // Notify parent of outer changes
  useEffect(() => {
    onModelStatusChange(modelStatus);
  }, [modelStatus, onModelStatusChange]);

  useEffect(() => {
    onWebcamActiveChange(isWebcamActive);
  }, [isWebcamActive, onWebcamActiveChange]);

  // Load TensorFlow.js and Teachable Machine libraries from CDN
  const loadCdnLibraries = (): Promise<boolean> => {
    if (libsReady) return Promise.resolve(true);
    setLoadingLibs(true);
    setErrorMessage('');

    return new Promise((resolve) => {
      // 1. Inject TensorFlow.js
      const tfScript = document.createElement('script');
      tfScript.src = 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js';
      tfScript.async = true;

      tfScript.onload = () => {
        // 2. Inject Teachable Machine Pose + Image Libraries
        const imageScript = document.createElement('script');
        imageScript.src = 'https://cdn.jsdelivr.net/npm/@teachablemachine/image@0.8.6/dist/teachablemachine-image.min.js';
        imageScript.async = true;

        const poseScript = document.createElement('script');
        poseScript.src = 'https://cdn.jsdelivr.net/npm/@teachablemachine/pose@0.8.6/dist/teachablemachine-pose.min.js';
        poseScript.async = true;

        let scriptsLoaded = 0;
        const checkAllLoaded = () => {
          scriptsLoaded++;
          if (scriptsLoaded === 2) {
            setLibsReady(true);
            setLoadingLibs(false);
            resolve(true);
          }
        };

        imageScript.onload = checkAllLoaded;
        poseScript.onload = checkAllLoaded;

        imageScript.onerror = () => {
          setErrorMessage('Could not load Teachable Machine Image library.');
          setLoadingLibs(false);
          resolve(false);
        };

        poseScript.onerror = () => {
          setErrorMessage('Could not load Teachable Machine Pose library.');
          setLoadingLibs(false);
          resolve(false);
        };

        document.body.appendChild(imageScript);
        document.body.appendChild(poseScript);
      };

      tfScript.onerror = () => {
        setErrorMessage('Could not load TensorFlow.js from CDN.');
        setLoadingLibs(false);
        resolve(false);
      };

      document.body.appendChild(tfScript);
    });
  };

  // Handle Model Loading
  const handleLoadModel = async () => {
    retroAudio.playClick();
    setErrorMessage('');
    
    // Ensure libraries are fully loaded first
    const ready = await loadCdnLibraries();
    if (!ready) return;

    // Direct sanity format mapping for TM URLs
    let cleanUrl = modelUrl.trim();
    if (!cleanUrl) {
      setErrorMessage('Please enter a valid Teachable Machine URL.');
      return;
    }
    if (!cleanUrl.endsWith('/')) {
      cleanUrl += '/';
    }

    setModelStatus('loading');
    setSimulationActive(false); // Stop simulation once they load a real model

    try {
      const modelJsonURL = cleanUrl + 'model.json';
      const metadataJsonURL = cleanUrl + 'metadata.json';
      
      let loadedModel: any = null;

      if (modelType === 'image') {
        const tmImage = (window as any).tmImage;
        if (!tmImage) throw new Error('Teachable Machine Image library is not present globally.');
        loadedModel = await tmImage.load(modelJsonURL, metadataJsonURL);
      } else {
        const tmPose = (window as any).tmPose;
        if (!tmPose) throw new Error('Teachable Machine Pose library is not present globally.');
        loadedModel = await tmPose.load(modelJsonURL, metadataJsonURL);
      }

      modelRef.current = loadedModel;
      
      // Load standard classes into mappings if they differ
      const classes = loadedModel.getClassLabels();
      if (classes && classes.length > 0) {
        const newMappings = { ...mappings };
        // Try mapping them automatically if simple terms exist
        classes.forEach((label: string) => {
          const lower = label.toLowerCase();
          if (lower.includes('jump') || lower.includes('up')) newMappings.jump = label;
          else if (lower.includes('duck') || lower.includes('down') || lower.includes('crouch')) newMappings.duck = label;
          else if (lower.includes('left')) newMappings.left = label;
          else if (lower.includes('right')) newMappings.right = label;
          else if (lower.includes('idle') || lower.includes('neutral') || lower.includes('stay')) newMappings.idle = label;
        });
        // Custom label handling for Happy (jump) and Sad (duck)
        const happyLabel = classes.find(l => l.toLowerCase().includes('happy'));
        const sadLabel = classes.find(l => l.toLowerCase().includes('sad'));
        if (happyLabel) newMappings.jump = happyLabel;
        if (sadLabel) newMappings.duck = sadLabel;
        setMappings(newMappings);
      }

      setModelStatus('loaded');
      
      // Auto start video if not already running
      if (!isWebcamActive) {
        startWebcam();
      }
    } catch (err: any) {
      console.error(err);
      setErrorMessage(`Failed to load model: ${err.message || 'Make sure the developer CORS or URL is correct'}`);
      setModelStatus('error');
    }
  };

  // Start Webcam standard browser streamer
  const startWebcam = async () => {
    retroAudio.playClick();
    setErrorMessage('');
    
    if (streamRef.current) {
      // Discard active
      stopWebcam();
    }

    try {
      const constraints: MediaStreamConstraints = {
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: 'user',
        },
        audio: false,
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;
      
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }

      setIsWebcamActive(true);
    } catch (err: any) {
      console.error(err);
      setErrorMessage(`Cannot access webcam: ${err.message || 'Please grant camera access'}`);
      setIsWebcamActive(false);
    }
  };

  // Turn off Webcam
  const stopWebcam = () => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    setIsWebcamActive(false);
    setPredictions([]);
    setActiveAction('NONE');
    onAction('NONE');
  };

  // Prediction frames loop
  useEffect(() => {
    if (!isWebcamActive) return;

    const runFrame = async () => {
      if (!videoRef.current || videoRef.current.paused || videoRef.current.ended) {
        animationFrameRef.current = requestAnimationFrame(runFrame);
        return;
      }

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      const video = videoRef.current;

      // Handle raw dimensions matching
      if (canvas && video && ctx) {
        if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
          canvas.width = video.videoWidth || 640;
          canvas.height = video.videoHeight || 480;
        }

        // Draw flipped mirror horizontal view
        ctx.save();
        ctx.scale(-1, 1);
        ctx.drawImage(video, -canvas.width, 0, canvas.width, canvas.height);
        ctx.restore();
      }

      // Check model prediction
      if (modelRef.current && (modelStatus === 'loaded')) {
        try {
          let prediction: PredictionResult[] = [];
          let poseDetails: any = null;

          if (modelType === 'pose') {
            // Predict returns { pose, predictions }
            const { pose, predictions: plist } = await modelRef.current.estimatePose(video);
            prediction = plist as PredictionResult[];
            poseDetails = pose;

            // Draw pose visual feedback on matching skeleton
            if (canvas && ctx && poseDetails) {
              const tmPose = (window as any).tmPose;
              if (tmPose) {
                // Adjust for mirror display mapping
                ctx.save();
                ctx.scale(-1, 1);
                ctx.translate(-canvas.width, 0);
                tmPose.drawSkeleton(poseDetails.keypoints, minConfidence, ctx);
                tmPose.drawKeypoints(poseDetails.keypoints, minConfidence, ctx);
                ctx.restore();
              }
            }
          } else {
            // TM Image prediction
            prediction = await modelRef.current.predict(video) as PredictionResult[];
          }

          // Sort predictions by higher probability
          const mappedPredictions = prediction.map(p => ({
            className: p.className,
            probability: p.probability
          }));
          
          setPredictions(mappedPredictions);

          // Find the highly matching active action
          let highestPred = mappedPredictions.reduce((prev, current) => 
            (prev.probability > current.probability) ? prev : current, 
            { className: 'Idle', probability: 0 }
          );

          if (highestPred.probability >= minConfidence) {
            const currentLabel = highestPred.className;
            let triggered: 'JUMP' | 'DUCK' | 'LEFT' | 'RIGHT' | 'NONE' = 'NONE';

            if (currentLabel === mappings.jump) {
              triggered = 'JUMP';
            } else if (currentLabel === mappings.duck) {
              triggered = 'DUCK';
            } else if (currentLabel === mappings.left) {
              triggered = 'LEFT';
            } else if (currentLabel === mappings.right) {
              triggered = 'RIGHT';
            } else if (currentLabel === mappings.idle) {
              triggered = 'NONE';
            }

            if (activeAction !== triggered) {
              setActiveAction(triggered);
              onAction(triggered);
            }
          } else {
            if (activeAction !== 'NONE') {
              setActiveAction('NONE');
              onAction('NONE');
            }
          }

        } catch (err) {
          console.error('Prediction loop failure:', err);
        }
      }

      animationFrameRef.current = requestAnimationFrame(runFrame);
    };

    animationFrameRef.current = requestAnimationFrame(runFrame);

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [isWebcamActive, modelStatus, modelType, minConfidence, mappings, activeAction, onAction]);

  // Clean-up on unmount
  useEffect(() => {
    return () => {
      stopWebcam();
    };
  }, []);

  // Simulator helper trigger actions manually
  const triggerSimAction = (action: 'JUMP' | 'DUCK' | 'LEFT' | 'RIGHT' | 'NONE') => {
    retroAudio.playClick();
    setActiveAction(action);
    onAction(action);
  };

  return (
    <div id="gesture-console-container" className="bg-slate-900 border border-slate-700/60 rounded-xl p-5 shadow-2xl space-y-5">
      {/* Console Heading */}
      <div id="gesture-console-header" className="flex items-center justify-between pb-3 border-b border-slate-800">
        <div className="flex items-center space-x-2.5">
          <div className="w-2.5 h-2.5 bg-green-500 rounded-full animate-ping" />
          <h2 className="font-mono text-sm uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
            <Cpu className="w-4 h-4 text-green-400" /> pose estimation terminal
          </h2>
        </div>
        <button
          onClick={() => setInfoOpen(!infoOpen)}
          className="text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
          title="How to get a Teachable Machine model URL?"
          id="btn-show-tm-info"
        >
          <HelpCircle className="w-4 h-4" />
        </button>
      </div>

      {/* Accordion Guide: How to generate Teachable Machine model URL */}
      {infoOpen && (
        <div id="tm-guide-accordion" className="bg-slate-950/80 p-4 rounded-lg font-mono text-xs text-slate-400 border border-slate-800 space-y-2 animate-fadeIn">
          <p className="text-slate-300 font-semibold mb-1">How to create & link your model:</p>
          <ol className="list-decimal pl-4 space-y-1">
            <li>Go to <a href="https://teachablemachine.withgoogle.com/" target="_blank" rel="noreferrer" className="text-green-400 underline hover:text-green-300">Teachable Machine</a></li>
            <li>Select <strong className="text-slate-200">Pose Project</strong> (Standard) or <strong className="text-slate-200">Image Project</strong>.</li>
            <li>Add these custom classes & train poses:
              <ul className="list-disc pl-4 mt-1 space-y-0.5 text-slate-300">
                <li><code className="text-green-400">Idle</code> - Standing normal</li>
                <li><code className="text-green-400">Jump</code> - Hands raised or jumping up</li>
                <li><code className="text-green-400">Duck</code> - Ducking down / crouching</li>
                <li><code className="text-green-400">Left</code> - Leaning to left side</li>
                <li><code className="text-green-400">Right</code> - Leaning to right side</li>
              </ul>
            </li>
            <li>Click <strong className="text-slate-200">Train Model</strong>, then click <strong className="text-slate-200">Export Model</strong>.</li>
            <li>Make sure to select <strong className="text-emerald-400 bg-emerald-950/50 px-1 py-0.5 rounded">Upload (shareable link)</strong> and click upload.</li>
            <li>Copy the generated code URL and paste it here below!</li>
          </ol>
        </div>
      )}

      {/* Model Input Config row */}
      <div id="model-config-panel" className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-8 space-y-1.5">
          <label className="font-mono text-[10px] text-slate-400 uppercase tracking-wider block">Teachable Machine URL</label>
          <div className="relative">
            <input
              type="text"
              value={modelUrl}
              onChange={(e) => setModelUrl(e.target.value)}
              placeholder="e.g. https://teachablemachine.withgoogle.com/models/orM6qFcxY/"
              className="w-full bg-slate-950 border border-slate-700/80 rounded px-3 py-2 text-xs font-mono text-slate-100 placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-green-400 focus:border-green-400"
              id="input-tm-url"
            />
          </div>
        </div>

        <div className="md:col-span-4 space-y-1.5">
          <label className="font-mono text-[10px] text-slate-400 uppercase tracking-wider block">Model Target Type</label>
          <div className="grid grid-cols-2 bg-slate-950 rounded border border-slate-700/80 p-0.5">
            <button
              onClick={() => { retroAudio.playClick(); setModelType('pose'); }}
              className={`py-1 rounded font-mono text-[10px] uppercase cursor-pointer transition-all ${
                modelType === 'pose' ? 'bg-slate-800 text-green-400' : 'text-slate-400 hover:text-slate-300'
              }`}
              id="btn-model-type-pose"
            >
              Pose
            </button>
            <button
              onClick={() => { retroAudio.playClick(); setModelType('image'); }}
              className={`py-1 rounded font-mono text-[10px] uppercase cursor-pointer transition-all ${
                modelType === 'image' ? 'bg-slate-800 text-green-400' : 'text-slate-400 hover:text-slate-300'
              }`}
              id="btn-model-type-image"
            >
              Image
            </button>
          </div>
        </div>
      </div>

      {/* Error Message banner */}
      {errorMessage && (
        <div id="error-banner" className="bg-red-950/70 border border-red-800/40 rounded p-3 flex items-start gap-2 text-red-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="font-mono text-xs">
            <span className="font-semibold">Error:</span> {errorMessage}
          </div>
        </div>
      )}

      {/* Trigger & Calibration Controls */}
      <div id="calibration-row" className="flex flex-wrap items-center gap-3">
        <button
          onClick={handleLoadModel}
          disabled={loadingLibs || modelStatus === 'loading'}
          className={`px-4 py-2 rounded text-xs font-mono uppercase tracking-wider cursor-pointer flex items-center justify-center gap-2 transition-all ${
            modelStatus === 'loaded'
              ? 'bg-green-600 hover:bg-green-500 text-slate-50 border border-green-400/50'
              : 'bg-indigo-600 hover:bg-indigo-500 text-slate-50'
          }`}
          id="btn-load-tm-model"
        >
          {loadingLibs || modelStatus === 'loading' ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              {loadingLibs ? 'Loading scripts...' : 'Compiling...'}
            </>
          ) : modelStatus === 'loaded' ? (
            <>
              <ShieldCheck className="w-3.5 h-3.5 text-green-200" />
              Model Loaded
            </>
          ) : (
            <>
              <Layers className="w-3.5 h-3.5" />
              Link Gesture Model
            </>
          )}
        </button>

        {/* Camera toggle */}
        <button
          onClick={isWebcamActive ? stopWebcam : startWebcam}
          className={`px-4 py-2 rounded text-xs font-mono uppercase tracking-wider cursor-pointer flex items-center justify-center gap-2 transition-all ${
            isWebcamActive 
              ? 'bg-rose-950 text-rose-200 border border-rose-800 hover:bg-rose-900' 
              : 'bg-slate-850 text-slate-200 border border-slate-700 hover:bg-slate-800'
          }`}
          id="btn-toggle-webcam"
        >
          <Camera className="w-3.5 h-3.5" />
          {isWebcamActive ? 'Disable Camera' : 'Enable Camera'}
        </button>

        {/* Configuration Confidence slider */}
        <div className="flex-1 min-w-[150px] bg-slate-950/60 rounded px-3 py-1.5 border border-slate-800/80 flex items-center justify-between">
          <span className="font-mono text-[9px] text-slate-400 uppercase">Min Confidence:</span>
          <div className="flex items-center space-x-2">
            <input
              type="range"
              min="0.4"
              max="0.95"
              step="0.05"
              value={minConfidence}
              onChange={(e) => setMinConfidence(parseFloat(e.target.value))}
              className="w-16 h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-green-400"
              id="slider-min-confidence"
            />
            <span className="font-mono text-[10px] font-bold text-green-400">{Math.round(minConfidence * 100)}%</span>
          </div>
        </div>
      </div>

      {/* Interactive Class Customizer (Only shown when model loads/customizes) */}
      <div id="class-mapper-terminal" className="bg-slate-950 border border-slate-800 rounded p-4.5 space-y-3.5">
        <div className="flex items-center justify-between border-b border-slate-900 pb-2">
          <h3 className="font-mono text-[10px] text-slate-400 uppercase tracking-widest flex items-center gap-1">
            <Layers className="w-3 h-3 text-indigo-400" /> Custom pose classification mapping
          </h3>
          <span className="text-[9px] font-mono text-slate-500">Edit mappings below to match your TM labels</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {/* Jump */}
          <div className="space-y-1">
            <label className="font-mono text-[9px] text-sky-400 font-bold block">JUMP ACTION</label>
            <input
              type="text"
              value={mappings.jump}
              onChange={(e) => setMappings({ ...mappings, jump: e.target.value })}
              className="w-full bg-slate-900 border border-slate-800 rounded p-1.5 font-mono text-[10px] text-slate-200"
              id="mapping-input-jump"
              title="Jump class name"
            />
          </div>
          {/* Duck */}
          <div className="space-y-1">
            <label className="font-mono text-[9px] text-rose-400 font-bold block">DUCK ACTION</label>
            <input
              type="text"
              value={mappings.duck}
              onChange={(e) => setMappings({ ...mappings, duck: e.target.value })}
              className="w-full bg-slate-900 border border-slate-800 rounded p-1.5 font-mono text-[10px] text-slate-200"
              id="mapping-input-duck"
              title="Duck class name"
            />
          </div>
          {/* Left */}
          <div className="space-y-1">
            <label className="font-mono text-[9px] text-amber-400 font-bold block">LEFT ACTION</label>
            <input
              type="text"
              value={mappings.left}
              onChange={(e) => setMappings({ ...mappings, left: e.target.value })}
              className="w-full bg-slate-900 border border-slate-800 rounded p-1.5 font-mono text-[10px] text-slate-200"
              id="mapping-input-left"
              title="Left class name"
            />
          </div>
          {/* Right */}
          <div className="space-y-1">
            <label className="font-mono text-[9px] text-emerald-400 font-bold block">RIGHT ACTION</label>
            <input
              type="text"
              value={mappings.right}
              onChange={(e) => setMappings({ ...mappings, right: e.target.value })}
              className="w-full bg-slate-900 border border-slate-800 rounded p-1.5 font-mono text-[10px] text-slate-200"
              id="mapping-input-right"
              title="Right class name"
            />
          </div>
          {/* Idle */}
          <div className="space-y-1 col-span-2 sm:col-span-1">
            <label className="font-mono text-[9px] text-slate-400 font-bold block">IDLE / STAND</label>
            <input
              type="text"
              value={mappings.idle}
              onChange={(e) => setMappings({ ...mappings, idle: e.target.value })}
              className="w-full bg-slate-900 border border-slate-800 rounded p-1.5 font-mono text-[10px] text-slate-200"
              id="mapping-input-idle"
              title="Idle class name"
            />
          </div>
        </div>
      </div>

      {/* Main interactive camera stream, status parameters, and simulated fallback section */}
      <div id="gesture-visualizer-grid" className="grid grid-cols-1 md:grid-cols-12 gap-4">
        {/* Webcam stream viewport */}
        <div className="md:col-span-7 bg-slate-950 border border-slate-800 rounded-lg relative aspect-video flex items-center justify-center overflow-hidden">
          {/* Invisible native video feed, used by canvas overlay predictions */}
          <video
            ref={videoRef}
            className="hidden"
            playsInline
            muted
          />

          {/* Webgl visual skeleton tracking overlay canvas */}
          {isWebcamActive ? (
            <canvas
              ref={canvasRef}
              className="w-full h-full object-cover scale-x-1"
            />
          ) : (
            <div className="text-center p-6 space-y-3">
              <Camera className="w-10 h-10 text-slate-600 mx-auto animate-pulse" />
              <p className="font-mono text-xs text-slate-500">Camera Feed Offline</p>
              <button
                onClick={startWebcam}
                className="bg-slate-800 hover:bg-slate-750 text-slate-300 font-mono text-[10px] uppercase tracking-wider px-3 py-1.5 rounded cursor-pointer border border-slate-700"
                id="btn-camera-inline-start"
              >
                Start Webcam Feed
              </button>
            </div>
          )}

          {/* Real-time floating prediction HUD overlay on active gesture */}
          {activeAction !== 'NONE' && (
            <div className="absolute top-3 left-3 bg-green-500/90 text-slate-950 border border-green-300 px-2.5 py-1 rounded font-mono text-xs font-bold shadow-md uppercase tracking-widest flex items-center gap-1.5 animate-bounce">
              <Check className="w-3.5 h-3.5 stroke-[3px]" /> gesture: {activeAction}
            </div>
          )}
        </div>

        {/* Action probability logger results side list */}
        <div className="md:col-span-5 bg-slate-950 border border-slate-800 rounded-lg p-4 flex flex-col justify-between">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-900 pb-1.5">
              <div className="flex items-center space-x-1.5">
                <Cpu className="w-3.5 h-3.5 text-teal-400" />
                <span className="font-mono text-[10px] text-slate-300 uppercase font-bold">Neural Confidence Scores</span>
              </div>
              <span className={`px-2 py-0.5 font-mono text-[9px] rounded uppercase ${
                modelStatus === 'loaded' ? 'bg-green-950 text-green-300 border border-green-800' : 'bg-amber-950 text-amber-300 border border-amber-800'
              }`}>
                {modelStatus === 'loaded' ? 'ONLINE_MODEL' : 'VIRTUAL_SIM'}
              </span>
            </div>

            {/* Confidence Graph */}
            <div className="space-y-3">
              {modelStatus === 'loaded' && predictions.length > 0 ? (
                predictions.map((p, index) => {
                  const isSuccess = p.probability >= minConfidence;
                  let colorClass = 'bg-slate-700';
                  if (isSuccess) {
                    if (p.className === mappings.jump) colorClass = 'bg-sky-500';
                    else if (p.className === mappings.duck) colorClass = 'bg-rose-500';
                    else if (p.className === mappings.left) colorClass = 'bg-amber-500';
                    else if (p.className === mappings.right) colorClass = 'bg-emerald-500';
                  }

                  return (
                    <div key={index} className="space-y-1">
                      <div className="flex items-center justify-between font-mono text-[10px]">
                        <span className={`font-semibold ${isSuccess ? 'text-slate-200' : 'text-slate-500'}`}>{p.className}</span>
                        <span className={`font-bold ${isSuccess ? 'text-green-400' : 'text-slate-500'}`}>
                          {Math.round(p.probability * 100)}%
                        </span>
                      </div>
                      <div className="w-full bg-slate-900 h-2.5 rounded-full overflow-hidden border border-slate-800">
                        <div
                          className={`h-full rounded-full transition-all duration-100 ${colorClass}`}
                          style={{ width: `${Math.min(100, Math.max(0, p.probability * 100))}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="space-y-3">
                  {/* Default Simulator View representation info */}
                  <p className="font-mono text-[11px] text-slate-400 leading-relaxed">
                    No custom Teachable Machine model URL linked yet. The game uses standard <strong className="text-slate-200">Keyboard Controls</strong> (Arrow keys / WASD) by default, and you can also test dynamic mechanics instantly using the **Virtual Pose Controller** below!
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Virtual Quick simulator trigger buttons */}
          <div className="pt-4 border-t border-slate-900 mt-4 space-y-2">
            <span className="font-mono text-[9px] text-slate-500 uppercase block">Virtual Controller (Instant Gesture Sim)</span>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-1.5">
              <button
                onClick={() => triggerSimAction('JUMP')}
                className={`py-1.5 rounded font-mono text-[10px] font-bold cursor-pointer border uppercase transition-all ${
                  activeAction === 'JUMP' ? 'bg-sky-550 text-slate-950 border-sky-300 scale-[1.03]' : 'bg-slate-900 text-sky-400 border-slate-800 hover:border-sky-500/50'
                }`}
                id="btn-sim-jump"
              >
                Jump
              </button>
              <button
                onClick={() => triggerSimAction('DUCK')}
                className={`py-1.5 rounded font-mono text-[10px] font-bold cursor-pointer border uppercase transition-all ${
                  activeAction === 'DUCK' ? 'bg-rose-550 text-slate-950 border-rose-300 scale-[1.03]' : 'bg-slate-900 text-rose-400 border-slate-800 hover:border-rose-500/50'
                }`}
                id="btn-sim-duck"
              >
                Duck
              </button>
              <button
                onClick={() => triggerSimAction('LEFT')}
                className={`py-1.5 rounded font-mono text-[10px] font-bold cursor-pointer border uppercase transition-all ${
                  activeAction === 'LEFT' ? 'bg-amber-550 text-slate-950 border-amber-300 scale-[1.03]' : 'bg-slate-900 text-amber-400 border-slate-800 hover:border-amber-500/50'
                }`}
                id="btn-sim-left"
              >
                ← Left
              </button>
              <button
                onClick={() => triggerSimAction('RIGHT')}
                className={`py-1.5 rounded font-mono text-[10px] font-bold cursor-pointer border uppercase transition-all ${
                  activeAction === 'RIGHT' ? 'bg-emerald-550 text-slate-950 border-emerald-300 scale-[1.03]' : 'bg-slate-900 text-emerald-400 border-slate-800 hover:border-emerald-500/50'
                }`}
                id="btn-sim-right"
              >
                Right →
              </button>
            </div>
            {activeAction !== 'NONE' && (
              <button
                onClick={() => triggerSimAction('NONE')}
                className="w-full mt-1.5 py-1 text-center bg-slate-800 text-slate-300 hover:text-slate-200 rounded font-mono text-[9px] uppercase cursor-pointer border border-slate-700"
                id="btn-sim-release"
              >
                Release Action [Neutral]
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
