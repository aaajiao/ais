import { useState, useEffect, useCallback } from 'react';
import { isAuthRetryableFetchError, type User, type Session } from '@supabase/supabase-js';
import { supabase, readStoredSession } from '@/lib/supabase';
import { queryClient } from '@/lib/queryClient';
import i18n from '@/locales';

// 认证错误文案走 i18n（在 login 命名空间）。这里用 i18n.t 而非 useTranslation —
// 错误在异步回调 / onAuthStateChange 监听器里生成，i18n.t 总取当前语言。
const authError = (key: string): string => i18n.t(`login:errors.${key}`);

interface AuthState {
  user: User | null;
  session: Session | null;
  loading: boolean;
  error: string | null;
}

// 从环境变量获取白名单邮箱
const getAllowedEmails = (): string[] => {
  const emails = import.meta.env.VITE_ALLOWED_EMAILS || '';
  return emails.split(',').map((e: string) => e.trim().toLowerCase()).filter(Boolean);
};

/**
 * 有网但请求迟迟不回时，等多久就先用本机存着的身份打开缓存。
 * supabase-js 自己要重试约 25 秒才报错，这段时间用户只能看着"正在验证身份"。
 */
const SLOW_NETWORK_MS = 3000;

export function useAuth() {
  const [state, setState] = useState<AuthState>({
    user: null,
    session: null,
    loading: true,
    error: null,
  });

  // 检查邮箱是否在白名单中
  const isEmailAllowed = useCallback((email: string): boolean => {
    const allowedEmails = getAllowedEmails();
    // 如果没有配置白名单，则允许所有邮箱（开发模式）
    if (allowedEmails.length === 0) {
      console.warn('警告: 未配置 VITE_ALLOWED_EMAILS，所有邮箱均可登录');
      return true;
    }
    return allowedEmails.includes(email.toLowerCase());
  }, []);

  // 初始化：获取当前会话
  useEffect(() => {
    // 断网 / 弱网兜底：token 过期后刷新不了，不等于登出。沿用本机存着的身份，让已缓存
    // 的数据能打开；写操作和新请求照样会失败。真正的登出（SIGNED_OUT）和 refresh token
    // 失效会删掉存储的会话，不会走到这里。网络恢复后 SDK 自动刷新并触发
    // TOKEN_REFRESHED，状态随之更新成新 session。
    let adopted = false;
    const adoptStoredIdentity = (): boolean => {
      const stored = readStoredSession();
      if (!stored?.user || !isEmailAllowed(stored.user.email || '')) return false;
      adopted = true;
      setState((prev) =>
        prev.user
          ? prev
          : { user: stored.user, session: stored, loading: false, error: null }
      );
      return true;
    };

    // 缓存的查询 key 不带用户 id，换人或登出时必须整个清掉，否则下一个人会看到上一个人的数据
    let cacheOwner = readStoredSession()?.user.id ?? null;

    // 先设置监听器，再获取会话
    // 这样可以确保不会错过任何状态变化
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        // 首次事件不带会话有两种可能：确实没登录，或者刷新 token 时断网。
        // 分不清就交给下面的 getSession 判断，不在这里把用户清掉。
        if (event === 'INITIAL_SESSION' && !session) return;

        // 白名单不只在登录时查：断网打开、之后刷新 token 进来的也要查
        if (session?.user && !isEmailAllowed(session.user.email || '')) {
          await supabase.auth.signOut();
          setState({
            user: null,
            session: null,
            loading: false,
            error: authError('unauthorized'),
          });
          return;
        }

        // 清除 URL 中的 hash（如果有的话）
        if (window.location.hash && window.location.hash.includes('access_token')) {
          window.history.replaceState(null, '', window.location.pathname);
        }

        setState(prev => ({
          ...prev,
          user: session?.user || null,
          session: session || null,
          loading: false,
          error: event === 'SIGNED_OUT' ? null : prev.error,
        }));

        if (event === 'SIGNED_OUT' || (session && cacheOwner && cacheOwner !== session.user.id)) {
          queryClient.clear();
        }
        cacheOwner = session?.user.id ?? null;
        // 刚恢复网络时 SDK 有 60 秒不再尝试刷新 token，这期间的请求没有身份、会被拒绝。
        // 真正的会话到手后全部重取一次，免得页面停在"没有权限"
        if (session && adopted) {
          adopted = false;
          void queryClient.invalidateQueries();
        }
      }
    );

    // 获取初始会话
    let slowTimer: ReturnType<typeof setTimeout> | undefined;
    const initializeAuth = async () => {
      if (!navigator.onLine) {
        adoptStoredIdentity();
      } else {
        slowTimer = setTimeout(adoptStoredIdentity, SLOW_NETWORK_MS);
      }
      try {
        const { data: { session }, error } = await supabase.auth.getSession();

        if (error) {
          throw error;
        }

        if (session?.user) {
          // 验证邮箱白名单
          if (!isEmailAllowed(session.user.email || '')) {
            await supabase.auth.signOut();
            setState({
              user: null,
              session: null,
              loading: false,
              error: authError('unauthorized'),
            });
            return;
          }
        }

        setState({
          user: session?.user || null,
          session: session || null,
          loading: false,
          error: null,
        });
      } catch (err) {
        if (isAuthRetryableFetchError(err) && adoptStoredIdentity()) return;
        console.error('认证初始化错误:', err);
        setState({
          user: null,
          session: null,
          loading: false,
          error: err instanceof Error ? err.message : authError('initFailed'),
        });
      } finally {
        clearTimeout(slowTimer);
      }
    };

    initializeAuth();

    return () => {
      clearTimeout(slowTimer);
      subscription.unsubscribe();
    };
  }, [isEmailAllowed]);

  // Token 自动刷新：在过期前 5 分钟刷新
  const session = state.session;
  useEffect(() => {
    if (!session?.expires_at) return;

    const checkAndRefresh = async () => {
      const expirationTime = session.expires_at! * 1000; // 转换为毫秒
      const now = Date.now();
      const timeUntilExpiry = expirationTime - now;

      // 剩余 5 分钟时刷新
      if (timeUntilExpiry < 5 * 60 * 1000 && timeUntilExpiry > 0) {
        console.log('[auth] Token 即将过期，正在刷新...');
        try {
          const { data, error } = await supabase.auth.refreshSession();
          if (error) {
            console.error('[auth] 刷新会话失败:', error);
            setState((prev) => ({
              ...prev,
              error: authError('sessionExpired'),
            }));
          } else if (data.session) {
            setState((prev) => ({
              ...prev,
              session: data.session,
              user: data.user || prev.user,
              error: null,
            }));
            console.log('[auth] Token 刷新成功');
          }
        } catch (err) {
          console.error('[auth] 刷新错误:', err);
        }
      }
    };

    // 立即检查一次
    checkAndRefresh();

    // 每分钟检查一次
    const interval = setInterval(checkAndRefresh, 60 * 1000);

    return () => clearInterval(interval);
  }, [session]);

  // Google 登录
  const signInWithGoogle = async () => {
    setState(prev => ({ ...prev, loading: true, error: null }));

    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/`,
        },
      });

      if (error) {
        throw error;
      }
    } catch (err) {
      setState(prev => ({
        ...prev,
        loading: false,
        error: err instanceof Error ? err.message : authError('signInFailed'),
      }));
    }
  };

  // 登出
  const signOut = async () => {
    setState(prev => ({ ...prev, loading: true }));

    try {
      const { error } = await supabase.auth.signOut();

      // 断网时服务器收不到登出请求，SDK 会把会话留在本机。至少要让这台设备登出，
      // 否则点了没反应，下次断网打开又直接进来
      if (error) {
        await supabase.auth.signOut({ scope: 'local' });
        if (readStoredSession()) throw error;
      }

      setState({
        user: null,
        session: null,
        loading: false,
        error: null,
      });
    } catch (err) {
      setState(prev => ({
        ...prev,
        loading: false,
        error: err instanceof Error ? err.message : authError('signOutFailed'),
      }));
    }
  };

  // 清除错误
  const clearError = () => {
    setState(prev => ({ ...prev, error: null }));
  };

  return {
    user: state.user,
    session: state.session,
    loading: state.loading,
    error: state.error,
    isAuthenticated: !!state.user,
    signInWithGoogle,
    signOut,
    clearError,
  };
}
