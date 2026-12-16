import React, { useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Crown,
  LogOut,
  Play,
  RotateCcw,
  Send,
  Trophy,
  UserMinus,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  MAX_PLAYERS,
  RACER_COLORS,
  type ArenaMapId,
  type GameMode,
  type InputPayload,
  type NetworkInfoResponse,
  type RoomStateSnapshot,
} from '../shared/gameTypes';
import { ArenaCanvas } from './ArenaCanvas';
import { soundFx } from '../utils/soundFx';

interface RoomStagingProps {
  roomState: RoomStateSnapshot;
  myPlayerId: string;
  networkInfo: NetworkInfoResponse | null;
  onUpdateSettings: (mode?: GameMode, mapId?: ArenaMapId) => void;
  onAddBot: () => void;
  onRemoveBot: (botId?: string) => void;
  onStartGame: () => void;
  onRematch: () => void;
  onBackToRoomLobby: () => void;
  onLeaveRoom: () => void;
  onSendInput: (input: InputPayload) => void;
  onSendChat: (text: string) => void;
}

const MODE_LABELS: Record<GameMode, string> = {
  star_dash: 'Rebut Bintang',
  bomb_pass: 'Bom Waktu',
};

const MAP_LABELS: Record<ArenaMapId, string> = {
  classic: 'Arena Klasik',
  pillars: 'Labirin Pilar',
  open: 'Arena Terbuka',
};

const QUICK_CHATS = ['Gas!', 'Siap Mabar!', 'Awas Bom!', 'GG!'];

