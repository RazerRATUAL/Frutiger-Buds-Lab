<script lang="ts">
  interface BubbleSpec {
    src: string;
    left: string;
    size: string;
    riseDur: string;
    riseDelay: string;
    swayDur: string;
    swayDelay: string;
    staticY: string;
    opacity: number;
  }

  const BUBBLES: BubbleSpec[] = [
    {
      src: '/assets/frutiger/bubble-1.png',
      left: '5%',
      size: '128px',
      riseDur: '24s',
      riseDelay: '-9s',
      swayDur: '6.5s',
      swayDelay: '-1.2s',
      staticY: '18vh',
      opacity: 0.6,
    },
    {
      src: '/assets/frutiger/bubble-2.png',
      left: '14%',
      size: '62px',
      riseDur: '16s',
      riseDelay: '-4s',
      swayDur: '5.2s',
      swayDelay: '-2.8s',
      staticY: '62vh',
      opacity: 0.52,
    },
    {
      src: '/assets/frutiger/bubble-3.png',
      left: '23%',
      size: '94px',
      riseDur: '21s',
      riseDelay: '-15s',
      swayDur: '7.1s',
      swayDelay: '-0.8s',
      staticY: '36vh',
      opacity: 0.55,
    },
    {
      src: '/assets/frutiger/bubble-1.png',
      left: '34%',
      size: '54px',
      riseDur: '15s',
      riseDelay: '-12s',
      swayDur: '4.9s',
      swayDelay: '-2.1s',
      staticY: '26vh',
      opacity: 0.48,
    },
    {
      src: '/assets/frutiger/bubble-2.png',
      left: '44%',
      size: '78px',
      riseDur: '18s',
      riseDelay: '-7s',
      swayDur: '5.6s',
      swayDelay: '-3.1s',
      staticY: '76vh',
      opacity: 0.5,
    },
    {
      src: '/assets/frutiger/bubble-3.png',
      left: '53%',
      size: '48px',
      riseDur: '14s',
      riseDelay: '-5s',
      swayDur: '4.5s',
      swayDelay: '-1.5s',
      staticY: '48vh',
      opacity: 0.46,
    },
    {
      src: '/assets/frutiger/bubble-2.png',
      left: '62%',
      size: '152px',
      riseDur: '28s',
      riseDelay: '-20s',
      swayDur: '8.2s',
      swayDelay: '-2.2s',
      staticY: '24vh',
      opacity: 0.54,
    },
    {
      src: '/assets/frutiger/bubble-1.png',
      left: '71%',
      size: '68px',
      riseDur: '17s',
      riseDelay: '-13s',
      swayDur: '5.4s',
      swayDelay: '-0.9s',
      staticY: '68vh',
      opacity: 0.5,
    },
    {
      src: '/assets/frutiger/bubble-3.png',
      left: '78%',
      size: '84px',
      riseDur: '19s',
      riseDelay: '-11s',
      swayDur: '5.9s',
      swayDelay: '-4.0s',
      staticY: '54vh',
      opacity: 0.56,
    },
    {
      src: '/assets/frutiger/bubble-1.png',
      left: '86%',
      size: '112px',
      riseDur: '23s',
      riseDelay: '-17s',
      swayDur: '6.8s',
      swayDelay: '-1.6s',
      staticY: '40vh',
      opacity: 0.52,
    },
    {
      src: '/assets/frutiger/bubble-2.png',
      left: '93%',
      size: '50px',
      riseDur: '15s',
      riseDelay: '-2s',
      swayDur: '4.6s',
      swayDelay: '-0.5s',
      staticY: '72vh',
      opacity: 0.5,
    },
  ];
</script>

