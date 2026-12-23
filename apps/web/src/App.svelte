<script lang="ts">
  import {
    ANC_CYCLE_LABELS,
    BUILT_IN_EQ_LABELS,
    EQ_BAND_FREQUENCIES,
    FreeBudsClient,
    MockFreeBudsTransport,
    SWIPE_ACTION_LABELS,
    TAP_ACTION_LABELS,
    createInitialState,
    hexToBytes,
    type AncCancelLevel,
    type AncMode,
    type AwarenessLevel,
    type FreeBudsState,
    type SoundQualityPriority,
    type SpatialAudioEffect,
    type SpatialAudioMode,
  } from '@freebuds/protocol';
  import {
    WebSerialTransport,
    WsBridgeTransport,
    isWebSerialSupported,
  } from '@freebuds/transport-webserial';
  import { onDestroy, onMount } from 'svelte';
  import AeroBackdrop from './components/AeroBackdrop.svelte';
  import AeroSelect, { type AeroSelectOption } from './components/AeroSelect.svelte';
  import BatteryRing from './components/BatteryRing.svelte';
  import EarbudsHero from './components/EarbudsHero.svelte';
  import EqCurve from './components/EqCurve.svelte';

  const EQ_SLOT_OPTIONS: AeroSelectOption[] = [
    { value: 100, label: 'Earbud Slot 1' },
    { value: 101, label: 'Earbud Slot 2' },
    { value: 102, label: 'Earbud Slot 3' },
  ];

  const TAP_OPTIONS: AeroSelectOption[] = Object.entries(TAP_ACTION_LABELS).map(
    ([code, label]) => ({ value: Number(code), label }),
  );

  const ANC_CYCLE_OPTIONS: AeroSelectOption[] = Object.entries(ANC_CYCLE_LABELS).map(
    ([code, label]) => ({ value: Number(code), label }),
  );

  const SWIPE_OPTIONS: AeroSelectOption[] = Object.entries(SWIPE_ACTION_LABELS).map(
    ([code, label]) => ({ value: Number(code), label }),
  );

  type TabId = 'overview' | 'sound' | 'controls' | 'devices' | 'settings';
  type AeroTheme = 'frutiger-aero' | 'frutiger-dusk';

  interface LocalEqLibraryItem {
    name: string;
    bandsDb: number[];
    updatedAt: string;
  }

  const LOCAL_EQ_KEY = 'fbneo_local_eq_library';
  const THEME_KEY = 'fbneo_theme';
  const AUTO_CONNECT_KEY = 'fbneo_auto_connect';

  const ANC_LEVEL_META: Record<AncCancelLevel, { title: string; desc: string }> = {
    dynamic: { title: 'Dynamic', desc: 'Adapts automatically to your surroundings' },
    ultra: { title: 'Ultra', desc: 'Maximum suppression for flights & transit' },
    general: { title: 'General', desc: 'Balanced cancellation for offices & cafes' },
    cozy: { title: 'Cozy', desc: 'Gentle reduction for quiet rooms' },
  };

  const STAGE_META: Record<SpatialAudioEffect, { title: string; desc: string }> = {
    default: { title: 'Default', desc: 'Natural balanced stage' },
    theater: { title: 'Theater', desc: 'Wide room acoustics' },
    cinema: { title: 'Cinema', desc: 'Deep surround punch' },
    concert_hall: { title: 'Concert Hall', desc: 'Airy live resonance' },
  };

  const client = new FreeBudsClient(typeof localStorage !== 'undefined' ? localStorage : null);
  let fb: FreeBudsState = $state(createInitialState());
  let activeTab: TabId = $state('overview');
  let theme: AeroTheme = $state('frutiger-aero');
  let webSerialOk = $state(false);
  let busyAction = $state(false);
  let autoConnect = $state(true);
  let manualDisconnect = $state(false);

  // EQ editor state
  let eqBands = $state<number[]>([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  let eqSlotName = $state('My Custom EQ');
  let eqSlotId = $state(100);
  let localEqLibrary = $state<LocalEqLibraryItem[]>([]);

  // Debug console state
  let hideDiagnosticSpam = $state(true);
  let rawCmd = $state('0108');
  let rawParams = $state('1:,2:,3:');

  let unsub: (() => void) | null = null;
  let autoProbeTimer: ReturnType<typeof setInterval> | null = null;
  let autoConnectFailures = 0;

  function setAutoConnect(next: boolean): void {
    autoConnect = next;
    if (next) {
      manualDisconnect = false;
      autoConnectFailures = 0;
    }
    try {
      localStorage.setItem(AUTO_CONNECT_KEY, next ? '1' : '0');
    } catch {
      // ignore
    }
    if (next) {
      void probeBridgeAndAutoConnect();
    }
  }

  async function probeBridgeAndAutoConnect(): Promise<void> {
    if (
      !autoConnect ||
      manualDisconnect ||
      busyAction ||
      autoConnectFailures >= 3 ||
      fb.connection.status !== 'disconnected'
    ) {
      return;
    }
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    try {
      const res = await fetch('http://127.0.0.1:17420/health', {
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        btConnected?: boolean;
        rfcommCooldown?: boolean;
      };
      if (!data.btConnected) {
        autoConnectFailures = 0;
        return;
      }
      if (
        data.ok &&
        data.btConnected &&
        !data.rfcommCooldown &&
        !manualDisconnect &&
        fb.connection.status === 'disconnected'
      ) {
        busyAction = true;
        try {
          await client.connect(new WsBridgeTransport());
          autoConnectFailures = 0;
        } catch {
          autoConnectFailures += 1;
        } finally {
          busyAction = false;
        }
      }
    } catch {
      // Silent ignore when bridge isn't running or earbuds are sleeping in case
    } finally {
      clearTimeout(timer);
    }
  }

  function handleVisibilityChange(): void {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      autoConnectFailures = 0;
      void probeBridgeAndAutoConnect();
    }
  }

  function applyTheme(next: AeroTheme): void {
    theme = next;
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', next);
    }
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // ignore
    }
  }

  onMount(() => {
    webSerialOk = isWebSerialSupported();
    try {
      const savedTheme = localStorage.getItem(THEME_KEY);
      applyTheme(
        savedTheme === 'frutiger-dusk' || savedTheme === 'dark'
          ? 'frutiger-dusk'
          : 'frutiger-aero',
      );
    } catch {
      applyTheme('frutiger-aero');
    }

    unsub = client.subscribe((next) => {
      fb = next;
      const activeCustom = next.equalizer.customPresets.find(
        (p) => p.id === next.equalizer.activePresetId,
      );
      if (activeCustom) {
        eqBands = [...activeCustom.bandsDb];
        eqSlotName = activeCustom.name;
        eqSlotId = activeCustom.id;
      }
    });

    try {
      const savedAuto = localStorage.getItem(AUTO_CONNECT_KEY);
      autoConnect = savedAuto === null ? true : savedAuto === '1';
    } catch {
      autoConnect = true;
    }

    try {
      const saved = localStorage.getItem(LOCAL_EQ_KEY);
      if (saved) localEqLibrary = JSON.parse(saved);
    } catch {
      // ignore
    }

    void probeBridgeAndAutoConnect();
    autoProbeTimer = setInterval(() => {
      void probeBridgeAndAutoConnect();
    }, 15000);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
  });

  onDestroy(() => {
    if (autoProbeTimer) {
      clearInterval(autoProbeTimer);
      autoProbeTimer = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
    unsub?.();
    void client.disconnect();
  });

  const isConnected = $derived(fb.connection.status === 'connected');

  const statusTitle = $derived.by(() => {
    if (isConnected) return `Connected · ${fb.connection.transportName}`;
    if (fb.connection.status === 'busy_backoff') {
      return `Busy · Retry #${fb.connection.backoffAttempt}`;
    }
    if (fb.connection.status === 'connecting' || fb.connection.status === 'hydrating') {
      return 'Syncing NVRAM...';
    }
    return 'Disconnected';
  });

  const statusDotStyle = $derived.by(() => {
    if (isConnected) return 'background-color: var(--ring-high); box-shadow: 0 0 8px var(--ring-high);';
    if (
      fb.connection.status === 'busy_backoff' ||
      fb.connection.status === 'connecting' ||
      fb.connection.status === 'hydrating'
    ) {
      return 'background-color: var(--ring-charging); box-shadow: 0 0 8px var(--ring-charging);';
    }
    return 'background-color: var(--ring-medium); opacity: 0.55;';
  });

  async function runAction(fn: () => Promise<void>): Promise<void> {
    busyAction = true;
    try {
      await fn();
    } catch (err) {
      console.error(err);
    } finally {
      busyAction = false;
    }
  }

  function isLaptopName(name: string): boolean {
    return /ideapad|laptop|thinkpad|macbook|cachyos|linux|ubuntu|arch|windows|desktop|pc/i.test(
      name,
    );
  }

  function saveLocalEqLibrary(items: LocalEqLibraryItem[]): void {
    localEqLibrary = items;
    try {
      localStorage.setItem(LOCAL_EQ_KEY, JSON.stringify(items));
    } catch {
      // ignore
    }
  }

  function addToLocalLibrary(): void {
    const name = eqSlotName.trim() || 'Untitled EQ';
    const filtered = localEqLibrary.filter((x) => x.name !== name);
    saveLocalEqLibrary([
      { name, bandsDb: [...eqBands], updatedAt: new Date().toISOString() },
      ...filtered,
    ]);
  }

  function exportProfileJson(): void {
    const payload = {
      exportedAt: new Date().toISOString(),
      model: 'HUAWEI FreeBuds Neo',
      localEqLibrary,
      hardwareSnapshot: {
        anc: fb.anc,
        spatialAudio: fb.spatialAudio,
        features: fb.features,
        gestures: fb.gestures,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'freebuds-neo-profile.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importProfileJson(ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed.localEqLibrary)) {
        saveLocalEqLibrary(parsed.localEqLibrary);
      }
    } catch {
      // ignore
    }
    input.value = '';
  }

  async function sendRawDebug(): Promise<void> {
    const pairs: Array<[number, Uint8Array]> = [];
    for (const part of rawParams.split(',').map((s) => s.trim()).filter(Boolean)) {
      const [tStr, hexStr = ''] = part.split(':');
      const tag = parseInt(tStr, 10);
      if (!Number.isNaN(tag)) {
        pairs.push([tag, hexStr ? hexToBytes(hexStr) : new Uint8Array(0)]);
      }
    }
    await runAction(() => client.sendRaw(rawCmd.trim(), pairs));
  }

  const filteredLogs = $derived(
    hideDiagnosticSpam ? fb.debugLog.filter((l) => l.cmd !== '0A0D') : fb.debugLog,
  );
</script>

<div class="aero-canvas text-base-content">
  <AeroBackdrop />

  <!-- Top-Left Brand & Quick Connect Cluster -->
  <div class="fixed top-4 left-4 z-30 flex items-center gap-2.5">
    <div class="aero-logo-orb shrink-0">
      <img
        src="/assets/applogo.jpg"
        alt="FreeBuds Neo Logo"
        class="h-full w-full rounded-full object-cover"
      />
    </div>
    <h1
      class="text-sm font-bold tracking-tight sm:text-base"
      style="text-shadow: 0 1px 4px rgba(72, 20, 42, 0.55);"
    >
      FreeBuds Neo
    </h1>
    <span
      class="inline-block h-2 w-2 shrink-0 rounded-full transition-all"
      style={statusDotStyle}
      title={statusTitle}
      aria-label={statusTitle}
    ></span>

    {#if !isConnected}
      <button
        type="button"
        class="btn btn-xs sm:btn-sm aero-gel-btn aero-gel-btn-primary"
        disabled={busyAction}
        onclick={() => {
          manualDisconnect = false;
          autoConnectFailures = 0;
          void runAction(() => client.connect(new WsBridgeTransport()));
        }}
      >
        Connect
      </button>
      <button
        type="button"
        class="btn btn-xs sm:btn-sm aero-gel-btn"
        disabled={busyAction}
        onclick={() => runAction(() => client.connect(new MockFreeBudsTransport()))}
      >
        Demo
      </button>
    {/if}
  </div>

  <!-- Top-Right Theme Toggle -->
  <div class="fixed top-4 right-4 z-30">
    <button
      type="button"
      class="btn btn-sm btn-circle aero-gel-btn"
      aria-label="Toggle theme"
      title={theme === 'frutiger-aero' ? 'Switch to Dusk Rosé Theme' : 'Switch to Pearl Rose Theme'}
      onclick={() =>
        applyTheme(theme === 'frutiger-aero' ? 'frutiger-dusk' : 'frutiger-aero')}
    >
      {#if theme === 'frutiger-dusk'}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </svg>
      {:else}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>
      {/if}
    </button>
  </div>

  <main class="relative z-10 mx-auto max-w-5xl px-4 pt-16 pb-5 sm:px-6 lg:pt-5 lg:pb-7">

    {#if fb.connection.error}
      <div role="alert" class="alert aero-panel mb-4 rounded-2xl py-2.5 text-sm text-base-content">
        <span>{fb.connection.error}</span>
      </div>
    {/if}

    <!-- Shrink-Wrapped 5-Tab Navigation -->
    <nav class="mb-5 flex justify-center px-2 py-1" aria-label="Companion Sections">
      <div role="tablist" class="aero-panel aero-tabbar w-fit mx-auto">
        <button
          type="button"
          role="tab"
          class={`aero-tab ${activeTab === 'overview' ? 'aero-gel-btn-primary' : ''}`}
          onclick={() => (activeTab = 'overview')}
        >
          Overview
        </button>
        <button
          type="button"
          role="tab"
          class={`aero-tab ${activeTab === 'sound' ? 'aero-gel-btn-primary' : ''}`}
          onclick={() => (activeTab = 'sound')}
        >
          Sound
        </button>
        <button
          type="button"
          role="tab"
          class={`aero-tab ${activeTab === 'controls' ? 'aero-gel-btn-primary' : ''}`}
          onclick={() => (activeTab = 'controls')}
        >
          Gestures
        </button>
        <button
          type="button"
          role="tab"
          class={`aero-tab ${activeTab === 'devices' ? 'aero-gel-btn-primary' : ''}`}
          onclick={() => (activeTab = 'devices')}
        >
          Devices
        </button>
        <button
          type="button"
          role="tab"
          class={`aero-tab ${activeTab === 'settings' ? 'aero-gel-btn-primary' : ''}`}
          onclick={() => (activeTab = 'settings')}
        >
          Settings
        </button>
      </div>
    </nav>

    <!-- Tab Views -->
    {#if activeTab === 'overview'}
      <section class="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <!-- Earbuds Hero & Battery -->
        <div class="card aero-panel rounded-3xl">
          <div class="card-body gap-4 p-5">
            <h2 class="card-title text-base">HUAWEI FreeBuds Neo</h2>

            <EarbudsHero
              connected={isConnected}
              inEarLeft={fb.inEar.left}
              inEarRight={fb.inEar.right}
              ancMode={fb.anc.mode}
            />

            <div class="grid grid-cols-3 gap-2.5">
              <BatteryRing
                label="Left"
                percent={fb.battery.left}
                charging={fb.battery.leftCharging}
                active={fb.inEar.left}
                sublabel={fb.battery.leftCharging ? 'Charging' : fb.inEar.left ? 'In Ear' : 'Out of Ear'}
              />
              <BatteryRing
                label="Right"
                percent={fb.battery.right}
                charging={fb.battery.rightCharging}
                active={fb.inEar.right}
                sublabel={fb.battery.rightCharging ? 'Charging' : fb.inEar.right ? 'In Ear' : 'Out of Ear'}
              />
              <BatteryRing
                label="Case"
                percent={fb.battery.case}
                charging={fb.battery.caseCharging}
                sublabel={fb.battery.caseCharging ? 'Charging' : 'Ready'}
              />
            </div>
          </div>
        </div>

        <!-- Noise Control -->
        <div class="card aero-panel rounded-3xl">
          <div class="card-body gap-4 p-5">
            <h2 class="card-title text-base">Noise Control</h2>

            <div class="aero-segmented grid w-full grid-cols-3 gap-1">
              {#each ['cancellation', 'off', 'awareness'] as AncMode[] as mode}
                <button
                  type="button"
                  class={`btn h-auto flex-col gap-1 rounded-full border-0 py-3 ${fb.anc.mode === mode ? 'aero-gel-btn-primary' : 'aero-gel-btn'}`}
                  disabled={!isConnected || busyAction}
                  onclick={() => runAction(() => client.setAncMode(mode))}
                >
                  {#if mode === 'cancellation'}
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M12 3a9 9 0 0 0-9 9v4a3 3 0 0 0 3 3h1v-7H6a7 7 0 0 1 12 0h-1v7h1a3 3 0 0 0 3-3v-4a9 9 0 0 0-9-9z" />
                    </svg>
                    <span class="text-xs font-semibold">ANC</span>
                  {:else if mode === 'off'}
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <circle cx="12" cy="12" r="8" />
                      <line x1="8" y1="12" x2="16" y2="12" />
                    </svg>
                    <span class="text-xs font-semibold">Off</span>
                  {:else}
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M12 5v14M7 8v8M17 8v8M3 11v2M21 11v2" />
                    </svg>
                    <span class="text-xs font-semibold">Awareness</span>
                  {/if}
                </button>
              {/each}
            </div>

            {#if fb.anc.mode === 'cancellation'}
              <div>
                <div class="flex flex-wrap gap-2">
                  {#each ['dynamic', 'ultra', 'general', 'cozy'] as AncCancelLevel[] as lvl}
                    <button
                      type="button"
                      class={`btn btn-xs sm:btn-sm ${fb.anc.cancelLevel === lvl ? 'aero-gel-btn-primary' : 'aero-gel-btn'}`}
                      disabled={!isConnected || busyAction}
                      onclick={() => runAction(() => client.setAncCancelLevel(lvl))}
                    >
                      {ANC_LEVEL_META[lvl].title}
                    </button>
                  {/each}
                </div>
                <p class="mt-2 text-xs text-base-content/70">
                  {ANC_LEVEL_META[fb.anc.cancelLevel].desc}
                </p>
              </div>
            {:else if fb.anc.mode === 'awareness'}
              <div>
                <div class="flex flex-wrap gap-2">
                  {#each ['normal', 'voice_boost'] as AwarenessLevel[] as lvl}
                    <button
                      type="button"
                      class={`btn btn-xs sm:btn-sm ${fb.anc.awarenessLevel === lvl ? 'aero-gel-btn-primary' : 'aero-gel-btn'}`}
                      disabled={!isConnected || busyAction}
                      onclick={() => runAction(() => client.setAwarenessLevel(lvl))}
                    >
                      {lvl === 'voice_boost' ? 'Voice Boost' : 'Normal'}
                    </button>
                  {/each}
                </div>
                <p class="mt-2 text-xs text-base-content/70">
                  {fb.anc.awarenessLevel === 'voice_boost'
                    ? 'Enhances nearby human voices while keeping ambient sound clear'
                    : 'Hear your surroundings naturally without removing earbuds'}
                </p>
              </div>
            {/if}

            <div class="divider my-0 opacity-20"></div>

            <div class="space-y-3">
              <div class="flex items-center justify-between gap-3">
                <div>
                  <div class="text-sm font-medium">Conversation Awareness</div>
                  <div class="text-xs text-base-content/65">
                    Lowers media & enables Awareness when speaking
                  </div>
                </div>
                <input
                  type="checkbox"
                  class="toggle aero-toggle"
                  checked={fb.features.conversationAwareness}
                  disabled={!isConnected || busyAction}
                  aria-label="Conversation Awareness"
                  onchange={(e) =>
                    runAction(() =>
                      client.setConversationAwareness((e.target as HTMLInputElement).checked),
                    )}
                />
              </div>

              <div class="flex items-center justify-between gap-3">
                <div>
                  <div class="text-sm font-medium">Single-Bud ANC</div>
                  <div class="text-xs text-base-content/65">
                    Allow noise cancellation with one earbud
                  </div>
                </div>
                <input
                  type="checkbox"
                  class="toggle aero-toggle"
                  checked={fb.features.singleBudAnc}
                  disabled={!isConnected || busyAction}
                  aria-label="Single-Bud ANC"
                  onchange={(e) =>
                    runAction(() =>
                      client.setSingleBudAnc((e.target as HTMLInputElement).checked),
                    )}
                />
              </div>
            </div>
          </div>
        </div>
      </section>
    {:else if activeTab === 'sound'}
      <section class="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <!-- 10-Band EQ -->
        <div class="card aero-panel rounded-3xl lg:col-span-2">
          <div class="card-body gap-4 p-5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="card-title text-base">HUAWEI Sound · 10-Band Equalizer</h2>
              <div class="flex items-center gap-2">
                <button type="button" class="btn btn-xs sm:btn-sm aero-gel-btn" onclick={exportProfileJson}>
                  Export JSON
                </button>
                <label class="btn btn-xs sm:btn-sm aero-gel-btn cursor-pointer">
                  Import JSON
                  <input type="file" accept=".json" onchange={importProfileJson} class="hidden" />
                </label>
              </div>
            </div>

            <div class="flex flex-wrap gap-2">
              {#each fb.equalizer.availableBuiltInIds as pid}
                <button
                  type="button"
                  class={`btn btn-xs sm:btn-sm ${fb.equalizer.activePresetId === pid ? 'aero-gel-btn-primary' : 'aero-gel-btn'}`}
                  disabled={!isConnected || busyAction}
                  onclick={() => runAction(() => client.setEqualizerPreset(pid))}
                >
                  {BUILT_IN_EQ_LABELS[pid] ?? `Preset ${pid}`}
                </button>
              {/each}
              {#each fb.equalizer.customPresets as cp}
                <button
                  type="button"
                  class={`btn btn-xs sm:btn-sm ${fb.equalizer.activePresetId === cp.id ? 'aero-gel-btn-primary' : 'aero-gel-btn'}`}
                  disabled={!isConnected || busyAction}
                  onclick={() => runAction(() => client.setEqualizerPreset(cp.id))}
                >
                  ★ {cp.name}
                </button>
              {/each}
            </div>

            <EqCurve bandsDb={eqBands} />

            <div class="grid grid-cols-5 gap-2 py-2 sm:grid-cols-10">
              {#each EQ_BAND_FREQUENCIES as freq, idx}
                <div class="flex flex-col items-center gap-1.5">
                  <span class="text-[11px] font-semibold text-base-content tabular-nums">
                    {eqBands[idx] > 0 ? `+${eqBands[idx]}` : eqBands[idx]}
                  </span>
                  <input
                    type="range"
                    min="-6"
                    max="6"
                    step="0.5"
                    class="eq-vertical-range"
                    aria-label={`${freq} band gain`}
                    bind:value={eqBands[idx]}
                  />
                  <span class="text-[11px] text-base-content/70">{freq}</span>
                </div>
              {/each}
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <input
                type="text"
                class="input input-sm rounded-full border border-white/45 bg-white/15 backdrop-blur-sm shadow-sm"
                bind:value={eqSlotName}
                placeholder="Preset name"
              />
              <AeroSelect
                value={eqSlotId}
                options={EQ_SLOT_OPTIONS}
                fullWidth={false}
                ariaLabel="Earbud EQ slot"
                onchange={(v) => (eqSlotId = v)}
              />
              <button
                type="button"
                class="btn btn-sm aero-gel-btn aero-gel-btn-primary"
                disabled={!isConnected || busyAction}
                onclick={() => runAction(() => client.saveCustomEq(eqSlotId, eqSlotName, eqBands))}
              >
                Save to Earbuds
              </button>
              <button type="button" class="btn btn-sm aero-gel-btn" onclick={addToLocalLibrary}>
                Save to Library
              </button>
              <button
                type="button"
                class="btn btn-sm aero-gel-btn"
                onclick={() => (eqBands = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0])}
              >
                Flat
              </button>
              {#if fb.equalizer.customPresets.some((p) => p.id === eqSlotId)}
                <button
                  type="button"
                  class="btn btn-sm aero-btn-berry"
                  disabled={!isConnected || busyAction}
                  onclick={() =>
                    runAction(() => client.deleteCustomEq(eqSlotId, eqSlotName, eqBands))}
                >
                  Delete Slot
                </button>
              {/if}
            </div>

            {#if localEqLibrary.length > 0}
              <div class="pt-1">
                <div class="mb-1.5 text-xs text-base-content/70">Local Named EQ Library:</div>
                <div class="flex flex-wrap gap-2">
                  {#each localEqLibrary as item}
                    <button
                      type="button"
                      class="btn btn-xs aero-gel-btn"
                      onclick={() => {
                        eqSlotName = item.name;
                        eqBands = [...item.bandsDb];
                      }}
                    >
                      {item.name}
                    </button>
                  {/each}
                </div>
              </div>
            {/if}
          </div>
        </div>

        <!-- Spatial Audio -->
        <div class="card aero-panel rounded-3xl">
          <div class="card-body gap-3.5 p-5">
            <h2 class="card-title text-base">Spatial Audio</h2>
            <div class="aero-segmented grid w-full grid-cols-3 gap-1">
              {#each ['off', 'fixed', 'head_tracking'] as SpatialAudioMode[] as m}
                <button
                  type="button"
                  class={`btn btn-sm rounded-full border-0 ${fb.spatialAudio.mode === m ? 'aero-gel-btn-primary' : 'aero-gel-btn'}`}
                  disabled={!isConnected || busyAction}
                  onclick={() => runAction(() => client.setSpatialAudioMode(m))}
                >
                  {m === 'off' ? 'Off' : m === 'fixed' ? 'Fixed' : 'Head Tracked'}
                </button>
              {/each}
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              {#each ['default', 'theater', 'cinema', 'concert_hall'] as SpatialAudioEffect[] as eff}
                <button
                  type="button"
                  class={`aero-panel aero-option-card flex flex-col items-start rounded-2xl p-3 text-left ${fb.spatialAudio.effect === eff ? 'aero-option-card-active' : ''}`}
                  disabled={!isConnected || busyAction}
                  onclick={() => runAction(() => client.setSpatialAudioEffect(eff))}
                >
                  <strong class="text-sm">{STAGE_META[eff].title}</strong>
                  <span class={`mt-0.5 text-xs ${fb.spatialAudio.effect === eff ? 'text-white/90' : 'text-base-content/70'}`}>{STAGE_META[eff].desc}</span>
                </button>
              {/each}
            </div>
          </div>
        </div>

        <!-- Audio Quality Priority -->
        <div class="card aero-panel rounded-3xl">
          <div class="card-body gap-3.5 p-5">
            <h2 class="card-title text-base">Audio Quality Priority</h2>
            <div class="grid grid-cols-1 gap-2.5">
              {#each ['sound_quality_ldac', 'connection_priority'] as SoundQualityPriority[] as pref}
                <button
                  type="button"
                  class={`aero-panel aero-option-card flex flex-col items-start rounded-2xl p-3.5 text-left ${fb.features.soundQualityPriority === pref ? 'aero-option-card-active' : ''}`}
                  disabled={!isConnected || busyAction}
                  onclick={() => runAction(() => client.setSoundQualityPriority(pref))}
                >
                  <strong class="text-sm">
                    {pref === 'sound_quality_ldac'
                      ? 'Prioritize Sound Quality (LDAC)'
                      : 'Prioritize Connection Quality (AAC/SBC)'}
                  </strong>
                  <span class={`mt-0.5 text-xs ${fb.features.soundQualityPriority === pref ? 'text-white/90' : 'text-base-content/70'}`}>
                    {pref === 'sound_quality_ldac'
                      ? 'Up to 990 kbps high-res audio (native on Linux PipeWire)'
                      : 'Maximum stability in crowded RF environments'}
                  </span>
                </button>
              {/each}
            </div>
          </div>
        </div>
      </section>
    {:else if activeTab === 'controls'}
      <section class="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div class="card aero-panel rounded-3xl">
          <div class="card-body gap-3 p-5">
            <h2 class="card-title text-base">Tap Gestures</h2>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-center">
              <span class="text-sm font-medium">Double-Tap Left</span>
              <AeroSelect
                value={fb.gestures.doubleTapLeft}
                options={TAP_OPTIONS}
                disabled={!isConnected || busyAction}
                ariaLabel="Double-Tap Left"
                onchange={(v) => runAction(() => client.setDoubleTap('left', v))}
              />

              <span class="text-sm font-medium">Double-Tap Right</span>
              <AeroSelect
                value={fb.gestures.doubleTapRight}
                options={TAP_OPTIONS}
                disabled={!isConnected || busyAction}
                ariaLabel="Double-Tap Right"
                onchange={(v) => runAction(() => client.setDoubleTap('right', v))}
              />

              <span class="text-sm font-medium">Triple-Tap Left</span>
              <AeroSelect
                value={fb.gestures.tripleTapLeft}
                options={TAP_OPTIONS}
                disabled={!isConnected || busyAction}
                ariaLabel="Triple-Tap Left"
                onchange={(v) => runAction(() => client.setTripleTap('left', v))}
              />

              <span class="text-sm font-medium">Triple-Tap Right</span>
              <AeroSelect
                value={fb.gestures.tripleTapRight}
                options={TAP_OPTIONS}
                disabled={!isConnected || busyAction}
                ariaLabel="Triple-Tap Right"
                onchange={(v) => runAction(() => client.setTripleTap('right', v))}
              />
            </div>
          </div>
        </div>

        <div class="card aero-panel rounded-3xl">
          <div class="card-body gap-3 p-5">
            <h2 class="card-title text-base">Press & Hold / Swipe</h2>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-center">
              <span class="text-sm font-medium">Press & Hold Left</span>
              <AeroSelect
                value={fb.gestures.longTapLeft}
                options={TAP_OPTIONS}
                disabled={!isConnected || busyAction}
                ariaLabel="Press & Hold Left"
                onchange={(v) => runAction(() => client.setLongTap('left', v))}
              />

              <span class="text-sm font-medium">Press & Hold Right</span>
              <AeroSelect
                value={fb.gestures.longTapRight}
                options={TAP_OPTIONS}
                disabled={!isConnected || busyAction}
                ariaLabel="Press & Hold Right"
                onchange={(v) => runAction(() => client.setLongTap('right', v))}
              />

              <span class="text-sm font-medium">ANC Cycle (Left)</span>
              <AeroSelect
                value={fb.gestures.ancCycleLeft}
                options={ANC_CYCLE_OPTIONS}
                disabled={!isConnected || busyAction}
                ariaLabel="ANC Cycle (Left)"
                onchange={(v) => runAction(() => client.setAncCycle('left', v))}
              />

              <span class="text-sm font-medium">Stem Swipe</span>
              <AeroSelect
                value={fb.gestures.swipe}
                options={SWIPE_OPTIONS}
                disabled={!isConnected || busyAction}
                ariaLabel="Stem Swipe"
                onchange={(v) => runAction(() => client.setSwipeGesture(v))}
              />
            </div>
          </div>
        </div>
      </section>
    {:else if activeTab === 'devices'}
      <section class="card aero-panel rounded-3xl">
        <div class="card-body gap-4 p-5">
          <div class="flex items-center justify-between gap-3">
            <div>
              <h2 class="card-title text-base">Dual-Device Connection (Multipoint)</h2>
              <p class="text-xs text-base-content/70">Stay connected to two devices simultaneously</p>
            </div>
            <input
              type="checkbox"
              class="toggle aero-toggle"
              checked={fb.dualConnect.enabled}
              disabled={!isConnected || busyAction}
              aria-label="Dual-Device Connection"
              onchange={(e) =>
                runAction(() =>
                  client.setDualConnectEnabled((e.target as HTMLInputElement).checked),
                )}
            />
          </div>

          <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
            {#each fb.dualConnect.devices as dev}
              <div class="aero-panel rounded-2xl p-4">
                <div class="flex items-start justify-between gap-2">
                  <div class="flex items-center gap-3">
                    <div class="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 text-base-content">
                      {#if isLaptopName(dev.name)}
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                          <rect x="3" y="4" width="18" height="12" rx="2" />
                          <path d="M2 20h20" />
                        </svg>
                      {:else}
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                          <rect x="7" y="2" width="10" height="20" rx="2" />
                          <line x1="12" y1="18" x2="12" y2="18.01" />
                        </svg>
                      {/if}
                    </div>
                    <div>
                      <strong class="text-sm">{dev.name}</strong>
                      <div class="font-mono text-xs text-base-content/65">
                        {dev.mac.match(/.{1,2}/g)?.join(':').toUpperCase()}
                      </div>
                    </div>
                  </div>
                  {#if dev.preferred}
                    <span class="aero-status-pill aero-pill-rose">Preferred</span>
                  {/if}
                </div>

                <div class="mt-3 flex flex-wrap items-center gap-2">
                  <span class={`aero-status-pill ${dev.connected ? 'aero-pill-pistachio' : 'aero-pill-champagne'}`}>
                    <span class="h-1.5 w-1.5 rounded-full bg-current"></span>
                    {dev.playing ? 'Playing' : dev.connected ? 'Connected' : 'Standby'}
                  </span>
                  {#if !dev.preferred}
                    <button
                      type="button"
                      class="btn btn-xs aero-gel-btn"
                      disabled={!isConnected || busyAction}
                      onclick={() => runAction(() => client.setPreferredDevice(dev.mac))}
                    >
                      Set Preferred
                    </button>
                  {/if}
                  <button
                    type="button"
                    class="btn btn-xs aero-gel-btn"
                    disabled={!isConnected || busyAction}
                    onclick={() =>
                      runAction(() =>
                        client.execDualConnectAction(dev.connected ? 'disconnect' : 'connect', dev.mac),
                      )}
                  >
                    {dev.connected ? 'Disconnect' : 'Connect'}
                  </button>
                  <button
                    type="button"
                    class="btn btn-xs aero-btn-berry"
                    disabled={!isConnected || busyAction}
                    onclick={() => runAction(() => client.execDualConnectAction('unpair', dev.mac))}
                  >
                    Forget
                  </button>
                </div>
              </div>
            {/each}
          </div>
        </div>
      </section>
    {:else if activeTab === 'settings'}
      <section class="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <!-- Smart Features -->
        <div class="card aero-panel rounded-3xl">
          <div class="card-body gap-4 p-5">
            <h2 class="card-title text-base">Smart Features</h2>

            <div class="flex items-center justify-between gap-3">
              <div>
                <div class="text-sm font-medium">Smart Wear Detection</div>
                <div class="text-xs text-base-content/65">
                  Auto-pause when removed, resume when reinserted
                </div>
              </div>
              <input
                type="checkbox"
                class="toggle aero-toggle"
                checked={fb.features.wearDetection}
                disabled={!isConnected || busyAction}
                aria-label="Smart Wear Detection"
                onchange={(e) =>
                  runAction(() =>
                    client.setWearDetection((e.target as HTMLInputElement).checked),
                  )}
              />
            </div>

            <div class="flex items-center justify-between gap-3">
              <div>
                <div class="text-sm font-medium">Low-Latency Game Mode</div>
                <div class="text-xs text-base-content/65">
                  Ultra-low ~8 ms wireless audio sync
                </div>
              </div>
              <input
                type="checkbox"
                class="toggle aero-toggle"
                checked={fb.features.lowLatency}
                disabled={!isConnected || busyAction}
                aria-label="Low-Latency Game Mode"
                onchange={(e) =>
                  runAction(() =>
                    client.setLowLatency((e.target as HTMLInputElement).checked),
                  )}
              />
            </div>

            <div class="divider my-0 opacity-20"></div>

            <div>
              <div class="text-sm font-medium">Voice Prompt Language</div>
              <div class="mb-2 text-xs text-base-content/65">Earbud spoken status locale</div>
              <div class="flex flex-wrap gap-2">
                {#each fb.voiceLanguage.available as loc}
                  <button
                    type="button"
                    class={`btn btn-xs sm:btn-sm ${fb.voiceLanguage.current === loc ? 'aero-gel-btn-primary' : 'aero-gel-btn'}`}
                    disabled={!isConnected || busyAction}
                    onclick={() => runAction(() => client.setVoiceLanguage(loc))}
                  >
                    {loc}
                  </button>
                {/each}
              </div>
            </div>
          </div>
        </div>

        <!-- Connection & Device -->
        <div class="card aero-panel rounded-3xl">
          <div class="card-body gap-3.5 p-5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="card-title text-base">Connection & Device</h2>
              <span class={`aero-status-pill ${isConnected ? 'aero-pill-pistachio' : 'aero-pill-champagne'}`}>
                <span class="h-1.5 w-1.5 rounded-full bg-current"></span>
                {isConnected ? fb.connection.transportName : statusTitle}
              </span>
            </div>

            {#if fb.connection.syncNote}
              <p class="rounded-2xl border border-white/35 bg-primary/25 px-3 py-2 text-xs text-base-content backdrop-blur-sm">
                {fb.connection.syncNote}
              </p>
            {/if}

            <div class="flex flex-wrap items-center gap-2">
              {#if !isConnected}
                <button
                  type="button"
                  class="btn btn-xs sm:btn-sm aero-gel-btn aero-gel-btn-primary"
                  disabled={busyAction}
                  onclick={() => {
                    manualDisconnect = false;
                    void runAction(() => client.connect(new WsBridgeTransport()));
                  }}
                >
                  Local Bridge
                </button>
                {#if webSerialOk}
                  <button
                    type="button"
                    class="btn btn-xs sm:btn-sm aero-gel-btn"
                    disabled={busyAction}
                    onclick={() => {
                      manualDisconnect = false;
                      void runAction(() => client.connect(new WebSerialTransport()));
                    }}
                  >
                    Web Serial
                  </button>
                {/if}
                <button
                  type="button"
                  class="btn btn-xs sm:btn-sm aero-gel-btn"
                  disabled={busyAction}
                  onclick={() => runAction(() => client.connect(new MockFreeBudsTransport()))}
                >
                  Demo Mode
                </button>
              {:else}
                <button
                  type="button"
                  class="btn btn-xs sm:btn-sm aero-gel-btn"
                  disabled={busyAction}
                  onclick={() => runAction(() => client.hydrateAll())}
                >
                  Sync Now
                </button>
                <button
                  type="button"
                  class="btn btn-xs sm:btn-sm aero-btn-berry"
                  onclick={() => {
                    manualDisconnect = true;
                    void client.disconnect();
                  }}
                >
                  Disconnect
                </button>
              {/if}
            </div>

            <div class="flex items-center justify-between gap-3 pt-1">
              <div>
                <div class="text-sm font-medium">Auto-Connect & Reconnect</div>
                <div class="text-xs text-base-content/65">
                  Automatically connect when earbuds power on
                </div>
              </div>
              <input
                type="checkbox"
                class="toggle aero-toggle"
                checked={autoConnect}
                aria-label="Auto-Connect & Reconnect"
                onchange={(e) => setAutoConnect((e.target as HTMLInputElement).checked)}
              />
            </div>

            <div class="divider my-0 opacity-20"></div>

            <div class="overflow-x-auto">
              <table class="table table-sm">
                <tbody>
                  <tr>
                    <td class="text-base-content/70">Model</td>
                    <td class="font-medium">{fb.deviceInfo.modelId}</td>
                  </tr>
                  <tr>
                    <td class="text-base-content/70">Firmware</td>
                    <td class="font-mono text-xs">{fb.deviceInfo.firmwareVersion}</td>
                  </tr>
                  <tr>
                    <td class="text-base-content/70">Hardware</td>
                    <td class="font-mono text-xs">{fb.deviceInfo.hardwareVersion}</td>
                  </tr>
                  <tr>
                    <td class="text-base-content/70">Primary MAC</td>
                    <td class="font-mono text-xs">{fb.deviceInfo.primaryMac}</td>
                  </tr>
                  <tr>
                    <td class="text-base-content/70">Case Serial</td>
                    <td class="font-mono text-xs">{fb.deviceInfo.caseSerial}</td>
                  </tr>
                  <tr>
                    <td class="text-base-content/70">Bud Serials</td>
                    <td class="font-mono text-xs">{fb.deviceInfo.earbudSerials}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p class="text-xs text-base-content/65">
              OTA firmware flashing is excluded for hardware safety. Find My Earbuds ringing will be
              added once the Huawei-specific ring command is captured.
            </p>
          </div>
        </div>

        <!-- Collapsed Developer Tools -->
        <details class="aero-panel rounded-3xl p-4 lg:col-span-2">
          <summary class="cursor-pointer list-none text-sm font-semibold text-base-content/85 select-none">
            Developer Tools · 0x5A Protocol Debug Console ({filteredLogs.length})
          </summary>

          <div class="mt-4 flex flex-col gap-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs text-base-content/70">Send raw 0x5A frames or inspect NVRAM logs</span>
              <label class="flex cursor-pointer items-center gap-2 text-xs text-base-content/75">
                <span>Hide 0x0A0D logs</span>
                <input
                  type="checkbox"
                  class="toggle aero-toggle toggle-sm"
                  checked={hideDiagnosticSpam}
                  aria-label="Hide 0x0A0D logs"
                  onchange={(e) => (hideDiagnosticSpam = (e.target as HTMLInputElement).checked)}
                />
              </label>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <input
                type="text"
                class="input input-sm w-28 border-0 bg-white/15 backdrop-blur-sm font-mono shadow-sm"
                bind:value={rawCmd}
                placeholder="CMD (0108)"
              />
              <input
                type="text"
                class="input input-sm min-w-48 flex-1 border-0 bg-white/15 backdrop-blur-sm font-mono shadow-sm"
                bind:value={rawParams}
                placeholder="TLVs: tag:hex,tag:hex"
              />
              <button
                type="button"
                class="btn btn-sm aero-gel-btn aero-gel-btn-primary"
                disabled={!isConnected || busyAction}
                onclick={sendRawDebug}
              >
                Send Frame
              </button>
            </div>

            <div class="mockup-code max-h-80 overflow-y-auto border border-white/25 bg-white/10 text-xs backdrop-blur-sm shadow-inner">
              {#if filteredLogs.length === 0}
                <pre data-prefix="$"><code>No frames captured yet.</code></pre>
              {:else}
                {#each filteredLogs as entry (entry.id)}
                  <pre data-prefix={entry.dir}><code class={entry.dir === 'TX' ? 'text-base-content' : 'text-base-content/75'}>[{entry.ts}] 0x{entry.cmd}{#if entry.tlvs.length > 0} TLVs=[{entry.tlvs.map((t) => `${t.tag}:${t.hex}`).join(', ')}]{/if} <span class="opacity-65">RAW={entry.rawHex}</span></code></pre>
                {/each}
              {/if}
            </div>
          </div>
        </details>
      </section>
    {/if}
  </main>
</div>
