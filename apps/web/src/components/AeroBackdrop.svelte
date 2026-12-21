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
    // 4 Large Hero Crystal Orbs (180px-235px)
    { src: '/assets/frutiger/bubble-2.png', left: '4%', size: '210px', riseDur: '29s', riseDelay: '-11s', swayDur: '8.4s', swayDelay: '-1.5s', staticY: '18vh', opacity: 0.72 },
    { src: '/assets/frutiger/bubble-3.png', left: '32%', size: '235px', riseDur: '32s', riseDelay: '-23s', swayDur: '9.1s', swayDelay: '-2.8s', staticY: '48vh', opacity: 0.68 },
    { src: '/assets/frutiger/bubble-1.png', left: '62%', size: '188px', riseDur: '27s', riseDelay: '-17s', swayDur: '7.8s', swayDelay: '-0.9s', staticY: '26vh', opacity: 0.74 },
    { src: '/assets/frutiger/bubble-2.png', left: '84%', size: '196px', riseDur: '30s', riseDelay: '-6s', swayDur: '8.6s', swayDelay: '-3.4s', staticY: '62vh', opacity: 0.7 },

    // Medium Bubbles (70px-130px)
    { src: '/assets/frutiger/bubble-1.png', left: '13%', size: '92px', riseDur: '20s', riseDelay: '-8s', swayDur: '6.2s', swayDelay: '-1.2s', staticY: '36vh', opacity: 0.82 },
    { src: '/assets/frutiger/bubble-3.png', left: '22%', size: '118px', riseDur: '23s', riseDelay: '-15s', swayDur: '7.1s', swayDelay: '-2.4s', staticY: '68vh', opacity: 0.8 },
    { src: '/assets/frutiger/bubble-2.png', left: '41%', size: '84px', riseDur: '19s', riseDelay: '-5s', swayDur: '5.8s', swayDelay: '-3.1s', staticY: '74vh', opacity: 0.78 },
    { src: '/assets/frutiger/bubble-1.png', left: '51%', size: '126px', riseDur: '24s', riseDelay: '-19s', swayDur: '6.9s', swayDelay: '-1.7s', staticY: '20vh', opacity: 0.82 },
    { src: '/assets/frutiger/bubble-3.png', left: '72%', size: '98px', riseDur: '21s', riseDelay: '-12s', swayDur: '6.4s', swayDelay: '-4.0s', staticY: '52vh', opacity: 0.84 },
    { src: '/assets/frutiger/bubble-2.png', left: '79%', size: '74px', riseDur: '18s', riseDelay: '-3s', swayDur: '5.4s', swayDelay: '-0.8s', staticY: '38vh', opacity: 0.86 },
    { src: '/assets/frutiger/bubble-1.png', left: '91%', size: '110px', riseDur: '22s', riseDelay: '-14s', swayDur: '6.7s', swayDelay: '-2.1s', staticY: '16vh', opacity: 0.8 },

    // Tiny Fizz Streams (26px-48px)
    { src: '/assets/frutiger/bubble-3.png', left: '8%', size: '34px', riseDur: '13s', riseDelay: '-2s', swayDur: '4.1s', swayDelay: '-0.6s', staticY: '55vh', opacity: 0.88 },
    { src: '/assets/frutiger/bubble-1.png', left: '17%', size: '44px', riseDur: '15s', riseDelay: '-10s', swayDur: '4.6s', swayDelay: '-1.9s', staticY: '14vh', opacity: 0.85 },
    { src: '/assets/frutiger/bubble-2.png', left: '26%', size: '28px', riseDur: '12s', riseDelay: '-6s', swayDur: '3.8s', swayDelay: '-1.1s', staticY: '82vh', opacity: 0.9 },
    { src: '/assets/frutiger/bubble-3.png', left: '37%', size: '40px', riseDur: '14s', riseDelay: '-9s', swayDur: '4.4s', swayDelay: '-2.5s', staticY: '30vh', opacity: 0.84 },
    { src: '/assets/frutiger/bubble-1.png', left: '47%', size: '32px', riseDur: '12.5s', riseDelay: '-4s', swayDur: '3.9s', swayDelay: '-0.7s', staticY: '60vh', opacity: 0.88 },
    { src: '/assets/frutiger/bubble-2.png', left: '56%', size: '48px', riseDur: '15.5s', riseDelay: '-13s', swayDur: '4.8s', swayDelay: '-2.9s', staticY: '42vh', opacity: 0.86 },
    { src: '/assets/frutiger/bubble-3.png', left: '66%', size: '26px', riseDur: '11.5s', riseDelay: '-7s', swayDur: '3.6s', swayDelay: '-1.3s', staticY: '78vh', opacity: 0.92 },
    { src: '/assets/frutiger/bubble-1.png', left: '75%', size: '38px', riseDur: '14s', riseDelay: '-1s', swayDur: '4.3s', swayDelay: '-2.0s', staticY: '22vh', opacity: 0.88 },
    { src: '/assets/frutiger/bubble-2.png', left: '87%', size: '42px', riseDur: '15s', riseDelay: '-11s', swayDur: '4.5s', swayDelay: '-0.4s', staticY: '46vh', opacity: 0.9 },
    { src: '/assets/frutiger/bubble-3.png', left: '95%', size: '30px', riseDur: '13s', riseDelay: '-5s', swayDur: '4.0s', swayDelay: '-1.6s', staticY: '72vh', opacity: 0.9 },
    { src: '/assets/frutiger/bubble-1.png', left: '2%', size: '46px', riseDur: '16s', riseDelay: '-8s', swayDur: '4.7s', swayDelay: '-2.2s', staticY: '84vh', opacity: 0.86 },
  ];