<div class="fixed inset-0 pointer-events-none z-0 overflow-hidden select-none" aria-hidden="true">
  <!-- Layer 1: Soft Lens Flares -->
  <img
    src="/assets/frutiger/flare-1.png"
    alt=""
    class="aero-flare -top-24 -left-24 w-[480px] max-w-none pointer-events-none z-0"
    style="--flare-opacity: 0.45; animation-delay: 0s;"
    draggable="false"
  />
  <img
    src="/assets/frutiger/flare-2.png"
    alt=""
    class="aero-flare -right-24 -bottom-24 w-[520px] max-w-none pointer-events-none z-0"
    style="--flare-opacity: 0.38; animation-delay: -9s;"
    draggable="false"
  />

  <!-- Layer 2: Drifting Cloud Veil -->
  <img
    src="/assets/frutiger/cloud-1.png"
    alt=""
    class="aero-cloud top-6 -left-16 w-[115vw] max-w-none pointer-events-none z-0"
    draggable="false"
  />

  <!-- Layer 3: Curated Frutiger Aero Scenery Elements -->
  <img
    src="/assets/frutiger/globe-1.png"
    alt=""
    class="aero-globe absolute top-[7%] right-[6%] w-32 sm:w-40 pointer-events-none z-0"
    style="opacity: 0.36;"
    draggable="false"
  />

  <img
    src="/assets/frutiger/insect-1.png"
    alt=""
    class="aero-butterfly absolute top-[14%] left-[5%] w-24 sm:w-28 pointer-events-none z-0"
    style="opacity: 0.72;"
    draggable="false"
  />

  <img
    src="/assets/frutiger/sealife-1.png"
    alt=""
    class="aero-sealife absolute top-[38%] right-[4%] w-36 sm:w-44 pointer-events-none z-0"
    style="opacity: 0.48;"
    draggable="false"
  />

  <img
    src="/assets/frutiger/water-1.png"
    alt=""
    class="aero-water absolute bottom-[8%] left-[12%] w-64 sm:w-80 pointer-events-none z-0"
    style="opacity: 0.50;"
    draggable="false"
  />

  <img
    src="/assets/frutiger/leaf-1.png"
    alt=""
    class="aero-leaf absolute -bottom-4 right-[2%] w-44 sm:w-56 pointer-events-none z-0"
    style="opacity: 0.36;"
    draggable="false"
  />

  <!-- Layer 4: 11 Multi-Axis Buoyant Bubbles -->
  {#each BUBBLES as b}
    <div
      class="aero-bubble-wrap pointer-events-none z-0"
      style={`left: ${b.left}; width: ${b.size}; height: ${b.size}; --rise-dur: ${b.riseDur}; --rise-delay: ${b.riseDelay}; --static-y: ${b.staticY};`}
    >
      <img
        src={b.src}
        alt=""
        class="aero-bubble-img h-full w-full object-contain pointer-events-none"
        style={`opacity: ${b.opacity}; --sway-dur: ${b.swayDur}; --sway-delay: ${b.swayDelay};`}
        draggable="false"
      />
    </div>
  {/each}
</div>

<style>
  .aero-flare {
    position: absolute;
    mix-blend-mode: screen;
    opacity: var(--flare-opacity, 0.45);
    animation: aeroFlarePulse 18s ease-in-out infinite;
    will-change: transform, opacity;
  }

  .aero-cloud {
    position: absolute;
    mix-blend-mode: screen;
    opacity: 0.35;
    animation: aeroCloudDrift 36s ease-in-out infinite alternate;
    will-change: transform;
  }

  .aero-globe {
    animation: aeroGlobeFloat 14s ease-in-out infinite;
    will-change: transform;
  }

  .aero-butterfly {
    animation: aeroButterflySway 7.5s ease-in-out infinite;
    transform-origin: center;
    will-change: transform;
  }

  .aero-sealife {
    animation: aeroSealifeGlide 16s ease-in-out infinite;
    will-change: transform;
  }

  .aero-water {
    animation: aeroWaterDrift 12s ease-in-out infinite;
    will-change: transform;
  }

  .aero-leaf {
    animation: aeroLeafSway 11s ease-in-out infinite;
    transform-origin: bottom right;
    will-change: transform;
  }

  .aero-bubble-wrap {
    position: absolute;
    top: 0;
    animation: aeroBubbleRise var(--rise-dur, 20s) linear var(--rise-delay, 0s) infinite;
    will-change: transform;
  }

  .aero-bubble-img {
    animation: aeroBubbleSway var(--sway-dur, 6s) ease-in-out var(--sway-delay, 0s) infinite;
    will-change: transform;
  }

  @keyframes aeroFlarePulse {
    0%,
    100% {
      opacity: calc(var(--flare-opacity, 0.45) * 0.78);
      transform: scale(0.97);
    }
    50% {
      opacity: var(--flare-opacity, 0.45);
      transform: scale(1.05);
    }
  }

  @keyframes aeroCloudDrift {
    0% {
      transform: translate3d(-2%, 0, 0);
    }
    100% {
      transform: translate3d(4%, 1.5%, 0);
    }
  }

  @keyframes aeroGlobeFloat {
    0%,
    100% {
      transform: translate3d(0, 0, 0) scale(0.98);
    }
    50% {
      transform: translate3d(-4px, -10px, 0) scale(1.03);
    }
  }

  @keyframes aeroButterflySway {
    0%,
    100% {
      transform: translate3d(0, 0, 0) rotate(-4deg) scale(0.98);
    }
    50% {
      transform: translate3d(10px, -12px, 0) rotate(5deg) scale(1.04);
    }
  }

  @keyframes aeroSealifeGlide {
    0%,
    100% {
      transform: translate3d(0, 0, 0) rotate(-1.5deg);
    }
    50% {
      transform: translate3d(-18px, -10px, 0) rotate(2deg);
    }
  }

  @keyframes aeroWaterDrift {
    0%,
    100% {
      transform: translate3d(0, 0, 0) scale(0.98);
    }
    50% {
      transform: translate3d(10px, -6px, 0) scale(1.03);
    }
  }

  @keyframes aeroLeafSway {
    0%,
    100% {
      transform: rotate(-1.5deg);
    }
    50% {
      transform: rotate(2.5deg);
    }
  }

  @keyframes aeroBubbleRise {
    0% {
      transform: translate3d(0, 112vh, 0);
    }
    100% {
      transform: translate3d(0, -22vh, 0);
    }
  }

  @keyframes aeroBubbleSway {
    0%,
    100% {
      transform: translateX(-16px) scale(0.95);
    }
    50% {
      transform: translateX(16px) scale(1.06);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .aero-flare,
    .aero-cloud,
    .aero-globe,
    .aero-butterfly,
    .aero-sealife,
    .aero-water,
    .aero-leaf,
    .aero-bubble-img {
      animation: none;
      transform: none;
    }

    .aero-bubble-wrap {
      animation: none;
      transform: translate3d(0, var(--static-y, 35vh), 0);
    }
  }
</style>
