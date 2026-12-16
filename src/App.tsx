import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  RACER_COLORS,
  type ArenaMapId,
  type ClientMessage,
  type GameMode,
  type InputPayload,
  type NetworkInfoResponse,
  type RacerColorId,
  type RoomStateSnapshot,
  type RoomSummary,
  type ServerMessage,
} from './shared/gameTypes';
import { LobbyHome } from './components/LobbyHome';
import { RoomStaging } from './components/RoomStaging';

function getInitialRoomFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  return (params.get('room') || '').trim().toUpperCase();
}

function getSavedPlayerName(): string {
  if (typeof window === 'undefined') return 'Pemain 1';
  return localStorage.getItem('arena_mabar_name') || `Pemain-${Math.floor(10 + Math.random() * 89)}`;
}

function getSavedColor(): RacerColorId {
  if (typeof window === 'undefined') return 'blue';
  const saved = localStorage.getItem('arena_mabar_color') as RacerColorId | null;
  if (saved && RACER_COLORS.some((c) => c.id === saved)) return saved;
  return RACER_COLORS[Math.floor(Math.random() * RACER_COLORS.length)].id;
}

export default function App() {
  const [playerName, setPlayerName] = useState<string>(getSavedPlayerName);
  const [playerColor, setPlayerColor] = useState<RacerColorId>(getSavedColor);
  const [wsConnected, setWsConnected] = useState(false);
  const [myPlayerId, setMyPlayerId] = useState<string>('');
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [roomState, setRoomState] = useState<RoomStateSnapshot | null>(null);
  const [networkInfo, setNetworkInfo] = useState<NetworkInfoResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoTab, setInfoTab] = useState<'none' | 'howto' | 'lan'>('none');

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initialRoomCode = useRef<string>(getInitialRoomFromUrl());

  const handleChangeName = (name: string) => {
    setPlayerName(name);
    localStorage.setItem('arena_mabar_name', name);
  };

  const handleChangeColor = (color: RacerColorId) => {
    setPlayerColor(color);
    localStorage.setItem('arena_mabar_color', color);
  };

  const sendMessage = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  useEffect(() => {
    fetch('/api/network-info')
      .then((res) => res.json())
      .then((data: NetworkInfoResponse) => setNetworkInfo(data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmounted) return;
        setWsConnected(true);
        setErrorMessage(null);
      };

      ws.onmessage = (event) => {
        let msg: ServerMessage;
        try {
          msg = JSON.parse(event.data) as ServerMessage;
        } catch {
          return;
        }

        if (msg.type === 'welcome') {
          setMyPlayerId(msg.clientId);
          setRooms(msg.rooms);
        } else if (msg.type === 'rooms:list') {
          setRooms(msg.rooms);
        } else if (msg.type === 'room:joined') {
          setMyPlayerId(msg.playerId);
          setRoomState(msg.state);
          setErrorMessage(null);
          setInfoTab('none');
        } else if (msg.type === 'room:state') {
          setRoomState(msg.state);
        } else if (msg.type === 'room:left') {
          setRoomState(null);
        } else if (msg.type === 'error') {
          setErrorMessage(msg.message);
        }
      };

      ws.onclose = () => {
        if (unmounted) return;
        setWsConnected(false);
        setRoomState(null);
        reconnectTimerRef.current = setTimeout(connect, 1500);
      };
    };

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
  }, []);

  const handleCreateRoom = (mode: GameMode, mapId: ArenaMapId) => {
    setErrorMessage(null);
    sendMessage({
      type: 'room:create',
      name: playerName.trim() || 'Pemain',
      color: playerColor,
      mode,
      mapId,
    });
  };

  const handleJoinRoom = (code: string) => {
    setErrorMessage(null);
    sendMessage({
      type: 'room:join',
      code,
      name: playerName.trim() || 'Pemain',
      color: playerColor,
    });
  };

  const handleLeaveRoom = () => {
    sendMessage({ type: 'room:leave' });
    setRoomState(null);
  };

  const handleSendInput = useCallback(
    (input: InputPayload) => {
      sendMessage({ type: 'player:input', input });
    },
    [sendMessage]
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#0B1120] text-slate-100">
      {/* 3-Zone Top Bar Contract */}
      <header className="border-b border-white/10 bg-slate-950/80 backdrop-blur-sm sticky top-0 z-30">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Wordmark */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              setInfoTab('none');
            }}
            className="font-display text-xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            Arena Mabar
          </a>

          {/* Zone 2: Concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <button
              type="button"
              onClick={() => setInfoTab('none')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                infoTab === 'none' ? 'text-white underline underline-offset-8 decoration-emerald-400' : ''
              }`}
            >
              Lobi Room
            </button>
            <button
              type="button"
              onClick={() => setInfoTab(infoTab === 'howto' ? 'none' : 'howto')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                infoTab === 'howto' ? 'text-white underline underline-offset-8 decoration-emerald-400' : ''
              }`}
            >
              Cara Main
            </button>
            <button
              type="button"
              onClick={() => setInfoTab(infoTab === 'lan' ? 'none' : 'lan')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                infoTab === 'lan' ? 'text-white underline underline-offset-8 decoration-emerald-400' : ''
              }`}
            >
              Panduan LAN
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            {roomState ? (
              <button
                type="button"
                onClick={handleLeaveRoom}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
              >
                Keluar Room
              </button>
            ) : (
              <button
                type="button"
                disabled={!wsConnected}
                onClick={() => handleCreateRoom('star_dash', 'classic')}
                className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-xs font-bold text-slate-950 transition-colors whitespace-nowrap shrink-0"
              >
                Buat Room Cepat
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Optional Info Panels for Cara Main / Panduan LAN */}
      {infoTab !== 'none' && (
        <div className="border-b border-white/10 bg-slate-900/90">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-6 py-6 flex flex-col sm:flex-row sm:items-start justify-between gap-6">
            {infoTab === 'howto' ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm text-slate-300 flex-1">
                <div className="space-y-1.5">
                  <h3 className="font-display font-bold text-white">01. Kontrol Arena</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Gunakan tombol WASD atau Panah untuk bergerak. Tekan Spasi atau Shift (tombol DASH di HP) untuk meluncur cepat dan menabrak lawan.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-display font-bold text-white">02. Mode Rebut Bintang</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Kumpulkan bintang kuning (+1) dan bintang emas besar (+3) dalam 90 detik. Tabrak lawan saat Dash agar bintangnya jatuh ke lantai!
                  </p>
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-display font-bold text-white">03. Mode Bom Waktu</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Pembawa bom bergerak lebih cepat. Sentuh pemain lain untuk mengoper bom sebelum sumbu habis dan meledak. Yang terakhir bertahan menang!
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm text-slate-300 flex-1">
                <div className="space-y-1.5">
                  <h3 className="font-display font-bold text-white">Mabar di Komputer Sama (Localhost)</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Buka alamat yang sama di dua tab atau dua jendela browser berbeda. Room yang dibuat otomatis tampil di daftar Room Aktif untuk langsung digabung.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-display font-bold text-white">Mabar Beda Perangkat (Wi-Fi / LAN)</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Pastikan semua laptop atau HP terhubung ke jaringan Wi-Fi yang sama, lalu buka alamat IP lokal{' '}
                    <span className="font-mono text-amber-300">
                      {networkInfo?.lanAddresses?.[0]
                        ? `http://${networkInfo.lanAddresses[0]}:${networkInfo.port}`
                        : 'http://<IP-Lokal-PC>:3000'}
                    </span>{' '}
                    di browser masing-masing.
                  </p>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => setInfoTab('none')}
              className="self-start px-3 py-1.5 rounded-lg border border-white/15 bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 whitespace-nowrap"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        {roomState ? (
          <RoomStaging
            roomState={roomState}
            myPlayerId={myPlayerId}
            networkInfo={networkInfo}
            onUpdateSettings={(mode, mapId) =>
              sendMessage({ type: 'room:update_settings', mode, mapId })
            }
            onAddBot={() => sendMessage({ type: 'room:add_bot' })}
            onRemoveBot={(botId) => sendMessage({ type: 'room:remove_bot', botId })}
            onStartGame={() => sendMessage({ type: 'room:start' })}
            onRematch={() => sendMessage({ type: 'room:rematch' })}
            onBackToRoomLobby={() => sendMessage({ type: 'room:to_lobby' })}
            onLeaveRoom={handleLeaveRoom}
            onSendInput={handleSendInput}
            onSendChat={(text) => sendMessage({ type: 'room:chat', text })}
          />
        ) : (
          <LobbyHome
            playerName={playerName}
            onChangeName={handleChangeName}
            playerColor={playerColor}
            onChangeColor={handleChangeColor}
            rooms={rooms}
            networkInfo={networkInfo}
            wsConnected={wsConnected}
            initialRoomCode={initialRoomCode.current}
            errorMessage={errorMessage}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
          />
        )}
      </main>
    </div>
  );
}
