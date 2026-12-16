import express from 'express';
import http from 'http';
import os from 'os';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  ARENA_HEIGHT,
  ARENA_OBSTACLES,
  ARENA_WIDTH,
  MAX_PLAYERS,
  PLAYER_RADIUS,
  RACER_COLORS,
  type ArenaEvent,
  type ArenaMapId,
  type ChatMessage,
  type ClientMessage,
  type GameMode,
  type InputPayload,
  type NetworkInfoResponse,
  type ObstacleRect,
  type PlayerSnapshot,
  type PowerUpItem,
  type PowerUpType,
  type RacerColorId,
  type RoomPhase,
  type RoomStateSnapshot,
  type RoomSummary,
  type ServerMessage,
  type StarItem,
} from './src/shared/gameTypes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const TICK_MS = 33; // ~30Hz server-authoritative tick
const STAR_DASH_DURATION_MS = 90_000;
const MAX_STARS = 14;
const MAX_POWERUPS = 2;

interface ServerPlayer {
  id: string;
  ws: WebSocket | null;
  name: string;
  color: RacerColorId;
  numberTag: number;
  isBot: boolean;
  isHost: boolean;
  connected: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  score: number;
  alive: boolean;
  hasBomb: boolean;
  dashCooldownMs: number;
  dashActiveMs: number;
  stunMs: number;
  speedBoostMs: number;
  magnetMs: number;
  shieldMs: number;
  eliminations: number;
  input: InputPayload;
  botDecisionTimerMs: number;
  botTargetAngle: number;
}

interface GameRoom {
  code: string;
  hostId: string;
  mode: GameMode;
  mapId: ArenaMapId;
  phase: RoomPhase;
  countdownMs: number;
  timeRemainingMs: number;
  bombFuseMs: number;
  bombMaxFuseMs: number;
  bombPassImmunityMs: number;
  roundBreakMs: number;
  roundNumber: number;
  winnerId: string | null;
  winnerName: string | null;
  players: Map<string, ServerPlayer>;
  stars: StarItem[];
  powerUps: PowerUpItem[];
  events: ArenaEvent[];
  chat: ChatMessage[];
  starSpawnTimerMs: number;
  powerUpSpawnTimerMs: number;
  emptyCleanupTimer: ReturnType<typeof setTimeout> | null;
}

const SPAWN_POINTS: Array<{ x: number; y: number }> = [
  { x: 130, y: 120 },
  { x: 990, y: 120 },
  { x: 130, y: 560 },
  { x: 990, y: 560 },
  { x: 560, y: 100 },
  { x: 560, y: 580 },
  { x: 140, y: 340 },
  { x: 980, y: 340 },
];

const BOT_NAMES = ['BudiBot', 'SariTurbo', 'RakaDash', 'LinaKilat', 'TonoBot', 'DinaNitro'];

const rooms = new Map<string, GameRoom>();
const clientToRoom = new Map<string, string>();
const clients = new Map<string, WebSocket>();

