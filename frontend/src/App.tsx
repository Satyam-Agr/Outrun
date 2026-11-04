import React, { useState, useEffect } from 'react';
import { useAuth } from './hooks/useAuth';
import { useGameRoom } from './hooks/useGameRoom';
import { useGpsBurst } from './hooks/useGpsBurst';
import { Header } from './components/common/Header';
import { InstantSignIn } from './components/auth/InstantSignIn';
import { RoomLobby } from './components/lobby/RoomLobby';
import { TacticalRadar } from './components/game/TacticalRadar';
import { BurstHUD } from './components/game/BurstHUD';
import { ProximityHUD } from './components/game/ProximityHUD';
import { TagChallengeModal } from './components/game/TagChallengeModal';
import { GameOverModal } from './components/game/GameOverModal';
import { MemoryModal } from './components/common/MemoryModal';
import { wakeLock } from './services/wakeLock';

export const App: React.FC = () => {
  const { session, isAuthenticated, isLoading: authLoading, signIn, signOut } = useAuth();
  const [isMemoryModalOpen, setIsMemoryModalOpen] = useState(false);

  // Match room state & WebSocket gateway hook
  const {
    currentRoom,
    phase,
    roster,
    myPlayer,
    myRole,
    isHost,
    activeChallenge,
    outOfBoundsAlert,
    gameResult,
    error,
    createRoom,
    joinRoom,
    setRole,
    startMatch,
    sendBurstPing,
    attemptTag,
    respondToChallenge,
    leaveRoom
  } = useGameRoom(session?.playerId, session?.name);

  // Burst-and-Silent GPS Architecture: active only during live hunt
  const isMatchActive = phase === 'ACTIVE_HUNT';
  const {
    phase: burstPhase,
    secondsRemaining: burstSecondsRemaining,
    currentAccuracy,
    isSimulated
  } = useGpsBurst({
    enabled: isMatchActive,
    silentSeconds: 25,
    burstSeconds: 4,
    onBurstComplete: (centroid) => {
      sendBurstPing(centroid);
    }
  });

  // Keep phone screen awake during running manhunts
  useEffect(() => {
    if (isMatchActive) {
      wakeLock.requestWakeLock();
    } else {
      wakeLock.releaseWakeLock();
    }
    return () => {
      wakeLock.releaseWakeLock();
    };
  }, [isMatchActive]);

  // If not authenticated, display Instant Sign-in (name only, no db)
  if (!isAuthenticated && !authLoading) {
    return (
      <div className="min-h-screen bg-slate-950 tactical-grid-bg text-slate-100 flex flex-col justify-center">
        <InstantSignIn
          onSignIn={async (name: string) => {
            await signIn(name);
          }}
          isLoading={authLoading}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 tactical-grid-bg text-slate-100 flex flex-col justify-between selection:bg-cyan-500 selection:text-slate-950">
      {/* Top Header */}
      <Header
        session={session}
        onOpenMemoryModal={() => setIsMemoryModalOpen(true)}
        onSignOut={signOut}
        roomCode={currentRoom?.room_code}
        myRole={myRole}
      />

      {/* Main Gameplay / Lobby Container */}
      <main className="flex-1 w-full max-w-lg mx-auto p-4 flex flex-col justify-center items-center gap-4">
        {/* Error notification banner */}
        {error && (
          <div className="w-full p-3 rounded-xl bg-rose-950/80 border border-rose-500/80 text-rose-300 text-xs font-mono flex items-center justify-between">
            <span>⚠️ {error}</span>
          </div>
        )}

        {/* Phase: LOBBY */}
        {phase === 'LOBBY' && (
          <RoomLobby
            currentRoom={currentRoom}
            roster={roster}
            myPlayer={myPlayer}
            isHost={isHost}
            onCreateRoom={createRoom}
            onJoinRoom={joinRoom}
            onSetRole={setRole}
            onStartMatch={startMatch}
          />
        )}

        {/* Phase: ACTIVE_HUNT */}
        {phase === 'ACTIVE_HUNT' && (
          <div className="w-full flex flex-col items-center gap-4 animate-fadeIn">
            {/* Battery-Saving GPS Burst HUD */}
            <BurstHUD
              phase={burstPhase}
              secondsRemaining={burstSecondsRemaining}
              accuracy={currentAccuracy}
              isSimulated={isSimulated}
            />

            {/* Tactical Radar Display */}
            <TacticalRadar
              myPlayer={myPlayer}
              roster={roster}
              zone={currentRoom?.zone}
              outOfBoundsAlert={outOfBoundsAlert}
            />

            {/* Proximity Warning & Catch Trigger Button */}
            <ProximityHUD
              myPlayer={myPlayer}
              roster={roster}
              onAttemptTag={attemptTag}
            />
          </div>
        )}
      </main>

      {/* Tag Challenge Countdown Modal */}
      {activeChallenge && (
        <TagChallengeModal
          challenge={activeChallenge}
          onRespond={respondToChallenge}
        />
      )}

      {/* Game Over Victory / Defeat Modal */}
      {gameResult && (
        <GameOverModal
          winner={gameResult.winner}
          reason={gameResult.reason}
          myRole={myRole}
          onReturnToLobby={leaveRoom}
        />
      )}

      {/* Backend Memory Telemetry Modal */}
      <MemoryModal
        isOpen={isMemoryModalOpen}
        onClose={() => setIsMemoryModalOpen(false)}
      />
    </div>
  );
};

export default App;
