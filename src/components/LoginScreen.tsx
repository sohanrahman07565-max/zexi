import React, { useState, useEffect, useRef } from 'react';
import { api, AdminUser } from '../lib/api';
import { toast } from '../lib/toast';

interface LoginScreenProps {
  onSuccess: (admin: AdminUser) => void;
  design?: any;
  isActive?: boolean;
}

const LOGIN_PATH_D =
  'M74 -688H295V-176H648V0H74Z M1495 -344Q1495 -170 1398.0 -79.0Q1301 12 1123 12Q945 12 848.5 -78.5Q752 -169 752 -344Q752 -519 848.5 -609.5Q945 -700 1123 -700Q1301 -700 1398.0 -609.0Q1495 -518 1495 -344ZM978 -376V-312Q978 -239 1015.0 -196.0Q1052 -153 1123 -153Q1194 -153 1231.5 -196.0Q1269 -239 1269 -312V-376Q1269 -449 1231.5 -492.0Q1194 -535 1123 -535Q1052 -535 1015.0 -492.0Q978 -449 978 -376Z M2350 -439H2139Q2139 -482 2101.0 -508.5Q2063 -535 2009 -535Q1931 -535 1891.0 -493.5Q1851 -452 1851 -376V-312Q1851 -236 1891.0 -194.5Q1931 -153 2009 -153Q2063 -153 2101.0 -178.5Q2139 -204 2139 -244H1983V-384H2350V0H2236L2214 -68Q2120 12 1968 12Q1797 12 1711.0 -77.5Q1625 -167 1625 -344Q1625 -519 1722.5 -609.5Q1820 -700 2000 -700Q2099 -700 2178.0 -670.0Q2257 -640 2303.5 -581.5Q2350 -523 2350 -439Z M2537 0V-688H2758V0Z M3448 0 3159 -334V0H2956V-688H3149L3438 -349V-688H3641V0Z';

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onSuccess,
  isActive = true,
}) => {
  const [adminId, setAdminId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [shaking, setShaking] = useState(false);
  const [targetBotId, setTargetBotId] = useState<string | null>(null);
  const [tmaAvailable, setTmaAvailable] = useState(false);
  const [tmaLaunching, setTmaLaunching] = useState(false);

  const userInputRef = useRef<HTMLInputElement | null>(null);
  const passInputRef = useRef<HTMLInputElement | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    try {
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const bid = (params.get('bot_id') || params.get('botId') || '').trim();
        if (bid) {
          setTargetBotId(bid);
          api.setActiveBotId(bid);
        } else {
          api.setActiveBotId('main');
        }
        const tgWebApp = (window as any).Telegram?.WebApp;
        const initData = typeof tgWebApp?.initData === 'string' ? tgWebApp.initData.trim() : '';
        if (initData) {
          api.checkTmaAdminEligible(initData)
            .then((eligible) => {
              if (!cancelled && isMountedRef.current) {
                setTmaAvailable(eligible);
              }
            })
            .catch(() => {
              if (!cancelled && isMountedRef.current) {
                setTmaAvailable(false);
              }
            });
        }
      }
    } catch {}
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isActive) return;
    const focusTimer = window.setTimeout(() => {
      userInputRef.current?.focus({ preventScroll: true });
    }, 900);
    return () => window.clearTimeout(focusTimer);
  }, [isActive]);

  const showErr = (msg: string, focusField?: 'id' | 'password') => {
    setErrorMsg(msg);
    setShaking(false);
    window.requestAnimationFrame(() => {
      setShaking(true);
    });
    if (focusField === 'password') {
      passInputRef.current?.focus();
    } else if (focusField === 'id') {
      userInputRef.current?.focus();
    }
  };

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (loading) return;

    const cleanId = adminId.trim();
    const cleanPw = password.trim();
    setErrorMsg('');

    if (!cleanId || !cleanPw) {
      showErr(
        !cleanId ? 'Enter Admin ID and Password' : 'Enter your Password',
        !cleanId ? 'id' : 'password'
      );
      return;
    }

    setLoading(true);
    const startedAt = Date.now();
    const minSpinnerMs = 450;
    try {
      window.sessionStorage?.removeItem('tg_just_logged_out');
    } catch {}

    try {
      const res = await api.login(cleanId, cleanPw, rememberMe);

      const elapsed = Date.now() - startedAt;
      if (elapsed < minSpinnerMs) {
        await new Promise((resolve) => window.setTimeout(resolve, minSpinnerMs - elapsed));
      }
      if (!isMountedRef.current) return;

      if (typeof window !== 'undefined' && res.botId && res.botId !== 'main') {
        try {
          const url = new URL(window.location.href);
          if (url.searchParams.get('bot_id') !== res.botId) {
            url.searchParams.set('bot_id', res.botId);
            window.history.replaceState({}, '', url.toString());
          }
        } catch {}
      }

      toast.success(`Welcome back, ${res.admin.name || 'Admin'}!`);
      onSuccess(res.admin);
    } catch (err: any) {
      const elapsed = Date.now() - startedAt;
      if (elapsed < 320) {
        await new Promise((resolve) => window.setTimeout(resolve, 320 - elapsed));
      }
      if (!isMountedRef.current) return;

      setLoading(false);
      const msg = String(err?.message || '');
      if (err?.field === 'password' || /password/i.test(msg)) {
        showErr('Incorrect password', 'password');
      } else if (/failed to fetch|network/i.test(msg)) {
        showErr('Connection error');
      } else {
        showErr('Invalid Admin ID or Password', 'id');
      }
    }
  };

  const handleTmaSignIn = async () => {
    if (loading || tmaLaunching) return;
    const tmaInitData =
      typeof window !== 'undefined'
        ? String((window as any).Telegram?.WebApp?.initData || '').trim()
        : '';
    if (!tmaInitData) {
      showErr('Telegram Mini App session unavailable');
      return;
    }

    setErrorMsg('');
    setLoading(true);
    setTmaLaunching(true);
    try {
      window.sessionStorage?.removeItem('tg_just_logged_out');
    } catch {}

    try {
      const [res] = await Promise.all([
        api.tmaLogin(tmaInitData),
        new Promise((resolve) => window.setTimeout(resolve, 520))
      ]);
      if (!isMountedRef.current) return;
      toast.success(`Welcome back, ${res.admin.name || 'Admin'}!`);
      onSuccess(res.admin);
    } catch (err: any) {
      if (!isMountedRef.current) return;
      showErr(err?.message || 'Access Denied');
      setTmaLaunching(false);
      setLoading(false);
    }
  };

  return (
    <section
      className={`admin-login-screen ${isActive ? 'in' : ''}`}
      id="login"
    >
      <style>{`
        #login {
          --accent: #ff3b2f;
          --accent2: #ff7a3d;
          --login-bg: #ffffff;
          --login-card: #ffffff;
          --login-card-border: rgba(20, 20, 40, 0.06);
          --login-line: rgba(20, 20, 40, 0.12);
          --login-input-bg: rgba(20, 20, 40, 0.035);
          --login-input-focus-bg: #ffffff;
          --login-text: #17171a;
          --login-muted: #5c5c68;
          --login-danger: #e5383b;
          --login-card-shadow:
            0 0 0 1px rgba(20, 20, 50, 0.04),
            0 0 36px 6px rgba(20, 20, 50, 0.10),
            0 0 90px 18px rgba(20, 20, 50, 0.07),
            0 14px 34px -8px rgba(20, 20, 50, 0.12);
          --login-logo-filter: none;

          position: fixed;
          inset: 0;
          z-index: 2;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: max(20px, env(safe-area-inset-top, 0px)) max(20px, env(safe-area-inset-right, 0px)) max(20px, env(safe-area-inset-bottom, 0px)) max(20px, env(safe-area-inset-left, 0px));
          background: var(--login-bg);
          color: var(--login-text);
          font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans Bengali", sans-serif;
          overflow-y: auto;
          overflow-x: hidden;
          opacity: 0;
          visibility: hidden;
          transition: opacity 0.8s ease;
          -webkit-tap-highlight-color: transparent;
        }

        :root[data-theme="dark"] #login {
          --login-bg: #090a0d;
          --login-card: #111318;
          --login-card-border: rgba(255, 255, 255, 0.10);
          --login-line: rgba(255, 255, 255, 0.14);
          --login-input-bg: rgba(255, 255, 255, 0.045);
          --login-input-focus-bg: #0c0e13;
          --login-text: #f1f5f9;
          --login-muted: #94a3b8;
          --login-danger: #ff6b6b;
          --login-card-shadow:
            0 0 0 1px rgba(255, 255, 255, 0.06),
            0 22px 55px rgba(0, 0, 0, 0.72),
            inset 0 1px 0 rgba(255, 255, 255, 0.10);
          --login-logo-filter: drop-shadow(0 2px 12px rgba(0, 0, 0, 0.55));
        }

        :root[data-theme="evening"] #login {
          --login-bg:
            radial-gradient(75% 42% at 88% -6%, rgba(251, 191, 36, 0.14), transparent 56%),
            radial-gradient(75% 48% at 10% 4%, rgba(167, 139, 250, 0.14), transparent 58%),
            linear-gradient(180deg, #161224 0%, #1d172e 55%, #23192b 100%);
          --login-card: rgba(26, 20, 42, 0.94);
          --login-card-border: rgba(253, 230, 138, 0.18);
          --login-line: rgba(253, 230, 138, 0.22);
          --login-input-bg: rgba(20, 15, 36, 0.85);
          --login-input-focus-bg: #140f24;
          --login-text: #faf5ee;
          --login-muted: #b8a8cf;
          --login-danger: #fb7185;
          --login-card-shadow:
            0 0 0 1px rgba(253, 230, 138, 0.10),
            0 22px 55px rgba(10, 5, 20, 0.68),
            inset 0 1px 0 rgba(254, 243, 199, 0.16);
          --login-logo-filter: drop-shadow(0 2px 12px rgba(10, 5, 20, 0.55));
        }

        #login::before {
          content: "";
          position: fixed;
          inset: 0;
          pointer-events: none;
          background:
            radial-gradient(55% 45% at 50% 38%, rgba(255, 59, 47, 0.08), transparent 70%),
            radial-gradient(40% 35% at 85% 95%, rgba(255, 122, 61, 0.05), transparent 70%);
        }

        #login.in {
          opacity: 1;
          visibility: visible;
        }

        #login .card {
          position: relative;
          width: 100%;
          max-width: 380px;
          padding: 34px 28px 28px;
          border-radius: 22px;
          background: var(--login-card);
          border: 1px solid var(--login-card-border);
          box-shadow: var(--login-card-shadow);
          backdrop-filter: blur(18px);
          -webkit-backdrop-filter: blur(18px);
          opacity: 0;
          transform: translateY(26px) scale(0.97);
          filter: blur(10px);
          transition: opacity 0.9s ease 0.2s, transform 1s cubic-bezier(0.2, 0.8, 0.2, 1) 0.2s, filter 0.9s ease 0.2s;
        }

        #login.in .card {
          opacity: 1;
          transform: none;
          filter: none;
        }

        #login .card-title {
          margin: 0 0 26px;
          text-align: center;
          line-height: 0;
        }

        #login .card-title img {
          display: block;
          width: 78%;
          max-width: 250px;
          height: auto;
          margin: 0 auto;
          user-select: none;
          -webkit-user-drag: none;
          filter: var(--login-logo-filter);
        }

        #login .cloned-badge {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          margin: -12px auto 18px;
          padding: 4px 12px;
          border-radius: 999px;
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 0.04em;
          color: var(--accent);
          background: rgba(255, 59, 47, 0.10);
          border: 1px solid rgba(255, 59, 47, 0.28);
        }

        #login .lbl {
          display: block;
          margin: 0 0 8px 4px;
          font-size: 13.5px;
          font-weight: 600;
          letter-spacing: 0.2px;
          color: var(--login-text);
        }

        #login .field {
          position: relative;
          margin-bottom: 14px;
        }

        #login .field input[type="text"],
        #login .field input[type="password"] {
          width: 100%;
          height: 52px;
          padding: 0 48px 0 16px;
          border-radius: 14px;
          background: var(--login-input-bg);
          border: 1px solid var(--login-line);
          color: var(--login-text);
          font-size: 16px;
          outline: none;
          transition: border-color 0.2s, box-shadow 0.2s, background 0.2s;
        }

        #login .field input::placeholder {
          color: var(--login-muted);
          opacity: 1;
        }

        #login .field input:focus {
          border-color: var(--accent);
          background: var(--login-input-focus-bg);
          box-shadow: 0 0 0 4px rgba(255, 59, 47, 0.18);
        }

        #login .toggle {
          position: absolute;
          right: 6px;
          top: 6px;
          width: 40px;
          height: 40px;
          border: 0;
          border-radius: 10px;
          background: transparent;
          color: var(--login-muted);
          cursor: pointer;
          display: grid;
          place-items: center;
          transition: color 0.15s;
        }

        #login .toggle:hover {
          color: var(--login-text);
        }

        #login .remember {
          display: flex;
          align-items: center;
          gap: 10px;
          margin: 6px 2px 20px;
          cursor: pointer;
          user-select: none;
          color: var(--login-text);
          font-size: 14px;
          font-weight: 700;
        }

        #login .remember input {
          position: absolute;
          opacity: 0;
          pointer-events: none;
        }

        #login .box {
          width: 20px;
          height: 20px;
          border-radius: 6px;
          border: 1.5px solid var(--login-line);
          background: var(--login-input-bg);
          display: grid;
          place-items: center;
          transition: background 0.2s, border-color 0.2s;
          flex-shrink: 0;
        }

        #login .box svg {
          width: 12px;
          height: 12px;
          stroke: #fff;
          stroke-width: 3;
          fill: none;
          stroke-linecap: round;
          stroke-linejoin: round;
          stroke-dasharray: 20;
          stroke-dashoffset: 20;
          transition: stroke-dashoffset 0.25s ease;
        }

        #login .remember input:checked + .box {
          background: linear-gradient(135deg, var(--accent), var(--accent2));
          border-color: transparent;
        }

        #login .remember input:checked + .box svg {
          stroke-dashoffset: 0;
        }

        #login .remember input:focus-visible + .box {
          box-shadow: 0 0 0 4px rgba(255, 59, 47, 0.25);
        }

        #login .btn {
          width: 100%;
          height: 52px;
          border: 0;
          border-radius: 14px;
          cursor: pointer;
          background: linear-gradient(135deg, var(--accent), var(--accent2));
          color: #fff;
          font-size: 16px;
          font-weight: 600;
          letter-spacing: 0.2px;
          box-shadow: 0 8px 24px rgba(255, 59, 47, 0.25);
          transition: transform 0.15s, filter 0.2s, opacity 0.2s;
        }

        #login #submit {
          display: flex;
          align-items: center;
          justify-content: center;
        }

        #login .btn-logo {
          display: block;
          height: 24px;
          width: auto;
          overflow: visible;
          filter: drop-shadow(0 1px 1.5px rgba(0, 0, 0, 0.35));
        }

        #login .btn-spinner {
          display: block;
          width: 26px;
          height: 26px;
          animation: loginBtnSpin 0.85s linear infinite;
          filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.28));
        }

        @keyframes loginBtnSpin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }

        #login .btn:hover:not(:disabled) {
          filter: brightness(1.08);
        }

        #login .btn:active:not(:disabled) {
          transform: scale(0.985);
        }

        #login .btn[disabled] {
          opacity: 0.6;
          cursor: default;
        }

        #login #submit.is-loading[disabled] {
          opacity: 0.92;
          cursor: wait;
        }

        #login .tma-btn-row {
          display: flex;
          align-items: center;
          justify-content: center;
          margin-top: 16px;
        }

        #login .tma-btn {
          position: relative;
          width: 50px;
          height: 50px;
          padding: 0;
          border-radius: 9999px;
          border: 1px solid rgba(34, 158, 217, 0.48);
          background: linear-gradient(135deg, #2AABEE 0%, #229ED9 100%);
          color: #ffffff;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          overflow: visible;
          box-shadow:
            0 8px 22px rgba(34, 158, 217, 0.34),
            inset 0 1px 0 rgba(255, 255, 255, 0.26);
          transition: filter 0.2s, box-shadow 0.2s, transform 0.16s, opacity 0.2s;
        }

        #login .tma-btn:hover:not(:disabled) {
          filter: brightness(1.06);
          transform: translateY(-1px);
          box-shadow:
            0 12px 26px rgba(34, 158, 217, 0.42),
            inset 0 1px 0 rgba(255, 255, 255, 0.32);
        }

        #login .tma-btn:active:not(:disabled) {
          transform: scale(0.95);
        }

        #login .tma-btn[disabled] {
          opacity: 0.72;
          cursor: default;
        }

        #login .tma-btn.is-launching[disabled] {
          opacity: 0.98;
          cursor: wait;
        }

        #login .tma-plane-wrap {
          position: relative;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 24px;
          height: 24px;
          flex-shrink: 0;
          transform: translateX(-1px);
        }

        #login .tma-plane-icon {
          display: block;
          width: 22px;
          height: 22px;
          color: #ffffff;
          transform-origin: center center;
          transition: transform 0.22s ease;
        }

        #login .tma-btn:hover:not(:disabled):not(.is-launching) .tma-plane-icon {
          transform: translate(1.5px, -1.5px);
        }

        #login .tma-btn.is-launching .tma-plane-icon {
          animation: tmaPlaneFly 0.56s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }

        @keyframes tmaPlaneFly {
          0% {
            transform: translate(0, 0) rotate(0deg) scale(1);
            opacity: 1;
          }
          28% {
            transform: translate(5px, -5px) rotate(-6deg) scale(1.08);
            opacity: 1;
          }
          100% {
            transform: translate(32px, -30px) rotate(-14deg) scale(0.68);
            opacity: 0;
          }
        }

        #login .err {
          min-height: 20px;
          margin-top: 12px;
          text-align: center;
          font-size: 13.5px;
          font-weight: 600;
          color: var(--login-danger);
          opacity: 0;
          transition: opacity 0.2s;
        }

        #login .err.show {
          opacity: 1;
        }

        #login .card.shake {
          animation: loginCardShake 0.4s;
        }

        @keyframes loginCardShake {
          20% { transform: translateX(-7px); }
          40% { transform: translateX(6px); }
          60% { transform: translateX(-4px); }
          80% { transform: translateX(3px); }
        }

        @media (prefers-reduced-motion: reduce) {
          #login,
          #login .card {
            transition-duration: 0.01s !important;
          }
          #login .tma-btn.is-launching .tma-plane-icon {
            animation: none;
            opacity: 0.4;
          }
        }
      `}</style>

      <form
        className={`card ${shaking ? 'shake' : ''}`}
        id="form"
        autoComplete="on"
        noValidate
        onSubmit={handleSubmit}
        onAnimationEnd={() => setShaking(false)}
      >
        <h1 className="card-title">
          <img
            alt="Dark Team"
            width={520}
            height={91}
            src="/assets/dark-team-logo.png"
            draggable={false}
          />
        </h1>

        {targetBotId && targetBotId !== 'main' && (
          <div style={{ textAlign: 'center' }}>
            <div className="cloned-badge">Cloned Bot Sub-Admin Panel</div>
          </div>
        )}

        <label className="lbl" htmlFor="adminId">
          Enter your ID
        </label>
        <div className="field">
          <input
            ref={userInputRef}
            type="text"
            id="adminId"
            name="username"
            placeholder="Enter your ID"
            aria-label="Enter your ID"
            autoComplete="username"
            autoCapitalize="off"
            spellCheck={false}
            value={adminId}
            onChange={(e) => {
              setAdminId(e.target.value);
              if (errorMsg) setErrorMsg('');
            }}
          />
        </div>

        <label className="lbl" htmlFor="adminPass">
          Enter your Password
        </label>
        <div className="field">
          <input
            ref={passInputRef}
            type={showPassword ? 'text' : 'password'}
            id="adminPass"
            name="password"
            placeholder="Enter your Password"
            aria-label="Enter your Password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (errorMsg) setErrorMsg('');
            }}
          />
          <button
            type="button"
            className="toggle"
            id="toggle"
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            onClick={() => setShowPassword((prev) => !prev)}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
              <circle cx="12" cy="12" r="3" />
              <path
                id="slash"
                d="M3 3l18 18"
                style={{ display: showPassword ? 'block' : 'none' }}
              />
            </svg>
          </button>
        </div>

        <label className="remember">
          <input
            type="checkbox"
            id="remember"
            checked={rememberMe}
            onChange={(e) => setRememberMe(e.target.checked)}
          />
          <span className="box">
            <svg viewBox="0 0 24 24">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </span>
          <span>Remember me</span>
        </label>

        <button
          className={`btn ${loading ? 'is-loading' : ''}`}
          id="submit"
          type="submit"
          disabled={loading}
          aria-busy={loading}
          aria-label={loading ? 'Signing in' : 'Login'}
        >
          {loading ? (
            <svg
              className="btn-spinner"
              viewBox="0 0 32 32"
              role="status"
              aria-label="Signing in"
              xmlns="http://www.w3.org/2000/svg"
            >
              {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
                const angle = (i * 45 * Math.PI) / 180;
                const cx = 16 + 10.5 * Math.sin(angle);
                const cy = 16 - 10.5 * Math.cos(angle);
                const opacity = [1, 0.85, 0.7, 0.55, 0.42, 0.3, 0.2, 0.14][i];
                return (
                  <circle
                    key={i}
                    cx={cx.toFixed(2)}
                    cy={cy.toFixed(2)}
                    r="2.2"
                    fill="#ffffff"
                    fillOpacity={opacity}
                  />
                );
              })}
            </svg>
          ) : (
            <svg
              className="btn-logo"
              role="img"
              aria-label="Login"
              viewBox="-40 -728 3835 768"
              xmlns="http://www.w3.org/2000/svg"
            >
              <defs>
                <linearGradient id="lgChrome" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#ffffff" />
                  <stop offset="1" stopColor="#eef0f3" />
                </linearGradient>
              </defs>
              <g transform="skewX(-12)">
                <path
                  d={LOGIN_PATH_D}
                  fill="none"
                  stroke="#2a0606"
                  strokeWidth="56"
                  strokeLinejoin="miter"
                  strokeMiterlimit="3"
                />
                <path d={LOGIN_PATH_D} fill="url(#lgChrome)" />
              </g>
            </svg>
          )}
        </button>

        {tmaAvailable && (
          <div className="tma-btn-row">
            <button
              type="button"
              className={`tma-btn ${tmaLaunching ? 'is-launching' : ''}`}
              onClick={handleTmaSignIn}
              disabled={loading || tmaLaunching}
              aria-busy={tmaLaunching}
              aria-label="Sign in with Telegram"
              title="Sign in with Telegram"
            >
              <span className="tma-plane-wrap" aria-hidden="true">
                <svg
                  className="tma-plane-icon"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path d="M20.665 3.717l-17.73 6.837c-1.21.486-1.203 1.161-.222 1.462l4.552 1.42 10.532-6.645c.498-.303.953-.14.579.192l-8.533 7.701h-.002l.002.001-.314 4.692c.46 0 .663-.211.921-.46l2.211-2.15 4.599 3.397c.848.467 1.457.227 1.668-.785l3.019-14.228c.309-1.239-.473-1.8-1.282-1.434z" />
                </svg>
              </span>
            </button>
          </div>
        )}

        <div className={`err ${errorMsg ? 'show' : ''}`} id="err" role="alert">
          {errorMsg}
        </div>
      </form>
    </section>
  );
};