let idCounter = 1;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter}`;
}

function generateRoomCode(): string {
  for (let i = 0; i < 40; i++) {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    if (!rooms.has(code)) return code;
  }
  return String(Math.floor(10000 + Math.random() * 89999));
}

function sanitizeName(raw: string): string {
  const cleaned = String(raw || '').replace(/[^\w\s-]/g, '').trim().slice(0, 14);
  return cleaned || 'Pemain';
}

function isValidColor(color: string): color is RacerColorId {
  return RACER_COLORS.some((c) => c.id === color);
}

function pickAvailableColor(room: GameRoom, preferred?: RacerColorId): RacerColorId {
  if (preferred && isValidColor(preferred)) {
    return preferred;
  }
  const used = new Set(Array.from(room.players.values()).map((p) => p.color));
  const free = RACER_COLORS.find((c) => !used.has(c.id));
  return free ? free.id : RACER_COLORS[room.players.size % RACER_COLORS.length].id;
}

function getLanAddresses(): string[] {
  const interfaces = os.networkInterfaces();
  const addresses: string[] = [];
  for (const ifaceList of Object.values(interfaces)) {
    if (!ifaceList) continue;
    for (const iface of ifaceList) {
      if (iface.family === 'IPv4' && !iface.internal && !iface.address.startsWith('169.254.')) {
        addresses.push(iface.address);
      }
    }
  }
  const unique = Array.from(new Set(addresses));
  return unique.sort((a, b) => {
    const score = (ip: string) =>
      ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2;
    return score(a) - score(b);
  });
}

function sendToSocket(ws: WebSocket | null, payload: ServerMessage) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(payload));
}

function getRoomSummaries(): RoomSummary[] {
  const list: RoomSummary[] = [];
  for (const room of rooms.values()) {
    const host = room.players.get(room.hostId);
    list.push({
      code: room.code,
      hostName: host?.name ?? 'Host',
      mode: room.mode,
      mapId: room.mapId,
      phase: room.phase,
      playerCount: room.players.size,
      maxPlayers: MAX_PLAYERS,
    });
  }
  return list;
}

function broadcastRoomList() {
  const msg: ServerMessage = { type: 'rooms:list', rooms: getRoomSummaries() };
  const raw = JSON.stringify(msg);
  for (const [clientId, ws] of clients.entries()) {
    if (!clientToRoom.has(clientId) && ws.readyState === WebSocket.OPEN) {
      ws.send(raw);
    }
  }
}

function buildSnapshot(room: GameRoom): RoomStateSnapshot {
  const players: PlayerSnapshot[] = Array.from(room.players.values()).map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    numberTag: p.numberTag,
    isBot: p.isBot,
    isHost: p.id === room.hostId,
    connected: p.connected,
    x: Math.round(p.x * 10) / 10,
    y: Math.round(p.y * 10) / 10,
    vx: Math.round(p.vx),
    vy: Math.round(p.vy),
    angle: Math.round(p.angle * 100) / 100,
    score: p.score,
    alive: p.alive,
    hasBomb: p.hasBomb,
    dashCooldownMs: Math.max(0, Math.round(p.dashCooldownMs)),
    isDashing: p.dashActiveMs > 0,
    stunMs: Math.max(0, Math.round(p.stunMs)),
    speedBoostMs: Math.max(0, Math.round(p.speedBoostMs)),
    magnetMs: Math.max(0, Math.round(p.magnetMs)),
    shieldMs: Math.max(0, Math.round(p.shieldMs)),
    eliminations: p.eliminations,
  }));

  return {
    code: room.code,
    hostId: room.hostId,
    mode: room.mode,
    mapId: room.mapId,
    phase: room.phase,
    countdownSeconds: Math.ceil(Math.max(0, room.countdownMs) / 1000),
    timeRemainingMs: Math.max(0, Math.round(room.timeRemainingMs)),
    bombFuseMs: Math.max(0, Math.round(room.bombFuseMs)),
    bombMaxFuseMs: room.bombMaxFuseMs,
    roundNumber: room.roundNumber,
    winnerId: room.winnerId,
    winnerName: room.winnerName,
    players,
    stars: room.stars,
    powerUps: room.powerUps,
    events: room.events,
    chat: room.chat.slice(-24),
  };
}

function broadcastRoomState(room: GameRoom) {
  const snapshot = buildSnapshot(room);
  const msg: ServerMessage = { type: 'room:state', state: snapshot };
  const raw = JSON.stringify(msg);
  for (const player of room.players.values()) {
    if (player.ws && player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(raw);
    }
  }
  room.events = [];
}

function circleIntersectsRect(cx: number, cy: number, r: number, rect: ObstacleRect): boolean {
  const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < r * r;
}

function findSafePoint(room: GameRoom, margin = 46): { x: number; y: number } {
  const obstacles = ARENA_OBSTACLES[room.mapId];
  for (let attempt = 0; attempt < 30; attempt++) {
    const x = margin + Math.random() * (ARENA_WIDTH - margin * 2);
    const y = margin + Math.random() * (ARENA_HEIGHT - margin * 2);
    const hitsObstacle = obstacles.some((obs) => circleIntersectsRect(x, y, margin * 0.7, obs));
    if (!hitsObstacle) {
      return { x, y };
    }
  }
  return { x: ARENA_WIDTH / 2, y: 80 };
}

function spawnStar(room: GameRoom, forcedPos?: { x: number; y: number }, forcedValue?: number) {
  const pos = forcedPos ?? findSafePoint(room, 44);
  const value = forcedValue ?? (Math.random() < 0.16 ? 3 : 1);
  room.stars.push({
    id: nextId('star'),
    x: Math.round(pos.x),
    y: Math.round(pos.y),
    value,
  });
}

function spawnPowerUp(room: GameRoom) {
  const types: PowerUpType[] = ['speed', 'magnet', 'shield'];
  const pos = findSafePoint(room, 54);
  const type = types[Math.floor(Math.random() * types.length)];
  room.powerUps.push({
    id: nextId('pu'),
    x: Math.round(pos.x),
    y: Math.round(pos.y),
    type,
  });
}

function assignBombRandomly(room: GameRoom) {
  const alivePlayers = Array.from(room.players.values()).filter((p) => p.alive);
  for (const p of room.players.values()) {
    p.hasBomb = false;
  }
  if (alivePlayers.length === 0) return;
  const chosen = alivePlayers[Math.floor(Math.random() * alivePlayers.length)];
  chosen.hasBomb = true;
  room.bombMaxFuseMs = 12_000 + Math.floor(Math.random() * 4500);
  room.bombFuseMs = room.bombMaxFuseMs;
  room.bombPassImmunityMs = 900;
}

function resetMatchEntities(room: GameRoom) {
  room.stars = [];
  room.powerUps = [];
  room.events = [];
  room.winnerId = null;
  room.winnerName = null;
  room.roundNumber = 1;
  room.roundBreakMs = 0;
  room.starSpawnTimerMs = 0;
  room.powerUpSpawnTimerMs = 3500;
  room.timeRemainingMs = room.mode === 'star_dash' ? STAR_DASH_DURATION_MS : 0;

  let index = 0;
  for (const p of room.players.values()) {
    const spawn = SPAWN_POINTS[index % SPAWN_POINTS.length];
    p.x = spawn.x;
    p.y = spawn.y;
    p.vx = 0;
    p.vy = 0;
    p.angle = Math.atan2(ARENA_HEIGHT / 2 - spawn.y, ARENA_WIDTH / 2 - spawn.x);
    p.score = 0;
    p.alive = true;
    p.hasBomb = false;
    p.dashCooldownMs = 0;
    p.dashActiveMs = 0;
    p.stunMs = 0;
    p.speedBoostMs = 0;
    p.magnetMs = 0;
    p.shieldMs = 0;
    p.eliminations = 0;
    p.input = { dx: 0, dy: 0, dash: false };
    index += 1;
  }

  if (room.mode === 'star_dash') {
    for (let i = 0; i < 10; i++) {
      spawnStar(room);
    }
  } else {
    assignBombRandomly(room);
  }
}

function startCountdown(room: GameRoom) {
  if (room.players.size < 2) return;
  resetMatchEntities(room);
  room.phase = 'countdown';
  room.countdownMs = 3000;
  broadcastRoomState(room);
  broadcastRoomList();
}

function resolveObstacleCollisions(p: ServerPlayer, obstacles: ObstacleRect[]) {
  // Arena walls
  if (p.x < PLAYER_RADIUS) {
    p.x = PLAYER_RADIUS;
    p.vx = Math.abs(p.vx) * 0.55;
  } else if (p.x > ARENA_WIDTH - PLAYER_RADIUS) {
    p.x = ARENA_WIDTH - PLAYER_RADIUS;
    p.vx = -Math.abs(p.vx) * 0.55;
  }
  if (p.y < PLAYER_RADIUS) {
    p.y = PLAYER_RADIUS;
    p.vy = Math.abs(p.vy) * 0.55;
  } else if (p.y > ARENA_HEIGHT - PLAYER_RADIUS) {
    p.y = ARENA_HEIGHT - PLAYER_RADIUS;
    p.vy = -Math.abs(p.vy) * 0.55;
  }

  for (const rect of obstacles) {
    const closestX = Math.max(rect.x, Math.min(p.x, rect.x + rect.w));
    const closestY = Math.max(rect.y, Math.min(p.y, rect.y + rect.h));
    const dx = p.x - closestX;
    const dy = p.y - closestY;
    const distSq = dx * dx + dy * dy;
    if (distSq < PLAYER_RADIUS * PLAYER_RADIUS) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.001) {
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = PLAYER_RADIUS - dist;
        p.x += nx * overlap;
        p.y += ny * overlap;
        const dot = p.vx * nx + p.vy * ny;
        if (dot < 0) {
          p.vx -= 1.5 * dot * nx;
          p.vy -= 1.5 * dot * ny;
        }
      } else {
        p.y -= PLAYER_RADIUS;
      }
    }
  }
}

function updateBotInput(bot: ServerPlayer, room: GameRoom, dtMs: number) {
  bot.botDecisionTimerMs -= dtMs;
  const alivePlayers = Array.from(room.players.values()).filter((p) => p.alive && p.id !== bot.id);

  let targetX = ARENA_WIDTH / 2;
  let targetY = ARENA_HEIGHT / 2;
  let wantsDash = false;

  if (room.mode === 'bomb_pass') {
    const bombHolder = alivePlayers.find((p) => p.hasBomb);
    if (bot.hasBomb && alivePlayers.length > 0) {
      // Chase nearest alive opponent
      let nearest = alivePlayers[0];
      let bestD = Infinity;
      for (const other of alivePlayers) {
        const d = Math.hypot(other.x - bot.x, other.y - bot.y);
        if (d < bestD) {
          bestD = d;
          nearest = other;
        }
      }
      targetX = nearest.x;
      targetY = nearest.y;
      if (bestD < 185 && bot.dashCooldownMs <= 0) {
        wantsDash = true;
      }
    } else if (bombHolder) {
      // Flee away from bomb holder toward center-ish safe area
      const awayX = bot.x - bombHolder.x;
      const awayY = bot.y - bombHolder.y;
      const dist = Math.hypot(awayX, awayY) || 1;
      targetX = Math.max(80, Math.min(ARENA_WIDTH - 80, bot.x + (awayX / dist) * 200));
      targetY = Math.max(80, Math.min(ARENA_HEIGHT - 80, bot.y + (awayY / dist) * 200));
      if (dist < 130 && bot.dashCooldownMs <= 0) {
        wantsDash = true;
      }
    }
  } else {
    // star_dash mode: seek nearest star or powerup
    let bestTarget: { x: number; y: number; score: number } | null = null;
    for (const star of room.stars) {
      const d = Math.hypot(star.x - bot.x, star.y - bot.y);
      const priority = d / (star.value === 3 ? 1.8 : 1);
      if (!bestTarget || priority < bestTarget.score) {
        bestTarget = { x: star.x, y: star.y, score: priority };
      }
    }
    for (const pu of room.powerUps) {
      const d = Math.hypot(pu.x - bot.x, pu.y - bot.y) * 0.8;
      if (!bestTarget || d < bestTarget.score) {
        bestTarget = { x: pu.x, y: pu.y, score: d };
      }
    }
    if (bestTarget) {
      targetX = bestTarget.x;
      targetY = bestTarget.y;
    }

    // Occasionally dash to snag close stars or bump rival
    const closeRival = alivePlayers.find((p) => Math.hypot(p.x - bot.x, p.y - bot.y) < 110 && p.score > bot.score);
    if (closeRival) {
      targetX = closeRival.x;
      targetY = closeRival.y;
      if (bot.dashCooldownMs <= 0) wantsDash = true;
    } else if (bestTarget && Math.hypot(targetX - bot.x, targetY - bot.y) > 150 && bot.dashCooldownMs <= 0 && Math.random() < 0.04) {
      wantsDash = true;
    }
  }

  let dirX = targetX - bot.x;
  let dirY = targetY - bot.y;
  const obstacles = ARENA_OBSTACLES[room.mapId];
  // Simple obstacle steering repulsion
  for (const obs of obstacles) {
    const ocx = obs.x + obs.w / 2;
    const ocy = obs.y + obs.h / 2;
    const odx = bot.x - ocx;
    const ody = bot.y - ocy;
    const odist = Math.hypot(odx, ody);
    const avoidR = Math.max(obs.w, obs.h) * 0.75 + 42;
    if (odist < avoidR && odist > 1) {
      const push = (avoidR - odist) / avoidR;
      dirX += (odx / odist) * push * 260;
      dirY += (ody / odist) * push * 260;
    }
  }

  const len = Math.hypot(dirX, dirY) || 1;
  bot.input = {
    dx: dirX / len,
    dy: dirY / len,
    dash: wantsDash,
  };
}

function tickRoom(room: GameRoom, dtMs: number) {
  if (room.phase === 'lobby' || room.phase === 'finished') {
    return;
  }

  if (room.phase === 'countdown') {
    room.countdownMs -= dtMs;
    if (room.countdownMs <= 0) {
      room.phase = 'playing';
      room.countdownMs = 0;
    }
    broadcastRoomState(room);
    return;
  }

  const dtSec = dtMs / 1000;
  const obstacles = ARENA_OBSTACLES[room.mapId];
  const alivePlayers = Array.from(room.players.values()).filter((p) => p.alive);

  // Mode timers
  if (room.mode === 'star_dash') {
    room.timeRemainingMs -= dtMs;
    if (room.timeRemainingMs <= 0) {
      room.timeRemainingMs = 0;
      room.phase = 'finished';
      const sorted = Array.from(room.players.values()).sort((a, b) => b.score - a.score);
      room.winnerId = sorted[0]?.id ?? null;
      room.winnerName = sorted[0]?.name ?? null;
      broadcastRoomState(room);
      broadcastRoomList();
      return;
    }

    room.starSpawnTimerMs -= dtMs;
    if (room.starSpawnTimerMs <= 0) {
      room.starSpawnTimerMs = 850;
      if (room.stars.length < MAX_STARS) {
        spawnStar(room);
      }
    }

    room.powerUpSpawnTimerMs -= dtMs;
    if (room.powerUpSpawnTimerMs <= 0) {
      room.powerUpSpawnTimerMs = 7500;
      if (room.powerUps.length < MAX_POWERUPS) {
        spawnPowerUp(room);
      }
    }
  } else {
    // bomb_pass mode
    if (room.roundBreakMs > 0) {
      room.roundBreakMs -= dtMs;
      if (room.roundBreakMs <= 0) {
        if (alivePlayers.length <= 1) {
          room.phase = 'finished';
          room.winnerId = alivePlayers[0]?.id ?? null;
          room.winnerName = alivePlayers[0]?.name ?? null;
          broadcastRoomState(room);
          broadcastRoomList();
          return;
        }
        room.roundNumber += 1;
        assignBombRandomly(room);
      }
    } else {
      if (room.bombPassImmunityMs > 0) {
        room.bombPassImmunityMs = Math.max(0, room.bombPassImmunityMs - dtMs);
      }
      room.bombFuseMs -= dtMs;
      if (room.bombFuseMs <= 0) {
        room.bombFuseMs = 0;
        const holder = alivePlayers.find((p) => p.hasBomb);
        if (holder) {
          holder.alive = false;
          holder.hasBomb = false;
          room.events.push({
            id: nextId('evt'),
            kind: 'explosion',
            x: holder.x,
            y: holder.y,
            color: '#EF4444',
            label: `${holder.name} Meledak!`,
          });
        }
        const remaining = Array.from(room.players.values()).filter((p) => p.alive);
        if (remaining.length <= 1) {
          room.phase = 'finished';
          room.winnerId = remaining[0]?.id ?? null;
          room.winnerName = remaining[0]?.name ?? null;
          broadcastRoomState(room);
          broadcastRoomList();
          return;
        }
        room.roundBreakMs = 1600;
      }
    }
  }

  // Update each alive player
  for (const p of alivePlayers) {
    if (p.isBot) {
      updateBotInput(p, room, dtMs);
    }

    p.dashCooldownMs = Math.max(0, p.dashCooldownMs - dtMs);
    p.dashActiveMs = Math.max(0, p.dashActiveMs - dtMs);
    p.stunMs = Math.max(0, p.stunMs - dtMs);
    p.speedBoostMs = Math.max(0, p.speedBoostMs - dtMs);
    p.magnetMs = Math.max(0, p.magnetMs - dtMs);
    p.shieldMs = Math.max(0, p.shieldMs - dtMs);

    const rawDx = p.input.dx;
    const rawDy = p.input.dy;
    const mag = Math.hypot(rawDx, rawDy);
    const nx = mag > 0.05 ? rawDx / mag : 0;
    const ny = mag > 0.05 ? rawDy / mag : 0;

    if (p.stunMs <= 0) {
      if (mag > 0.05) {
        p.angle = Math.atan2(ny, nx);
      }

      if (p.input.dash && p.dashCooldownMs <= 0) {
        const dashAngle = mag > 0.05 ? Math.atan2(ny, nx) : p.angle;
        p.vx = Math.cos(dashAngle) * 700;
        p.vy = Math.sin(dashAngle) * 700;
        p.dashActiveMs = 220;
        p.dashCooldownMs = p.speedBoostMs > 0 ? 850 : 1350;
        p.input.dash = false;
      } else if (p.dashActiveMs <= 0) {
        let maxSpeed = 300;
        if (p.speedBoostMs > 0) maxSpeed = 390;
        if (p.hasBomb) maxSpeed *= 1.12;
        const accel = 1650;
        const targetVx = nx * maxSpeed;
        const targetVy = ny * maxSpeed;
        p.vx += (targetVx - p.vx) * Math.min(1, (accel / maxSpeed) * dtSec);
        p.vy += (targetVy - p.vy) * Math.min(1, (accel / maxSpeed) * dtSec);
      }
    } else {
      // Stunned friction
      p.vx *= 0.9;
      p.vy *= 0.9;
      p.input.dash = false;
    }

    p.x += p.vx * dtSec;
    p.y += p.vy * dtSec;
    resolveObstacleCollisions(p, obstacles);
  }

  // Player-to-player collisions
  for (let i = 0; i < alivePlayers.length; i++) {
    for (let j = i + 1; j < alivePlayers.length; j++) {
      const a = alivePlayers[i];
      const b = alivePlayers[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = PLAYER_RADIUS * 2;
      if (dist < minDist) {
        const nx = dist > 0.01 ? dx / dist : 1;
        const ny = dist > 0.01 ? dy / dist : 0;
        const overlap = (minDist - dist) * 0.5;
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        b.x += nx * overlap;
        b.y += ny * overlap;

        // Impulse bounce
        const aDash = a.dashActiveMs > 0;
        const bDash = b.dashActiveMs > 0;
        const bounce = aDash || bDash ? 430 : 230;
        a.vx -= nx * bounce;
        a.vy -= ny * bounce;
        b.vx += nx * bounce;
        b.vy += ny * bounce;

        // Bomb pass check
        if (room.mode === 'bomb_pass' && room.roundBreakMs <= 0 && room.bombPassImmunityMs <= 0) {
          if (a.hasBomb && !b.hasBomb) {
            a.hasBomb = false;
            b.hasBomb = true;
            room.bombPassImmunityMs = 550;
            room.events.push({
              id: nextId('evt'),
              kind: 'bomb_pass',
              x: b.x,
              y: b.y,
              color: '#EF4444',
              label: `Bom -> ${b.name}!`,
            });
          } else if (b.hasBomb && !a.hasBomb) {
            b.hasBomb = false;
            a.hasBomb = true;
            room.bombPassImmunityMs = 550;
            room.events.push({
              id: nextId('evt'),
              kind: 'bomb_pass',
              x: a.x,
              y: a.y,
              color: '#EF4444',
              label: `Bom -> ${a.name}!`,
            });
          }
        }

        // Dash bump steal in star_dash mode
        if (room.mode === 'star_dash') {
          if (aDash && !bDash && b.stunMs <= 0) {
            if (b.shieldMs <= 0) {
              b.stunMs = 450;
              const dropCount = Math.min(2, b.score);
              b.score -= dropCount;
              for (let s = 0; s < dropCount; s++) {
                const ang = Math.random() * Math.PI * 2;
                spawnStar(
                  room,
                  {
                    x: Math.max(40, Math.min(ARENA_WIDTH - 40, b.x + Math.cos(ang) * 52)),
                    y: Math.max(40, Math.min(ARENA_HEIGHT - 40, b.y + Math.sin(ang) * 52)),
                  },
                  1
                );
              }
            }
            room.events.push({
              id: nextId('evt'),
              kind: 'bump',
              x: (a.x + b.x) / 2,
              y: (a.y + b.y) / 2,
              color: '#F59E0B',
            });
          } else if (bDash && !aDash && a.stunMs <= 0) {
            if (a.shieldMs <= 0) {
              a.stunMs = 450;
              const dropCount = Math.min(2, a.score);
              a.score -= dropCount;
              for (let s = 0; s < dropCount; s++) {
                const ang = Math.random() * Math.PI * 2;
                spawnStar(
                  room,
                  {
                    x: Math.max(40, Math.min(ARENA_WIDTH - 40, a.x + Math.cos(ang) * 52)),
                    y: Math.max(40, Math.min(ARENA_HEIGHT - 40, a.y + Math.sin(ang) * 52)),
                  },
                  1
                );
              }
            }
            room.events.push({
              id: nextId('evt'),
              kind: 'bump',
              x: (a.x + b.x) / 2,
              y: (a.y + b.y) / 2,
              color: '#F59E0B',
            });
          }
        }
      }
    }
  }

  // Star magnet & collection (star_dash)
  if (room.mode === 'star_dash') {
    for (const p of alivePlayers) {
      if (p.magnetMs > 0) {
        for (const star of room.stars) {
          const dx = p.x - star.x;
          const dy = p.y - star.y;
          const d = Math.hypot(dx, dy);
          if (d < 185 && d > 1) {
            star.x += (dx / d) * 260 * dtSec;
            star.y += (dy / d) * 260 * dtSec;
          }
        }
      }
    }

    room.stars = room.stars.filter((star) => {
      for (const p of alivePlayers) {
        const d = Math.hypot(p.x - star.x, p.y - star.y);
        if (d < PLAYER_RADIUS + 14) {
          p.score += star.value;
          room.events.push({
            id: nextId('evt'),
            kind: 'star',
            x: star.x,
            y: star.y,
            color: '#F59E0B',
            label: `+${star.value}`,
          });
          return false;
        }
      }
      return true;
    });

    room.powerUps = room.powerUps.filter((pu) => {
      for (const p of alivePlayers) {
        const d = Math.hypot(p.x - pu.x, p.y - pu.y);
        if (d < PLAYER_RADIUS + 16) {
          if (pu.type === 'speed') p.speedBoostMs = 6000;
          if (pu.type === 'magnet') p.magnetMs = 6500;
          if (pu.type === 'shield') p.shieldMs = 7000;
          room.events.push({
            id: nextId('evt'),
            kind: 'powerup',
            x: pu.x,
            y: pu.y,
            color: '#10B981',
            label: pu.type === 'speed' ? 'Turbo!' : pu.type === 'magnet' ? 'Magnet!' : 'Perisai!',
          });
          return false;
        }
      }
      return true;
    });
  }

  broadcastRoomState(room);
}

function removePlayerFromRoom(clientId: string) {
  const roomCode = clientToRoom.get(clientId);
  if (!roomCode) return;
  clientToRoom.delete(clientId);

  const room = rooms.get(roomCode);
  if (!room) return;
  room.players.delete(clientId);

  const humanPlayers = Array.from(room.players.values()).filter((p) => !p.isBot);
  if (humanPlayers.length === 0) {
    if (room.emptyCleanupTimer) clearTimeout(room.emptyCleanupTimer);
    rooms.delete(room.code);
    broadcastRoomList();
    return;
  }

  if (room.hostId === clientId) {
    const nextHost = humanPlayers[0];
    room.hostId = nextHost.id;
    nextHost.isHost = true;
  }

  if (room.phase === 'playing' && room.mode === 'bomb_pass') {
    const alive = Array.from(room.players.values()).filter((p) => p.alive);
    if (alive.length <= 1) {
      room.phase = 'finished';
      room.winnerId = alive[0]?.id ?? null;
      room.winnerName = alive[0]?.name ?? null;
    } else if (!alive.some((p) => p.hasBomb)) {
      assignBombRandomly(room);
    }
  }

  broadcastRoomState(room);
  broadcastRoomList();
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/network-info', (req, res) => {
    const info: NetworkInfoResponse = {
      port: PORT,
      lanAddresses: getLanAddresses(),
      hostname: os.hostname(),
    };
    res.json(info);
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: getRoomSummaries() });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const clientId = nextId('player');
    clients.set(clientId, ws);

    sendToSocket(ws, {
      type: 'welcome',
      clientId,
      rooms: getRoomSummaries(),
    });

    ws.on('message', (rawData) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(rawData.toString()) as ClientMessage;
      } catch {
        return;
      }

      if (msg.type === 'rooms:subscribe') {
        sendToSocket(ws, { type: 'rooms:list', rooms: getRoomSummaries() });
        return;
      }

      if (msg.type === 'room:create') {
        removePlayerFromRoom(clientId);
        const code = generateRoomCode();
        const mode: GameMode = msg.mode === 'bomb_pass' ? 'bomb_pass' : 'star_dash';
        const mapId: ArenaMapId =
          msg.mapId === 'pillars' || msg.mapId === 'open' ? msg.mapId : 'classic';
        const color = isValidColor(msg.color) ? msg.color : 'blue';

        const player: ServerPlayer = {
          id: clientId,
          ws,
          name: sanitizeName(msg.name),
          color,
          numberTag: Math.floor(1 + Math.random() * 98),
          isBot: false,
          isHost: true,
          connected: true,
          x: SPAWN_POINTS[0].x,
          y: SPAWN_POINTS[0].y,
          vx: 0,
          vy: 0,
          angle: 0,
          score: 0,
          alive: true,
          hasBomb: false,
          dashCooldownMs: 0,
          dashActiveMs: 0,
          stunMs: 0,
          speedBoostMs: 0,
          magnetMs: 0,
          shieldMs: 0,
          eliminations: 0,
          input: { dx: 0, dy: 0, dash: false },
          botDecisionTimerMs: 0,
          botTargetAngle: 0,
        };

        const room: GameRoom = {
          code,
          hostId: clientId,
          mode,
          mapId,
          phase: 'lobby',
          countdownMs: 0,
          timeRemainingMs: STAR_DASH_DURATION_MS,
          bombFuseMs: 14_000,
          bombMaxFuseMs: 14_000,
          bombPassImmunityMs: 0,
          roundBreakMs: 0,
          roundNumber: 1,
          winnerId: null,
          winnerName: null,
          players: new Map([[clientId, player]]),
          stars: [],
          powerUps: [],
          events: [],
          chat: [],
          starSpawnTimerMs: 0,
          powerUpSpawnTimerMs: 0,
          emptyCleanupTimer: null,
        };

        rooms.set(code, room);
        clientToRoom.set(clientId, code);
        sendToSocket(ws, { type: 'room:joined', playerId: clientId, state: buildSnapshot(room) });
        broadcastRoomList();
        return;
      }

      if (msg.type === 'room:join') {
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          sendToSocket(ws, { type: 'error', message: `Room #${code} tidak ditemukan.` });
          return;
        }
        if (room.players.size >= MAX_PLAYERS) {
          sendToSocket(ws, { type: 'error', message: `Room #${code} sudah penuh (maks ${MAX_PLAYERS} pemain).` });
          return;
        }
        removePlayerFromRoom(clientId);

        const spawn = SPAWN_POINTS[room.players.size % SPAWN_POINTS.length];
        const player: ServerPlayer = {
          id: clientId,
          ws,
          name: sanitizeName(msg.name),
          color: pickAvailableColor(room, msg.color),
          numberTag: Math.floor(1 + Math.random() * 98),
          isBot: false,
          isHost: false,
          connected: true,
          x: spawn.x,
          y: spawn.y,
          vx: 0,
          vy: 0,
          angle: 0,
          score: 0,
          alive: room.phase === 'lobby',
          hasBomb: false,
          dashCooldownMs: 0,
          dashActiveMs: 0,
          stunMs: 0,
          speedBoostMs: 0,
          magnetMs: 0,
          shieldMs: 0,
          eliminations: 0,
          input: { dx: 0, dy: 0, dash: false },
          botDecisionTimerMs: 0,
          botTargetAngle: 0,
        };

        room.players.set(clientId, player);
        clientToRoom.set(clientId, code);
        sendToSocket(ws, { type: 'room:joined', playerId: clientId, state: buildSnapshot(room) });
        broadcastRoomState(room);
        broadcastRoomList();
        return;
      }

      if (msg.type === 'room:leave') {
        removePlayerFromRoom(clientId);
        sendToSocket(ws, { type: 'room:left' });
        return;
      }

      const roomCode = clientToRoom.get(clientId);
      if (!roomCode) return;
      const room = rooms.get(roomCode);
      if (!room) return;
      const player = room.players.get(clientId);
      if (!player) return;

      if (msg.type === 'player:input') {
        if (room.phase === 'playing' && player.alive) {
          const dx = Math.max(-1, Math.min(1, Number(msg.input?.dx) || 0));
          const dy = Math.max(-1, Math.min(1, Number(msg.input?.dy) || 0));
          const dash = Boolean(msg.input?.dash) || player.input.dash;
          player.input = { dx, dy, dash };
        }
        return;
      }

      if (msg.type === 'room:chat') {
        const text = String(msg.text || '').trim().slice(0, 80);
        if (!text) return;
        room.chat.push({
          id: nextId('chat'),
          senderName: player.name,
          senderColor: player.color,
          text,
          timestamp: Date.now(),
        });
        if (room.chat.length > 30) {
          room.chat = room.chat.slice(-30);
        }
        broadcastRoomState(room);
        return;
      }

      // Host-only commands below
      if (room.hostId !== clientId) return;

      if (msg.type === 'room:update_settings' && room.phase === 'lobby') {
        if (msg.mode === 'star_dash' || msg.mode === 'bomb_pass') {
          room.mode = msg.mode;
        }
        if (msg.mapId === 'classic' || msg.mapId === 'pillars' || msg.mapId === 'open') {
          room.mapId = msg.mapId;
        }
        broadcastRoomState(room);
        broadcastRoomList();
        return;
      }

      if (msg.type === 'room:add_bot' && room.phase === 'lobby') {
        if (room.players.size >= MAX_PLAYERS) return;
        const botCount = Array.from(room.players.values()).filter((p) => p.isBot).length;
        if (botCount >= 4) return;
        const botId = nextId('bot');
        const spawn = SPAWN_POINTS[room.players.size % SPAWN_POINTS.length];
        const bot: ServerPlayer = {
          id: botId,
          ws: null,
          name: BOT_NAMES[botCount % BOT_NAMES.length],
          color: pickAvailableColor(room),
          numberTag: Math.floor(10 + Math.random() * 89),
          isBot: true,
          isHost: false,
          connected: true,
          x: spawn.x,
          y: spawn.y,
          vx: 0,
          vy: 0,
          angle: 0,
          score: 0,
          alive: true,
          hasBomb: false,
          dashCooldownMs: 0,
          dashActiveMs: 0,
          stunMs: 0,
          speedBoostMs: 0,
          magnetMs: 0,
          shieldMs: 0,
          eliminations: 0,
          input: { dx: 0, dy: 0, dash: false },
          botDecisionTimerMs: 0,
          botTargetAngle: 0,
        };
        room.players.set(botId, bot);
        broadcastRoomState(room);
        broadcastRoomList();
        return;
      }

      if (msg.type === 'room:remove_bot' && room.phase === 'lobby') {
        const target = msg.botId
          ? room.players.get(msg.botId)
          : Array.from(room.players.values()).reverse().find((p) => p.isBot);
        if (target && target.isBot) {
          room.players.delete(target.id);
          broadcastRoomState(room);
          broadcastRoomList();
        }
        return;
      }

      if (msg.type === 'room:start' && room.phase === 'lobby') {
        startCountdown(room);
        return;
      }

      if (msg.type === 'room:rematch' && room.phase === 'finished') {
        startCountdown(room);
        return;
      }

      if (msg.type === 'room:to_lobby' && room.phase === 'finished') {
        room.phase = 'lobby';
        resetMatchEntities(room);
        broadcastRoomState(room);
        broadcastRoomList();
        return;
      }
    });

    ws.on('close', () => {
      clients.delete(clientId);
      removePlayerFromRoom(clientId);
    });
  });

  // Authoritative 30Hz physics loop
  setInterval(() => {
    for (const room of rooms.values()) {
      tickRoom(room, TICK_MS);
    }
  }, TICK_MS);

  const distDir = path.resolve(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) return next();
        const patched = result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* Vite HMR WebSocket disabled */'
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.end(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Arena Mabar server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
