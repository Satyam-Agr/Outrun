export type RoomPhase = 'LOBBY' | 'HEAD_START' | 'ACTIVE_HUNT' | 'GAME_OVER';

export type PlayerRole = 'runner' | 'hunter';

export type BurstPhase = 'SILENT' | 'BURSTING';

export interface GeoPoint {
  lat: number;
  lng: number;
  accuracy: number;
  heading?: number;
  speed?: number;
  timestamp: number;
}

export interface Player {
  playerId: string;
  callsign: string;
  role: PlayerRole;
  isExposed: boolean;
  isConnected: boolean;
  outOfBoundsGraceRemaining: number;
  joinedAt: number;
  lastPos: GeoPoint | null;
}

export interface RoomZone {
  center: { lat: number; lng: number };
  radiusMeters: number;
  shrinkSecondsLeft: number;
}

export interface RoomDetail {
  room_code: string;
  phase: RoomPhase;
  host_id: string;
  players_count: number;
  players: Player[];
  zone: RoomZone;
  created_at: number;
  last_activity_at: number;
}

export interface RoomSummary {
  room_code: string;
  phase: RoomPhase;
  players_count: number;
  runners_count: number;
  hunters_count: number;
  created_at: number;
}

export interface TagChallengeAlert {
  challengeId: string;
  hunterId: string;
  countdownSeconds: number;
}
