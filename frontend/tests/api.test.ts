import { describe, it, expect, vi, beforeEach } from 'vitest';
import { api } from '../src/services/api';

describe('API Client', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('signs in successfully and formats user session', async () => {
    const mockResponse = {
      player_id: 'p_123456',
      name: 'ShadowFox',
      token: 'p_123456.12345.abcdef',
      created_at: 12345,
      expires_in_seconds: 86400
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockResponse
    });

    const session = await api.signIn('ShadowFox');
    expect(session.playerId).toBe('p_123456');
    expect(session.name).toBe('ShadowFox');
    expect(session.token).toBe('p_123456.12345.abcdef');
  });

  it('throws descriptive error on failed request', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({ detail: 'Room not found' })
    });

    await expect(api.getRoom('TAG-9999')).rejects.toThrow('Room not found');
  });
});
