import { SignInResponse, UserSession } from '../types/auth';
import { RoomDetail, RoomSummary } from '../types/game';

// Defaults to Vite proxy '/api/v1' in development, or customizable via environment
const API_URL = import.meta.env.VITE_API_URL || (
  typeof window !== 'undefined' && window.location.port === '3000'
    ? 'http://localhost:8000/api/v1'
    : '/api/v1'
);

class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };

    const res = await fetch(url, { ...options, headers });
    if (!res.ok) {
      let errorMsg = `HTTP Error ${res.status}`;
      try {
        const errorJson = await res.json();
        errorMsg = errorJson.detail || errorJson.error || errorMsg;
      } catch {
        // use default
      }
      throw new Error(errorMsg);
    }
    return res.json();
  }

  // ==========================
  // Instant Authentication API
  // ==========================

  async signIn(name: string): Promise<UserSession> {
    const data = await this.request<SignInResponse>('/auth/signin', {
      method: 'POST',
      body: JSON.stringify({ name })
    });
    return {
      playerId: data.player_id,
      name: data.name,
      token: data.token,
      createdAt: data.created_at
    };
  }

  async verifySession(token: string): Promise<{ valid: boolean; playerId?: string; name?: string }> {
    return this.request('/auth/verify', {
      headers: { Authorization: `Bearer ${token}` }
    });
  }

  async signOut(token: string): Promise<void> {
    try {
      await this.request('/auth/signout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
    } catch {
      // ignore logout failure
    }
  }

  // ==========================
  // Match Rooms API
  // ==========================

  async createRoom(payload: {
    host_name: string;
    host_role?: 'runner' | 'hunter';
    initial_radius_meters?: number;
    match_duration_seconds?: number;
  }): Promise<RoomDetail> {
    return this.request<RoomDetail>('/rooms', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  async listRooms(): Promise<RoomSummary[]> {
    return this.request<RoomSummary[]>('/rooms');
  }

  async getRoom(roomCode: string): Promise<RoomDetail> {
    return this.request<RoomDetail>(`/rooms/${roomCode.toUpperCase()}`);
  }

  async startMatch(roomCode: string): Promise<{ status: string; phase: string }> {
    return this.request(`/rooms/${roomCode.toUpperCase()}/start`, {
      method: 'POST'
    });
  }

  async getHealth(): Promise<{ status: string; memory: Record<string, unknown> }> {
    return this.request('/health');
  }
}

export const api = new ApiClient(API_URL);
