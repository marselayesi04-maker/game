import React, { useState } from 'react';
import { Copy, Check, Gamepad2, Users, Wifi, ArrowRight, Plus, ShieldAlert } from 'lucide-react';
import {
  RACER_COLORS,
  type ArenaMapId,
  type GameMode,
  type NetworkInfoResponse,
  type RacerColorId,
  type RoomSummary,
} from '../shared/gameTypes';

interface LobbyHomeProps {
  playerName: string;
  onChangeName: (name: string) => void;
  playerColor: RacerColorId;
  onChangeColor: (color: RacerColorId) => void;
  rooms: RoomSummary[];
  networkInfo: NetworkInfoResponse | null;
  wsConnected: boolean;
  initialRoomCode: string;
  errorMessage: string | null;
  onCreateRoom: (mode: GameMode, mapId: ArenaMapId) => void;
  onJoinRoom: (code: string) => void;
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

export const LobbyHome: React.FC<LobbyHomeProps> = ({
  playerName,
  onChangeName,
  playerColor,
  onChangeColor,
  rooms,
  networkInfo,
  wsConnected,
  initialRoomCode,
  errorMessage,
  onCreateRoom,
  onJoinRoom,
}) => {
  const [selectedMode, setSelectedMode] = useState<GameMode>('star_dash');
  const [selectedMap, setSelectedMap] = useState<ArenaMapId>('classic');
  const [joinCode, setJoinCode] = useState<string>(initialRoomCode);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const isPrivatePreview = currentOrigin.includes('://ais-dev-');
  const shareOrigin = isPrivatePreview
    ? currentOrigin.replace('://ais-dev-', '://ais-pre-')
    : currentOrigin;
  const lanLinks = (networkInfo?.lanAddresses ?? []).map(
    (ip) => `http://${ip}:${networkInfo?.port ?? 3000}`
  );

  const copyText = (text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedUrl(text);
    setTimeout(() => setCopiedUrl(null), 1800);
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    onJoinRoom(joinCode.trim().toUpperCase());
  };

  return (
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6 py-8 space-y-10">
      {/* Main Hero & Multiplayer Workbench Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Column: Arena Showcase & Local Network Guide */}
        <div className="lg:col-span-7 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-400">
              <span>Multiplayer Real-Time</span>
              <span aria-hidden="true">·</span>
              <span>2–8 Pemain</span>
              <span aria-hidden="true">·</span>
              <span>Localhost &amp; Wi-Fi LAN</span>
              <span aria-hidden="true">·</span>
              <span className={wsConnected ? 'text-emerald-400' : 'text-amber-400'}>
                {wsConnected ? 'Server Terhubung' : 'Menghubungkan...'}
              </span>
            </div>

            <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.1] [text-wrap:balance]">
              Mabar Langsung di Jaringan Lokal Tanpa Ribet
            </h1>

            <p className="text-base text-slate-300 leading-relaxed max-w-2xl">
              Buat room dalam satu klik, lalu ajak teman di tab browser berbeda atau perangkat lain
              pada jaringan Wi-Fi yang sama untuk bertarung cepat di arena bumper real-time.
            </p>
          </div>

          {/* Hero Artwork Frame */}
          <div className="relative overflow-hidden rounded-xl border border-white/10 bg-slate-900 aspect-[16/9]">
            {!heroImgFailed ? (
              <img
                src="/src/assets/images/arena_mabar_hero_1797451734329.jpg"
                alt="Ilustrasi arena balap bumper multiplayer dengan bintang emas dan rintangan"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="h-full w-full flex flex-col items-center justify-center bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-950 p-6 text-center">
                <Gamepad2 className="h-12 w-12 text-emerald-400 mb-3" />
                <p className="font-display text-lg font-bold text-white">Arena Mabar</p>
                <p className="text-sm text-slate-400">Rebut Bintang &amp; Bom Waktu</p>
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-transparent p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-200">
                <span>Kontrol Desktop: WASD / Panah + Spasi (Dash)</span>
                <span>Kontrol HP: Joystick Sentuh + Tombol Dash</span>
              </div>
            </div>
          </div>

          {/* Local Network Quick Info Strip */}
          <div className="rounded-xl border border-white/10 bg-slate-900/70 p-5 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 text-sm font-semibold text-white">
                <Wifi className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>Alamat Akses Mabar (Localhost &amp; Jaringan Sama)</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-950/70 px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="text-xs text-slate-400">
                    {isPrivatePreview ? 'Link Bersama (Setelah Share/Publish)' : 'Tab Browser / Localhost'}
                  </div>
                  <div className="font-mono text-xs text-emerald-300 truncate">{shareOrigin}</div>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(shareOrigin)}
                  className="shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors flex items-center gap-1"
                >
                  {copiedUrl === shareOrigin ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>Salin</span>
                </button>
              </div>

              {lanLinks.length > 0 ? (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-950/70 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-400">Perangkat Lain (Wi-Fi / LAN)</div>
                    <div className="font-mono text-xs text-amber-300 truncate">{lanLinks[0]}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(lanLinks[0])}
                    className="shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors flex items-center gap-1"
                  >
                    {copiedUrl === lanLinks[0] ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>Salin</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-950/70 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-400">Mabar Wi-Fi Offline (Localhost)</div>
                    <div className="text-xs text-slate-300 truncate">Jalankan lokal &amp; buka IP PC (:3000)</div>
                  </div>
                </div>
              )}
            </div>
            {isPrivatePreview && (
              <p className="text-xs text-amber-300/90 leading-relaxed">
                Catatan: URL pratinjau <span className="font-mono">ais-dev</span> bersifat privat. Klik Share/Publish di AI Studio agar teman bisa membuka tautan <span className="font-mono">ais-pre</span>, atau jalankan proyek secara lokal (<span className="font-mono">npm run dev</span>) untuk mabar lewat IP Wi-Fi.
              </p>
            )}
          </div>
        </div>

        {/* Right Column: Player Setup, Create Room & Join Room */}
        <div className="lg:col-span-5 flex flex-col justify-between rounded-xl border border-white/10 bg-slate-900/80 p-6 space-y-6">
          <div className="space-y-5">
            <div>
              <h2 className="font-display text-xl font-bold text-white">Profil Pemain</h2>
              <p className="text-sm text-slate-400 mt-0.5">Atur nama dan warna unit bumper sebelum masuk arena.</p>
            </div>

            {errorMessage && (
              <div className="flex items-center gap-2.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-200">
                <ShieldAlert className="h-4 w-4 text-red-400 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="space-y-3">
              <label className="block text-sm font-medium text-slate-200" htmlFor="player-name-input">
                Nama Panggilan
              </label>
              <input
                id="player-name-input"
                type="text"
                maxLength={14}
                value={playerName}
                onChange={(e) => onChangeName(e.target.value)}
                placeholder="Contoh: Raka"
                className="w-full rounded-lg border border-white/15 bg-slate-950 px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="space-y-2">
              <span className="block text-sm font-medium text-slate-200">Warna Unit</span>
              <div className="grid grid-cols-6 gap-2">
                {RACER_COLORS.map((c) => {
                  const active = playerColor === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      title={c.label}
                      aria-label={c.label}
                      onClick={() => onChangeColor(c.id)}
                      className={`h-10 rounded-lg border transition-transform active:scale-95 flex items-center justify-center ${
                        active ? 'border-white ring-2 ring-white/30 scale-105' : 'border-white/15 opacity-80 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: c.hex }}
                    >
                      {active && <Check className="h-4 w-4 text-white drop-shadow" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-white/10 pt-5 space-y-4">
              <h3 className="font-display text-lg font-bold text-white">Buat Room Baru</h3>

              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-400">Mode Permainan</span>
                <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-slate-950 border border-white/10">
                  <button
                    type="button"
                    onClick={() => setSelectedMode('star_dash')}
                    className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      selectedMode === 'star_dash'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Rebut Bintang
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedMode('bomb_pass')}
                    className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      selectedMode === 'bomb_pass'
                        ? 'bg-red-500 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Bom Waktu
                  </button>
                </div>
                <p className="text-xs text-slate-400">
                  {selectedMode === 'star_dash'
                    ? 'Kumpulkan bintang selama 90 detik. Tabrak lawan dengan Dash untuk menjatuhkan bintangnya!'
                    : 'Oper bom yang terus berdetak ke lawan sebelum meledak. Pemain terakhir yang bertahan menang!'}
                </p>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-400">Tata Letak Arena</span>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-slate-950 border border-white/10">
                  {(['classic', 'pillars', 'open'] as ArenaMapId[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setSelectedMap(m)}
                      className={`px-2 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        selectedMap === m
                          ? 'bg-slate-800 text-white border border-white/15'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {MAP_LABELS[m]}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={!wsConnected}
                onClick={() => onCreateRoom(selectedMode, selectedMap)}
                className="w-full py-3 px-5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-display font-bold text-sm transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>Buat Room Mabar</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleJoinSubmit} className="border-t border-white/10 pt-5 space-y-2.5">
            <label className="block text-xs font-medium text-slate-400" htmlFor="join-code-input">
              Atau Gabung dengan Kode Room
            </label>
            <div className="flex gap-2">
              <input
                id="join-code-input"
                type="text"
                maxLength={6}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="Kode 4 digit (cth: 4829)"
                className="flex-1 rounded-lg border border-white/15 bg-slate-950 px-3.5 py-2.5 font-mono text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!wsConnected || !joinCode.trim()}
                className="px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-white/15 text-sm font-semibold text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <span>Gabung</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Active Rooms Discovery List on Localhost / LAN */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-xl font-bold text-white">Room Aktif di Jaringan Ini</h2>
            <p className="text-sm text-slate-400">
              Room yang dibuat dari tab lain atau perangkat teman di jaringan yang sama otomatis muncul di sini.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            {rooms.length} room aktif
          </span>
        </div>

        {rooms.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-slate-900/40 px-6 py-10 text-center space-y-2">
            <Users className="h-8 w-8 text-slate-500 mx-auto" />
            <p className="text-sm font-medium text-slate-300">Belum ada room yang dibuat di server ini.</p>
            <p className="text-xs text-slate-500">
              Klik Buat Room Mabar di atas, lalu buka alamat yang sama di tab baru atau perangkat teman.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {rooms.map((room) => {
              const isFull = room.playerCount >= room.maxPlayers;
              return (
                <div
                  key={room.code}
                  className="flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-slate-900/75 p-4 hover:border-white/20 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-base font-bold text-white">#{room.code}</span>
                      <span className="text-xs text-slate-400 truncate">Host: {room.hostName}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className={room.mode === 'bomb_pass' ? 'text-red-300' : 'text-amber-300'}>
                        {MODE_LABELS[room.mode]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{MAP_LABELS[room.mapId]}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {room.playerCount}/{room.maxPlayers} Pemain
                      </span>
                    </div>
                    <div className="text-xs text-slate-500">
                      {room.phase === 'lobby' ? 'Menunggu pemain' : room.phase === 'finished' ? 'Selesai' : 'Sedang bertanding'}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isFull || !wsConnected}
                    onClick={() => onJoinRoom(room.code)}
                    className="shrink-0 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-semibold text-xs transition-colors whitespace-nowrap"
                  >
                    {isFull ? 'Penuh' : 'Gabung'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
