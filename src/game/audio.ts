import { DEFAULT_MTB_HUB_CONFIG, MtbHubConfig } from './types';
import {
  MAX_CUSTOM_HUB_DURATION_SEC,
  computeCustomHubDynamicParams,
  loadCustomHubAudioBlob,
  normalizeMtbHubConfig,
} from './hubSound';
import { SPEED_CALIBRATION_RATIO } from './environmentMath';

export class FixedGearAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private whistleOsc: OscillatorNode | null = null;
  private whistleFilter: BiquadFilterNode | null = null;
  private whistleGain: GainNode | null = null;
  private chainOsc: OscillatorNode | null = null;
  private chainGain: GainNode | null = null;
  private skidGain: GainNode | null = null;
  private skidFilter: BiquadFilterNode | null = null;
  private hubOsc: OscillatorNode | null = null;
  private hubHarmOsc: OscillatorNode | null = null;
  private hubFilter: BiquadFilterNode | null = null;
  private hubGain: GainNode | null = null;

  // Custom MTB Hub audio pipeline (<= 10s sample with real-time coasting DSP)
  private hubConfig: MtbHubConfig = { ...DEFAULT_MTB_HUB_CONFIG };
  private customHubBuffer: AudioBuffer | null = null;
  private customHubBufferId: string | null = null;
  private customHubLoadToken = 0;
  private customHubFilter: BiquadFilterNode | null = null;
  private customHubGainNode: GainNode | null = null;
  private customHubSource: AudioBufferSourceNode | null = null;
  private customHubSourceActive = false;
  private customHubZeroSinceMs = 0;
  private previewActive = false;

  private enabled = true;
  private started = false;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(enabled ? 0.35 : 0, this.ctx.currentTime, 0.05);
    }
    if (!enabled) {
      this.previewActive = false;
      this.stopCustomHubSource(true);
    }
  }

  public setHubConfig(next: MtbHubConfig): void {
    const normalized = normalizeMtbHubConfig(next);
    const idChanged = normalized.customSoundId !== this.customHubBufferId;
    this.hubConfig = normalized;

    if (normalized.mode !== 'custom' || !normalized.customSoundId) {
      this.customHubLoadToken++;
      this.customHubBuffer = null;
      this.customHubBufferId = null;
      this.stopCustomHubSource(true);
      return;
    }

    if (idChanged) {
      this.customHubBuffer = null;
      this.customHubBufferId = normalized.customSoundId;
      this.stopCustomHubSource(true);
      if (this.ctx) {
        void this.loadCustomHubFromStorage(normalized.customSoundId);
      }
    }
  }

  public async setCustomHubBlob(id: string, blob: Blob): Promise<void> {
    this.customHubBufferId = id;
    const token = ++this.customHubLoadToken;
    this.unlock();
    if (!this.ctx) return;
    try {
      const arrayBuf = await blob.arrayBuffer();
      const decoded = await this.ctx.decodeAudioData(arrayBuf.slice(0));
      if (token !== this.customHubLoadToken) return;
      this.customHubBuffer = this.trimBufferToMaxDuration(this.ctx, decoded);
      this.stopCustomHubSource(true);
    } catch {
      if (token === this.customHubLoadToken) {
        this.customHubBuffer = null;
      }
    }
  }

  private trimBufferToMaxDuration(ctx: AudioContext, decoded: AudioBuffer): AudioBuffer {
    const maxSamples = Math.floor(MAX_CUSTOM_HUB_DURATION_SEC * decoded.sampleRate);
    if (decoded.length <= maxSamples) {
      return decoded;
    }
    const trimmed = ctx.createBuffer(
      Math.min(2, Math.max(1, decoded.numberOfChannels)),
      maxSamples,
      decoded.sampleRate
    );
    for (let ch = 0; ch < trimmed.numberOfChannels; ch++) {
      trimmed.getChannelData(ch).set(decoded.getChannelData(ch).subarray(0, maxSamples));
    }
    return trimmed;
  }

  private async loadCustomHubFromStorage(id: string): Promise<void> {
    const token = ++this.customHubLoadToken;
    const blob = await loadCustomHubAudioBlob(id);
    if (!blob || token !== this.customHubLoadToken || !this.ctx) return;
    try {
      const arrayBuf = await blob.arrayBuffer();
      const decoded = await this.ctx.decodeAudioData(arrayBuf.slice(0));
      if (token !== this.customHubLoadToken) return;
      this.customHubBuffer = this.trimBufferToMaxDuration(this.ctx, decoded);
    } catch {
      if (token === this.customHubLoadToken) {
        this.customHubBuffer = null;
      }
    }
  }

  public unlock(): void {
    if (this.started) {
      if (this.ctx) {
        const state = this.ctx.state as string;
        if (state === 'suspended' || state === 'interrupted') {
          this.ctx.resume().catch(() => {});
        }
      }
      if (
        this.hubConfig.mode === 'custom' &&
        this.hubConfig.customSoundId &&
        !this.customHubBuffer
      ) {
        void this.loadCustomHubFromStorage(this.hubConfig.customSoundId);
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Silent 1-sample kick unlocks audio hardware reliably on iOS Safari.
      try {
        const silentBuf = ctx.createBuffer(1, 1, 22050);
        const silentSrc = ctx.createBufferSource();
        silentSrc.buffer = silentBuf;
        silentSrc.connect(ctx.destination);
        silentSrc.start(0);
      } catch {
        // ignore
      }
      if ((ctx.state as string) === 'suspended' || (ctx.state as string) === 'interrupted') {
        ctx.resume().catch(() => {});
      }

      const master = ctx.createGain();
      master.gain.value = this.enabled ? 0.35 : 0;
      master.connect(ctx.destination);
      this.masterGain = master;

      // White noise buffer for wind, disc brakes & tire skid
      const bufSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Wind rush channel
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 320;
      windFilter.Q.value = 0.7;
      const windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      windSrc.start();
      this.windFilter = windFilter;
      this.windGain = windGain;

      // High-Q aerodynamic wind whistle channel (sprint + crosswind/headwind gusts)
      const whistleSrc = ctx.createBufferSource();
      whistleSrc.buffer = noiseBuf;
      whistleSrc.loop = true;
      const whistleFilter = ctx.createBiquadFilter();
      whistleFilter.type = 'bandpass';
      whistleFilter.frequency.value = 1150;
      whistleFilter.Q.value = 13.5;
      const whistleOsc = ctx.createOscillator();
      whistleOsc.type = 'sine';
      whistleOsc.frequency.value = 1150;
      const whistleOscGain = ctx.createGain();
      whistleOscGain.gain.value = 0.25;
      const whistleGain = ctx.createGain();
      whistleGain.gain.value = 0;
      whistleSrc.connect(whistleFilter);
      whistleFilter.connect(whistleGain);
      whistleOsc.connect(whistleOscGain);
      whistleOscGain.connect(whistleGain);
      whistleGain.connect(master);
      whistleSrc.start();
      whistleOsc.start();
      this.whistleOsc = whistleOsc;
      this.whistleFilter = whistleFilter;
      this.whistleGain = whistleGain;

      // Tire skid / disc brake friction channel
      const skidSrc = ctx.createBufferSource();
      skidSrc.buffer = noiseBuf;
      skidSrc.loop = true;
      const skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 1400;
      skidFilter.Q.value = 3.2;
      const skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSrc.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(master);
      skidSrc.start();
      this.skidFilter = skidFilter;
      this.skidGain = skidGain;

      // Subtle drivetrain chain hum (triangle harmonic)
      const chainOsc = ctx.createOscillator();
      chainOsc.type = 'triangle';
      chainOsc.frequency.value = 95;
      const chainFilter = ctx.createBiquadFilter();
      chainFilter.type = 'lowpass';
      chainFilter.frequency.value = 420;
      const chainGain = ctx.createGain();
      chainGain.gain.value = 0;
      chainOsc.connect(chainFilter);
      chainFilter.connect(chainGain);
      chainGain.connect(master);
      chainOsc.start();
      this.chainOsc = chainOsc;
      this.chainGain = chainGain;

      // High-engagement MTB Freehub Ratchet Synthesizer (crisp metallic pawl buzz when coasting)
      const hubOsc = ctx.createOscillator();
      hubOsc.type = 'sawtooth';
      hubOsc.frequency.value = 240;
      const hubHarmOsc = ctx.createOscillator();
      hubHarmOsc.type = 'square';
      hubHarmOsc.frequency.value = 480;
      const hubFilter = ctx.createBiquadFilter();
      hubFilter.type = 'bandpass';
      hubFilter.frequency.value = 2550;
      hubFilter.Q.value = 3.6;
      const hubGain = ctx.createGain();
      hubGain.gain.value = 0;
      hubOsc.connect(hubFilter);
      hubHarmOsc.connect(hubFilter);
      hubFilter.connect(hubGain);
      hubGain.connect(master);
      hubOsc.start();
      hubHarmOsc.start();
      this.hubOsc = hubOsc;
      this.hubHarmOsc = hubHarmOsc;
      this.hubFilter = hubFilter;
      this.hubGain = hubGain;

      // Custom MTB Hub chain (BufferSource -> Lowpass Filter -> Gain -> Master)
      const customHubFilter = ctx.createBiquadFilter();
      customHubFilter.type = 'lowpass';
      customHubFilter.frequency.value = 6000;
      customHubFilter.Q.value = 0.85;
      const customHubGainNode = ctx.createGain();
      customHubGainNode.gain.value = 0;
      customHubFilter.connect(customHubGainNode);
      customHubGainNode.connect(master);
      this.customHubFilter = customHubFilter;
      this.customHubGainNode = customHubGainNode;

      this.started = true;

      if (this.hubConfig.mode === 'custom' && this.hubConfig.customSoundId && !this.customHubBuffer) {
        void this.loadCustomHubFromStorage(this.hubConfig.customSoundId);
      }
    } catch {
      // Ignore Web Audio errors on restricted devices
    }
  }

  private ensureCustomHubSourceStarted(now: number): void {
    if (!this.ctx || !this.customHubFilter || !this.customHubBuffer || this.customHubSourceActive) {
      return;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = this.customHubBuffer;
    src.loop = true;
    src.loopStart = 0;
    src.loopEnd = Math.min(MAX_CUSTOM_HUB_DURATION_SEC, this.customHubBuffer.duration);
    src.connect(this.customHubFilter);
    src.start(now);
    this.customHubSource = src;
    this.customHubSourceActive = true;
    this.customHubZeroSinceMs = 0;
  }

  private stopCustomHubSource(immediate = false): void {
    if (this.ctx && this.customHubGainNode) {
      const now = this.ctx.currentTime;
      if (immediate) {
        this.customHubGainNode.gain.cancelScheduledValues(now);
        this.customHubGainNode.gain.setValueAtTime(0, now);
      } else {
        this.customHubGainNode.gain.setTargetAtTime(0, now, 0.035);
      }
    }
    if (this.customHubSource) {
      const src = this.customHubSource;
      this.customHubSource = null;
      this.customHubSourceActive = false;
      this.customHubZeroSinceMs = 0;
      if (immediate) {
        try {
          src.stop();
          src.disconnect();
        } catch {
          // ignore
        }
      } else if (this.ctx) {
        const stopAt = this.ctx.currentTime + 0.14;
        try {
          src.stop(stopAt);
        } catch {
          try {
            src.disconnect();
          } catch {
            // ignore
          }
        }
      }
    }
  }

  private updateMtbHubChannel(speedMps: number, isMtb: boolean, isPedaling: boolean, active: boolean): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (!active || !this.enabled || !isMtb || isPedaling) {
      if (this.hubGain) this.hubGain.gain.setTargetAtTime(0, now, 0.03);
      if (this.customHubGainNode) this.customHubGainNode.gain.setTargetAtTime(0, now, 0.03);
      if (this.customHubSourceActive) {
        this.stopCustomHubSource(false);
      }
      return;
    }

    const useCustom = this.hubConfig.mode === 'custom' && this.customHubBuffer !== null;
    if (useCustom && this.customHubFilter && this.customHubGainNode) {
      // Mute synthesized stock ratchet when custom sound buffer is active
      if (this.hubGain) this.hubGain.gain.setTargetAtTime(0, now, 0.025);

      const dyn = computeCustomHubDynamicParams({
        isMtb,
        isPedaling,
        speedMps,
        gain: this.hubConfig.gain,
        referenceSpeedKmh: this.hubConfig.referenceSpeedKmh,
      });

      if (dyn.active) {
        this.ensureCustomHubSourceStarted(now);
        if (this.customHubSource) {
          this.customHubSource.playbackRate.setTargetAtTime(dyn.playbackRate, now, 0.04);
        }
        this.customHubFilter.frequency.setTargetAtTime(dyn.lowpassHz, now, 0.045);
        this.customHubGainNode.gain.setTargetAtTime(dyn.volume, now, 0.035);
        this.customHubZeroSinceMs = 0;
      } else {
        this.customHubFilter.frequency.setTargetAtTime(900, now, 0.04);
        this.customHubGainNode.gain.setTargetAtTime(0, now, 0.04);
        if (this.customHubSourceActive) {
          if (this.customHubZeroSinceMs === 0) {
            this.customHubZeroSinceMs = performance.now();
          } else if (performance.now() - this.customHubZeroSinceMs > 220) {
            this.stopCustomHubSource(false);
          }
        }
      }
      return;
    }

    // Fallback or Stock 72-POE synthesized freehub ratchet with progressive slowing-down fall-offs
    if (this.customHubGainNode) this.customHubGainNode.gain.setTargetAtTime(0, now, 0.025);
    if (this.customHubSourceActive) this.stopCustomHubSource(false);

    if (this.hubGain && this.hubOsc && this.hubHarmOsc && this.hubFilter) {
      const absSpeed = Math.abs(speedMps);
      const speedNorm = Math.min(1, absSpeed / 26);
      const isCoasting = absSpeed > 0.35;
      if (isCoasting) {
        const wheelRps = absSpeed / (2 * Math.PI * 0.34);
        const lowFalloff01 = Math.pow(Math.min(1, (absSpeed - 0.35) / 7.5), 0.72);
        // ~72 POE pawl click rate with smooth slowing-down drop
        const pawlHz = Math.max(42, Math.min(640, wheelRps * 68));
        this.hubOsc.frequency.setTargetAtTime(pawlHz, now, 0.03);
        this.hubHarmOsc.frequency.setTargetAtTime(pawlHz * 2.02, now, 0.03);
        this.hubFilter.frequency.setTargetAtTime(1150 + lowFalloff01 * 1200 + speedNorm * 1350, now, 0.05);
        const hubVol = (0.02 + 0.08 * lowFalloff01 + speedNorm * 0.11) * Math.min(1.5, this.hubConfig.gain);
        this.hubGain.gain.setTargetAtTime(hubVol, now, 0.03);
      } else {
        this.hubGain.gain.setTargetAtTime(0, now, 0.03);
      }
    }
  }

  public previewHub(speedKmh: number): void {
    this.unlock();
    if (!this.started || !this.ctx) return;
    this.previewActive = true;
    const clampedKmh = Math.max(0, Math.min(90, speedKmh));
    const speedMps = clampedKmh / (3.6 * SPEED_CALIBRATION_RATIO);
    const now = this.ctx.currentTime;
    if (this.windGain) this.windGain.gain.setTargetAtTime(0, now, 0.05);
    if (this.whistleGain) this.whistleGain.gain.setTargetAtTime(0, now, 0.05);
    if (this.chainGain) this.chainGain.gain.setTargetAtTime(0, now, 0.05);
    if (this.skidGain) this.skidGain.gain.setTargetAtTime(0, now, 0.05);
    this.updateMtbHubChannel(speedMps, true, false, clampedKmh > 0.7);
  }

  public stopHubPreview(): void {
    if (!this.previewActive && !this.customHubSourceActive) return;
    this.previewActive = false;
    this.updateMtbHubChannel(0, true, false, false);
    this.stopCustomHubSource(false);
  }

  public updateLoop(
    speedMps: number,
    cadenceRpm: number,
    isSkidding: boolean,
    active: boolean,
    options?: {
      isMtb?: boolean;
      isPedaling?: boolean;
      isBraking?: boolean;
      isSprinting?: boolean;
      windIntensity01?: number;
    }
  ): void {
    if (
      !this.started ||
      !this.ctx ||
      !this.windGain ||
      !this.windFilter ||
      !this.chainGain ||
      !this.chainOsc ||
      !this.skidGain ||
      !this.skidFilter
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    const isMtb = options?.isMtb ?? false;
    const isPedaling = options?.isPedaling ?? true;
    const isBraking = options?.isBraking ?? false;
    const isSprinting = options?.isSprinting ?? false;
    const windIntensity = Math.max(0, Math.min(1, options?.windIntensity01 ?? 0));

    if (!active || !this.enabled) {
      this.windGain.gain.setTargetAtTime(0, now, 0.08);
      if (this.whistleGain) this.whistleGain.gain.setTargetAtTime(0, now, 0.08);
      this.chainGain.gain.setTargetAtTime(0, now, 0.08);
      this.skidGain.gain.setTargetAtTime(0, now, 0.06);
      if (!this.previewActive || !this.enabled) {
        this.updateMtbHubChannel(0, isMtb, true, false);
      }
      return;
    }

    const speedNorm = Math.min(1, speedMps / 26);
    const windMix = Math.min(1, speedNorm * 0.72 + windIntensity * 0.45);
    this.windFilter.frequency.setTargetAtTime(220 + windMix * 980, now, 0.08);
    this.windGain.gain.setTargetAtTime(0.025 + windMix * 0.21, now, 0.08);

    // Aerodynamic wind whistle when sprinting or riding in strong wind
    if (this.whistleGain && this.whistleFilter && this.whistleOsc) {
      const whistleTrigger = Math.max(
        isSprinting && speedMps > 8 ? 0.45 + speedNorm * 0.45 : 0,
        windIntensity > 0.3 ? (windIntensity - 0.3) * 1.15 : 0
      );
      const whistleHz = 880 + speedNorm * 620 + windIntensity * 420;
      this.whistleFilter.frequency.setTargetAtTime(whistleHz, now, 0.08);
      this.whistleOsc.frequency.setTargetAtTime(whistleHz, now, 0.08);
      this.whistleGain.gain.setTargetAtTime(Math.min(0.085, whistleTrigger * 0.08), now, 0.09);
    }

    const chainFreq = 60 + cadenceRpm * 1.45;
    this.chainOsc.frequency.setTargetAtTime(chainFreq, now, 0.05);
    const showChainHum = isMtb ? isPedaling && cadenceRpm > 5 : !isSkidding;
    this.chainGain.gain.setTargetAtTime(
      showChainHum ? Math.min(0.055, (cadenceRpm / 140) * 0.05) : 0.002,
      now,
      0.06
    );

    if (isMtb && isBraking && speedMps > 1.8) {
      // Hydraulic disc brake rotor friction hiss (clean, higher resonance than rubber tire skid)
      this.skidFilter.frequency.setTargetAtTime(2850 + speedNorm * 850, now, 0.04);
      this.skidFilter.Q.setTargetAtTime(5.2, now, 0.04);
      this.skidGain.gain.setTargetAtTime(Math.min(0.085, speedNorm * 0.11), now, 0.04);
    } else {
      const skidAmt = isSkidding && speedMps > 3 ? Math.min(0.24, speedNorm * 0.28) : 0;
      this.skidFilter.frequency.setTargetAtTime(1150 + speedNorm * 650, now, 0.05);
      this.skidFilter.Q.setTargetAtTime(3.2, now, 0.04);
      this.skidGain.gain.setTargetAtTime(skidAmt, now, 0.04);
    }

    this.updateMtbHubChannel(speedMps, isMtb, isPedaling, true);
  }

  public playShiftClick(upShift = true): void {
    if (!this.started || !this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const baseHz = upShift ? 1650 : 1280;
    osc.frequency.setValueAtTime(baseHz, now);
    osc.frequency.exponentialRampToValueAtTime(upShift ? 920 : 720, now + 0.038);
    filter.type = 'bandpass';
    filter.frequency.value = 2100;
    filter.Q.value = 2.4;
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public playNearMiss(): void {
    if (!this.started || !this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.12);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playBump(): void {
    if (!this.started || !this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.12);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playCrash(): void {
    if (!this.started || !this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.35);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  public dispose(): void {
    this.stopCustomHubSource(true);
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.started = false;
    }
  }
}
