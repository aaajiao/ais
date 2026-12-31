import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { AuthError, AuthRetryableFetchError, type Session } from '@supabase/supabase-js';

type AuthListener = (event: string, session: Session | null) => void;
const auth = vi.hoisted(() => ({
  listener: null as unknown,
  getSession: vi.fn(),
  signOut: vi.fn(async () => ({ error: null })),
  refreshSession: vi.fn(async () => ({ data: {}, error: null })),
  stored: null as unknown,
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      onAuthStateChange: (cb: unknown) => {
        auth.listener = cb;
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
      getSession: auth.getSession,
      signOut: auth.signOut,
      refreshSession: auth.refreshSession,
    },
  },
  readStoredSession: () => auth.stored,
}));

import { useAuth } from './useAuth';

const makeSession = (id: string) =>
  ({
    user: { id, email: 'artist@example.com' },
    access_token: 'a',
    refresh_token: 'r',
    expires_at: 1, // 早就过期
  }) as unknown as Session;
const emit = (event: string, session: Session | null) =>
  act(async () => (auth.listener as AuthListener)(event, session));
const setOnline = (online: boolean) =>
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
const offlineError = () => new AuthRetryableFetchError('Failed to fetch', 0);

describe('useAuth：断网时的登录状态', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_ALLOWED_EMAILS', 'artist@example.com');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    auth.stored = makeSession('u1');
    auth.getSession.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('离线打开、token 已过期：马上用本机存着的身份，不等 SDK 重试完', () => {
    setOnline(false);
    auth.getSession.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useAuth());
    expect(result.current).toMatchObject({ loading: false, isAuthenticated: true });
    expect(result.current.user?.id).toBe('u1');
  });

  it('SDK 报"没有会话"的首个事件、又报网络错误：仍然保持登录', async () => {
    setOnline(false);
    auth.getSession.mockResolvedValue({ data: { session: null }, error: offlineError() });
    const { result } = renderHook(() => useAuth());
    await emit('INITIAL_SESSION', null);
    expect(result.current).toMatchObject({ isAuthenticated: true, error: null });
  });

  it('有网但请求迟迟不回：3 秒后先打开缓存', async () => {
    vi.useFakeTimers();
    setOnline(true);
    auth.getSession.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useAuth());
    expect(result.current.loading).toBe(true);
    await act(async () => vi.advanceTimersByTime(3000));
    expect(result.current).toMatchObject({ loading: false, isAuthenticated: true });
  });

  it('网络恢复：换成刷新后的会话', async () => {
    setOnline(false);
    auth.getSession.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useAuth());
    const fresh = { ...makeSession('u1'), access_token: 'new' };
    await emit('TOKEN_REFRESHED', fresh);
    expect(result.current.session?.access_token).toBe('new');
  });

  it('真的没登录 / refresh token 失效 / 主动登出：照样回到登录页', async () => {
    setOnline(true);
    auth.stored = null;
    auth.getSession.mockResolvedValueOnce({ data: { session: null }, error: null });
    const none = renderHook(() => useAuth());
    await waitFor(() => expect(none.result.current.loading).toBe(false));
    expect(none.result.current.isAuthenticated).toBe(false);
    none.unmount();

    auth.stored = makeSession('u1');
    auth.getSession.mockResolvedValueOnce({
      data: { session: null },
      error: new AuthError('Invalid Refresh Token', 400),
    });
    const revoked = renderHook(() => useAuth());
    await waitFor(() => expect(revoked.result.current.loading).toBe(false));
    expect(revoked.result.current.isAuthenticated).toBe(false);
    revoked.unmount();

    setOnline(false);
    auth.getSession.mockReturnValue(new Promise(() => {}));
    const out = renderHook(() => useAuth());
    expect(out.result.current.isAuthenticated).toBe(true);
    await emit('SIGNED_OUT', null);
    expect(out.result.current.isAuthenticated).toBe(false);
  });

  it('本机存着的邮箱不在白名单里：离线也不放行', () => {
    vi.stubEnv('VITE_ALLOWED_EMAILS', 'someone-else@example.com');
    setOnline(false);
    auth.getSession.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useAuth());
    expect(result.current.isAuthenticated).toBe(false);
  });
});
