import React, { useEffect, useRef, useState, useCallback } from 'react';
import { FilesetResolver, GestureRecognizer, DrawingUtils } from '@mediapipe/tasks-vision';
import { VirtualKeyboard } from './components/VirtualKeyboard';
import { Play, Settings, MousePointer2, Activity, ClipboardList, Hand } from 'lucide-react';

// Smoothing factor for cursor movement
const CURSOR_SMOOTHING = 0.3;
// Distance threshold for pinch gesture
const PINCH_THRESHOLD = 0.05;
// Cooldown between clicks in milliseconds
const CLICK_COOLDOWN = 500;

const StatCard = ({ title, value }: { title: string, value: string | number }) => (
  <div className="flex flex-col items-center justify-center p-6 bg-[#11151C] border border-[#1F2937] rounded-xl shadow-lg">
    <span className="text-3xl font-mono text-[#00FF9D] mb-2">{value}</span>
    <span className="text-sm text-gray-500 font-medium tracking-wider uppercase">{title}</span>
  </div>
);

const GestureCard = ({ icon, name, desc }: { icon: string, name: string, desc: string }) => (
  <div className="flex items-center gap-4 p-4 bg-[#11151C] border border-[#1F2937] rounded-xl shadow-md">
    <span className="text-3xl">{icon}</span>
    <div>
      <h4 className="text-white font-medium">{name}</h4>
      <p className="text-sm text-gray-500">{desc}</p>
    </div>
  </div>
);

