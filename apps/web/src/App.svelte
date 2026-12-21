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

  type TabId = 'overview' | 'sound' | 'controls' | 'multipoint' | 'smart' | 'debug';

  interface LocalEqLibraryItem {
    name: string;
    bandsDb: number[];
    updatedAt: string;
  }

  const LOCAL_EQ_KEY = 'fbneo_local_eq_library';

  const client = new FreeBudsClient(typeof localStorage !== 'undefined' ? localStorage : null);
  let fb: FreeBudsState = $state(createInitialState());
  let activeTab: TabId = $state('overview');
  let webSerialOk = $state(false);
  let busyAction = $state(false);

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

  onMount(() => {
    webSerialOk = isWebSerialSupported();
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
      const saved = localStorage.getItem(LOCAL_EQ_KEY);
      if (saved) localEqLibrary = JSON.parse(saved);
    } catch {
      // ignore
    }
  });

  onDestroy(() => {
    unsub?.();
  });

  const isConnected = $derived(fb.connection.status === 'connected');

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

  async function connectBridge(): Promise<void> {
    await runAction(() => client.connect(new WsBridgeTransport()));
  }

  async function connectWebSerial(): Promise<void> {
    await runAction(() => client.connect(new WebSerialTransport()));
  }

  async function connectDemo(): Promise<void> {
    await runAction(() => client.connect(new MockFreeBudsTransport()));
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
      // ignore invalid json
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

<main class="shell">
  <header class="topbar">
    <div class="brand">
      <h1>HUAWEI FreeBuds Neo Companion</h1>
      <p>
        {#if isConnected}
          <span class="pill ok">Connected · {fb.connection.transportName}</span>
          <span class="mono" style="margin-left: 8px;">{fb.deviceInfo.firmwareVersion}</span>
        {:else if fb.connection.status === 'busy_backoff'}
          <span class="pill warn">Channel Busy (Retry #{fb.connection.backoffAttempt})</span>
        {:else if fb.connection.status === 'connecting' || fb.connection.status === 'hydrating'}
          <span class="pill warn">Connecting & syncing NVRAM...</span>
        {:else}
          <span class="pill">Disconnected</span>
        {/if}
      </p>
    </div>

    <div class="actions">
      {#if !isConnected}
        <button class="primary" onclick={connectBridge} disabled={busyAction}>
          Connect (Local Bridge)
        </button>
        {#if webSerialOk}
          <button onclick={connectWebSerial} disabled={busyAction}>Web Serial (Chrome)</button>
        {/if}
        <button onclick={connectDemo} disabled={busyAction}>Try Demo Mode</button>
      {:else}
        <button onclick={() => runAction(() => client.hydrateAll())} disabled={busyAction}>
          Sync Now
        </button>
        <button class="danger" onclick={() => client.disconnect()}>Disconnect</button>
      {/if}
    </div>
  </header>

  {#if fb.connection.syncNote}
    <div class="banner sync">{fb.connection.syncNote}</div>
  {/if}
  {#if fb.connection.error}
    <div class="banner error">{fb.connection.error}</div>
  {/if}

  <nav class="tabs">
    <button class:active={activeTab === 'overview'} onclick={() => (activeTab = 'overview')}>
      Overview
    </button>
    <button class:active={activeTab === 'sound'} onclick={() => (activeTab = 'sound')}>
      Sound & EQ
    </button>
    <button class:active={activeTab === 'controls'} onclick={() => (activeTab = 'controls')}>
      Gestures
    </button>
    <button class:active={activeTab === 'multipoint'} onclick={() => (activeTab = 'multipoint')}>
      Multipoint ({fb.dualConnect.devices.length})
    </button>
    <button class:active={activeTab === 'smart'} onclick={() => (activeTab = 'smart')}>
      Smart & Device
    </button>
    <button class:active={activeTab === 'debug'} onclick={() => (activeTab = 'debug')}>
      Debug Console ({filteredLogs.length})
    </button>
  </nav>

  {#if activeTab === 'overview'}
    <section class="grid">
      <div class="card">
        <h2>Battery & Wear State</h2>
        <div class="battery-row">
          <div class="bat-box">
            <div class="bat-sub">Left Bud</div>
            <div class="bat-val">{fb.battery.left ?? '—'}%</div>
            <div class="bat-sub">
              {fb.battery.leftCharging ? 'Charging' : fb.inEar.left ? 'In Ear' : 'Out of Ear'}
            </div>
          </div>
          <div class="bat-box">
            <div class="bat-sub">Right Bud</div>
            <div class="bat-val">{fb.battery.right ?? '—'}%</div>
            <div class="bat-sub">
              {fb.battery.rightCharging ? 'Charging' : fb.inEar.right ? 'In Ear' : 'Out of Ear'}
            </div>
          </div>
          <div class="bat-box">
            <div class="bat-sub">Case</div>
            <div class="bat-val">{fb.battery.case ?? '—'}%</div>
            <div class="bat-sub">{fb.battery.caseCharging ? 'Charging' : 'Ready'}</div>
          </div>
        </div>
      </div>

      <div class="card">
        <h2>Noise Control</h2>
        <div class="segmented">
          {#each ['cancellation', 'off', 'awareness'] as AncMode[] as mode}
            <button
              class:selected={fb.anc.mode === mode}
              disabled={!isConnected || busyAction}
              onclick={() => runAction(() => client.setAncMode(mode))}
            >
              {mode === 'cancellation' ? 'Noise Cancelling' : mode === 'off' ? 'Off' : 'Awareness'}
            </button>
          {/each}
        </div>

        {#if fb.anc.mode === 'cancellation'}
          <div class="chip-row">
            {#each ['dynamic', 'ultra', 'general', 'cozy'] as AncCancelLevel[] as lvl}
              <button
                class:selected={fb.anc.cancelLevel === lvl}
                disabled={!isConnected || busyAction}
                onclick={() => runAction(() => client.setAncCancelLevel(lvl))}
              >
                {lvl[0].toUpperCase() + lvl.slice(1)}
              </button>
            {/each}
          </div>
        {:else if fb.anc.mode === 'awareness'}
          <div class="chip-row">
            {#each ['normal', 'voice_boost'] as AwarenessLevel[] as lvl}
              <button
                class:selected={fb.anc.awarenessLevel === lvl}
                disabled={!isConnected || busyAction}
                onclick={() => runAction(() => client.setAwarenessLevel(lvl))}
              >
                {lvl === 'voice_boost' ? 'Voice Mode' : 'Normal'}
              </button>
            {/each}
          </div>
        {/if}

        <div style="margin-top: 14px;">
          <div class="toggle-row">
            <div>
              <div class="toggle-title">Conversation Awareness</div>
              <div class="toggle-desc">Lowers volume & switches to Awareness when speaking</div>
            </div>
            <input
              type="checkbox"
              checked={fb.features.conversationAwareness}
              disabled={!isConnected || busyAction}
              onchange={(e) =>
                runAction(() =>
                  client.setConversationAwareness((e.target as HTMLInputElement).checked),
                )}
            />
          </div>
          <div class="toggle-row">
            <div>
              <div class="toggle-title">Single-Bud ANC</div>
              <div class="toggle-desc">Allow noise cancellation when wearing only one earbud</div>
            </div>
            <input
              type="checkbox"
              checked={fb.features.singleBudAnc}
              disabled={!isConnected || busyAction}
              onchange={(e) =>
                runAction(() => client.setSingleBudAnc((e.target as HTMLInputElement).checked))}
            />
          </div>
        </div>
      </div>
    </section>
  {:else if activeTab === 'sound'}
    <section class="grid">
      <div class="card" style="grid-column: 1 / -1;">
        <h2>Equalizer & Custom 10-Band Curve</h2>
        <div class="chip-row">
          {#each fb.equalizer.availableBuiltInIds as pid}
            <button
              class:selected={fb.equalizer.activePresetId === pid}
              disabled={!isConnected || busyAction}
              onclick={() => runAction(() => client.setEqualizerPreset(pid))}
            >
              {BUILT_IN_EQ_LABELS[pid] ?? `Preset ${pid}`}
            </button>
          {/each}
          {#each fb.equalizer.customPresets as cp}
            <button
              class:selected={fb.equalizer.activePresetId === cp.id}
              disabled={!isConnected || busyAction}
              onclick={() => runAction(() => client.setEqualizerPreset(cp.id))}
            >
              ★ {cp.name}
            </button>
          {/each}
        </div>

        <div class="eq-sliders">
          {#each EQ_BAND_FREQUENCIES as freq, idx}
            <div class="eq-col">
              <span>{eqBands[idx] > 0 ? `+${eqBands[idx]}` : eqBands[idx]}</span>
              <input
                type="range"
                min="-6"
                max="6"
                step="0.5"
                bind:value={eqBands[idx]}
              />
              <span>{freq}</span>
            </div>
          {/each}
        </div>

        <div class="form-row">
          <input type="text" bind:value={eqSlotName} placeholder="Preset name" />
          <select bind:value={eqSlotId}>
            <option value={100}>Earbud Slot 1 (100)</option>
            <option value={101}>Earbud Slot 2 (101)</option>
            <option value={102}>Earbud Slot 3 (102)</option>
          </select>
          <button
            class="primary"
            disabled={!isConnected || busyAction}
            onclick={() => runAction(() => client.saveCustomEq(eqSlotId, eqSlotName, eqBands))}
          >
            Save to Earbuds
          </button>
          <button onclick={addToLocalLibrary}>Save to Local Library</button>
          <button onclick={() => (eqBands = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0])}>Reset Flat</button>
          {#if fb.equalizer.customPresets.some((p) => p.id === eqSlotId)}
            <button
              class="danger"
              disabled={!isConnected || busyAction}
              onclick={() =>
                runAction(() => client.deleteCustomEq(eqSlotId, eqSlotName, eqBands))}
            >
              Delete Slot
            </button>
          {/if}
        </div>

        {#if localEqLibrary.length > 0}
          <div style="margin-top: 12px;">
            <div class="bat-sub" style="margin-bottom: 6px;">Local Named EQ Library (Syncable JSON):</div>
            <div class="chip-row">
              {#each localEqLibrary as item}
                <button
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

        <div class="form-row" style="margin-top: 14px;">
          <button onclick={exportProfileJson}>Export Profile JSON</button>
          <label class="pill" style="cursor: pointer;">
            Import Profile JSON
            <input type="file" accept=".json" onchange={importProfileJson} style="display: none;" />
          </label>
        </div>
      </div>

      <div class="card">
        <h2>Spatial Audio</h2>
        <div class="segmented">
          {#each ['off', 'fixed', 'head_tracking'] as SpatialAudioMode[] as m}
            <button
              class:selected={fb.spatialAudio.mode === m}
              disabled={!isConnected || busyAction}
              onclick={() => runAction(() => client.setSpatialAudioMode(m))}
            >
              {m === 'off' ? 'Off' : m === 'fixed' ? 'Fixed' : 'Head Tracked'}
            </button>
          {/each}
        </div>
        <div class="chip-row">
          {#each ['default', 'theater', 'cinema', 'concert_hall'] as SpatialAudioEffect[] as eff}
            <button
              class:selected={fb.spatialAudio.effect === eff}
              disabled={!isConnected || busyAction}
              onclick={() => runAction(() => client.setSpatialAudioEffect(eff))}
            >
              {eff.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
            </button>
          {/each}
        </div>
      </div>

      <div class="card">
        <h2>Audio Quality Priority</h2>
        <div class="chip-row">
          {#each ['connection_priority', 'sound_quality_ldac'] as SoundQualityPriority[] as pref}
            <button
              class:selected={fb.features.soundQualityPriority === pref}
              disabled={!isConnected || busyAction}
              onclick={() => runAction(() => client.setSoundQualityPriority(pref))}
            >
              {pref === 'sound_quality_ldac' ? 'Sound Quality (LDAC)' : 'Connection Quality'}
            </button>
          {/each}
        </div>
        <p class="toggle-desc" style="margin-top: 10px;">
          Note: LDAC works natively on Linux PipeWire/BlueZ. L2HC 4.0/4.2 is HarmonyOS-exclusive.
        </p>
      </div>
    </section>
  {:else if activeTab === 'controls'}
    <section class="grid">
      <div class="card">
        <h2>Tap Gestures</h2>
        <div class="field-grid">
          <span>Double-Tap Left</span>
          <select
            value={fb.gestures.doubleTapLeft}
            disabled={!isConnected || busyAction}
            onchange={(e) =>
              runAction(() => client.setDoubleTap('left', Number((e.target as HTMLSelectElement).value)))}
          >
            {#each Object.entries(TAP_ACTION_LABELS) as [code, label]}
              <option value={Number(code)}>{label}</option>
            {/each}
          </select>

          <span>Double-Tap Right</span>
          <select
            value={fb.gestures.doubleTapRight}
            disabled={!isConnected || busyAction}
            onchange={(e) =>
              runAction(() => client.setDoubleTap('right', Number((e.target as HTMLSelectElement).value)))}
          >
            {#each Object.entries(TAP_ACTION_LABELS) as [code, label]}
              <option value={Number(code)}>{label}</option>
            {/each}
          </select>

          <span>Triple-Tap Left</span>
          <select
            value={fb.gestures.tripleTapLeft}
            disabled={!isConnected || busyAction}
            onchange={(e) =>
              runAction(() => client.setTripleTap('left', Number((e.target as HTMLSelectElement).value)))}
          >
            {#each Object.entries(TAP_ACTION_LABELS) as [code, label]}
              <option value={Number(code)}>{label}</option>
            {/each}
          </select>

          <span>Triple-Tap Right</span>
          <select
            value={fb.gestures.tripleTapRight}
            disabled={!isConnected || busyAction}
            onchange={(e) =>
              runAction(() => client.setTripleTap('right', Number((e.target as HTMLSelectElement).value)))}
          >
            {#each Object.entries(TAP_ACTION_LABELS) as [code, label]}
              <option value={Number(code)}>{label}</option>
            {/each}
          </select>
        </div>
      </div>

      <div class="card">
        <h2>Press & Hold / Stem Swipe</h2>
        <div class="field-grid">
          <span>Press & Hold Left</span>
          <select
            value={fb.gestures.longTapLeft}
            disabled={!isConnected || busyAction}
            onchange={(e) =>
              runAction(() => client.setLongTap('left', Number((e.target as HTMLSelectElement).value)))}
          >
            {#each Object.entries(TAP_ACTION_LABELS) as [code, label]}
              <option value={Number(code)}>{label}</option>
            {/each}
          </select>

          <span>Press & Hold Right</span>
          <select
            value={fb.gestures.longTapRight}
            disabled={!isConnected || busyAction}
            onchange={(e) =>
              runAction(() => client.setLongTap('right', Number((e.target as HTMLSelectElement).value)))}
          >
            {#each Object.entries(TAP_ACTION_LABELS) as [code, label]}
              <option value={Number(code)}>{label}</option>
            {/each}
          </select>

          <span>ANC Cycle (Left)</span>
          <select
            value={fb.gestures.ancCycleLeft}
            disabled={!isConnected || busyAction}
            onchange={(e) =>
              runAction(() => client.setAncCycle('left', Number((e.target as HTMLSelectElement).value)))}
          >
            {#each Object.entries(ANC_CYCLE_LABELS) as [code, label]}
              <option value={Number(code)}>{label}</option>
            {/each}
          </select>

          <span>Stem Swipe</span>
          <select
            value={fb.gestures.swipe}
            disabled={!isConnected || busyAction}
            onchange={(e) =>
              runAction(() => client.setSwipeGesture(Number((e.target as HTMLSelectElement).value)))}
          >
            {#each Object.entries(SWIPE_ACTION_LABELS) as [code, label]}
              <option value={Number(code)}>{label}</option>
            {/each}
          </select>
        </div>
      </div>
    </section>
  {:else if activeTab === 'multipoint'}
    <section class="grid">
      <div class="card" style="grid-column: 1 / -1;">
        <div class="toggle-row" style="padding-top: 0;">
          <div>
            <div class="toggle-title">Dual-Device Connection (Multipoint)</div>
            <div class="toggle-desc">Stay connected to two devices simultaneously</div>
          </div>
          <input
            type="checkbox"
            checked={fb.dualConnect.enabled}
            disabled={!isConnected || busyAction}
            onchange={(e) =>
              runAction(() =>
                client.setDualConnectEnabled((e.target as HTMLInputElement).checked),
              )}
          />
        </div>

        <div class="grid" style="margin-top: 12px;">
          {#each fb.dualConnect.devices as dev}
            <div class="bat-box" style="text-align: left; padding: 14px;">
              <div style="display: flex; justify-content: space-between; align-items: center;">
                <strong>{dev.name}</strong>
                {#if dev.preferred}
                  <span class="pill ok">Preferred</span>
                {/if}
              </div>
              <div class="mono" style="color: var(--text-muted); margin: 4px 0 10px;">
                {dev.mac.match(/.{1,2}/g)?.join(':').toUpperCase()} ·
                {dev.playing ? 'Playing' : dev.connected ? 'Connected' : 'Standby'}
              </div>
              <div class="chip-row">
                {#if !dev.preferred}
                  <button
                    disabled={!isConnected || busyAction}
                    onclick={() => runAction(() => client.setPreferredDevice(dev.mac))}
                  >
                    Set Preferred
                  </button>
                {/if}
                <button
                  disabled={!isConnected || busyAction}
                  onclick={() =>
                    runAction(() =>
                      client.execDualConnectAction(dev.connected ? 'disconnect' : 'connect', dev.mac),
                    )}
                >
                  {dev.connected ? 'Disconnect' : 'Connect'}
                </button>
                <button
                  class="danger"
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
  {:else if activeTab === 'smart'}
    <section class="grid">
      <div class="card">
        <h2>Smart Features</h2>
        <div class="toggle-row">
          <div>
            <div class="toggle-title">Smart Wear Detection</div>
            <div class="toggle-desc">Auto-pause when removed, resume when reinserted</div>
          </div>
          <input
            type="checkbox"
            checked={fb.features.wearDetection}
            disabled={!isConnected || busyAction}
            onchange={(e) =>
              runAction(() => client.setWearDetection((e.target as HTMLInputElement).checked))}
          />
        </div>
        <div class="toggle-row">
          <div>
            <div class="toggle-title">Low-Latency / Game Mode</div>
            <div class="toggle-desc">Reduces wireless audio latency (~8 ms mode)</div>
          </div>
          <input
            type="checkbox"
            checked={fb.features.lowLatency}
            disabled={!isConnected || busyAction}
            onchange={(e) =>
              runAction(() => client.setLowLatency((e.target as HTMLInputElement).checked))}
          />
        </div>
        <div class="toggle-row">
          <div>
            <div class="toggle-title">Voice Prompt Language</div>
            <div class="toggle-desc">Earbud spoken prompt locale</div>
          </div>
          <select
            value={fb.voiceLanguage.current}
            disabled={!isConnected || busyAction}
            onchange={(e) =>
              runAction(() => client.setVoiceLanguage((e.target as HTMLSelectElement).value))}
          >
            {#each fb.voiceLanguage.available as loc}
              <option value={loc}>{loc}</option>
            {/each}
          </select>
        </div>
      </div>

      <div class="card">
        <h2>Device Info (Read-Only)</h2>
        <table class="kv-table">
          <tbody>
            <tr><td>Model</td><td>{fb.deviceInfo.modelId}</td></tr>
            <tr><td>Firmware</td><td class="mono">{fb.deviceInfo.firmwareVersion}</td></tr>
            <tr><td>Hardware</td><td class="mono">{fb.deviceInfo.hardwareVersion}</td></tr>
            <tr><td>Primary MAC</td><td class="mono">{fb.deviceInfo.primaryMac}</td></tr>
            <tr><td>Case Serial</td><td class="mono">{fb.deviceInfo.caseSerial}</td></tr>
            <tr><td>Bud Serials</td><td class="mono">{fb.deviceInfo.earbudSerials}</td></tr>
          </tbody>
        </table>
        <p class="toggle-desc" style="margin-top: 10px;">
          OTA firmware flashing is intentionally excluded for hardware safety. Find My Earbuds ringing
          will be added once the Huawei-specific ring command is captured.
        </p>
      </div>
    </section>
  {:else if activeTab === 'debug'}
    <section class="card">
      <h2>0x5A Protocol Debug Console</h2>
      <div class="form-row" style="margin-bottom: 10px; margin-top: 0;">
        <input type="text" bind:value={rawCmd} placeholder="CMD (e.g. 0108)" style="width: 110px;" />
        <input
          type="text"
          bind:value={rawParams}
          placeholder="TLVs: tag:hex,tag:hex"
          style="flex: 1;"
        />
        <button class="primary" disabled={!isConnected || busyAction} onclick={sendRawDebug}>
          Send Frame
        </button>
        <label class="pill">
          <input type="checkbox" bind:checked={hideDiagnosticSpam} />
          Hide 0x0A0D logs
        </label>
      </div>
      <div class="debug-log">
        {#each filteredLogs as entry (entry.id)}
          <div class="debug-line">
            <span style="color: {entry.dir === 'TX' ? '#93c5fd' : '#6ee7b7'}">
              [{entry.ts}] {entry.dir}
            </span>
            <strong>0x{entry.cmd}</strong>
            {#if entry.tlvs.length > 0}
              TLVs=[{entry.tlvs.map((t) => `${t.tag}:${t.hex}`).join(', ')}]
            {/if}
            <span style="color: var(--text-muted);">RAW={entry.rawHex}</span>
          </div>
        {/each}
      </div>
    </section>
  {/if}
</main>
