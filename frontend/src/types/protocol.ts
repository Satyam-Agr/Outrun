export const WS_CLIENT_EVENTS = {
  JOIN_ROOM: 'JOIN_ROOM',
  LEAVE_ROOM: 'LEAVE_ROOM',
  SET_ROLE: 'SET_ROLE',
  START_MATCH: 'START_MATCH',
  BURST_PING: 'BURST_PING',
  TAG_ATTEMPT: 'TAG_ATTEMPT',
  TAG_CHALLENGE_RESPONSE: 'TAG_CHALLENGE_RESPONSE',
  PONG: 'PONG'
} as const;

export type WSClientEvent = typeof WS_CLIENT_EVENTS[keyof typeof WS_CLIENT_EVENTS];

export const WS_SERVER_EVENTS = {
  JOINED_SUCCESS: 'JOINED_SUCCESS',
  ROSTER_UPDATE: 'ROSTER_UPDATE',
  MATCH_STARTED: 'MATCH_STARTED',
  RADAR_PULSE: 'RADAR_PULSE',
  TAG_CHALLENGE: 'TAG_CHALLENGE',
  PLAYER_TAGGED: 'PLAYER_TAGGED',
  ZONE_UPDATE: 'ZONE_UPDATE',
  OUT_OF_BOUNDS_WARNING: 'OUT_OF_BOUNDS_WARNING',
  ERROR: 'ERROR',
  PING: 'PING'
} as const;

export type WSServerEvent = typeof WS_SERVER_EVENTS[keyof typeof WS_SERVER_EVENTS];

export interface ClientMessage<T = unknown> {
  type: WSClientEvent;
  payload: T;
}

export interface ServerMessage<T = unknown> {
  type: WSServerEvent;
  payload: T;
  timestamp: number;
}