function formatSeconds(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}:${String(s).padStart(2, '0')}` : `${s}s`;
}

function getColorHex(colorId: string): string {
  return RACER_COLORS.find((c) => c.id === colorId)?.hex ?? '#3B82F6';
}

export const RoomStaging: React.FC<RoomStagingProps> = ({
  roomState,
  myPlayerId,
  networkInfo,
  onUpdateSettings,
  onAddBot,
  onRemoveBot,
  onStartGame,
  onRematch,
  onBackToRoomLobby,
  onLeaveRoom,
  onSendInput,
  onSendChat,
}) => {
  const [chatInput, setChatInput] = useState('');
  const [copiedLink, setCopiedLink] = useState<string | null>(null);
  const [muted, setMuted] = useState(soundFx.muted);

  const isHost = roomState.hostId === myPlayerId;
  const me = roomState.players.find((p) => p.id === myPlayerId);
  const botCount = roomState.players.filter((p) => p.isBot).length;

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const isPrivatePreview = origin.includes('://ais-dev-');
  const shareOrigin = isPrivatePreview ? origin.replace('://ais-dev-', '://ais-pre-') : origin;
  const shareUrl = `${shareOrigin}/?room=${roomState.code}`;
  const lanInviteUrl =
    networkInfo && networkInfo.lanAddresses.length > 0
      ? `http://${networkInfo.lanAddresses[0]}:${networkInfo.port}/?room=${roomState.code}`
      : null;

  const copyLink = (url: string) => {
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedLink(url);
    setTimeout(() => setCopiedLink(null), 1800);
  };

  const toggleMute = () => {
    soundFx.muted = !soundFx.muted;
    setMuted(soundFx.muted);
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    onSendChat(chatInput.trim());
    setChatInput('');
  };

  const sortedPlayers = [...roomState.players].sort((a, b) => {
    if (roomState.mode === 'star_dash') return b.score - a.score;
    if (a.alive !== b.alive) return a.alive ? -1 : 1;
    return 0;
  });

  // Active Match View (countdown / playing / finished)
  if (roomState.phase !== 'lobby') {
    const bombHolder = roomState.players.find((p) => p.hasBomb);
    const dashPct = me ? Math.max(0, Math.min(100, 100 - (me.dashCooldownMs / 1350) * 100)) : 100;

    return (
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6 py-4 space-y-4">
        {/* Compact Match HUD Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-slate-900/90 px-4 py-3">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="font-mono font-bold text-white">Room #{roomState.code}</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="font-semibold text-emerald-400">{MODE_LABELS[roomState.mode]}</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            {roomState.mode === 'star_dash' ? (
              <span className="font-mono font-bold text-amber-300 tabular-nums">
                Waktu: {formatSeconds(roomState.timeRemainingMs)}
              </span>
            ) : (
              <span className="font-mono font-bold text-red-400 tabular-nums">
                Ronde {roomState.roundNumber} · Bom: {formatSeconds(roomState.bombFuseMs)}
                {bombHolder ? ` (${bombHolder.name})` : ''}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            {/* Dash Meter */}
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-300">
              <span>Dash (Spasi)</span>
              <div className="w-20 h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-75 ${
                    dashPct >= 99 ? 'bg-emerald-400' : 'bg-slate-500'
                  }`}
                  style={{ width: `${dashPct}%` }}
                />
              </div>
              <span className="font-mono tabular-nums w-10 text-right">
                {dashPct >= 99 ? 'Siap' : `${((me?.dashCooldownMs ?? 0) / 1000).toFixed(1)}s`}
              </span>
            </div>

            <button
              type="button"
              onClick={toggleMute}
              title={muted ? 'Nyalakan Suara' : 'Matikan Suara'}
              className="p-2 rounded-lg border border-white/10 bg-slate-800 text-slate-200 hover:bg-slate-700 transition-colors"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={onLeaveRoom}
              className="px-3 py-1.5 rounded-lg border border-white/15 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Keluar</span>
            </button>
          </div>
        </div>

        {/* Main Game Canvas + Side Scoreboard */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-9 relative">
            <ArenaCanvas
              roomState={roomState}
              myPlayerId={myPlayerId}
              onSendInput={onSendInput}
            />

            {/* Countdown Overlay */}
            {roomState.phase === 'countdown' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/45 rounded-xl">
                <div className="text-center space-y-2">
                  <div className="font-display text-7xl font-extrabold text-white drop-shadow-lg tabular-nums">
                    {roomState.countdownSeconds > 0 ? roomState.countdownSeconds : 'GAS!'}
                  </div>
                  <p className="text-sm font-medium text-emerald-300">
                    Gerak: WASD / Panah · Dash: Spasi
                  </p>
                </div>
              </div>
            )}

            {/* Match Finished / Victory Modal */}
            {roomState.phase === 'finished' && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm rounded-xl p-4">
                <div className="w-full max-w-md rounded-xl border border-white/15 bg-slate-900 p-6 space-y-5 shadow-2xl">
                  <div className="text-center space-y-2">
                    <Trophy className="h-11 w-11 text-amber-400 mx-auto" />
                    <h2 className="font-display text-2xl font-extrabold text-white">
                      {roomState.winnerName ? `${roomState.winnerName} Menang!` : 'Pertandingan Selesai'}
                    </h2>
                    <p className="text-xs text-slate-400">
                      {MODE_LABELS[roomState.mode]} · {MAP_LABELS[roomState.mapId]}
                    </p>
                  </div>

                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {sortedPlayers.map((p, idx) => (
                      <div
                        key={p.id}
                        className={`flex items-center justify-between rounded-lg px-3.5 py-2.5 text-sm border ${
                          idx === 0
                            ? 'border-amber-500/40 bg-amber-500/10 text-white'
                            : 'border-white/10 bg-slate-950/70 text-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono text-xs text-slate-400 w-5 tabular-nums">
                            #{idx + 1}
                          </span>
                          <span
                            className="h-3 w-3 rounded-full shrink-0"
                            style={{ backgroundColor: getColorHex(p.color) }}
                          />
                          <span className="font-semibold truncate">
                            {p.name}
                            {p.id === myPlayerId ? ' (Kamu)' : ''}
                          </span>
                        </div>
                        <span className="font-mono font-bold tabular-nums shrink-0">
                          {roomState.mode === 'star_dash'
                            ? `${p.score} ★`
                            : p.alive
                              ? 'Bertahan'
                              : 'Gugur'}
                        </span>
                      </div>
                    ))}
                  </div>

                  {isHost ? (
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <button
                        type="button"
                        onClick={onRematch}
                        className="py-2.5 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-sm transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <RotateCcw className="h-4 w-4" />
                        <span>Main Lagi</span>
                      </button>
                      <button
                        type="button"
                        onClick={onBackToRoomLobby}
                        className="py-2.5 px-4 rounded-lg border border-white/15 bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm transition-colors whitespace-nowrap"
                      >
                        Pengaturan Room
                      </button>
                    </div>
                  ) : (
                    <p className="text-center text-xs text-slate-400">
                      Menunggu host memulai pertandingan ulang...
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right Live Leaderboard & Quick Chat */}
          <div className="lg:col-span-3 space-y-4">
            <div className="rounded-xl border border-white/10 bg-slate-900/80 p-4 space-y-3">
              <h3 className="font-display text-sm font-bold text-white">Klasemen Langsung</h3>
              <div className="space-y-2">
                {sortedPlayers.map((p, idx) => (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs border ${
                      p.hasBomb
                        ? 'border-red-500/50 bg-red-500/15 text-red-100'
                        : p.id === myPlayerId
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-white'
                          : 'border-white/5 bg-slate-950/60 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-slate-500 tabular-nums w-4">{idx + 1}.</span>
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: getColorHex(p.color) }}
                      />
                      <span className="font-medium truncate">
                        {p.name}
                        {p.isBot ? ' (Bot)' : ''}
                      </span>
                    </div>
                    <span className="font-mono font-bold tabular-nums shrink-0">
                      {roomState.mode === 'star_dash'
                        ? `${p.score} ★`
                        : p.hasBomb
                          ? 'BOM!'
                          : p.alive
                            ? 'Hidup'
                            : 'Gugur'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-slate-900/80 p-4 space-y-3">
              <h3 className="font-display text-sm font-bold text-white">Obrolan Cepat</h3>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_CHATS.map((phrase) => (
                  <button
                    key={phrase}
                    type="button"
                    onClick={() => onSendChat(phrase)}
                    className="px-2.5 py-1 rounded-md border border-white/10 bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 transition-colors"
                  >
                    {phrase}
                  </button>
                ))}
              </div>
              <div className="h-32 overflow-y-auto space-y-1.5 text-xs pr-1">
                {roomState.chat.length === 0 ? (
                  <p className="text-slate-500">Belum ada pesan.</p>
                ) : (
                  roomState.chat.map((c) => (
                    <div key={c.id} className="leading-snug">
                      <span className="font-semibold" style={{ color: getColorHex(c.senderColor) }}>
                        {c.senderName}:{' '}
                      </span>
                      <span className="text-slate-200">{c.text}</span>
                    </div>
                  ))
                )}
              </div>
              <form onSubmit={handleChatSubmit} className="flex gap-1.5">
                <input
                  type="text"
                  maxLength={80}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Tulis pesan..."
                  className="flex-1 min-w-0 rounded-lg border border-white/10 bg-slate-950 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                  aria-label="Kirim pesan"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Pre-Game Room Lobby View
  const canStart = roomState.players.length >= 2;

  return (
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6 py-8 space-y-6">
      {/* Room Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-slate-900/80 p-5">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
              Room #{roomState.code}
            </h1>
            <button
              type="button"
              onClick={() => copyLink(shareUrl)}
              className="px-3 py-1.5 rounded-lg border border-white/15 bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {copiedLink === shareUrl ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedLink === shareUrl ? 'Link Disalin!' : 'Salin Link Room'}</span>
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>Mode: {MODE_LABELS[roomState.mode]}</span>
            <span aria-hidden="true">·</span>
            <span>Peta: {MAP_LABELS[roomState.mapId]}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {roomState.players.length}/{MAX_PLAYERS} Pemain siap
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onLeaveRoom}
            className="px-4 py-2.5 rounded-lg border border-white/15 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <LogOut className="h-4 w-4" />
            <span>Keluar Room</span>
          </button>

          {isHost && (
            <button
              type="button"
              disabled={!canStart}
              onClick={onStartGame}
              className="px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-display font-bold text-sm transition-colors flex items-center gap-2 whitespace-nowrap"
            >
              <Play className="h-4 w-4" />
              <span>{canStart ? 'Mulai Game' : 'Butuh Min. 2 Pemain'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Player Roster & Host Settings */}
        <div className="lg:col-span-8 space-y-6">
          <div className="rounded-xl border border-white/10 bg-slate-900/75 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-white">Daftar Pemain</h2>
                <p className="text-xs text-slate-400">
                  Ajak teman membuka aplikasi ini di tab lain atau perangkat lain pada jaringan yang sama.
                </p>
              </div>
              {isHost && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={roomState.players.length >= MAX_PLAYERS || botCount >= 4}
                    onClick={onAddBot}
                    className="px-3 py-1.5 rounded-lg border border-white/15 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Bot className="h-3.5 w-3.5 text-amber-400" />
                    <span>+ Bot Latihan</span>
                  </button>
                  {botCount > 0 && (
                    <button
                      type="button"
                      onClick={() => onRemoveBot()}
                      className="px-3 py-1.5 rounded-lg border border-white/15 bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-300 flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                      <span>Hapus Bot</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {roomState.players.map((p) => (
                <div
                  key={p.id}
                  className={`flex items-center justify-between rounded-lg border px-4 py-3 ${
                    p.id === myPlayerId
                      ? 'border-emerald-500/40 bg-emerald-500/10'
                      : 'border-white/10 bg-slate-950/60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="h-9 w-9 rounded-full border-2 border-slate-900 flex items-center justify-center font-mono text-xs font-bold text-white shrink-0"
                      style={{ backgroundColor: getColorHex(p.color) }}
                    >
                      {p.numberTag}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-white truncate">
                        <span className="truncate">{p.name}</span>
                        {p.id === myPlayerId && <span className="text-xs text-emerald-400">(Kamu)</span>}
                      </div>
                      <div className="text-xs text-slate-400 flex items-center gap-1.5">
                        {p.isHost && (
                          <span className="inline-flex items-center gap-1 text-amber-300">
                            <Crown className="h-3 w-3" /> Host
                          </span>
                        )}
                        {p.isBot && <span>Bot AI Server</span>}
                        {!p.isHost && !p.isBot && <span>Pemain Jaringan</span>}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Host Game Settings */}
          <div className="rounded-xl border border-white/10 bg-slate-900/75 p-5 space-y-4">
            <h2 className="font-display text-lg font-bold text-white">Pengaturan Arena</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-400">Mode Permainan</span>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-950 border border-white/10">
                  {(['star_dash', 'bomb_pass'] as GameMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings(m, undefined)}
                      className={`px-3 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                        roomState.mode === m
                          ? m === 'bomb_pass'
                            ? 'bg-red-500 text-white'
                            : 'bg-emerald-500 text-slate-950'
                          : 'text-slate-400 hover:text-white disabled:hover:text-slate-400'
                      }`}
                    >
                      {MODE_LABELS[m]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-400">Tata Letak Arena</span>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-slate-950 border border-white/10">
                  {(['classic', 'pillars', 'open'] as ArenaMapId[]).map((map) => (
                    <button
                      key={map}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings(undefined, map)}
                      className={`px-2 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                        roomState.mapId === map
                          ? 'bg-slate-800 text-white border border-white/15'
                          : 'text-slate-400 hover:text-white disabled:hover:text-slate-400'
                      }`}
                    >
                      {MAP_LABELS[map]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            {!isHost && (
              <p className="text-xs text-slate-400">
                Hanya Host yang dapat mengubah mode permainan atau memulai pertandingan.
              </p>
            )}
          </div>
        </div>

        {/* Invite & Room Chat */}
        <div className="lg:col-span-4 space-y-5">
          <div className="rounded-xl border border-white/10 bg-slate-900/75 p-5 space-y-3">
            <h2 className="font-display text-base font-bold text-white">Undang Teman Mabar</h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Bagikan kode room <span className="font-mono text-white font-bold">#{roomState.code}</span> atau salin tautan di bawah untuk teman di localhost maupun Wi-Fi yang sama:
            </p>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-950 px-3 py-2">
                <span className="font-mono text-xs text-emerald-300 truncate">{shareUrl}</span>
                <button
                  type="button"
                  onClick={() => copyLink(shareUrl)}
                  className="shrink-0 text-xs font-medium text-slate-200 hover:text-white"
                >
                  {copiedLink === shareUrl ? 'Tersalin' : 'Salin'}
                </button>
              </div>
              {lanInviteUrl && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-950 px-3 py-2">
                  <span className="font-mono text-xs text-amber-300 truncate">{lanInviteUrl}</span>
                  <button
                    type="button"
                    onClick={() => copyLink(lanInviteUrl)}
                    className="shrink-0 text-xs font-medium text-slate-200 hover:text-white"
                  >
                    {copiedLink === lanInviteUrl ? 'Tersalin' : 'Salin IP'}
                  </button>
                </div>
              )}
            </div>
            {isPrivatePreview && (
              <p className="text-xs text-amber-300/90 leading-relaxed">
                Pastikan akses Share/Publish di AI Studio sudah dibuka agar teman bisa mengakses tautan <span className="font-mono">ais-pre</span> di atas.
              </p>
            )}
          </div>

          <div className="rounded-xl border border-white/10 bg-slate-900/75 p-5 space-y-3">
            <h2 className="font-display text-base font-bold text-white">Obrolan Lobi</h2>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_CHATS.map((phrase) => (
                <button
                  key={phrase}
                  type="button"
                  onClick={() => onSendChat(phrase)}
                  className="px-2.5 py-1 rounded-md border border-white/10 bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 transition-colors"
                >
                  {phrase}
                </button>
              ))}
            </div>
            <div className="h-40 overflow-y-auto space-y-2 text-xs rounded-lg bg-slate-950/60 border border-white/5 p-3">
              {roomState.chat.length === 0 ? (
                <p className="text-slate-500">Sapa temanmu sebelum game dimulai.</p>
              ) : (
                roomState.chat.map((c) => (
                  <div key={c.id} className="leading-snug">
                    <span className="font-semibold" style={{ color: getColorHex(c.senderColor) }}>
                      {c.senderName}:{' '}
                    </span>
                    <span className="text-slate-200">{c.text}</span>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleChatSubmit} className="flex gap-2">
              <input
                type="text"
                maxLength={80}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ketik pesan..."
                className="flex-1 min-w-0 rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-medium flex items-center gap-1"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