</script>

<div class="fixed inset-0 pointer-events-none z-0 overflow-hidden select-none" aria-hidden="true">
  <!-- Soft Top Sky Horizon -->
  <img
    src="/assets/frutiger/skybox-1.png"
    alt=""
    class="aero-skybox absolute top-0 inset-x-0 w-full h-72 sm:h-96 object-cover pointer-events-none z-0"
    style="mask-image: linear-gradient(180deg, rgba(0,0,0,0.45) 0%, transparent 100%); -webkit-mask-image: linear-gradient(180deg, rgba(0,0,0,0.45) 0%, transparent 100%);"
    draggable="false"
  />

  <!-- Sweeping Light Ribbons -->
  <div class="aero-ribbon aero-ribbon-1 pointer-events-none z-0"></div>
  <div class="aero-ribbon aero-ribbon-2 pointer-events-none z-0"></div>

  <!-- 3 Pulsing Flares -->
  <img
    src="/assets/frutiger/flare-1.png"
    alt=""
    class="aero-flare -top-24 -left-24 w-[520px] max-w-none pointer-events-none z-0"
    style="--flare-opacity: 0.76; animation-delay: 0s;"
    draggable="false"
  />
  <img
    src="/assets/frutiger/flare-2.png"
    alt=""
    class="aero-flare -right-24 -bottom-24 w-[560px] max-w-none pointer-events-none z-0"
    style="--flare-opacity: 0.70; animation-delay: -9s;"
    draggable="false"
  />
  <img
    src="/assets/frutiger/flare-1.png"
    alt=""
    class="aero-flare top-[28%] left-[42%] w-[420px] max-w-none pointer-events-none z-0"
    style="--flare-opacity: 0.45; animation-delay: -4.5s;"
    draggable="false"
  />

  <!-- 3 Parallax Drifting Clouds -->
  <img
    src="/assets/frutiger/cloud-1.png"
    alt=""
    class="aero-cloud top-2 -left-16 w-[115vw] max-w-none pointer-events-none z-0"
    style="opacity: 0.62; --cloud-dur: 36s;"
    draggable="false"
  />
  <img
    src="/assets/frutiger/cloud-1.png"
    alt=""
    class="aero-cloud top-[18%] -left-24 w-[95vw] max-w-none pointer-events-none z-0"
    style="opacity: 0.42; --cloud-dur: 48s; animation-delay: -18s;"
    draggable="false"
  />
  <img
    src="/assets/frutiger/cloud-1.png"
    alt=""
    class="aero-cloud top-[34%] right-[-10%] w-[85vw] max-w-none pointer-events-none z-0"
    style="opacity: 0.34; --cloud-dur: 56s; animation-direction: alternate-reverse;"
    draggable="false"
  />

  <!-- 2 Cruising Airplanes (Full Diagonal Sweeps -18vw -> 118vw) -->
  <img
    src="/assets/frutiger/plane-1.png"
    alt=""
    class="aero-plane-a absolute top-[8%] left-0 w-36 sm:w-48 pointer-events-none z-0"
    style="opacity: 0.86;"
    draggable="false"
  />
  <img
    src="/assets/frutiger/plane-1.png"
    alt=""
    class="aero-plane-b absolute top-[20%] left-0 w-24 sm:w-32 pointer-events-none z-0"
    style="opacity: 0.64;"
    draggable="false"
  />

  <!-- 3 Bobbing Hot-Air Balloons -->
  <img
    src="/assets/frutiger/balloon-1.png"
    alt=""
    class="aero-balloon absolute top-[15%] left-[60%] w-24 sm:w-32 pointer-events-none z-0"
    style="opacity: 0.86; --bob-dur: 13s; --bob-delay: 0s;"
    draggable="false"
  />
  <img
    src="/assets/frutiger/balloon-1.png"
    alt=""
    class="aero-balloon absolute top-[10%] left-[38%] w-16 sm:w-20 pointer-events-none z-0"
    style="opacity: 0.68; --bob-dur: 17s; --bob-delay: -6s;"
    draggable="false"
  />
  <img
    src="/assets/frutiger/balloon-1.png"
    alt=""
    class="aero-balloon absolute top-[26%] left-[78%] w-14 sm:w-18 pointer-events-none z-0"
    style="opacity: 0.62; --bob-dur: 15s; --bob-delay: -10s;"
    draggable="false"
  />

  <!-- 2 Hovering Glossy Globes -->
  <img
    src="/assets/frutiger/globe-1.png"
    alt=""
    class="aero-globe absolute top-[6%] right-[5%] w-32 sm:w-44 pointer-events-none z-0"
    style="opacity: 0.72; --globe-dur: 14s;"
    draggable="false"
  />
  <img
    src="/assets/frutiger/globe-2.png"
    alt=""
    class="aero-globe absolute top-[40%] left-[3%] w-28 sm:w-40 pointer-events-none z-0"
    style="opacity: 0.68; --globe-dur: 18s; animation-delay: -7s;"
    draggable="false"
  />

  <!-- White Dove & "DREAM OF UTOPIA" -->
  <img
    src="/assets/frutiger/animal-1.png"
    alt=""
    class="aero-dove absolute top-[12%] left-0 w-24 sm:w-32 pointer-events-none z-0"
    style="opacity: 0.88;"
    draggable="false"
  />
  <img
    src="/assets/frutiger/misc-1.png"
    alt=""
    class="aero-utopia absolute top-[23%] left-[28%] w-48 sm:w-64 pointer-events-none z-0"
    style="opacity: 0.48;"
    draggable="false"
  />

  <!-- 3 Fluttering Butterflies -->
  <img
    src="/assets/frutiger/insect-1.png"
    alt=""
    class="aero-butterfly-a absolute top-[14%] left-[5%] w-24 sm:w-30 pointer-events-none z-0"
    style="opacity: 0.88;"
    draggable="false"
  />
  <img
    src="/assets/frutiger/insect-2.png"
    alt=""
    class="aero-butterfly-b absolute top-[30%] right-[14%] w-20 sm:w-28 pointer-events-none z-0"
    style="opacity: 0.82;"
    draggable="false"
  />
  <img
    src="/assets/frutiger/insect-1.png"
    alt=""
    class="aero-butterfly-c absolute top-[54%] left-[14%] w-16 sm:w-22 pointer-events-none z-0"
    style="opacity: 0.74;"
    draggable="false"
  />

  <!-- 3 Water Splash / Droplet Layers -->
  <img
    src="/assets/frutiger/water-1.png"
    alt=""
    class="aero-water-a absolute bottom-[10%] left-[6%] w-64 sm:w-88 pointer-events-none z-0"
    style="opacity: 0.76;"
    draggable="false"
  />
  <img
    src="/assets/frutiger/water-2.png"
    alt=""
    class="aero-water-b absolute top-[34%] left-[32%] w-72 sm:w-96 pointer-events-none z-0"
    style="opacity: 0.72;"
    draggable="false"
  />
  <img
    src="/assets/frutiger/water-1.png"
    alt=""
    class="aero-water-c absolute bottom-[14%] right-[10%] w-56 sm:w-72 pointer-events-none z-0"
    style="opacity: 0.62;"
    draggable="false"
  />

  <!-- 5 Full-Viewport Swimming Tropical Fish (Left->Right & Right->Left) -->
  <div class="aero-swim-ltr absolute top-[36%] left-0 pointer-events-none z-0" style="--swim-dur: 28s; --swim-delay: -6s;">
    <img src="/assets/frutiger/sealife-1.png" alt="" class="aero-swim-bob w-32 sm:w-44 pointer-events-none" style="opacity: 0.84; --bob-dur: 5.5s;" draggable="false" />
  </div>
  <div class="aero-swim-rtl absolute top-[50%] left-0 pointer-events-none z-0" style="--swim-dur: 34s; --swim-delay: -19s;">
    <img src="/assets/frutiger/sealife-2.png" alt="" class="aero-swim-bob-flip w-28 sm:w-36 pointer-events-none" style="opacity: 0.80; --bob-dur: 6.2s;" draggable="false" />
  </div>
  <div class="aero-swim-ltr absolute bottom-[22%] left-0 pointer-events-none z-0" style="--swim-dur: 24s; --swim-delay: -14s;">
    <img src="/assets/frutiger/sealife-3.png" alt="" class="aero-swim-bob w-36 sm:w-48 pointer-events-none" style="opacity: 0.88; --bob-dur: 4.8s;" draggable="false" />
  </div>
  <div class="aero-swim-rtl absolute bottom-[32%] left-0 pointer-events-none z-0" style="--swim-dur: 31s; --swim-delay: -4s;">
    <img src="/assets/frutiger/sealife-1.png" alt="" class="aero-swim-bob-flip w-24 sm:w-32 pointer-events-none" style="opacity: 0.72; --bob-dur: 5.9s;" draggable="false" />
  </div>
  <div class="aero-swim-ltr absolute bottom-[12%] left-0 pointer-events-none z-0" style="--swim-dur: 38s; --swim-delay: -27s;">
    <img src="/assets/frutiger/sealife-2.png" alt="" class="aero-swim-bob w-24 sm:w-30 pointer-events-none" style="opacity: 0.76; --bob-dur: 6.6s;" draggable="false" />
  </div>

  <!-- Daisy Grass Foreground + 2 Swaying Botanical Trees -->
  <img
    src="/assets/frutiger/foreground-1.png"
    alt=""
    class="aero-grass absolute bottom-0 inset-x-0 w-full max-h-48 sm:max-h-60 object-cover opacity-80 pointer-events-none z-0"
    draggable="false"
  />
  <img
    src="/assets/frutiger/leaf-1.png"
    alt=""
    class="aero-leaf-right absolute -bottom-4 right-[1%] w-48 sm:w-64 pointer-events-none z-0"
    style="opacity: 0.68;"
    draggable="false"
  />
  <img
    src="/assets/frutiger/leaf-1.png"
    alt=""
    class="aero-leaf-left absolute -bottom-6 left-[-2%] w-40 sm:w-56 pointer-events-none z-0"
    style="opacity: 0.54;"
    draggable="false"
  />

  <!-- 22 Multi-Axis Buoyant Bubbles -->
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
  .aero-skybox {
    animation: aeroSkyboxBreath 24s ease-in-out infinite alternate;
    will-change: transform;
  }

  .aero-ribbon {
    position: absolute;
    border-radius: 9999px;
    filter: blur(28px);
    mix-blend-mode: screen;
    will-change: transform;
  }

  .aero-ribbon-1 {
    top: 12%;
    left: -15%;
    width: 130vw;
    height: 160px;
    background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.72), rgba(217, 137, 158, 0.45), transparent);
    animation: aeroRibbonFloat 22s ease-in-out infinite alternate;
  }

  .aero-ribbon-2 {
    top: 52%;
    right: -15%;
    width: 125vw;
    height: 140px;
    background: linear-gradient(90deg, transparent, rgba(217, 137, 158, 0.42), rgba(255, 255, 255, 0.65), transparent);
    animation: aeroRibbonFloat 26s ease-in-out infinite alternate-reverse;
  }

  .aero-flare {
    position: absolute;
    mix-blend-mode: screen;
    opacity: var(--flare-opacity, 0.72);
    animation: aeroFlarePulse 18s ease-in-out infinite;
    will-change: transform, opacity;
  }

  .aero-cloud {
    position: absolute;
    mix-blend-mode: screen;
    animation: aeroCloudDrift var(--cloud-dur, 36s) ease-in-out infinite alternate;
    will-change: transform;
  }

  .aero-plane-a {
    animation: aeroPlaneSweep 32s linear -8s infinite;
    will-change: transform;
  }

  .aero-plane-b {
    animation: aeroPlaneSweep 44s linear -26s infinite;
    will-change: transform;
  }

  .aero-balloon {
    animation: aeroBalloonBob var(--bob-dur, 13s) ease-in-out var(--bob-delay, 0s) infinite;
    will-change: transform;
  }

  .aero-globe {
    animation: aeroGlobeFloat var(--globe-dur, 14s) ease-in-out infinite;
    will-change: transform;
  }

  .aero-dove {
    animation: aeroDoveGlide 26s linear -5s infinite;
    will-change: transform;
  }

  .aero-utopia {
    animation: aeroUtopiaFloat 12s ease-in-out infinite;
    will-change: transform;
  }

  .aero-butterfly-a {
    animation: aeroButterflyFig8A 9s ease-in-out infinite;
    will-change: transform;
  }

  .aero-butterfly-b {
    animation: aeroButterflyFig8B 11s ease-in-out -3s infinite;
    will-change: transform;
  }

  .aero-butterfly-c {
    animation: aeroButterflyFig8A 13s ease-in-out -6s infinite reverse;
    will-change: transform;
  }

  .aero-water-a {
    animation: aeroWaterDrift 12s ease-in-out infinite;
    will-change: transform;
  }

  .aero-water-b {
    animation: aeroWaterDrift 15s ease-in-out -4s infinite reverse;
    will-change: transform;
  }

  .aero-water-c {
    animation: aeroWaterDrift 13s ease-in-out -7s infinite;
    will-change: transform;
  }

  .aero-swim-ltr {
    animation: aeroSwimLtr var(--swim-dur, 28s) linear var(--swim-delay, 0s) infinite;
    will-change: transform;
  }

  .aero-swim-rtl {
    animation: aeroSwimRtl var(--swim-dur, 32s) linear var(--swim-delay, 0s) infinite;
    will-change: transform;
  }

  .aero-swim-bob {
    animation: aeroSwimBob var(--bob-dur, 5.5s) ease-in-out infinite;
    will-change: transform;
  }

  .aero-swim-bob-flip {
    animation: aeroSwimBobFlip var(--bob-dur, 6s) ease-in-out infinite;
    will-change: transform;
  }

  .aero-grass {
    animation: aeroGrassSway 14s ease-in-out infinite alternate;
    transform-origin: bottom center;
    will-change: transform;
  }

  .aero-leaf-right {
    animation: aeroLeafSway 11s ease-in-out infinite;
    transform-origin: bottom right;
    will-change: transform;
  }

  .aero-leaf-left {
    animation: aeroLeafSwayLeft 13s ease-in-out -4s infinite;
    transform-origin: bottom left;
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

  @keyframes aeroSkyboxBreath {
    0% { transform: scale(1) translate3d(0, 0, 0); }
    100% { transform: scale(1.06) translate3d(0, 6px, 0); }
  }

  @keyframes aeroRibbonFloat {
    0% { transform: translate3d(-3%, -12px, 0) rotate(-10deg); }
    100% { transform: translate3d(3%, 14px, 0) rotate(-7deg); }
  }

  @keyframes aeroFlarePulse {
    0%, 100% { opacity: calc(var(--flare-opacity, 0.72) * 0.78); transform: scale(0.97); }
    50% { opacity: var(--flare-opacity, 0.72); transform: scale(1.06); }
  }

  @keyframes aeroCloudDrift {
    0% { transform: translate3d(-2%, 0, 0); }
    100% { transform: translate3d(4%, 1.5%, 0); }
  }

  @keyframes aeroPlaneSweep {
    0% { transform: translate3d(-18vw, 6vh, 0) rotate(-4deg); }
    100% { transform: translate3d(118vw, -8vh, 0) rotate(-1deg); }
  }

  @keyframes aeroBalloonBob {
    0%, 100% { transform: translate3d(0, 0, 0) rotate(-2deg); }
    50% { transform: translate3d(10px, -18px, 0) rotate(2.5deg); }
  }

  @keyframes aeroGlobeFloat {
    0%, 100% { transform: translate3d(0, 0, 0) rotate(-2deg) scale(0.98); }
    50% { transform: translate3d(-4px, -10px, 0) rotate(2deg) scale(1.03); }
  }

  @keyframes aeroDoveGlide {
    0% { transform: translate3d(-16vw, 4vh, 0) rotate(-3deg); }
    50% { transform: translate3d(52vw, -3vh, 0) rotate(2deg); }
    100% { transform: translate3d(116vw, 2vh, 0) rotate(-2deg); }
  }

  @keyframes aeroUtopiaFloat {
    0%, 100% { transform: translate3d(0, 0, 0) scale(0.98); }
    50% { transform: translate3d(6px, -8px, 0) scale(1.02); }
  }

  @keyframes aeroButterflyFig8A {
    0%, 100% { transform: translate3d(0, 0, 0) rotate(-5deg) scale(0.97); }
    25% { transform: translate3d(18px, -16px, 0) rotate(6deg) scale(1.04); }
    50% { transform: translate3d(32px, 4px, 0) rotate(-3deg) scale(1); }
    75% { transform: translate3d(12px, 14px, 0) rotate(5deg) scale(0.98); }
  }

  @keyframes aeroButterflyFig8B {
    0%, 100% { transform: translate3d(0, 0, 0) rotate(4deg) scale(0.98); }
    33% { transform: translate3d(-22px, -14px, 0) rotate(-6deg) scale(1.05); }
    66% { transform: translate3d(-10px, 12px, 0) rotate(5deg) scale(0.96); }
  }

  @keyframes aeroWaterDrift {
    0%, 100% { transform: translate3d(0, 0, 0) scale(0.98); }
    50% { transform: translate3d(10px, -6px, 0) scale(1.03); }
  }

  @keyframes aeroSwimLtr {
    0% { transform: translate3d(-20vw, 0, 0); }
    100% { transform: translate3d(120vw, 0, 0); }
  }

  @keyframes aeroSwimRtl {
    0% { transform: translate3d(120vw, 0, 0); }
    100% { transform: translate3d(-20vw, 0, 0); }
  }

  @keyframes aeroSwimBob {
    0%, 100% { transform: translate3d(0, -10px, 0) rotate(-2deg); }
    50% { transform: translate3d(0, 10px, 0) rotate(2deg); }
  }

  @keyframes aeroSwimBobFlip {
    0%, 100% { transform: scaleX(-1) translate3d(0, -10px, 0) rotate(-2deg); }
    50% { transform: scaleX(-1) translate3d(0, 10px, 0) rotate(2deg); }
  }

  @keyframes aeroGrassSway {
    0% { transform: translate3d(-4px, 0, 0) scale(1.01); }
    100% { transform: translate3d(4px, 0, 0) scale(1.02); }
  }

  @keyframes aeroLeafSway {
    0%, 100% { transform: rotate(-1.5deg); }
    50% { transform: rotate(2.5deg); }
  }

  @keyframes aeroLeafSwayLeft {
    0%, 100% { transform: scaleX(-1) rotate(-1.5deg); }
    50% { transform: scaleX(-1) rotate(2.5deg); }
  }

  @keyframes aeroBubbleRise {
    0% { transform: translate3d(0, 115vh, 0); }
    100% { transform: translate3d(0, -25vh, 0); }
  }

  @keyframes aeroBubbleSway {
    0%, 100% { transform: translateX(-16px) rotate(-4deg) scale(0.95); }
    50% { transform: translateX(16px) rotate(4deg) scale(1.06); }
  }

  @media (prefers-reduced-motion: reduce) {
    .aero-skybox,
    .aero-ribbon,
    .aero-flare,
    .aero-cloud,
    .aero-plane-a,
    .aero-plane-b,
    .aero-balloon,
    .aero-globe,
    .aero-dove,
    .aero-utopia,
    .aero-butterfly-a,
    .aero-butterfly-b,
    .aero-butterfly-c,
    .aero-water-a,
    .aero-water-b,
    .aero-water-c,
    .aero-swim-ltr,
    .aero-swim-rtl,
    .aero-swim-bob,
    .aero-swim-bob-flip,
    .aero-grass,
    .aero-leaf-right,
    .aero-leaf-left,
    .aero-bubble-img {
      animation: none;
      transform: none;
    }

    .aero-plane-a { transform: translate3d(20vw, 0, 0); }
    .aero-plane-b { transform: translate3d(55vw, 0, 0); }
    .aero-dove { transform: translate3d(16vw, 0, 0); }
    .aero-swim-ltr { transform: translate3d(18vw, 0, 0); }
    .aero-swim-rtl { transform: translate3d(68vw, 0, 0); }
    .aero-swim-bob-flip { transform: scaleX(-1); }
    .aero-leaf-left { transform: scaleX(-1); }

    .aero-bubble-wrap {
      animation: none;
      transform: translate3d(0, var(--static-y, 35vh), 0);
    }
  }
</style>
