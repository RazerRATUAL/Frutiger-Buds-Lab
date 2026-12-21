export type ConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'hydrating'
  | 'connected'
  | 'busy_backoff';

export type AncMode = 'off' | 'cancellation' | 'awareness';
export type AncCancelLevel = 'general' | 'cozy' | 'ultra' | 'dynamic';
export type AwarenessLevel = 'voice_boost' | 'normal';

export type SpatialAudioMode = 'off' | 'head_tracking' | 'fixed';
export type SpatialAudioEffect = 'default' | 'theater' | 'cinema' | 'concert_hall';
export type SoundQualityPriority = 'connection_priority' | 'sound_quality_ldac';

export type DualConnectAction =
  | 'connect'
  | 'disconnect'
  | 'unpair'
  | 'enable_auto'
  | 'disable_auto';

export interface CustomEqPreset {
  id: number;
  name: string;
  bandsDb: number[]; // 10 bands, -6.0 to +6.0 dB
}

export interface DualConnectDevice {
  index: number;
  mac: string;
  name: string;
  connected: boolean;
  playing: boolean;
  preferred: boolean;
  autoConnect: boolean;
}

export interface DebugPacketLog {
  id: number;
  ts: string;
  dir: 'TX' | 'RX';
  cmd: string;
  rawHex: string;
  tlvs: Array<{ tag: number; hex: string }>;
}

export interface FreeBudsState {
  connection: {
    status: ConnectionStatus;
    transportName: string | null;
    error: string | null;
    syncNote: string | null;
    backoffAttempt: number;
  };
  deviceInfo: {
    hardwareVersion: string;
    firmwareVersion: string;
    caseSerial: string;
    modelId: string;
    earbudSerials: string;
    primaryMac: string;
  };
  battery: {
    global: number | null;
    left: number | null;
    right: number | null;
    case: number | null;
    leftCharging: boolean;
    rightCharging: boolean;
    caseCharging: boolean;
  };
  inEar: {
    left: boolean;
    right: boolean;
  };
  anc: {
    mode: AncMode;
    cancelLevel: AncCancelLevel;
    awarenessLevel: AwarenessLevel;
  };
  equalizer: {
    activePresetId: number;
    availableBuiltInIds: number[];
    customPresets: CustomEqPreset[];
    customMaxSlots: number;
  };
  spatialAudio: {
    mode: SpatialAudioMode;
    effect: SpatialAudioEffect;
  };
  features: {
    wearDetection: boolean;
    conversationAwareness: boolean;
    singleBudAnc: boolean;
    lowLatency: boolean;
    soundQualityPriority: SoundQualityPriority;
  };
  dualConnect: {
    enabled: boolean;
    devices: DualConnectDevice[];
  };
  gestures: {
    doubleTapLeft: number;
    doubleTapRight: number;
    doubleTapInCall: number;
    tripleTapLeft: number;
    tripleTapRight: number;
    longTapLeft: number;
    longTapRight: number;
    longTapInCall: number;
    ancCycleLeft: number;
    ancCycleRight: number;
    swipe: number;
  };
  voiceLanguage: {
    current: string;
    available: string[];
  };
  debugLog: DebugPacketLog[];
}

export const BUILT_IN_EQ_LABELS: Record<number, string> = {
  2: 'Bass Boost',
  3: 'Treble Boost',
  5: 'Default',
  9: 'Voices',
  13: 'Movie',
  14: 'Game',
  15: 'Podcast',
  16: 'Sport',
  17: 'Adaptive EQ',
  18: 'Tchaikovsky Balance',
  19: 'Tchaikovsky Concert',
  25: 'Preset 25',
};

export const EQ_BAND_FREQUENCIES = [
  '31 Hz',
  '62 Hz',
  '125 Hz',
  '250 Hz',
  '500 Hz',
  '1 kHz',
  '2 kHz',
  '4 kHz',
  '8 kHz',
  '16 kHz',
];

export const TAP_ACTION_LABELS: Record<number, string> = {
  [-1]: 'Off',
  0: 'Voice Assistant',
  1: 'Play / Pause',
  2: 'Next Track',
  7: 'Previous Track',
  10: 'Switch Noise Control',
  18: 'Volume Up',
  19: 'Volume Down',
};

export const ANC_CYCLE_LABELS: Record<number, string> = {
  1: 'Off / ANC',
  2: 'Off / ANC / Awareness',
  3: 'ANC / Awareness',
  4: 'Off / Awareness',
};

export const SWIPE_ACTION_LABELS: Record<number, string> = {
  [-1]: 'Off',
  0: 'Adjust Volume',
};

export function createInitialState(): FreeBudsState {
  return {
    connection: {
      status: 'disconnected',
      transportName: null,
      error: null,
      syncNote: null,
      backoffAttempt: 0,
    },
    deviceInfo: {
      hardwareVersion: '—',
      firmwareVersion: '—',
      caseSerial: '—',
      modelId: 'HUAWEI FreeBuds Neo',
      earbudSerials: '—',
      primaryMac: '—',
    },
    battery: {
      global: null,
      left: null,
      right: null,
      case: null,
      leftCharging: false,
      rightCharging: false,
      caseCharging: false,
    },
    inEar: {
      left: false,
      right: false,
    },
    anc: {
      mode: 'off',
      cancelLevel: 'dynamic',
      awarenessLevel: 'normal',
    },
    equalizer: {
      activePresetId: 5,
      availableBuiltInIds: [5, 2, 3, 9],
      customPresets: [],
      customMaxSlots: 3,
    },
    spatialAudio: {
      mode: 'off',
      effect: 'default',
    },
    features: {
      wearDetection: true,
      conversationAwareness: false,
      singleBudAnc: true,
      lowLatency: false,
      soundQualityPriority: 'connection_priority',
    },
    dualConnect: {
      enabled: true,
      devices: [],
    },
    gestures: {
      doubleTapLeft: 1,
      doubleTapRight: 1,
      doubleTapInCall: 0,
      tripleTapLeft: 7,
      tripleTapRight: 2,
      longTapLeft: 10,
      longTapRight: 10,
      longTapInCall: 0,
      ancCycleLeft: 2,
      ancCycleRight: 2,
      swipe: 0,
    },
    voiceLanguage: {
      current: 'en-GB',
      available: ['en-GB', 'zh-CN'],
    },
    debugLog: [],
  };
}
