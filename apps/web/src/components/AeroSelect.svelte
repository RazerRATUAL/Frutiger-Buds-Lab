<script lang="ts">
  import { onDestroy } from 'svelte';

  export interface AeroSelectOption {
    value: number;
    label: string;
  }

  interface Props {
    value: number;
    options: AeroSelectOption[];
    disabled?: boolean;
    ariaLabel?: string;
    fullWidth?: boolean;
    onchange: (next: number) => void;
  }

  let {
    value,
    options,
    disabled = false,
    ariaLabel,
    fullWidth = true,
    onchange,
  }: Props = $props();

  let open = $state(false);
  let highlightedIndex = $state(0);
  let triggerEl: HTMLButtonElement | undefined = $state();
  let menuEl: HTMLDivElement | undefined = $state();
  let menuStyle = $state('');

  const selectedLabel = $derived(
    options.find((opt) => opt.value === value)?.label ?? options[0]?.label ?? '',
  );

  function portal(node: HTMLElement) {
    document.body.appendChild(node);
    return () => {
      node.remove();
    };
  }

  function updatePosition(): void {
    if (!triggerEl) return;
    const rect = triggerEl.getBoundingClientRect();
    const estHeight = Math.min(256, options.length * 36 + 16);
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const flipUp = spaceBelow < estHeight && spaceAbove > spaceBelow;
    const top = flipUp ? Math.max(8, rect.top - estHeight - 6) : rect.bottom + 6;
    const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
    const left = Math.min(Math.max(8, rect.left), maxLeft);
    menuStyle = `top: ${top}px; left: ${left}px; min-width: ${rect.width}px;`;
  }

  function openMenu(): void {
    if (disabled || options.length === 0) return;
    const idx = options.findIndex((o) => o.value === value);
    highlightedIndex = idx >= 0 ? idx : 0;
    updatePosition();
    open = true;
  }

  function closeMenu(): void {
    open = false;
  }

  function toggleMenu(): void {
    if (open) closeMenu();
    else openMenu();
  }

  function selectOption(opt: AeroSelectOption): void {
    if (opt.value !== value) {
      onchange(opt.value);
    }
    closeMenu();
    triggerEl?.focus();
  }

  function handleKeydown(e: KeyboardEvent): void {
    if (disabled) return;
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMenu();
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu();
      triggerEl?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      highlightedIndex = (highlightedIndex + 1) % options.length;
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      highlightedIndex = (highlightedIndex - 1 + options.length) % options.length;
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const opt = options[highlightedIndex];
      if (opt) selectOption(opt);
    }
  }

  function handleWindowPointerDown(e: PointerEvent): void {
    if (!open) return;
    const target = e.target as Node | null;
    if (target && (triggerEl?.contains(target) || menuEl?.contains(target))) return;
    closeMenu();
  }

  function handleWindowScroll(e: Event): void {
    if (!open) return;
    const target = e.target as Node | null;
    if (target && menuEl?.contains(target)) return;
    closeMenu();
  }

  function handleWindowResize(): void {
    if (open) closeMenu();
  }

  $effect(() => {
    if (!open || typeof window === 'undefined') return;
    window.addEventListener('pointerdown', handleWindowPointerDown, true);
    window.addEventListener('scroll', handleWindowScroll, true);
    window.addEventListener('resize', handleWindowResize);
    return () => {
      window.removeEventListener('pointerdown', handleWindowPointerDown, true);
      window.removeEventListener('scroll', handleWindowScroll, true);
      window.removeEventListener('resize', handleWindowResize);
    };
  });

  onDestroy(() => {
    open = false;
  });
</script>

<button
  bind:this={triggerEl}
  type="button"
  class={`aero-select-trigger ${fullWidth ? 'w-full' : 'min-w-36'}`}
  aria-haspopup="listbox"
  aria-expanded={open}
  aria-label={ariaLabel}
  {disabled}
  onclick={toggleMenu}
  onkeydown={handleKeydown}
>
  <span class="truncate">{selectedLabel}</span>
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2.2"
    stroke-linecap="round"
    stroke-linejoin="round"
    class={`shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
    aria-hidden="true"
  >
    <polyline points="6 9 12 15 18 9" />
  </svg>
</button>

{#if open}
  <div
    {@attach portal}
    bind:this={menuEl}
    role="listbox"
    aria-label={ariaLabel}
    class="aero-select-menu"
    style={menuStyle}
  >
    {#each options as opt, idx (opt.value)}
      <button
        type="button"
        role="option"
        aria-selected={opt.value === value}
        class={`aero-select-item ${opt.value === value ? 'aero-select-item-active' : idx === highlightedIndex ? 'bg-white/15' : ''}`}
        onclick={() => selectOption(opt)}
      >
        <span class="w-4 shrink-0 text-center text-xs" aria-hidden="true">
          {#if opt.value === value}✓{/if}
        </span>
        <span class="truncate">{opt.label}</span>
      </button>
    {/each}
  </div>
{/if}
