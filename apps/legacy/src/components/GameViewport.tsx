import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import type { GameId, GamePhase, HudSnapshot, IGameModule, QualityPreset } from '../games/types';
import { createGameModule } from '../games/registry';
import { SoundFX } from '../games/shared/audio';
import { InputHub } from '../games/shared/input';
import { clampDt } from '../games/shared/rules';
import { getDailySeed } from '../games/shared/rules50';
import {
  applyStudioEnvironment,
  createConfiguredRenderer,
  detectSoftwareGl,
} from '../games/shared/threeHelpers';

export interface GameViewportHandle {
  startRun: () => void;
  selectTool: (toolId: string) => void;
  triggerAction: (actionId: string) => void;
  setVirtualKey: (code: string, down: boolean) => void;
  setMuted: (muted: boolean) => void;
  unlockAudio: () => void;
}

interface GameViewportProps {
  activeGameId: GameId;
  phase: GamePhase;
  quality: QualityPreset;
  bestScore: number;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onFinishRun: (finalScore: number, victory: boolean, snapshot: HudSnapshot) => void;
  onBestScoreUpdate: (gameId: GameId, score: number) => void;
  onGlobalKey: (code: string) => void;
}

export const GameViewport = forwardRef<GameViewportHandle, GameViewportProps>(
  function GameViewport(
    {
      activeGameId,
      phase,
      quality,
      bestScore,
      onHudUpdate,
      onFinishRun,
      onBestScoreUpdate,
      onGlobalKey,
    },
    ref,
  ) {
    const mountRef = useRef<HTMLDivElement>(null);

    const phaseRef = useRef(phase);
    phaseRef.current = phase;
    const gameIdRef = useRef<GameId>(activeGameId);
    const qualityRef = useRef<QualityPreset>(quality);
    qualityRef.current = quality;
    const bestScoreRef = useRef(bestScore);
    bestScoreRef.current = bestScore;

    const callbacksRef = useRef({
      onHudUpdate,
      onFinishRun,
      onBestScoreUpdate,
      onGlobalKey,
    });
    callbacksRef.current = { onHudUpdate, onFinishRun, onBestScoreUpdate, onGlobalKey };

    const audioRef = useRef<SoundFX>(new SoundFX());
    const inputRef = useRef<InputHub>(new InputHub());
    const moduleRef = useRef<IGameModule | null>(null);
    const switchSeqRef = useRef(0);
    const loadingModuleRef = useRef(false);
    const pendingStartRef = useRef(false);
    const disposedRef = useRef(false);

    const engineRef = useRef<{
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      renderer: THREE.WebGLRenderer;
      isSoftwareGl: boolean;
      envTex: THREE.Texture;
    } | null>(null);

    const switchModule = async (id: GameId) => {
      const eng = engineRef.current;
      if (!eng || disposedRef.current) return;

      const seq = ++switchSeqRef.current;
      loadingModuleRef.current = true;
      gameIdRef.current = id;

      if (moduleRef.current) {
        moduleRef.current.dispose();
        moduleRef.current = null;
      }

      // Reset scene cleanly while keeping studio environment
      while (eng.scene.children.length > 0) {
        eng.scene.remove(eng.scene.children[0]);
      }
      eng.scene.fog = null;
      eng.scene.background = new THREE.Color(0x0b0f17);
      eng.camera.fov = 55;
      eng.camera.position.set(0, 10, 16);
      eng.camera.lookAt(0, 0, 0);
      eng.camera.updateProjectionMatrix();

      try {
        const mod = await createGameModule(id);
        if (disposedRef.current || seq !== switchSeqRef.current || !engineRef.current) {
          return;
        }

        moduleRef.current = mod;
        loadingModuleRef.current = false;

        mod.mount({
          scene: eng.scene,
          camera: eng.camera,
          renderer: eng.renderer,
          isSoftwareGl: eng.isSoftwareGl,
          quality: qualityRef.current,
          audio: audioRef.current,
          input: inputRef.current,
          bestScore: bestScoreRef.current,
          dailySeed: getDailySeed(),
          onFinishRun: (finalScore, victory, snap) => {
            callbacksRef.current.onFinishRun(finalScore, victory, snap);
          },
          onScoreUpdate: (nextBest) => {
            callbacksRef.current.onBestScoreUpdate(id, nextBest);
          },
        });

        if (pendingStartRef.current || phaseRef.current === 'playing') {
          pendingStartRef.current = false;
          inputRef.current.clearAll();
          mod.start();
        }

        callbacksRef.current.onHudUpdate(mod.getHudSnapshot());
      } catch (err) {
        if (seq === switchSeqRef.current) {
          loadingModuleRef.current = false;
          console.error('Failed to load game module:', id, err);
        }
      }
    };

    useImperativeHandle(ref, () => ({
      startRun: () => {
        audioRef.current.unlock();
        inputRef.current.clearAll();
        if (moduleRef.current && !loadingModuleRef.current) {
          pendingStartRef.current = false;
          moduleRef.current.start();
          callbacksRef.current.onHudUpdate(moduleRef.current.getHudSnapshot());
        } else {
          pendingStartRef.current = true;
        }
      },
      selectTool: (toolId: string) => {
        audioRef.current.unlock();
        moduleRef.current?.selectTool?.(toolId);
        if (moduleRef.current) callbacksRef.current.onHudUpdate(moduleRef.current.getHudSnapshot());
      },
      triggerAction: (actionId: string) => {
        audioRef.current.unlock();
        moduleRef.current?.handleAction?.(actionId);
        if (moduleRef.current) callbacksRef.current.onHudUpdate(moduleRef.current.getHudSnapshot());
      },
      setVirtualKey: (code: string, down: boolean) => {
        audioRef.current.unlock();
        inputRef.current.setVirtualKey(code, down);
        if (down && phaseRef.current === 'playing') {
          moduleRef.current?.handleKeyDown(code);
        }
      },
      setMuted: (muted: boolean) => {
        audioRef.current.setMuted(muted);
      },
      unlockAudio: () => {
        audioRef.current.unlock();
      },
    }));

    // Mount WebGLRenderer once
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;
      disposedRef.current = false;

      const isSoftwareGl = detectSoftwareGl();
      const renderer = createConfiguredRenderer(container, isSoftwareGl, quality);
      const scene = new THREE.Scene();
      const w = Math.max(container.clientWidth || window.innerWidth, 1);
      const h = Math.max(container.clientHeight || window.innerHeight, 1);
      const camera = new THREE.PerspectiveCamera(55, w / h, 0.1, 220);
      const envTex = applyStudioEnvironment(scene, renderer);

      engineRef.current = { scene, camera, renderer, isSoftwareGl, envTex };

      inputRef.current.attach((code) => {
        callbacksRef.current.onGlobalKey(code);
        if (phaseRef.current === 'playing') {
          moduleRef.current?.handleKeyDown(code);
        }
      });

      const onPointerDown = (e: PointerEvent) => {
        audioRef.current.unlock();
        if (phaseRef.current !== 'playing') return;
        const rect = renderer.domElement.getBoundingClientRect();
        const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        moduleRef.current?.handlePointerDown?.(ndcX, ndcY, e.button);
        if (moduleRef.current) {
          callbacksRef.current.onHudUpdate(moduleRef.current.getHudSnapshot());
        }
      };

      const onPointerMove = (e: PointerEvent) => {
        if (phaseRef.current !== 'playing') return;
        const rect = renderer.domElement.getBoundingClientRect();
        const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        moduleRef.current?.handlePointerMove?.(ndcX, ndcY);
      };

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointermove', onPointerMove);

      const handleResize = () => {
        const cw = Math.max(container.clientWidth || window.innerWidth, 1);
        const ch = Math.max(container.clientHeight || window.innerHeight, 1);
        camera.aspect = cw / ch;
        camera.updateProjectionMatrix();
        renderer.setSize(cw, ch);
      };
      const resizeObs = new ResizeObserver(handleResize);
      resizeObs.observe(container);
      window.addEventListener('resize', handleResize);

      // Initial module mount
      void switchModule(activeGameId);

      // Game loop with software WebGL afterDraw pacing
      let frameId = 0;
      let prevTime = performance.now();
      let hudAccum = 0;
      const startTime = prevTime;

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposedRef.current) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      };

      const tick = () => {
        if (disposedRef.current) return;
        const now = performance.now();
        const dt = clampDt((now - prevTime) / 1000);
        prevTime = now;
        const elapsed = (now - startTime) / 1000;

        if (moduleRef.current) {
          moduleRef.current.update(dt, elapsed, phaseRef.current);
          hudAccum += dt;
          if (hudAccum >= 0.14 && phaseRef.current === 'playing') {
            hudAccum = 0;
            callbacksRef.current.onHudUpdate(moduleRef.current.getHudSnapshot());
          }
        }
        inputRef.current.endFrame();
        renderer.render(scene, camera);

        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      if (isSoftwareGl) {
        frameId = window.setTimeout(tick, 16);
      } else {
        frameId = requestAnimationFrame(tick);
      }

      return () => {
        disposedRef.current = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        resizeObs.disconnect();
        window.removeEventListener('resize', handleResize);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        inputRef.current.detach();
        moduleRef.current?.dispose();
        envTex.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
        engineRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Switch active game cleanly without recreating WebGLRenderer
    useEffect(() => {
      if (engineRef.current && gameIdRef.current !== activeGameId) {
        void switchModule(activeGameId);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeGameId]);

    // Update pixel ratio / shadows when quality changes
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      const maxDpr = quality === 'high' ? 2 : quality === 'medium' ? 1.5 : 1;
      eng.renderer.setPixelRatio(eng.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, maxDpr));
      eng.renderer.shadowMap.enabled = !eng.isSoftwareGl && quality !== 'low';
    }, [quality]);

    return (
      <div
        ref={mountRef}
        data-testid="webgl-viewport"
        className="fixed inset-0 w-full h-full bg-[#0B0F17]"
      />
    );
  },
);
