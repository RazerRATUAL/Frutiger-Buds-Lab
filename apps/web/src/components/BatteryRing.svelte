<script lang="ts">
  interface Props {
    label: string;
    percent: number | null;
    charging?: boolean;
    sublabel?: string;
    active?: boolean;
  }

  let { label, percent, charging = false, sublabel = '', active = false }: Props = $props();

  const clamped = $derived(percent === null ? 0 : Math.max(0, Math.min(100, percent)));

  const ringColor = $derived.by(() => {
    if (percent === null) return 'var(--ring-track)';
    if (charging) return 'var(--ring-charging)';
    if (clamped <= 15) return 'var(--ring-low)';
    if (clamped <= 40) return 'var(--ring-medium)';
    return 'var(--ring-high)';
  });
</script>

<div
  class={`aero-panel flex flex-col items-center justify-center rounded-2xl p-3 text-center transition-all ${active ? 'shadow-[0_0_22px_rgba(166,77,104,0.22)]' : ''}`}
>
  <div
    class="radial-progress bg-base-100/35 backdrop-blur-sm shadow-inner"
    style={`--value:${clamped}; --size:4.75rem; --thickness:6px; color:${ringColor};`}
    role="progressbar"
    aria-label={`${label} battery`}
    aria-valuenow={percent ?? 0}
    aria-valuemin={0}
    aria-valuemax={100}
  >
    <div class="flex flex-col items-center justify-center leading-none text-base-content">
      {#if charging}
        <svg viewBox="0 0 16 16" class="mb-0.5 h-3.5 w-3.5" style="color: var(--ring-charging);" aria-hidden="true">
          <path d="M9.5 1L3 9h4.5l-1 6L13 7H8.5l1-6z" fill="currentColor" />
        </svg>
      {/if}
      <span class="text-sm font-bold tabular-nums">
        {percent === null ? '—' : `${percent}%`}
      </span>
    </div>
  </div>

  <div class="mt-2 text-xs font-semibold tracking-wide">{label}</div>
  {#if sublabel}
    <div
      class="mt-0.5 text-[11px]"
      style={active ? 'color: var(--color-primary); font-weight: 500;' : 'opacity: 0.68;'}
    >
      {sublabel}
    </div>
  {/if}
</div>
