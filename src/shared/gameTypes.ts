export type GameMode = 'star_dash' | 'bomb_pass';
export type ArenaMapId = 'classic' | 'pillars' | 'open';
export type RoomPhase = 'lobby' | 'countdown' | 'playing' | 'finished';
export type PowerUpType = 'speed' | 'magnet' | 'shield';
export type RacerColorId = 'blue' | 'red' | 'emerald' | 'amber' | 'orange' | 'violet';

export interface RacerColorOption {
  id: RacerColorId;
  label: string;
  hex: string;
  trailHex: string;
  darkHex: string;
}

export const RACER_COLORS: RacerColorOption[] = [
  { id: 'blue', label: 'Biru Samudra', hex: '#3B82F6', trailHex: '#60A5FA', darkHex: '#1D4ED8' },
  { id: 'red', label: 'Merah Balap', hex: '#EF4444', trailHex: '#F87171', darkHex: '#B91C1C' },
  { id: 'emerald', label: 'Hijau Zamrud', hex: '#10B981', trailHex: '#34D399', darkHex: '#047857' },
  { id: 'amber', label: 'Kuning Emas', hex: '#F59E0B', trailHex: '#FBBF24', darkHex: '#B45309' },
  { id: 'orange', label: 'Oranye Api', hex: '#F97316', trailHex: '#FB923C', darkHex: '#C2410C' },
  { id: 'violet', label: 'Ungu Elektrik', hex: '#8B5CF6', trailHex: '#A78BFA', darkHex: '#6D28D9' },
];

export const ARENA_WIDTH = 1120;
export const ARENA_HEIGHT = 680;
export const PLAYER_RADIUS = 22;
export const MAX_PLAYERS = 8;

export interface ObstacleRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}

export const ARENA_OBSTACLES: Record<ArenaMapId, ObstacleRect[]> = {
  classic: [
    { id: 'p1', x: 260, y: 180, w: 68, h: 68, color: '#3B82F6' },
    { id: 'p2', x: 792, y: 180, w: 68, h: 68, color: '#F97316' },
    { id: 'p3', x: 260, y: 432, w: 68, h: 68, color: '#10B981' },
    { id: 'p4', x: 792, y: 432, w: 68, h: 68, color: '#F59E0B' },
    { id: 'center', x: 522, y: 302, w: 76, h: 76, color: '#64748B' },
  ],
  pillars: [
    { id: 'w1', x: 320, y: 140, w: 48, h: 150, color: '#3B82F6' },
    { id: 'w2', x: 752, y: 390, w: 48, h: 150, color: '#F97316' },
    { id: 'w3', x: 500, y: 200, w: 120, h: 48, color: '#10B981' },
    { id: 'w4', x: 500, y: 432, w: 120, h: 48, color: '#F59E0B' },
  ],
  open: [
    { id: 'c1', x: 526, y: 306, w: 68, h: 68, color: '#64748B' },
  ],
};

export interface PlayerSnapshot {
  id: string;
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
  isDashing: boolean;
  stunMs: number;
  speedBoostMs: number;
  magnetMs: number;
  shieldMs: number;
  eliminations: number;
}

export interface StarItem {
  id: string;
  x: number;
  y: number;
  value: number;
}

export interface PowerUpItem {
  id: string;
  x: number;
  y: number;
  type: PowerUpType;
}

export interface ArenaEvent {
  id: string;
  kind: 'bump' | 'star' | 'explosion' | 'bomb_pass' | 'powerup';
  x: number;
  y: number;
  color?: string;
  label?: string;
}

export interface ChatMessage {
  id: string;
  senderName: string;
  senderColor: RacerColorId;
  text: string;
  timestamp: number;
}

export interface RoomSummary {
  code: string;
  hostName: string;
  mode: GameMode;
  mapId: ArenaMapId;
  phase: RoomPhase;
  playerCount: number;
  maxPlayers: number;
}

export interface RoomStateSnapshot {
  code: string;
  hostId: string;
  mode: GameMode;
  mapId: ArenaMapId;
  phase: RoomPhase;
  countdownSeconds: number;
  timeRemainingMs: number;
  bombFuseMs: number;
  bombMaxFuseMs: number;
  roundNumber: number;
  winnerId: string | null;
  winnerName: string | null;
  players: PlayerSnapshot[];
  stars: StarItem[];
  powerUps: PowerUpItem[];
  events: ArenaEvent[];
  chat: ChatMessage[];
}

export interface NetworkInfoResponse {
  port: number;
  lanAddresses: string[];
  hostname: string;
}

export interface InputPayload {
  dx: number;
  dy: number;
  dash: boolean;
}

export type ClientMessage =
  | { type: 'rooms:subscribe' }
  | { type: 'room:create'; name: string; color: RacerColorId; mode: GameMode; mapId: ArenaMapId }
  | { type: 'room:join'; code: string; name: string; color: RacerColorId }
  | { type: 'room:leave' }
  | { type: 'room:update_settings'; mode?: GameMode; mapId?: ArenaMapId }
  | { type: 'room:add_bot' }
  | { type: 'room:remove_bot'; botId?: string }
  | { type: 'room:start' }
  | { type: 'room:rematch' }
  | { type: 'room:to_lobby' }
  | { type: 'player:input'; input: InputPayload }
  | { type: 'room:chat'; text: string };

export type ServerMessage =
  | { type: 'welcome'; clientId: string; rooms: RoomSummary[] }
  | { type: 'rooms:list'; rooms: RoomSummary[] }
  | { type: 'room:joined'; playerId: string; state: RoomStateSnapshot }
  | { type: 'room:state'; state: RoomStateSnapshot }
  | { type: 'room:left' }
  | { type: 'error'; message: string };
