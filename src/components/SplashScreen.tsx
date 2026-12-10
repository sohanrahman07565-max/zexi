import React, { useEffect, useRef } from 'react';

export const DEFAULT_LOGO_URL = 'https://host.tscv.workers.dev/img/27e97803c2bf4c39';

interface SplashScreenProps {
  onSwitch?: () => void;
  onComplete: () => void;
  logoSymbol?: string;
  logoUrl?: string;
  title?: string;
  accentColor?: string;
}

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seg = (ms: number, a: number, b: number) => clamp((ms - a) / (b - a));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const eo3 = (t: number) => 1 - Math.pow(1 - t, 3);
const eio = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const bump = (ms: number, a: number, b: number, c: number) =>
  ms < a || ms > c ? 0 : ms < b ? (ms - a) / (b - a) : 1 - (ms - b) / (c - b);

// Timeline (ms) matching admin-login.html
const T_SHOT = 3300;
const T_SWITCH = 3380;
const T_END = 4450;
const AIM_UP = 5;

function lensD(ot: number, ob: number): string {
  const W = 59;
  const sl = 15;
  return `M${-W},${-sl}Q-6,${-ot * 54} ${W},${sl}Q6,${ob * 58} ${-W},${-sl}Z`;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  onSwitch,
  onComplete,
}) => {
  const onSwitchRef = useRef(onSwitch);
  onSwitchRef.current = onSwitch;
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const loadingRef = useRef<HTMLElement | null>(null);
  const auraRef = useRef<HTMLDivElement | null>(null);
  const shakeRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const headRef = useRef<HTMLDivElement | null>(null);
  const armRef = useRef<HTMLDivElement | null>(null);
  const vigRef = useRef<HTMLDivElement | null>(null);
  const flashRef = useRef<HTMLDivElement | null>(null);
  const barWrapRef = useRef<HTMLDivElement | null>(null);
  const barFillRef = useRef<HTMLElement | null>(null);
  const lensPathRef = useRef<SVGPathElement | null>(null);
  const eyeLRef = useRef<SVGGElement | null>(null);
  const eyeRRef = useRef<SVGGElement | null>(null);
  const haloLRef = useRef<SVGPathElement | null>(null);
  const haloRRef = useRef<SVGPathElement | null>(null);
  const irisLRef = useRef<SVGGElement | null>(null);
  const irisRRef = useRef<SVGGElement | null>(null);

  useEffect(() => {
    const loadingEl = loadingRef.current;
    const auraEl = auraRef.current;
    const shakeEl = shakeRef.current;
    const bodyEl = bodyRef.current;
    const headEl = headRef.current;
    const armEl = armRef.current;
    const vigEl = vigRef.current;
    const flashEl = flashRef.current;
    const barWrapEl = barWrapRef.current;
    const barFillEl = barFillRef.current;
    const lensPathEl = lensPathRef.current;
    const eyeLEl = eyeLRef.current;
    const eyeREl = eyeRRef.current;

    if (
      !loadingEl || !auraEl || !shakeEl || !bodyEl || !headEl || !armEl ||
      !vigEl || !flashEl || !barWrapEl || !barFillEl || !lensPathEl || !eyeLEl || !eyeREl
    ) {
      return;
    }

    const halos = [haloLRef.current, haloRRef.current].filter(Boolean) as SVGPathElement[];
    const irises = [irisLRef.current, irisRRef.current].filter(Boolean) as SVGGElement[];

    const render = (ms: number) => {
      // --- fade-ins ---
      const ign = eio(seg(ms, 200, 1350));
      const hoodA = eo3(seg(ms, 350, 1600));
      const bodyA = eo3(seg(ms, 700, 1900)) * 0.9;
      headEl.style.opacity = String(hoodA);
      bodyEl.style.opacity = String(bodyA);

      // --- eyelids: heavy slow open -> angry -> narrow lock-on ---
      let ot = lerp(0, 0.42, ign);
      let ob = lerp(0, 0.40, ign);
      const ang = eio(seg(ms, 1350, 1950));
      ot = lerp(ot, 0.64, ang);
      ob = lerp(ob, 0.58, ang);
      const lock = eio(seg(ms, 2500, 3200));
      ot = lerp(ot, 0.46, lock);
      ob = lerp(ob, 0.48, lock);
      const blink = bump(ms, 2260, 2330, 2420);
      ot *= 1 - blink * 0.92;
      ob *= 1 - blink * 0.7;
      const d = lensD(ot, ob);
      lensPathEl.setAttribute('d', d);
      halos.forEach((h) => h.setAttribute('d', d));

      // --- glow ---
      const charge = eio(seg(ms, 2700, T_SHOT));
      const glow = ign * (1 + 0.1 * Math.sin(ms / 85)) * (1 + 0.5 * charge);
      halos.forEach((h) => {
        h.style.opacity = String(clamp(glow * 0.75, 0, 1));
      });
      auraEl.style.opacity = String(clamp(ign * 0.8 + charge * 0.7, 0, 1));
      vigEl.style.opacity = String(charge * 0.9);

      // --- gaze ---
      const gz = eio(seg(ms, 1500, 2400));
      const gx = lerp(0, 6, gz);
      const gy = lerp(2, 9, gz);
      irises.forEach((i) => i.setAttribute('transform', `translate(${gx.toFixed(2)},${gy.toFixed(2)})`));

      // --- head pose ---
      const pose = eio(seg(ms, 1700, 2650));
      const breath = Math.sin(ms / 650) * 0.25;
      const tx = lerp(0, -3.5, pose);
      const ty = lerp(0, 2, pose) + breath;
      const rot = lerp(0, -13, pose);
      const sc = lerp(1, 0.86, pose);
      headEl.style.transform = `translate(${tx}%,${ty}%) rotate(${rot}deg) scale(${sc})`;

      // --- eye placement ---
      const sep = lerp(95, 76, pose);
      const sL = lerp(1, 0.9, pose);
      const sR = lerp(1, 1.12, pose);
      eyeLEl.setAttribute('transform', `translate(${270 - sep},400) scale(${sL})`);
      eyeREl.setAttribute('transform', `translate(${270 + sep},${400 - lerp(0, 2, pose)}) scale(${-sR},${sR})`);

      // --- arm raises, pistol extends toward the viewer ---
      const ap = eo3(seg(ms, 1350, 2850));
      const aOp = eo3(seg(ms, 1350, 1750));
      const rec = bump(ms, T_SHOT, T_SHOT + 35, T_SHOT + 330);
      const trem = ms > 2850 && ms < T_SHOT ? Math.sin(ms / 28) * 0.06 : 0;
      const ax = lerp(-8, 0, ap) + trem;
      const ay = lerp(42, -AIM_UP, ap) - rec * 1.6;
      const as = lerp(0.5, 1, ap) * (1 + 0.08 * rec);
      const ar = lerp(14, 0, ap) - rec * 3;
      armEl.style.opacity = String(aOp);
      armEl.style.transform = `translate(${ax}%,${ay}%) rotate(${ar}deg) scale(${as})`;

      // --- shot flash + screen shake ---
      let fl = 0;
      if (ms >= T_SHOT) {
        fl = ms < T_SHOT + 70 ? (ms - T_SHOT) / 70 : 1 - eo3(seg(ms, T_SHOT + 70, T_END));
      }
      flashEl.style.opacity = String(fl);
      const sh = ms >= T_SHOT ? Math.pow(1 - seg(ms, T_SHOT, T_SHOT + 520), 2) * 16 : 0;
      shakeEl.style.transform = sh
        ? `translate(${(Math.sin(ms * 0.9) * sh).toFixed(1)}px,${(Math.cos(ms * 1.3) * sh).toFixed(1)}px)`
        : '';

      // --- loading bar ---
      barWrapEl.style.opacity = String(ms < T_SHOT - 150 ? eo3(seg(ms, 500, 900)) : 0);
      barFillEl.style.width = `${seg(ms, 300, T_SHOT - 200) * 100}%`;
    };

    let switched = false;
    let rafId = 0;
    let reducedTimer = 0;
    let cancelled = false;
    let t0: number | null = null;

    const triggerSwitch = () => {
      if (switched) return;
      switched = true;
      loadingEl.classList.add('clear');
      shakeEl.style.visibility = 'hidden';
      auraEl.style.display = 'none';
      barWrapEl.style.display = 'none';
      onSwitchRef.current?.();
    };

    const finish = () => {
      loadingEl.style.display = 'none';
      onCompleteRef.current();
    };

    const tick = (now: number) => {
      if (cancelled) return;
      if (t0 === null) t0 = now;
      const ms = now - t0;
      render(ms);
      if (ms >= T_SWITCH) triggerSwitch();
      if (ms < T_END) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        finish();
      }
    };

    render(0);

    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      render(2900);
      flashEl.style.opacity = '0';
      reducedTimer = window.setTimeout(() => {
        if (cancelled) return;
        triggerSwitch();
        finish();
      }, 800);
    } else {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (reducedTimer) window.clearTimeout(reducedTimer);
    };
  }, []);

  return (
    <>
      <style>{`
        #loading {
          position: fixed;
          inset: 0;
          z-index: 99999;
          display: flex;
          align-items: center;
          justify-content: center;
          background: #000;
          padding: 0;
          overflow: hidden;
          user-select: none;
          -webkit-tap-highlight-color: transparent;
        }
        #loading.clear {
          background: transparent;
          pointer-events: none;
        }
        #loading #aura {
          position: absolute;
          inset: 0;
          opacity: 0;
          pointer-events: none;
          background: radial-gradient(50% 40% at 50% 42%, rgba(255, 40, 20, 0.22), rgba(255, 40, 20, 0.06) 55%, transparent 75%);
        }
        #loading #shake {
          position: relative;
          height: 100vh;
          height: 100dvh;
          max-height: 177.78vw;
          aspect-ratio: 9 / 16;
          will-change: transform;
        }
        #loading .layer {
          position: absolute;
          inset: 0;
          will-change: transform, opacity;
          opacity: 0;
        }
        #loading .layer svg {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          overflow: visible;
          display: block;
          will-change: transform;
        }
        #loading #head {
          transform-origin: 50% 43.75%;
        }
        #loading #arm {
          transform-origin: 25.9% 66.7%;
        }
        #loading #vig {
          position: absolute;
          inset: 0;
          pointer-events: none;
          opacity: 0;
          background: radial-gradient(70% 60% at 50% 45%, transparent 40%, rgba(120, 0, 0, 0.55) 100%);
        }
        #loading #flash {
          position: absolute;
          inset: 0;
          pointer-events: none;
          opacity: 0;
          background: radial-gradient(circle at 52% 91%, #fff 0%, #fff 30%, #ffe9d6 55%, #ffb27a 100%);
        }
        #loading .bar {
          position: absolute;
          left: 50%;
          bottom: calc(env(safe-area-inset-bottom, 0px) + 28px);
          width: 112px;
          height: 2px;
          margin-left: -56px;
          border-radius: 2px;
          background: rgba(255, 255, 255, 0.08);
          overflow: hidden;
          opacity: 0;
          display: none;
        }
        #loading .bar i {
          display: block;
          height: 100%;
          width: 0;
          background: linear-gradient(90deg, #ff3b2f, #ff7a3d);
          box-shadow: 0 0 10px #ff3b2f;
        }
      `}</style>

      {/* Shared defs (filters + gradients) */}
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
        <defs>
          <filter id="fur" x="-6%" y="-6%" width="112%" height="112%" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} seed={4} result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale={9} xChannelSelector="R" yChannelSelector="G" result="d" />
            <feTurbulence type="fractalNoise" baseFrequency="2.4 1.7" numOctaves={1} seed={9} result="n2" />
            <feColorMatrix in="n2" type="matrix" values="0 0 0 0 .88  0 0 0 0 .88  0 0 0 0 .9  0 0 0 4 -2.3" result="sp" />
            <feComposite in="sp" in2="d" operator="in" result="spc" />
            <feComponentTransfer in="spc" result="spc2"><feFuncA type="linear" slope={0.32} /></feComponentTransfer>
            <feMerge><feMergeNode in="d" /><feMergeNode in="spc2" /></feMerge>
          </filter>
          <filter id="soft6" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="6" /></filter>
          <filter id="soft2" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="2" /></filter>
          <filter id="soft9" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9" /></filter>
          <filter id="eyeGlow" x="-60%" y="-160%" width="220%" height="420%"><feGaussianBlur stdDeviation="11" /></filter>

          <radialGradient id="hoodG" cx=".45" cy=".16" r=".85">
            <stop offset="0" stopColor="#7b7b80" /><stop offset=".3" stopColor="#55565b" />
            <stop offset=".65" stopColor="#2e2e33" /><stop offset="1" stopColor="#121214" />
          </radialGradient>
          <linearGradient id="bodyG" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#26262a" /><stop offset=".55" stopColor="#0e0e11" /><stop offset="1" stopColor="#000" />
          </linearGradient>
          <linearGradient id="bodyRim" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity=".2" /><stop offset=".22" stopColor="#fff" stopOpacity="0" />
            <stop offset=".78" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#fff" stopOpacity=".12" />
          </linearGradient>
          <linearGradient id="sleeveG" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#b4b4b7" /><stop offset=".55" stopColor="#6a6a6d" /><stop offset="1" stopColor="#2d2d30" />
          </linearGradient>
          <linearGradient id="skinG" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f6d9c6" /><stop offset=".6" stopColor="#d9a891" /><stop offset="1" stopColor="#9c6650" />
          </linearGradient>
          <linearGradient id="gunX" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#4b4d51" /><stop offset=".14" stopColor="#8d8f93" /><stop offset=".42" stopColor="#c4c5c8" />
            <stop offset=".72" stopColor="#a1a3a7" /><stop offset=".9" stopColor="#6a6c70" /><stop offset="1" stopColor="#3b3c40" />
          </linearGradient>
          <linearGradient id="gunHaze" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#000" stopOpacity=".55" /><stop offset=".45" stopColor="#000" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="gunRed" cx=".5" cy=".1" r=".5">
            <stop offset="0" stopColor="#ff3a20" stopOpacity=".28" /><stop offset="1" stopColor="#ff3a20" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="muzzleG" cx=".5" cy=".5" r=".5">
            <stop offset="0" stopColor="#000" /><stop offset=".7" stopColor="#050506" /><stop offset="1" stopColor="#2a2b2e" />
          </radialGradient>

          <radialGradient id="scl" cx=".5" cy=".5" r=".62">
            <stop offset="0" stopColor="#ffffff" /><stop offset=".6" stopColor="#ffe8e2" /><stop offset="1" stopColor="#ff6a4a" />
          </radialGradient>
          <radialGradient id="irisG" cx=".5" cy=".5" r=".5">
            <stop offset="0" stopColor="#150000" /><stop offset=".4" stopColor="#2a0300" />
            <stop offset=".56" stopColor="#ff2a0e" /><stop offset=".74" stopColor="#ff5a24" />
            <stop offset=".92" stopColor="#c81500" /><stop offset="1" stopColor="#7a0a00" />
          </radialGradient>
          <linearGradient id="lidShade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#000" stopOpacity=".9" /><stop offset=".5" stopColor="#000" stopOpacity="0" />
          </linearGradient>
          <clipPath id="lensClip"><path ref={lensPathRef} id="lensPath" d="" /></clipPath>
        </defs>
      </svg>

      {/* ============ LOADING ============ */}
      <section ref={loadingRef} id="loading" aria-hidden="true">
        <div ref={auraRef} id="aura" />

        <div ref={shakeRef} id="shake">
          {/* torso */}
          <div ref={bodyRef} className="layer" id="body">
            <svg viewBox="0 0 540 960">
              <g filter="url(#fur)">
                <path d="M122 600C98 720 80 850 64 960L476 960C460 850 442 720 418 600Z" fill="url(#bodyG)" />
              </g>
              <path d="M122 600C98 720 80 850 64 960L476 960C460 850 442 720 418 600Z" fill="url(#bodyRim)" opacity=".55" />
              <g fill="none" stroke="#fff" strokeLinecap="round">
                <path d="M226 640C224 700 226 760 230 800" strokeOpacity=".14" strokeWidth="4" />
                <path d="M306 640C308 700 306 765 302 805" strokeOpacity=".14" strokeWidth="4" />
                <path d="M160 700C150 780 144 860 140 940" strokeOpacity=".05" strokeWidth="10" />
                <path d="M385 700C392 780 396 860 400 940" strokeOpacity=".05" strokeWidth="10" />
              </g>
            </svg>
          </div>

          {/* head (hood + eyes) */}
          <div ref={headRef} className="layer" id="head">
            <svg id="hoodSvg" viewBox="0 0 540 960">
              <g filter="url(#fur)">
                <path d="M46 470C18 230 118 54 276 50C424 46 514 205 500 446C495 540 470 604 428 636C392 612 336 650 268 652C204 652 152 610 112 632C72 596 50 540 46 470Z" fill="url(#hoodG)" />
              </g>
              <path d="M90 250C130 120 220 70 300 68" fill="none" stroke="#fff" strokeOpacity=".14" strokeWidth="12" strokeLinecap="round" filter="url(#soft9)" />
              <path d="M70 430C66 270 150 190 272 188C396 186 482 280 476 430C472 520 430 590 330 612C290 620 250 620 215 610C120 586 74 520 70 430Z" fill="#000" filter="url(#soft6)" />
              <path d="M46 470C18 230 118 54 276 50C424 46 514 205 500 446" fill="none" stroke="#fff" strokeOpacity=".1" strokeWidth="2" filter="url(#soft2)" />
            </svg>
            <svg id="eyes" viewBox="0 0 540 960">
              <g ref={eyeLRef} id="eyeL">
                <path ref={haloLRef} className="halo" fill="#ff2a10" stroke="#ff2a10" strokeWidth="6" filter="url(#eyeGlow)" />
                <g clipPath="url(#lensClip)">
                  <rect x="-70" y="-50" width="140" height="100" fill="url(#scl)" />
                  <g ref={irisLRef} className="ir">
                    <circle r="28" fill="url(#irisG)" />
                    <circle r="11" fill="#000" />
                    <circle cx="-9" cy="-10" r="3.5" fill="#fff" opacity=".55" />
                  </g>
                  <rect x="-70" y="-50" width="140" height="62" fill="url(#lidShade)" />
                </g>
              </g>
              <g ref={eyeRRef} id="eyeR">
                <path ref={haloRRef} className="halo" fill="#ff2a10" stroke="#ff2a10" strokeWidth="6" filter="url(#eyeGlow)" />
                <g clipPath="url(#lensClip)">
                  <rect x="-70" y="-50" width="140" height="100" fill="url(#scl)" />
                  <g ref={irisRRef} className="ir">
                    <circle r="28" fill="url(#irisG)" />
                    <circle r="11" fill="#000" />
                    <circle cx="-9" cy="-10" r="3.5" fill="#fff" opacity=".55" />
                  </g>
                  <rect x="-70" y="-50" width="140" height="62" fill="url(#lidShade)" />
                </g>
              </g>
            </svg>
          </div>

          {/* arm + pistol */}
          <div ref={armRef} className="layer" id="arm">
            <svg viewBox="0 0 540 960">
              {/* sleeve */}
              <g filter="url(#fur)">
                <path d="M58 710C50 610 90 540 160 522C212 510 252 540 238 598C228 642 216 692 192 744C150 796 88 796 58 710Z" fill="url(#sleeveG)" />
              </g>
              <path d="M92 748C130 786 190 784 214 732" fill="none" stroke="#1d1d20" strokeWidth="16" strokeLinecap="round" opacity=".7" filter="url(#soft2)" />
              {/* thumb (far side) */}
              <path d="M330 744C320 700 326 662 342 650C362 650 366 700 356 750C350 762 334 760 330 744Z" fill="url(#skinG)" />
              {/* pistol */}
              <g id="gun">
                <path d="M243 488L296 488L306 612L372 930L204 930L234 612Z" fill="url(#gunX)" />
                <path d="M243 488L296 488L306 612L372 930L204 930L234 612Z" fill="url(#gunHaze)" />
                <path d="M243 488L296 488L306 612L372 930L204 930L234 612Z" fill="url(#gunRed)" />
                <path d="M243 488L234 612L204 930" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="1.5" />
                <path d="M234 612L306 612" stroke="#000" strokeOpacity=".35" strokeWidth="2" />
                <g stroke="#000" strokeOpacity=".28" strokeWidth="2.2">
                  <path d="M239 556L301 556" /><path d="M237 570L303 570" /><path d="M236 584L304 584" /><path d="M235 598L305 598" />
                </g>
                <ellipse cx="270" cy="522" rx="20" ry="7" fill="#fff" opacity=".14" />
                {/* rear sight */}
                <path d="M246 477H292V500H276L272 490H266L262 500H246Z" fill="#1a1a1c" stroke="#9c9ea2" strokeWidth="1.2" />
                {/* front sight */}
                <rect x="268" y="778" width="24" height="22" fill="#18181a" stroke="#a4a6aa" strokeWidth="1.4" />
                <rect x="276" y="786" width="8" height="8" fill="#0a0a0b" />
                {/* muzzle */}
                <ellipse cx="288" cy="930" rx="68" ry="30" fill="url(#muzzleG)" stroke="#6d6f73" strokeWidth="3" />
                <ellipse cx="288" cy="932" rx="38" ry="15" fill="#000" stroke="#2c2d30" strokeWidth="2" />
              </g>
              {/* fingers (near side) */}
              <path d="M150 764C122 732 118 690 140 650C156 628 196 626 216 652C224 702 228 762 210 802C192 814 168 802 150 764Z" fill="url(#skinG)" />
              <g fill="none" stroke="#6b3d2c" strokeOpacity=".4" strokeWidth="2" strokeLinecap="round">
                <path d="M152 690C172 696 196 696 216 688" /><path d="M148 722C172 730 198 730 222 720" /><path d="M152 752C174 760 198 760 220 750" />
              </g>
            </svg>
          </div>
          <div ref={vigRef} id="vig" />
        </div>

        <div ref={flashRef} id="flash" />
        <div ref={barWrapRef} className="bar"><i ref={barFillRef} id="barFill" /></div>
      </section>
    </>
  );
};
