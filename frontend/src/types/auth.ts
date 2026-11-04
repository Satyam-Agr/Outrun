export interface UserSession {
  playerId: string;
  name: string;
  token: string;
  createdAt: number;
}

export interface SignInResponse {
  player_id: string;
  name: string;
  token: string;
  created_at: number;
  expires_in_seconds: number;
}
