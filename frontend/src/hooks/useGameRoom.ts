import { useState, useEffect, useCallback } from 'react';
import { Player, RoomDetail, RoomPhase, PlayerRole, TagChallengeAlert } from '../types/game';
import { WS_CLIENT_EVENTS, WS_SERVER_EVENTS } from '../types/protocol';
import { wsClient } from '../services/ws';
import { api } from '../services/api';
import { audio } from '../services/audio';
import { haptics } from '../services/haptics';

export function useGameRoom(playerId?: string, callsign?: string) {
  const [currentRoom, setCurrentRoom] = useState<RoomDetail | null>(null);
  const [phase, setPhase] = useState<RoomPhase>('LOBBY');
  const [roster, setRoster] = useState<Player[]>([]);
  const [activeChallenge, setActiveChallenge] = useState<TagChallengeAlert | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outOfBoundsAlert, setOutOfBoundsAlert] = useState<boolean>(false);
  const [gameResult, setGameResult] = useState<{ winner: string; reason: string } | null>(null);

  const myPlayer = roster.find((p) => p.playerId === playerId);
  const myRole: PlayerRole = myPlayer?.role || 'runner';
  const isHost = currentRoom?.host_id === playerId;

  // Subscribe to WebSocket events
  useEffect(() => {
    wsClient.connect();

    const unsubJoined = wsClient.on(WS_SERVER_EVENTS.JOINED_SUCCESS, (payload: any) => {
      setPhase(payload.phase);
    });

    const unsubRoster = wsClient.on(WS_SERVER_EVENTS.ROSTER_UPDATE, (payload: any) => {
      if (Array.isArray(payload.players)) {
        setRoster(payload.players);
      }
    });

    const unsubMatchStarted = wsClient.on(WS_SERVER_EVENTS.MATCH_STARTED, (payload: any) => {
      setPhase(payload.phase);
      audio.playRadarPulse();
      haptics.radarPulse();
    });

    const unsubPulse = wsClient.on(WS_SERVER_EVENTS.RADAR_PULSE, (payload: any) => {
      // Update coordinates in roster
      setRoster((prev) =>
        prev.map((p) => {
          if (p.playerId === payload.playerId) {
            return {
              ...p,
              lastPos: payload.coords,
              isExposed: payload.isExposed ?? p.isExposed
            };
          }
          return p;
        })
      );
      audio.playRadarPulse();
      haptics.radarPulse();
    });

    const unsubChallenge = wsClient.on(WS_SERVER_EVENTS.TAG_CHALLENGE, (payload: any) => {
      setActiveChallenge({
        challengeId: payload.challengeId,
        hunterId: payload.hunterId,
        countdownSeconds: payload.countdownSeconds || 10
      });
      audio.playProximityAlert();
      haptics.dangerWarning();
    });

    const unsubTagged = wsClient.on(WS_SERVER_EVENTS.PLAYER_TAGGED, (payload: any) => {
      audio.playTagSound();
      haptics.tagSuccess();
      setActiveChallenge(null);
      setRoster((prev) =>
        prev.map((p) => (p.playerId === payload.runnerId ? { ...p, role: 'hunter' } : p))
      );
    });

    const unsubZone = wsClient.on(WS_SERVER_EVENTS.ZONE_UPDATE, (payload: any) => {
      if (payload.phase) setPhase(payload.phase);
      if (payload.winner) {
        setGameResult({ winner: payload.winner, reason: payload.reason });
      }
    });

    const unsubOOB = wsClient.on(WS_SERVER_EVENTS.OUT_OF_BOUNDS_WARNING, (payload: any) => {
      if (payload.playerId === playerId) {
        setOutOfBoundsAlert(true);
        audio.playProximityAlert();
        haptics.dangerWarning();
      }
    });

    const unsubError = wsClient.on(WS_SERVER_EVENTS.ERROR, (payload: any) => {
      setError(payload.message || payload.detail || payload.code || 'Room error');
    });

    return () => {
      unsubJoined();
      unsubRoster();
      unsubMatchStarted();
      unsubPulse();
      unsubChallenge();
      unsubTagged();
      unsubZone();
      unsubOOB();
      unsubError();
    };
  }, [playerId]);

  // Join Room
  const joinRoom = useCallback(
    async (code: string, role: PlayerRole = 'runner') => {
      setError(null);
      try {
        const roomData = await api.getRoom(code);
        setCurrentRoom(roomData);
        setPhase(roomData.phase);
        setRoster(roomData.players);

        // Join via WebSocket
        wsClient.send({
          type: WS_CLIENT_EVENTS.JOIN_ROOM,
          payload: {
            roomCode: roomData.room_code,
            callsign: callsign || 'Player',
            role,
            playerId
          }
        });
      } catch (err: any) {
        setError(err.message || 'Failed to join room');
        throw err;
      }
    },
    [callsign, playerId]
  );

  // Create Room
  const createRoom = useCallback(
    async (initialRadius = 500, matchDuration = 900) => {
      setError(null);
      try {
        const roomData = await api.createRoom({
          host_name: callsign || 'Host_Player',
          host_role: 'runner',
          initial_radius_meters: initialRadius,
          match_duration_seconds: matchDuration
        });
        setCurrentRoom(roomData);
        setPhase(roomData.phase);
        setRoster(roomData.players);

        // Join via WebSocket
        wsClient.send({
          type: WS_CLIENT_EVENTS.JOIN_ROOM,
          payload: {
            roomCode: roomData.room_code,
            callsign: callsign || 'Host_Player',
            role: 'runner',
            playerId
          }
        });

        return roomData;
      } catch (err: any) {
        setError(err.message || 'Failed to create room');
        throw err;
      }
    },
    [callsign, playerId]
  );

  // Role selector
  const setRole = useCallback((newRole: PlayerRole) => {
    wsClient.send({
      type: WS_CLIENT_EVENTS.SET_ROLE,
      payload: { role: newRole }
    });
  }, []);

  // Start match
  const startMatch = useCallback(() => {
    wsClient.send({
      type: WS_CLIENT_EVENTS.START_MATCH,
      payload: {}
    });
  }, []);

  // Burst ping send
  const sendBurstPing = useCallback((coords: any) => {
    wsClient.send({
      type: WS_CLIENT_EVENTS.BURST_PING,
      payload: { coords }
    });
  }, []);

  // Tag attempt
  const attemptTag = useCallback((targetRunnerId: string) => {
    wsClient.send({
      type: WS_CLIENT_EVENTS.TAG_ATTEMPT,
      payload: { targetRunnerId }
    });
  }, []);

  // Respond to challenge
  const respondToChallenge = useCallback((challengeId: string, accepted: boolean) => {
    wsClient.send({
      type: WS_CLIENT_EVENTS.TAG_CHALLENGE_RESPONSE,
      payload: { challengeId, accepted }
    });
    setActiveChallenge(null);
  }, []);

  // Leave room
  const leaveRoom = useCallback(() => {
    wsClient.send({
      type: WS_CLIENT_EVENTS.LEAVE_ROOM,
      payload: {}
    });
    setCurrentRoom(null);
    setPhase('LOBBY');
    setRoster([]);
    setGameResult(null);
  }, []);

  return {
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
  };
}
