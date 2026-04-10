import React, { useState, useEffect, useRef } from 'react';
import { 
  CloudRain, 
  ThermometerSun, 
  Wind, 
  Layers, 
  AlertTriangle, 
  Activity, 
  Map as MapIcon, 
  Bell, 
  Droplets, 
  Sun, 
  Waves, 
  Maximize, 
  Minimize, 
  Menu, 
  X
} from 'lucide-react';
import * as THREE from 'three';

// --- CUSTOM LOGO COMPONENT (Sun illuminating Earth) ---
const ZeniteLogo = () => (
  <div className="relative w-10 h-10 flex items-center justify-center">
    <div className="absolute inset-0 bg-gradient-to-tr from-orange-500 to-yellow-300 rounded-full blur-sm opacity-50 animate-pulse"></div>
    <Sun className="absolute text-yellow-400 w-6 h-6 z-10" />
    <div className="absolute bottom-0 w-8 h-4 bg-blue-500/40 rounded-t-full border-t border-blue-300/50 backdrop-blur-sm"></div>
  </div>
);

export default function App() {
  // --- UI STATES ---
  const [activeLayer, setActiveLayer] = useState('none'); 
  const [isSimulating, setIsSimulating] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  
  // Dynamic Parameters
  const [globalTemp, setGlobalTemp] = useState(28);
  const [windSpeed, setWindSpeed] = useState(45);
  const [rainIntensity, setRainIntensity] = useState(80);
  const [drainageCapacity, setDrainageCapacity] = useState(60); 
  const [timeOfDay, setTimeOfDay] = useState(14); 

  // --- THREE.JS REFERENCES ---
  const mapContainerRef = useRef(null);
  const sceneRef = useRef(null);
  const rendererRef = useRef(null);
  const cameraRef = useRef(null);
  const buildingsRef = useRef([]);
  const waterRef = useRef(null);
  const dirLightRef = useRef(null);
  const ambientLightRef = useRef(null);
  
  const rainSystemRef = useRef(null);
  const windSystemRef = useRef(null);
  const heightMapRef = useRef(new Map()); 
  const labelsRef = useRef([]); 
  
  const frameIdRef = useRef(null);

  const stateRefs = useRef({ 
    activeLayer, isSimulating, rainIntensity, windSpeed, drainageCapacity, timeOfDay, globalTemp 
  });

  useEffect(() => {
    stateRefs.current = { activeLayer, isSimulating, rainIntensity, windSpeed, drainageCapacity, timeOfDay, globalTemp };
  }, [activeLayer, isSimulating, rainIntensity, windSpeed, drainageCapacity, timeOfDay, globalTemp]);

  useEffect(() => {
    const handleFullscreenChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(err => console.warn(err.message));
    } else {
      document.exitFullscreen();
    }
  };

  // --- 3D ENVIRONMENT INITIALIZATION ---
  useEffect(() => {
    if (!mapContainerRef.current) return;
    const container = mapContainerRef.current;
    
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x020617); 
    scene.fog = new THREE.FogExp2(0x020617, 0.005);
    sceneRef.current = scene;

    // Adjusted camera position for wider view as requested
    const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 1, 2500);
    camera.position.set(160, 130, 160); 
    camera.lookAt(0, 0, 0);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.shadowMap.enabled = true; 
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = ''; 
    
    const labelsContainer = document.createElement('div');
    labelsContainer.className = 'absolute inset-0 pointer-events-none overflow-hidden z-20';
    
    container.appendChild(renderer.domElement);
    container.appendChild(labelsContainer);
    rendererRef.current = renderer;

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.3);
    scene.add(ambientLight);
    ambientLightRef.current = ambientLight;

    const dirLight = new THREE.DirectionalLight(0xfffaed, 1.2);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.near = 10;
    dirLight.shadow.camera.far = 500;
    dirLight.shadow.camera.left = -200;
    dirLight.shadow.camera.right = 200;
    dirLight.shadow.camera.top = 200;
    dirLight.shadow.camera.bottom = -200;
    scene.add(dirLight);
    dirLightRef.current = dirLight;

    const createRoadTexture = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 512; canvas.height = 512;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#020617'; 
        ctx.fillRect(0, 0, 512, 512);
        
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 90; 
        ctx.strokeRect(0, 0, 512, 512);

        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 4;
        ctx.setLineDash([15, 15]);
        ctx.strokeRect(0, 0, 512, 512);

        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(12, 12); 
        return tex;
    };

    const groundGeom = new THREE.PlaneGeometry(400, 400);
    const groundMat = new THREE.MeshStandardMaterial({ map: createRoadTexture(), roughness: 1 });
    const ground = new THREE.Mesh(groundGeom, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.5;
    ground.receiveShadow = true;
    scene.add(ground);

    // --- URBAN BLOCKS GENERATION ---
    const cityGroup = new THREE.Group();
    const buildings = [];
    const gridSize = 250; 
    const spacing = 5.5;

    for (let i = -gridSize / 2; i < gridSize / 2; i += spacing) {
      for (let j = -gridSize / 2; j < gridSize / 2; j += spacing) {
        
        const isRoad = Math.abs(Math.round(i)) % 33 <= 5 || Math.abs(Math.round(j)) % 33 <= 5;
        if (isRoad) continue;

        const dist = Math.sqrt(i*i + j*j);
        const isDowntown = dist < 45;
        const isPark = j < -40 && i > -30 && i < 30;
        const isValley = i > 70;

        if (isPark) {
            if (Math.random() > 0.4) {
                const h = 2 + Math.random() * 3;
                const tree = new THREE.Mesh(new THREE.BoxGeometry(1.5, h, 1.5), new THREE.MeshStandardMaterial({ color: 0x065f46 }));
                tree.position.set(i + (Math.random()-0.5)*2, h/2 - 0.5, j + (Math.random()-0.5)*2);
                tree.castShadow = true; cityGroup.add(tree);
                heightMapRef.current.set(`${i.toFixed(1)},${j.toFixed(1)}`, h);
            }
            continue;
        }

        if (Math.random() > 0.9) continue; 

        let h = 3 + Math.random() * 5;
        let w = 3.8, d = 3.8;
        let y = h / 2 - 0.5;

        if (isDowntown) { h = 20 + Math.random() * 45; y = h / 2 - 0.5; }
        else if (isValley) { h = 1.5 + Math.random() * 2; y = h / 2 - 2.0; }

        const color = new THREE.Color(`hsl(${200 + Math.random()*20}, 15%, ${30 + Math.random()*20}%)`);
        const building = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.4 }));
        building.position.set(i, y, j);
        building.castShadow = building.receiveShadow = true;
        
        building.userData = { baseColor: color.getHex(), isDowntown, isValley, height: h };
        cityGroup.add(building);
        buildings.push(building);
        heightMapRef.current.set(`${i.toFixed(1)},${j.toFixed(1)}`, h);
      }
    }

    // --- CRITICAL POINTS LABELS ---
    labelsRef.current = [];
    const topBuildings = buildings.filter(b => b.userData.isDowntown).sort((a,b) => b.userData.height - a.userData.height).slice(0, 2);
    topBuildings.forEach(b => {
        b.userData.isCriticalHeat = true;
        const el = document.createElement('div');
        el.className = 'absolute bg-orange-600/60 border border-white/20 text-white px-3 py-1.5 rounded-full text-[10px] font-bold backdrop-blur-md opacity-0 transition-opacity whitespace-nowrap shadow-lg z-50';
        el.innerHTML = `⚠️ HOTSPOT: <span class="temp-val"></span>`;
        labelsContainer.appendChild(el);
        // Position labels higher for visibility with adjusted camera
        labelsRef.current.push({ type: 'heat', pos: new THREE.Vector3(b.position.x, b.userData.height - 0.5 + 8, b.position.z), element: el, isDynamicTemp: true });
    });

    scene.add(cityGroup);
    buildingsRef.current = buildings;

    const water = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.7 }));
    water.rotation.x = -Math.PI / 2; water.position.y = -2.5; water.visible = false;
    cityGroup.add(water); waterRef.current = water;

    const rainGeo = new THREE.BufferGeometry();
    const rainPos = new Float32Array(10000 * 3);
    for(let i=0; i<30000; i+=3) { rainPos[i]=(Math.random()-0.5)*400; rainPos[i+1]=Math.random()*120; rainPos[i+2]=(Math.random()-0.5)*400; }
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    const rain = new THREE.Points(rainGeo, new THREE.PointsMaterial({ color: 0xbae6fd, size: 0.4, transparent: true, opacity: 0.3 }));
    rain.visible = false; scene.add(rain); rainSystemRef.current = rain;

    const windGeo = new THREE.BufferGeometry();
    const windPos = new Float32Array(2500 * 3);
    const windCol = new Float32Array(2500 * 3);
    for(let i=0; i<7500; i+=3) { windPos[i]=(Math.random()-0.5)*400; windPos[i+1]=Math.random()*40; windPos[i+2]=(Math.random()-0.5)*400; }
    windGeo.setAttribute('position', new THREE.BufferAttribute(windPos, 3));
    windGeo.setAttribute('color', new THREE.BufferAttribute(windCol, 3));
    const wind = new THREE.Points(windGeo, new THREE.PointsMaterial({ size: 0.6, vertexColors: true, transparent: true, opacity: 0.6 }));
    wind.visible = false; scene.add(wind); windSystemRef.current = wind;

    let time = 0;
    const animate = () => {
      frameIdRef.current = requestAnimationFrame(animate);
      time += 0.005;
      const s = stateRefs.current;

      if (dirLightRef.current) {
        const ang = ((s.timeOfDay - 6) / 12) * Math.PI;
        dirLightRef.current.position.set(Math.cos(-ang)*120, Math.sin(ang)*120, 50);
        dirLightRef.current.intensity = Math.max(0, Math.sin(ang) * 1.5);
      }

      if (labelsRef.current.length) {
          labelsRef.current.forEach(l => {
              if (s.activeLayer !== l.type) { l.element.style.opacity = '0'; return; }
              if (l.isDynamicTemp) l.element.querySelector('.temp-val').innerText = `${s.globalTemp + Math.round(s.globalTemp*0.4)}°C`;
              const v = l.pos.clone().project(camera);
              let x = (v.x * 0.5 + 0.5) * container.clientWidth, y = (v.y * -0.5 + 0.5) * container.clientHeight;
              l.element.style.transform = `translate(-50%, -100%) translate(${x}px, ${y}px)`;
              l.element.style.opacity = (v.z > 1 || x < 0 || x > container.clientWidth || y < 0 || y > container.clientHeight) ? '0' : '1';
          });
      }

      if (s.activeLayer === 'flood' && rainSystemRef.current) {
          rainSystemRef.current.visible = true;
          const p = rainSystemRef.current.geometry.attributes.position.array;
          for(let i=1; i<30000; i+=3) { p[i] -= 0.6 + (s.rainIntensity/120); if(p[i]<0) p[i]=120; }
          rainSystemRef.current.geometry.attributes.position.needsUpdate = true;
      } else if(rainSystemRef.current) rainSystemRef.current.visible = false;

      if (s.activeLayer === 'wind' && windSystemRef.current) {
        windSystemRef.current.visible = true;
        const p = windSystemRef.current.geometry.attributes.position.array;
        const c = windSystemRef.current.geometry.attributes.color.array;
         const fs = (s.windSpeed / 100) * 1.8; 
        for(let i=0; i<7500; i+=3) {
            let px = p[i]; let py = p[i+1]; let pz = p[i+2];
            const gridX = Math.round(px / spacing) * spacing;
            const gridZ = Math.round(pz / spacing) * spacing;
            const bH = heightMapRef.current.get(`${gridX.toFixed(1)},${gridZ.toFixed(1)}`);
            if (bH && py < bH + 0.5) {
                p[i+1] += 1.0; p[i+2] += Math.sin(time * 5 + i) * 0.5; 
                c[i] = 1.0; c[i+1] = 0.5; c[i+2] = 0.0; 
            } else {
                p[i] += fs; 
                c[i] += (0.2 - c[i]) * 0.05; c[i+1] += (0.8 - c[i+1]) * 0.05; c[i+2] += (0.7 - c[i+2]) * 0.05;
                if (py > 2 && !bH) p[i+1] -= 0.05;
            }
            if (p[i] > 200) { p[i] = -200; p[i+1] = Math.random() * 40 + 1; }
        }
        windSystemRef.current.geometry.attributes.position.needsUpdate = true;
        windSystemRef.current.geometry.attributes.color.needsUpdate = true;
      } else if (windSystemRef.current) windSystemRef.current.visible = false;

      if (waterRef.current) {
          if (s.activeLayer === 'flood') {
              waterRef.current.visible = true;
              let th = -2.5;
              if (s.isSimulating) {
                  const r = Math.max(0, s.rainIntensity - s.drainageCapacity);
                  th = r > 0 ? (r <= 15 ? -0.4 : (r <= 40 ? 0.8 : 3.5)) : -2.5;
              }
              waterRef.current.position.y += (th - waterRef.current.position.y) * 0.05;
          } else waterRef.current.visible = false;
      }

      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!mapContainerRef.current || !rendererRef.current) return;
      const w = mapContainerRef.current.clientWidth;
      const h = mapContainerRef.current.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);
    handleResize();
    return () => { window.removeEventListener('resize', handleResize); cancelAnimationFrame(frameIdRef.current); };
  }, []);

  useEffect(() => {
    buildingsRef.current.forEach(b => {
      b.material.color.setHex(b.userData.baseColor);
      b.material.emissive.setHex(0x000000);
      if (activeLayer === 'heat' && b.userData.isDowntown) {
          b.material.color.setHex(b.userData.isCriticalHeat ? 0xef4444 : 0xfb923c);
          b.material.emissive.setHex(0x450a0a);
      } else if (activeLayer === 'wind' && b.userData.height > 25) {
          b.material.color.setHex(0x059669);
          b.material.emissive.setHex(0x064e3b);
      }
    });
  }, [activeLayer]);

  return (
    <div className="fixed inset-0 bg-[#020617] text-slate-200 overflow-hidden font-sans">
      
      {/* MAP */}
      <div ref={mapContainerRef} className="absolute inset-0 z-0 w-full h-full"></div>
      
      {/* VIGNETTE */}
      <div className="absolute inset-0 pointer-events-none z-10 shadow-[inset_0_0_150px_rgba(0,0,0,0.8)]"></div>

      {/* HEADER GLASSMORPISM */}
      <header className="absolute top-0 left-0 right-0 z-30 flex items-center justify-between px-8 py-4 bg-slate-900/30 backdrop-blur-xl border-b border-white/5">
        <div className="flex items-center space-x-4">
          <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className="p-2 hover:bg-white/5 rounded-xl lg:hidden transition-colors">
            {isSidebarOpen ? <X size={20}/> : <Menu size={20}/>}
          </button>
          <div className="flex items-center space-x-3 group cursor-default">
            <ZeniteLogo />
            <div className="flex flex-col -space-y-1">
              <span className="text-xl font-black tracking-tighter text-white uppercase italic">Zênite</span>
              <span className="text-[9px] font-bold text-blue-400 tracking-[0.2em] uppercase">Digital Twin</span>
            </div>
          </div>
        </div>
        
        <div className="hidden lg:flex items-center space-x-6">
          <div className="flex items-center space-x-2 bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/20">
              <div className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-pulse"></div>
              <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest">Sistemas Estáveis</span>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <button onClick={toggleFullscreen} className="p-2.5 hover:bg-white/5 rounded-full transition-all text-slate-400 hover:text-white border border-transparent hover:border-white/10">
            {isFullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
          </button>
          <div className="relative">
            <button className="p-2.5 hover:bg-white/5 rounded-full transition-all text-slate-400 hover:text-white border border-transparent hover:border-white/10">
              <Bell size={18} />
            </button>
            <span className="absolute top-2 right-2 w-2 h-2 bg-gradient-to-tr from-violet-500 to-fuchsia-400 rounded-full shadow-lg shadow-fuchsia-500/50"></span>
          </div>
          <div className="w-9 h-9 bg-gradient-to-tr from-slate-700 to-slate-500 rounded-full border border-white/10 flex items-center justify-center text-[10px] font-bold shadow-inner">ADM</div>
        </div>
      </header>

      {/* PRISMATIC SIDEBAR */}
      <aside className={`absolute top-24 bottom-8 left-8 w-80 z-30 flex flex-col transition-all duration-500 ease-in-out ${isSidebarOpen ? 'translate-x-0 opacity-100' : '-translate-x-[120%] opacity-0 pointer-events-none'} md:translate-x-0 md:opacity-100`}>
        <div className="flex-1 bg-slate-900/20 backdrop-blur-2xl border border-white/10 rounded-[2rem] p-7 overflow-y-auto custom-scrollbar shadow-2xl flex flex-col">
          <h2 className="text-[10px] font-black text-slate-500 uppercase tracking-[0.25em] mb-6">Camadas de Análise</h2>
          
          <div className="space-y-3 mb-10">
            {[
              { id: 'flood', icon: CloudRain, label: 'Risco Hídrico', color: 'from-blue-500 to-cyan-400', active: 'text-cyan-400 border-cyan-500/50 bg-cyan-500/10' },
              { id: 'heat', icon: ThermometerSun, label: 'Ilhas de Calor', color: 'from-orange-500 to-amber-400', active: 'text-amber-400 border-amber-500/50 bg-amber-500/10' },
              { id: 'wind', icon: Wind, label: 'Dinâmica de Ventos', color: 'from-emerald-500 to-teal-400', active: 'text-emerald-400 border-emerald-500/50 bg-emerald-500/10' }
            ].map(layer => (
              <button 
                key={layer.id} 
                onClick={() => setActiveLayer(activeLayer === layer.id ? 'none' : layer.id)}
                className={`group w-full flex items-center p-4 rounded-2xl border transition-all duration-300 ${ activeLayer === layer.id ? layer.active : 'bg-white/5 border-white/5 text-slate-400 hover:border-white/20 hover:bg-white/10'}`}
              >
                <div className={`p-2 rounded-lg bg-gradient-to-br ${layer.color} shadow-lg mr-4 group-hover:scale-110 transition-transform`}>
                  <layer.icon size={18} className="text-slate-900" />
                </div>
                <span className="text-sm font-bold tracking-tight">{layer.label}</span>
              </button>
            ))}
          </div>

          <h2 className="text-[10px] font-black text-slate-500 uppercase tracking-[0.25em] mb-6">Controles Ambientais</h2>
          <div className="space-y-6 flex-1">
            <div className="space-y-2">
              <div className="flex justify-between items-end">
                <span className="text-[11px] font-bold text-slate-400 uppercase">Período Solar</span>
                <span className="text-sm font-black text-yellow-400 font-mono">{timeOfDay}:00h</span>
              </div>
              <input type="range" min="0" max="24" value={timeOfDay} onChange={(e) => setTimeOfDay(parseInt(e.target.value))} className="w-full h-1 bg-white/10 rounded-full appearance-none cursor-pointer accent-yellow-400" />
            </div>

            <div className="space-y-2">
              <div className="flex justify-between items-end">
                <span className="text-[11px] font-bold text-slate-400 uppercase">Precipitação</span>
                <span className="text-sm font-black text-blue-400 font-mono">{rainIntensity} mm/h</span>
              </div>
              <input type="range" min="0" max="150" value={rainIntensity} onChange={(e) => setRainIntensity(parseInt(e.target.value))} className="w-full h-1 bg-white/10 rounded-full appearance-none cursor-pointer accent-blue-400" />
            </div>

            <div className="space-y-2">
              <div className="flex justify-between items-end">
                <span className="text-[11px] font-bold text-slate-400 uppercase">Escoamento</span>
                <span className="text-sm font-black text-emerald-400 font-mono">{drainageCapacity} L/m</span>
              </div>
              <input type="range" min="0" max="150" value={drainageCapacity} onChange={(e) => setDrainageCapacity(parseInt(e.target.value))} className="w-full h-1 bg-white/10 rounded-full appearance-none cursor-pointer accent-emerald-400" />
            </div>

            <div className="space-y-2">
              <div className="flex justify-between items-end">
                <span className="text-[11px] font-bold text-slate-400 uppercase">Velocidade Vento</span>
                <span className="text-sm font-black text-teal-400 font-mono">{windSpeed} km/h</span>
              </div>
              <input type="range" min="0" max="150" value={windSpeed} onChange={(e) => setWindSpeed(parseInt(e.target.value))} className="w-full h-1 bg-white/10 rounded-full appearance-none cursor-pointer accent-teal-400" />
            </div>
          </div>

          <button 
            onClick={() => setIsSimulating(!isSimulating)}
            className={`mt-10 w-full py-4 rounded-2xl font-black text-xs uppercase tracking-[0.2em] transition-all duration-500 overflow-hidden relative group ${
              isSimulating ? 'bg-red-500/20 text-red-400 border border-red-500/50' : 'bg-white text-slate-900 shadow-[0_0_30px_rgba(255,255,255,0.2)] hover:shadow-[0_0_50px_rgba(255,255,255,0.4)]'
            }`}
          >
            <span className="relative z-10">{isSimulating ? 'Abortar Simulação' : 'Rodar Diagnóstico'}</span>
            {!isSimulating && <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/40 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000"></div>}
          </button>
        </div>
      </aside>

      {/* RIGHT TELEMETRY PANEL */}
      <aside className="absolute bottom-8 right-8 w-80 z-30 hidden xl:flex flex-col space-y-6">
        <div className="bg-slate-900/20 backdrop-blur-2xl border border-white/10 rounded-[1.5rem] p-6 shadow-2xl">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center">
              <Activity size={14} className="mr-2 text-violet-400" /> Telemetria
            </h2>
            <div className="w-2 h-2 bg-emerald-500 rounded-full shadow-[0_0_10px_#10b981]"></div>
          </div>
          
          <div className="space-y-4">
            {activeLayer === 'flood' && isSimulating && rainIntensity > drainageCapacity ? (
              <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl">
                <div className="flex items-center text-red-400 mb-2">
                    <AlertTriangle size={14} className="mr-2" />
                    <span className="text-[10px] font-black uppercase">Crítico</span>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed font-medium">Inundação confirmada no setor leste. Evacuação recomendada.</p>
              </div>
            ) : (
              <div className="p-4 bg-white/5 border border-white/5 rounded-xl text-[11px] text-slate-400 italic">
                Aguardando parâmetros de estresse para gerar relatório...
              </div>
            )}
          </div>
        </div>

        <div className="bg-slate-900/20 backdrop-blur-2xl border border-white/10 rounded-[1.5rem] p-6 shadow-2xl">
          <h2 className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-4 italic">Perda Patrimonial Est.</h2>
          <div className="flex items-end space-x-1.5 h-16">
            {[0.1, 0.4, 0.6, 0.3, 0.5, 0.8, 0.9].map((multiplier, i) => {
               // Dynamic height based on risk gap
              const riskGap = isSimulating ? Math.max(0, rainIntensity - drainageCapacity) : 0;
              const baseH = [10, 25, 15, 30, 20, 35, 40][i];
               const extraH = riskGap * multiplier * 1.5;
              const finalH = Math.min(100, isSimulating ? baseH + extraH : 10);
              
              return (
                <div 
                  key={i} 
                  className={`flex-1 rounded-t-lg transition-all duration-700 ${riskGap > 0 ? 'bg-gradient-to-t from-red-600 to-orange-400 shadow-[0_0_10px_rgba(239,68,68,0.3)]' : 'bg-white/10'}`} 
                  style={{ height: `${finalH}%` }}
                ></div>
              );
            })}
          </div>
          {isSimulating && rainIntensity > drainageCapacity && (
            <div className="mt-4 flex justify-between items-baseline animate-in fade-in slide-in-from-bottom-2 duration-500">
                <span className="text-[9px] font-bold text-slate-500">TOTAL</span>
                <span className="text-xl font-black text-white font-mono tracking-tighter">
                  R$ {((rainIntensity - drainageCapacity) * 0.18).toFixed(2)}M
                </span>
            </div>
          )}
        </div>
      </aside>

      {/* PROCESSING OVERLAY */}
      {isSimulating && (
        <div className="absolute top-24 left-1/2 -translate-x-1/2 z-30 flex items-center px-6 py-2 bg-violet-600/20 backdrop-blur-md border border-violet-500/30 rounded-full shadow-2xl">
          <Activity size={14} className="text-violet-400 mr-3 animate-spin" />
          <span className="text-[10px] font-black tracking-[0.3em] uppercase text-violet-300">Sincronizando Earth-2 AI</span>
        </div>
      )}

    </div>
  );
}

// Global styles
if (typeof document !== 'undefined') {
  const style = document.createElement('style');
  style.innerHTML = `
    html, body, #root { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #020617; }
    .custom-scrollbar::-webkit-scrollbar { width: 3px; }
    .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
    .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.05); border-radius: 10px; }
    @keyframes pulse-soft { 0%, 100% { opacity: 0.5; } 50% { opacity: 0.8; } }
  `;
  document.head.appendChild(style);
}