export default function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  
  const [cameraActive, setCameraActive] = useState(false);
  const [text, setText] = useState('');
  const [fps, setFps] = useState(0);
  const [stats, setStats] = useState({ gestures: 0, keys: 0, clicks: 0 });
  const [logs, setLogs] = useState<{time: string, tag: string, msg: string}[]>([]);
  
  // Refs for mutable state in animation loop
  const recognizerRef = useRef<GestureRecognizer | null>(null);
  const lastVideoTimeRef = useRef(-1);
  const requestRef = useRef<number>(0);
  const cursorStateRef = useRef({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
  const lastClickTimeRef = useRef(0);
  const isPinchingRef = useRef(false);
  const lastGestureRef = useRef('IDLE');
  
  // Stats refs for high-frequency updates without re-renders
  const statsRef = useRef({ gestures: 0, keys: 0, clicks: 0 });
  const frameCountRef = useRef(0);
  const lastFpsTimeRef = useRef(performance.now());

  const addLog = useCallback((msg: string, tag: string = 'GESTURE') => {
    setLogs(prev => {
      const newLog = { time: new Date().toLocaleTimeString('en-US', { hour12: false }), tag, msg };
      return [newLog, ...prev].slice(0, 50);
    });
  }, []);

  // Sync stats ref to state periodically
  useEffect(() => {
    const interval = setInterval(() => {
      setStats({ ...statsRef.current });
    }, 500);
    return () => clearInterval(interval);
  }, []);

  const simulateClick = useCallback((x: number, y: number) => {
    const now = performance.now();
    if (now - lastClickTimeRef.current < CLICK_COOLDOWN) return;

    const element = document.elementFromPoint(x, y);
    if (element && element instanceof HTMLElement) {
      // Visual ripple
      const ripple = document.createElement('div');
      ripple.className = 'absolute w-10 h-10 border-2 border-[#00FF9D] rounded-full pointer-events-none animate-ping z-[100]';
      ripple.style.left = `${x - 20}px`;
      ripple.style.top = `${y - 20}px`;
      document.body.appendChild(ripple);
      setTimeout(() => ripple.remove(), 500);

      element.click();
      lastClickTimeRef.current = now;
      statsRef.current.clicks += 1;
      
      // Audio feedback
      try {
        const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
        const oscillator = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        oscillator.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(800, audioCtx.currentTime);
        oscillator.frequency.exponentialRampToValueAtTime(400, audioCtx.currentTime + 0.1);
        gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.1);
        oscillator.start();
        oscillator.stop(audioCtx.currentTime + 0.1);
      } catch (e) {}
    }
  }, []);

  const predictWebcam = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const recognizer = recognizerRef.current;

    if (!video || !canvas || !recognizer) return;

    const now = performance.now();
    
    // FPS Calculation
    frameCountRef.current++;
    if (now - lastFpsTimeRef.current >= 1000) {
      setFps(frameCountRef.current);
      frameCountRef.current = 0;
      lastFpsTimeRef.current = now;
    }

    if (lastVideoTimeRef.current !== video.currentTime) {
      lastVideoTimeRef.current = video.currentTime;
      
      const results = recognizer.recognizeForVideo(video, now);
      
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        // Mirror canvas
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);

        let currentGesture = 'IDLE';
        let isPinching = false;
        let mappedX = 0;
        let mappedY = 0;

        if (results.landmarks && results.landmarks.length > 0) {
          const drawingUtils = new DrawingUtils(ctx);
          
          // Draw all detected hands
          for (const landmarks of results.landmarks) {
            drawingUtils.drawConnectors(landmarks, GestureRecognizer.HAND_CONNECTIONS, {
              color: "#00FF9D",
              lineWidth: 2
            });
            drawingUtils.drawLandmarks(landmarks, { color: "#FFFFFF", lineWidth: 1, radius: 2 });
          }

          // Use primary hand for cursor control
          const primaryHand = results.landmarks[0];
          const primaryGesture = results.gestures[0]?.[0]?.categoryName || 'None';

          const indexTip = primaryHand[8];
          const thumbTip = primaryHand[4];

          // Manual pinch detection
          const dx = indexTip.x - thumbTip.x;
          const dy = indexTip.y - thumbTip.y;
          const distance = Math.sqrt(dx * dx + dy * dy);
          
          if (distance < PINCH_THRESHOLD) {
            isPinching = true;
            currentGesture = 'PINCH';
          } else if (primaryGesture === 'Closed_Fist') {
            currentGesture = 'FIST';
          } else if (primaryGesture === 'Victory') {
            currentGesture = 'PEACE';
          } else if (primaryGesture === 'Open_Palm') {
            currentGesture = 'OPEN_PALM';
          }

          // Map coordinates
          const rawX = (1 - indexTip.x); // Mirrored
          const rawY = indexTip.y;
          
          const activeArea = 0.6;
          const margin = (1 - activeArea) / 2;
          
          mappedX = Math.max(0, Math.min(1, (rawX - margin) / activeArea));
          mappedY = Math.max(0, Math.min(1, (rawY - margin) / activeArea));

          const targetX = mappedX * window.innerWidth;
          const targetY = mappedY * window.innerHeight;

          cursorStateRef.current.x += (targetX - cursorStateRef.current.x) * CURSOR_SMOOTHING;
          cursorStateRef.current.y += (targetY - cursorStateRef.current.y) * CURSOR_SMOOTHING;

          if (isPinching && !isPinchingRef.current) {
            simulateClick(cursorStateRef.current.x, cursorStateRef.current.y);
          }
          isPinchingRef.current = isPinching;

          // Update DOM directly for performance
          if (cursorRef.current) {
            cursorRef.current.style.transform = `translate(${cursorStateRef.current.x}px, ${cursorStateRef.current.y}px)`;
            if (isPinching) {
              cursorRef.current.classList.add('scale-75', 'bg-[#00FF9D]');
              cursorRef.current.classList.remove('border-2');
            } else {
              cursorRef.current.classList.remove('scale-75', 'bg-[#00FF9D]');
              cursorRef.current.classList.add('border-2');
            }
          }
        }

        // Update Virtual Mouse Area readouts
        const xEl = document.getElementById('val-x');
        const yEl = document.getElementById('val-y');
        const stateEl = document.getElementById('val-state');
        const miniCursor = document.getElementById('mini-cursor');
        
        if (xEl) xEl.innerText = results.landmarks?.length > 0 ? Math.round(mappedX * 100).toString() : '-';
        if (yEl) yEl.innerText = results.landmarks?.length > 0 ? Math.round(mappedY * 100).toString() : '-';
        if (stateEl) stateEl.innerText = currentGesture;
        if (miniCursor && results.landmarks?.length > 0) {
          miniCursor.style.left = `${mappedX * 100}%`;
          miniCursor.style.top = `${mappedY * 100}%`;
        }

        // Log gesture changes
        if (currentGesture !== lastGestureRef.current) {
          if (currentGesture !== 'IDLE' && currentGesture !== 'OPEN_PALM') {
            statsRef.current.gestures += 1;
            // We use a timeout to avoid React state update warnings during render phase
            setTimeout(() => addLog(`Gesture recognized: ${currentGesture}`, 'GESTURE'), 0);
          }
          lastGestureRef.current = currentGesture;
        }

        ctx.restore();
      }
    }

    requestRef.current = requestAnimationFrame(predictWebcam);
  }, [simulateClick, addLog]);

  useEffect(() => {
    let isMounted = true;

    async function initMediaPipe() {
      try {
        const wasmPath = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.34/wasm";
        const modelPath = "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task";
        
        addLog('Loading WASM files...', 'SYSTEM');
        const vision = await FilesetResolver.forVisionTasks(wasmPath);
        
        addLog('Fetching AI model...', 'SYSTEM');
        const modelResponse = await fetch(modelPath);
        if (!modelResponse.ok) {
          throw new Error(`Failed to fetch model: ${modelResponse.status} ${modelResponse.statusText}`);
        }
        const modelAssetBuffer = new Uint8Array(await modelResponse.arrayBuffer());
        
        addLog('Initializing recognizer...', 'SYSTEM');
        const recognizer = await GestureRecognizer.createFromOptions(vision, {
          baseOptions: {
            modelAssetBuffer: modelAssetBuffer,
            delegate: "CPU"
          },
          runningMode: "VIDEO",
          numHands: 2
        });

        if (isMounted) {
          recognizerRef.current = recognizer;
          addLog('VirtInput initialized - Starting camera...', 'SYSTEM');
          startCameraInternal();
        }
      } catch (err) {
        console.error("MediaPipe Init Error:", err);
        addLog(`Init Error: ${err instanceof Error ? err.message : String(err)}`, 'ERROR');
      }
    }

    async function startCameraInternal() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ 
          video: { width: 1280, height: 720, facingMode: "user" } 
        });
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.addEventListener('loadeddata', () => {
            if (isMounted) {
              setCameraActive(true);
              addLog('Camera started, AI models active', 'SYSTEM');
              predictWebcam();
            }
          });
        }
      } catch (err) {
        console.error("Camera Error:", err);
        addLog('Camera access denied. Please allow permissions.', 'ERROR');
      }
    }

    initMediaPipe();

    return () => {
      isMounted = false;
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
      if (recognizerRef.current) recognizerRef.current.close();
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach(track => track.stop());
      }
    };
  }, [addLog, predictWebcam]);

  const startCamera = async () => {
    if (cameraActive) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { width: 1280, height: 720, facingMode: "user" } 
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.addEventListener('loadeddata', () => {
          setCameraActive(true);
          addLog('Camera started, AI models active', 'SYSTEM');
          predictWebcam();
        });
      }
    } catch (err) {
      console.error("Camera Error:", err);
      addLog('Camera access denied.', 'ERROR');
    }
  };

  const handleKeyPress = (key: string) => {
    statsRef.current.keys += 1;
    if (key === 'DEL' || key === 'BACKSPACE') {
      setText(prev => prev.slice(0, -1));
    } else if (key === 'SPACE') {
      setText(prev => prev + ' ');
    } else if (['TAB', 'CAPS', 'SHIFT', 'ENTER'].includes(key)) {
      // Ignore special keys for now
    } else {
      setText(prev => prev + key);
    }
  };

  return (
    <div className="min-h-screen bg-[#0A0A0F] text-gray-100 font-sans selection:bg-[#00FF9D]/30 relative overflow-x-hidden">
      {/* Grid Background */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#1F2937_1px,transparent_1px),linear-gradient(to_bottom,#1F2937_1px,transparent_1px)] bg-[size:4rem_4rem] opacity-20 pointer-events-none" />

      <div className="relative z-10 p-6 max-w-[1600px] mx-auto flex flex-col gap-6">
        {/* Header */}
        <header className="flex items-center justify-between">
           <div className="flex items-center gap-3">
             <div className="w-10 h-10 bg-[#00FF9D] rounded-lg flex items-center justify-center shadow-[0_0_15px_rgba(0,255,157,0.3)]">
               <Hand className="w-6 h-6 text-black" />
             </div>
             <h1 className="text-2xl font-bold tracking-wider text-white">VirtInput</h1>
           </div>
           <div className="flex items-center gap-4">
             {!cameraActive && (
               <button onClick={startCamera} className="flex items-center gap-2 px-6 py-2.5 bg-[#00FF9D] hover:bg-[#00E58D] text-black font-bold rounded-lg transition-colors shadow-[0_0_15px_rgba(0,255,157,0.2)]">
                 <Play className="w-4 h-4 fill-current" />
                 Start Camera
               </button>
             )}
             <button className="flex items-center gap-2 px-6 py-2.5 bg-[#11151C] border border-[#1F2937] hover:bg-[#1A222D] text-white font-medium rounded-lg transition-colors shadow-lg">
               <Settings className="w-4 h-4" />
               Settings
             </button>
           </div>
        </header>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
           <StatCard title="FPS" value={fps || '-'} />
           <StatCard title="Gestures" value={stats.gestures} />
           <StatCard title="Keys Typed" value={stats.keys} />
           <StatCard title="Clicks" value={stats.clicks} />
        </div>

        {/* Main Content */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
           {/* Left Column */}
           <div className="flex flex-col gap-6">
             <VirtualKeyboard text={text} onKeyPress={handleKeyPress} />
             
             {/* Virtual Mouse Area */}
             <div className="bg-[#11151C] border border-[#1F2937] rounded-xl p-6 flex flex-col gap-4 shadow-2xl">
               <div className="relative w-full h-48 bg-[#0B0E14] border border-[#1F2937] rounded-xl flex flex-col items-center justify-center overflow-hidden shadow-inner">
                 <MousePointer2 className="w-8 h-8 text-gray-600 mb-2" />
                 <span className="text-gray-500 text-sm">Virtual mouse moves here</span>
                 {!cameraActive && <span className="text-gray-600 text-xs mt-1">Start camera to begin tracking</span>}
                 <div id="mini-cursor" className="absolute w-4 h-4 bg-[#00FF9D] rounded-full shadow-[0_0_15px_#00FF9D] transition-transform duration-75 -translate-x-1/2 -translate-y-1/2 pointer-events-none" style={{ left: '50%', top: '50%', opacity: cameraActive ? 1 : 0 }} />
               </div>
               <div className="grid grid-cols-3 gap-4">
                 <div className="bg-[#0B0E14] border border-[#1F2937] rounded-lg p-3 flex flex-col items-center justify-center shadow-inner">
                   <span className="text-gray-500 text-xs font-mono mb-1">X</span>
                   <span id="val-x" className="text-[#00FF9D] font-mono font-bold">-</span>
                 </div>
                 <div className="bg-[#0B0E14] border border-[#1F2937] rounded-lg p-3 flex flex-col items-center justify-center shadow-inner">
                   <span className="text-gray-500 text-xs font-mono mb-1">Y</span>
                   <span id="val-y" className="text-[#00FF9D] font-mono font-bold">-</span>
                 </div>
                 <div className="bg-[#0B0E14] border border-[#1F2937] rounded-lg p-3 flex flex-col items-center justify-center shadow-inner">
                   <span className="text-gray-500 text-xs font-mono mb-1">STATE</span>
                   <span id="val-state" className="text-purple-400 font-mono font-bold">IDLE</span>
                 </div>
               </div>
             </div>
           </div>

           {/* Right Column */}
           <div className="flex flex-col gap-6">
             {/* Gesture Map */}
             <div className="bg-[#11151C] border border-[#1F2937] rounded-xl p-6 shadow-2xl">
               <div className="flex items-center gap-2 mb-6">
                 <Hand className="w-4 h-4 text-[#00FF9D]" />
                 <span className="text-[#00FF9D] font-mono text-sm font-bold tracking-wider">GESTURE MAP</span>
               </div>
               <div className="grid grid-cols-2 gap-4">
                 <GestureCard icon="🖐️" name="Open Palm" desc="Move Cursor" />
                 <GestureCard icon="🤏" name="Pinch" desc="Left Click" />
                 <GestureCard icon="✊" name="Fist" desc="Right Click" />
                 <GestureCard icon="✌️" name="Peace" desc="Scroll Mode" />
               </div>
             </div>

             {/* Camera Feed */}
             <div className="bg-[#11151C] border border-[#1F2937] rounded-xl p-6 flex-1 flex flex-col shadow-2xl">
               <div className="flex items-center gap-2 mb-4">
                 <Activity className="w-4 h-4 text-[#00FF9D]" />
                 <span className="text-[#00FF9D] font-mono text-sm font-bold tracking-wider">LIVE FEED</span>
               </div>
               <div className="relative w-full flex-1 min-h-[240px] bg-[#0B0E14] border border-[#1F2937] rounded-xl overflow-hidden shadow-inner">
                 {!cameraActive && (
                   <div className="absolute inset-0 flex items-center justify-center text-gray-600 font-mono text-sm">
                     CAMERA OFFLINE
                   </div>
                 )}
                 <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover -scale-x-100" playsInline autoPlay muted />
                 <canvas ref={canvasRef} className="absolute inset-0 w-full h-full object-cover" width={1280} height={720} />
               </div>
             </div>
           </div>
        </div>

        {/* Activity Log */}
        <div className="bg-[#11151C] border border-[#1F2937] rounded-xl overflow-hidden shadow-2xl">
          <div className="flex items-center gap-2 p-4 border-b border-[#1F2937] bg-[#151A22]">
            <ClipboardList className="w-4 h-4 text-[#00FF9D]" />
            <h3 className="text-[#00FF9D] font-mono text-sm font-bold tracking-wider">ACTIVITY LOG</h3>
            <button onClick={() => setLogs([])} className="ml-auto text-xs border border-[#1F2937] text-gray-400 px-3 py-1.5 rounded hover:bg-[#1A222D] hover:text-white transition-colors">CLEAR</button>
          </div>
          <div className="p-4 h-48 overflow-y-auto font-mono text-xs flex flex-col gap-3">
            {logs.map((log, i) => (
              <div key={i} className="flex items-center gap-4">
                <span className="text-gray-500 w-20 shrink-0">{log.time}</span>
                <span className="bg-[#00FF9D]/10 text-[#00FF9D] px-2 py-0.5 rounded w-20 text-center shrink-0">{log.tag}</span>
                <span className="text-gray-300">{log.msg}</span>
              </div>
            ))}
            {logs.length === 0 && (
              <div className="text-gray-600 italic">No activity yet...</div>
            )}
          </div>
        </div>
      </div>

      {/* Global Cursor */}
      <div 
        ref={cursorRef}
        className="fixed top-0 left-0 w-6 h-6 -ml-3 -mt-3 rounded-full border-2 border-[#00FF9D] shadow-[0_0_15px_rgba(0,255,157,0.5)] pointer-events-none z-[100] transition-transform duration-75 ease-out flex items-center justify-center mix-blend-screen"
        style={{ transform: 'translate(-100px, -100px)', opacity: cameraActive ? 1 : 0 }}
      >
        <div className="w-1.5 h-1.5 bg-[#00FF9D] rounded-full" />
      </div>
    </div>
  );
}
