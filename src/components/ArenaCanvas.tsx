import React, { useEffect, useRef, useState } from 'react';
import {
  ARENA_HEIGHT,
  ARENA_OBSTACLES,
  ARENA_WIDTH,
  PLAYER_RADIUS,
  RACER_COLORS,
  type ArenaEvent,
  type InputPayload,
  type PlayerSnapshot,
  type RoomStateSnapshot,
} from '../shared/gameTypes';
import { soundFx } from '../utils/soundFx';

interface ArenaCanvasProps {
  roomState: RoomStateSnapshot;
  myPlayerId: string;
  onSendInput: (input: InputPayload) => void;
}

interface VisualPlayer {
  x: number;
  y: number;
  angle: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface FloatingLabel {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

function getColorInfo(id: string) {
  return RACER_COLORS.find((c) => c.id === id) ?? RACER_COLORS[0];
}

function drawStarShape(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  spikes: number,
  outerRadius: number,
  innerRadius: number
) {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerRadius);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerRadius, cy + Math.sin(rot) * outerRadius);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerRadius, cy + Math.sin(rot) * innerRadius);
    rot += step;
  }
  ctx.closePath();
}

export const ArenaCanvas: React.FC<ArenaCanvasProps> = ({ roomState, myPlayerId, onSendInput }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const latestStateRef = useRef<RoomStateSnapshot>(roomState);
  const visualPlayersRef = useRef<Map<string, VisualPlayer>>(new Map());
  const particlesRef = useRef<Particle[]>([]);
  const labelsRef = useRef<FloatingLabel[]>([]);
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const shakeRef = useRef<number>(0);

  const keysRef = useRef<Set<string>>(new Set());
  const joyVecRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const pendingDashRef = useRef<boolean>(false);
  const lastPhaseRef = useRef<string>(roomState.phase);
  const lastCountdownRef = useRef<number>(roomState.countdownSeconds);

  const [joystickUi, setJoystickUi] = useState<{ active: boolean; knobX: number; knobY: number }>({
    active: false,
    knobX: 0,
    knobY: 0,
  });

  useEffect(() => {
    latestStateRef.current = roomState;

    // Sound triggers on phase/countdown transitions
    if (roomState.phase === 'countdown' && roomState.countdownSeconds !== lastCountdownRef.current) {
      lastCountdownRef.current = roomState.countdownSeconds;
      if (roomState.countdownSeconds > 0) soundFx.playCountdown(false);
    }
    if (lastPhaseRef.current === 'countdown' && roomState.phase === 'playing') {
      soundFx.playCountdown(true);
    }
    if (lastPhaseRef.current !== 'finished' && roomState.phase === 'finished') {
      soundFx.playVictory();
    }
    lastPhaseRef.current = roomState.phase;

    // Process new events for particles, floating text & sound
    for (const evt of roomState.events) {
      if (seenEventIdsRef.current.has(evt.id)) continue;
      seenEventIdsRef.current.add(evt.id);
      if (seenEventIdsRef.current.size > 200) {
        seenEventIdsRef.current.clear();
      }
      handleArenaEvent(evt);
    }
  }, [roomState]);

  function handleArenaEvent(evt: ArenaEvent) {
    const count = evt.kind === 'explosion' ? 28 : evt.kind === 'bump' ? 14 : 9;
    const baseColor = evt.color ?? '#F59E0B';
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = evt.kind === 'explosion' ? 90 + Math.random() * 230 : 50 + Math.random() * 140;
      particlesRef.current.push({
        x: evt.x,
        y: evt.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.48,
        maxLife: 0.48,
        size: evt.kind === 'explosion' ? 5 + Math.random() * 5 : 3 + Math.random() * 3,
        color: baseColor,
      });
    }

    if (evt.label) {
      labelsRef.current.push({
        x: evt.x,
        y: evt.y - 16,
        text: evt.label,
        color: baseColor,
        life: 0.85,
        maxLife: 0.85,
      });
    }

    if (evt.kind === 'explosion') {
      shakeRef.current = 12;
      soundFx.playExplosion();
    } else if (evt.kind === 'bump') {
      shakeRef.current = 6;
      soundFx.playBump();
    } else if (evt.kind === 'star') {
      soundFx.playStar(evt.label === '+3');
    } else if (evt.kind === 'powerup') {
      soundFx.playPowerUp();
    } else if (evt.kind === 'bomb_pass') {
      soundFx.playBombPass();
    }
  }

  // Keyboard controls & 30Hz input emitter
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      const key = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
        e.preventDefault();
      }
      if (key === ' ' || key === 'shift') {
        if (!e.repeat) {
          pendingDashRef.current = true;
          soundFx.playDash();
        }
      }
      keysRef.current.add(key);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    const inputTimer = setInterval(() => {
      if (latestStateRef.current.phase !== 'playing') return;
      let dx = joyVecRef.current.dx;
      let dy = joyVecRef.current.dy;

      const keys = keysRef.current;
      if (keys.has('w') || keys.has('arrowup')) dy -= 1;
      if (keys.has('s') || keys.has('arrowdown')) dy += 1;
      if (keys.has('a') || keys.has('arrowleft')) dx -= 1;
      if (keys.has('d') || keys.has('arrowright')) dx += 1;

      const mag = Math.hypot(dx, dy);
      if (mag > 1) {
        dx /= mag;
        dy /= mag;
      }

      const dash = pendingDashRef.current;
      pendingDashRef.current = false;

      onSendInput({ dx, dy, dash });
    }, 33);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      clearInterval(inputTimer);
    };
  }, [onSendInput]);

  // Main 60fps Canvas Render Loop
  useEffect(() => {
    let animId = 0;
    let lastTime = performance.now();

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          drawFrame(ctx, now, dt);
        }
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [myPlayerId]);

  function drawFrame(ctx: CanvasRenderingContext2D, nowMs: number, dt: number) {
    const state = latestStateRef.current;
    const obstacles = ARENA_OBSTACLES[state.mapId];

    ctx.save();
    ctx.clearRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // Subtle screen shake
    if (shakeRef.current > 0.2) {
      const sx = (Math.random() - 0.5) * shakeRef.current;
      const sy = (Math.random() - 0.5) * shakeRef.current;
      ctx.translate(sx, sy);
      shakeRef.current *= 0.85;
    } else {
      shakeRef.current = 0;
    }

    // 1. Tactical felt-slate arena floor
    const floorGrad = ctx.createRadialGradient(
      ARENA_WIDTH / 2,
      ARENA_HEIGHT / 2,
      80,
      ARENA_WIDTH / 2,
      ARENA_HEIGHT / 2,
      ARENA_WIDTH * 0.65
    );
    floorGrad.addColorStop(0, '#13312C');
    floorGrad.addColorStop(1, '#0C1E22');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // Subtle geometric grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    const gridSize = 56;
    for (let x = gridSize; x < ARENA_WIDTH; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, ARENA_HEIGHT);
      ctx.stroke();
    }
    for (let y = gridSize; y < ARENA_HEIGHT; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(ARENA_WIDTH, y);
      ctx.stroke();
    }

    // Center arena ring
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ARENA_WIDTH / 2, ARENA_HEIGHT / 2, 130, 0, Math.PI * 2);
    ctx.stroke();

    // Inner border rail
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.25)';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, ARENA_WIDTH - 8, ARENA_HEIGHT - 8);

    // 2. Obstacles / Bumper Pillars
    for (const obs of obstacles) {
      // Drop shadow
      ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
      ctx.beginPath();
      ctx.roundRect(obs.x + 4, obs.y + 6, obs.w, obs.h, 12);
      ctx.fill();

      // Pillar body
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = obs.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(obs.x, obs.y, obs.w, obs.h, 12);
      ctx.fill();
      ctx.stroke();

      // Inner bevel highlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.beginPath();
      ctx.roundRect(obs.x + 6, obs.y + 6, obs.w - 12, obs.h - 12, 7);
      ctx.fill();
    }

    // 3. Stars
    const pulse = 1 + Math.sin(nowMs * 0.006) * 0.1;
    for (const star of state.stars) {
      const isMega = star.value === 3;
      const r = (isMega ? 15 : 10.5) * pulse;

      // Soft halo
      ctx.fillStyle = isMega ? 'rgba(245, 158, 11, 0.24)' : 'rgba(251, 191, 36, 0.16)';
      ctx.beginPath();
      ctx.arc(star.x, star.y, r + 7, 0, Math.PI * 2);
      ctx.fill();

      // Star polygon
      ctx.save();
      ctx.translate(star.x, star.y);
      ctx.rotate(nowMs * 0.0018);
      drawStarShape(ctx, 0, 0, 5, r, r * 0.46);
      ctx.fillStyle = isMega ? '#F59E0B' : '#FDE047';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#92400E';
      ctx.stroke();
      ctx.restore();

      if (isMega) {
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.fillStyle = '#FEF3C7';
        ctx.textAlign = 'center';
        ctx.fillText('+3', star.x, star.y + 3.5);
      }
    }

    // 4. Power-ups
    for (const pu of state.powerUps) {
      const bobY = pu.y + Math.sin(nowMs * 0.005 + pu.x) * 3;
      const puColor = pu.type === 'speed' ? '#38BDF8' : pu.type === 'magnet' ? '#A78BFA' : '#10B981';
      const puLabel = pu.type === 'speed' ? '⚡' : pu.type === 'magnet' ? '🧲' : '🛡';

      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.strokeStyle = puColor;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(pu.x, bobY, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = '15px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(puLabel, pu.x, bobY + 1);
    }

    // 5. Particles
    particlesRef.current = particlesRef.current.filter((pt) => {
      pt.life -= dt;
      if (pt.life <= 0) return false;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.94;
      pt.vy *= 0.94;
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * (pt.life / pt.maxLife), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      return true;
    });

    // 6. Players (with smooth interpolation)
    const activeIds = new Set<string>();
    for (const p of state.players) {
      activeIds.add(p.id);
      let vis = visualPlayersRef.current.get(p.id);
      if (!vis) {
        vis = { x: p.x, y: p.y, angle: p.angle };
        visualPlayersRef.current.set(p.id, vis);
      } else {
        const lerpRate = 0.35;
        vis.x += (p.x - vis.x) * lerpRate;
        vis.y += (p.y - vis.y) * lerpRate;
        vis.angle = p.angle;
      }

      if (p.alive) {
        drawPlayerRacer(ctx, p, vis, p.id === myPlayerId, state, nowMs);
      } else {
        // Eliminated spectator ghost marker
        ctx.save();
        ctx.globalAlpha = 0.22;
        ctx.strokeStyle = '#94A3B8';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(vis.x, vis.y, PLAYER_RADIUS - 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Clean stale visual entries
    for (const key of visualPlayersRef.current.keys()) {
      if (!activeIds.has(key)) visualPlayersRef.current.delete(key);
    }

    // 7. Floating event labels
    labelsRef.current = labelsRef.current.filter((lbl) => {
      lbl.life -= dt;
      if (lbl.life <= 0) return false;
      lbl.y -= 28 * dt;
      ctx.save();
      ctx.globalAlpha = Math.min(1, lbl.life / lbl.maxLife);
      ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#0F172A';
      ctx.fillText(lbl.text, lbl.x + 1, lbl.y + 1);
      ctx.fillStyle = lbl.color;
      ctx.fillText(lbl.text, lbl.x, lbl.y);
      ctx.restore();
      return true;
    });

    ctx.restore();
  }

  function drawPlayerRacer(
    ctx: CanvasRenderingContext2D,
    p: PlayerSnapshot,
    vis: VisualPlayer,
    isMe: boolean,
    state: RoomStateSnapshot,
    nowMs: number
  ) {
    const color = getColorInfo(p.color);
    const { x, y, angle } = vis;

    // Dash trail
    if (p.isDashing || p.speedBoostMs > 0) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle + Math.PI);
      const trailGrad = ctx.createLinearGradient(0, 0, 42, 0);
      trailGrad.addColorStop(0, p.isDashing ? '#FFFFFF' : color.trailHex);
      trailGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = trailGrad;
      ctx.beginPath();
      ctx.moveTo(6, -11);
      ctx.lineTo(44, 0);
      ctx.lineTo(6, 11);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Magnet aura
    if (p.magnetMs > 0) {
      ctx.strokeStyle = 'rgba(167, 139, 250, 0.35)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(x, y, 42 + Math.sin(nowMs * 0.01) * 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Shield aura
    if (p.shieldMs > 0) {
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.78)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, PLAYER_RADIUS + 7, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Bomb warning ring + fuse arc
    if (p.hasBomb) {
      const ratio = state.bombMaxFuseMs > 0 ? Math.max(0, state.bombFuseMs / state.bombMaxFuseMs) : 0;
      const urgent = state.bombFuseMs < 4000;
      const flash = urgent ? 0.55 + Math.sin(nowMs * 0.025) * 0.45 : 0.85;

      ctx.save();
      ctx.globalAlpha = flash;
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(x, y, PLAYER_RADIUS + 11, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
      ctx.stroke();
      ctx.restore();
    }

    // Self highlight ring
    if (isMe) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, PLAYER_RADIUS + 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Shadow
    ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
    ctx.beginPath();
    ctx.arc(x + 2, y + 4, PLAYER_RADIUS, 0, Math.PI * 2);
    ctx.fill();

    // Racer body
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Outer bumper rim
    ctx.fillStyle = p.stunMs > 0 ? '#64748B' : color.hex;
    ctx.strokeStyle = p.hasBomb ? '#FCA5A5' : '#0F172A';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, PLAYER_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Directional visor / front bumper nose
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.roundRect(PLAYER_RADIUS - 10, -7, 11, 14, 4);
    ctx.fill();

    // Inner racing stripe
    ctx.fillStyle = color.darkHex;
    ctx.beginPath();
    ctx.arc(0, 0, PLAYER_RADIUS - 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Number tag
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.hasBomb ? '💣' : String(p.numberTag), x, y + 0.5);

    // Player Nameplate & Score
    const labelText = state.mode === 'star_dash' ? `${p.name} (${p.score})` : p.name;
    ctx.font = `${isMe ? '700' : '600'} 12px "Plus Jakarta Sans", sans-serif`;
    const metrics = ctx.measureText(labelText);
    const padX = 7;
    const pillW = metrics.width + padX * 2;
    const labelY = y - PLAYER_RADIUS - 16;

    ctx.fillStyle = p.hasBomb ? 'rgba(185, 28, 28, 0.9)' : 'rgba(15, 23, 42, 0.85)';
    ctx.beginPath();
    ctx.roundRect(x - pillW / 2, labelY - 10, pillW, 19, 6);
    ctx.fill();

    ctx.fillStyle = isMe ? '#6EE7B7' : '#F8FAFC';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText, x, labelY);
  }

  // Mobile / Touch Virtual Joystick Handlers
  const handleJoystickStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    updateJoystickFromTouch(e.currentTarget, touch.clientX, touch.clientY, true);
  };

  const handleJoystickMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    updateJoystickFromTouch(e.currentTarget, touch.clientX, touch.clientY, true);
  };

  const handleJoystickEnd = () => {
    joyVecRef.current = { dx: 0, dy: 0 };
    setJoystickUi({ active: false, knobX: 0, knobY: 0 });
  };

  function updateJoystickFromTouch(el: HTMLDivElement, clientX: number, clientY: number, active: boolean) {
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.38;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const ang = Math.atan2(dy, dx);
    const kx = dist > 2 ? Math.cos(ang) * clamped : 0;
    const ky = dist > 2 ? Math.sin(ang) * clamped : 0;

    joyVecRef.current = {
      dx: maxR > 0 ? kx / maxR : 0,
      dy: maxR > 0 ? ky / maxR : 0,
    };
    setJoystickUi({ active, knobX: kx, knobY: ky });
  }

  const triggerTouchDash = () => {
    pendingDashRef.current = true;
    soundFx.playDash();
  };

  const me = roomState.players.find((p) => p.id === myPlayerId);
  const dashReady = (me?.dashCooldownMs ?? 0) <= 0;

  return (
    <div className="relative w-full overflow-hidden rounded-xl border border-white/10 bg-[#0A171C] shadow-2xl select-none">
      <canvas
        ref={canvasRef}
        width={ARENA_WIDTH}
        height={ARENA_HEIGHT}
        className="block w-full h-auto aspect-[1120/680]"
      />

      {/* Touch Controls for Mobile / Tablet Mabar over Wi-Fi */}
      <div className="md:hidden absolute inset-x-0 bottom-3 flex items-end justify-between px-4 pointer-events-none">
        <div
          onTouchStart={handleJoystickStart}
          onTouchMove={handleJoystickMove}
          onTouchEnd={handleJoystickEnd}
          onTouchCancel={handleJoystickEnd}
          className="pointer-events-auto relative h-24 w-24 rounded-full border border-white/20 bg-slate-900/60 backdrop-blur-sm touch-none flex items-center justify-center"
        >
          <div
            style={{
              transform: `translate(${joystickUi.knobX}px, ${joystickUi.knobY}px)`,
            }}
            className={`h-10 w-10 rounded-full transition-colors ${
              joystickUi.active ? 'bg-emerald-400' : 'bg-white/70'
            }`}
          />
        </div>

        <button
          type="button"
          onTouchStart={(e) => {
            e.preventDefault();
            triggerTouchDash();
          }}
          onClick={triggerTouchDash}
          className={`pointer-events-auto h-16 w-16 rounded-full font-display font-bold text-xs tracking-wide border transition-transform active:scale-95 ${
            dashReady
              ? 'bg-emerald-500 text-slate-950 border-emerald-300 shadow-lg'
              : 'bg-slate-800/80 text-slate-400 border-white/15'
          }`}
        >
          DASH
        </button>
      </div>
    </div>
  );
};
