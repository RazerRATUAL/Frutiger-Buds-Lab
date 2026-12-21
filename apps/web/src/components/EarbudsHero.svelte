<script lang="ts">
  interface Props {
    connected: boolean;
    inEarLeft: boolean;
    inEarRight: boolean;
    ancMode: string;
  }

  let { connected, inEarLeft, inEarRight, ancMode }: Props = $props();

  const ancLabel = $derived.by(() => {
    if (!connected) return 'Standby';
    if (ancMode === 'cancellation') return 'ANC Active';
    if (ancMode === 'awareness') return 'Awareness';
    return 'ANC Off';
  });

  const ancPillClass = $derived.by(() => {
    if (!connected) return 'aero-pill-champagne';
    if (ancMode === 'cancellation') return 'aero-pill-rose';
    if (ancMode === 'awareness') return 'aero-pill-pistachio';
    return 'aero-pill-champagne';
  });
</script>

<div class="aero-stage flex flex-col items-center gap-3 overflow-hidden">
  <div class="relative flex items-center justify-center py-2">
    <img
      src="/assets/frutiger/flare-1.png"
      alt=""
      aria-hidden="true"
      class="pointer-events-none absolute h-52 w-52 max-w-none object-contain select-none"
      style="mix-blend-mode: screen; opacity: 0.4;"
      draggable="false"
    />
    <img
      src="/assets/casti.png"
      alt="HUAWEI FreeBuds Neo"
      class={`aero-float relative z-10 max-h-40 w-auto object-contain select-none drop-shadow-[0_14px_24px_rgba(102,56,70,0.22)] transition-opacity duration-300 ${connected ? 'opacity-100' : 'opacity-70 grayscale-[15%]'}`}
      draggable="false"
    />
  </div>

  <div class="relative z-10 flex flex-wrap items-center justify-center gap-2">
    <span class={`aero-status-pill ${inEarLeft ? 'aero-pill-pistachio' : 'aero-pill-champagne'}`}>
      <span class={`h-1.5 w-1.5 rounded-full ${inEarLeft ? 'bg-current' : 'bg-current opacity-45'}`}></span>
      L: {inEarLeft ? 'In Ear' : 'Out'}
    </span>

    <span class={`aero-status-pill ${ancPillClass}`}>
      <span class="h-1.5 w-1.5 rounded-full bg-current"></span>
      {ancLabel}
    </span>

    <span class={`aero-status-pill ${inEarRight ? 'aero-pill-pistachio' : 'aero-pill-champagne'}`}>
      <span class={`h-1.5 w-1.5 rounded-full ${inEarRight ? 'bg-current' : 'bg-current opacity-45'}`}></span>
      R: {inEarRight ? 'In Ear' : 'Out'}
    </span>
  </div>
</div>
