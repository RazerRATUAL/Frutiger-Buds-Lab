<script lang="ts">
  interface Props {
    bandsDb: number[];
  }

  let { bandsDb }: Props = $props();

  const W = 600;
  const H = 128;
  const PAD_X = 24;
  const PAD_Y = 16;

  const points = $derived.by(() => {
    const innerW = W - PAD_X * 2;
    const innerH = H - PAD_Y * 2;
    return Array.from({ length: 10 }, (_, i) => {
      const db = Math.max(-6, Math.min(6, bandsDb[i] ?? 0));
      const x = PAD_X + (i / 9) * innerW;
      const y = PAD_Y + ((6 - db) / 12) * innerH;
      return {
        x,
        y,
        leftPct: (x / W) * 100,
        topPct: (y / H) * 100,
        db,
      };
    });
  });

  const linePath = $derived.by(() => {
    if (points.length === 0) return '';
    let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[Math.max(0, i - 1)];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[Math.min(points.length - 1, i + 2)];
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;
      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return d;
  });

  const areaPath = $derived.by(() => {
    if (!linePath || points.length === 0) return '';
    const last = points[points.length - 1];
    const first = points[0];
    return `${linePath} L ${last.x.toFixed(1)} ${H} L ${first.x.toFixed(1)} ${H} Z`;
  });
</script>

<div class="relative overflow-hidden rounded-2xl border border-white/35 bg-white/10 p-2 backdrop-blur-[3px] shadow-inner">
  <div class="relative h-32 w-full">
    <svg viewBox={`0 0 ${W} ${H}`} class="h-full w-full" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="eqPearlRoseFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#D9899E" stop-opacity="0.38" />
          <stop offset="100%" stop-color="#D9899E" stop-opacity="0.0" />
        </linearGradient>
        <filter id="eqPearlRoseGlow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <!-- +6 dB, 0 dB, -6 dB translucent glass gridlines -->
      <line x1={PAD_X} y1={PAD_Y} x2={W - PAD_X} y2={PAD_Y} stroke="currentColor" stroke-opacity="0.18" stroke-dasharray="4 4" />
      <line x1={PAD_X} y1={H / 2} x2={W - PAD_X} y2={H / 2} stroke="currentColor" stroke-opacity="0.28" stroke-width="1.2" />
      <line x1={PAD_X} y1={H - PAD_Y} x2={W - PAD_X} y2={H - PAD_Y} stroke="currentColor" stroke-opacity="0.18" stroke-dasharray="4 4" />

      <path d={areaPath} fill="url(#eqPearlRoseFill)" />
      <path
        d={linePath}
        fill="none"
        stroke="#D9899E"
        stroke-width="3"
        stroke-linecap="round"
        filter="url(#eqPearlRoseGlow)"
      />
    </svg>

    {#each points as pt}
      <span
        class="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-white/95"
        style={`left: ${pt.leftPct}%; top: ${pt.topPct}%; background: linear-gradient(180deg, #FFF9F7 0%, #e5a3b7 48%, #cb718d 100%); box-shadow: 0 0 8px rgba(217, 137, 158, 0.55);`}
      ></span>
    {/each}
  </div>

  <div class="pointer-events-none absolute inset-y-2 left-2.5 flex flex-col justify-between text-[10px] font-medium text-base-content/75 tabular-nums">
    <span>+6 dB</span>
    <span>0 dB</span>
    <span>-6 dB</span>
  </div>
</div>
