/**
 * Lightweight, zero-dependency Web Audio API "Happy Birthday" music box player.
 * Sound is ALWAYS OFF by default and only starts on explicit user click.
 */

interface NoteStep {
  freq: number; // Hz (0 for rest)
  beats: number;
}

// Classic celebratory melody in C major (gentle music-box timbre)
const BIRTHDAY_MELODY: NoteStep[] = [
  // Happy birthday to you
  { freq: 392.0, beats: 0.75 }, // G4
  { freq: 392.0, beats: 0.25 }, // G4
  { freq: 440.0, beats: 1.0 },  // A4
  { freq: 392.0, beats: 1.0 },  // G4
  { freq: 523.25, beats: 1.0 }, // C5
  { freq: 493.88, beats: 2.0 }, // B4
  // Happy birthday to you
  { freq: 392.0, beats: 0.75 }, // G4
  { freq: 392.0, beats: 0.25 }, // G4
  { freq: 440.0, beats: 1.0 },  // A4
  { freq: 392.0, beats: 1.0 },  // G4
  { freq: 587.33, beats: 1.0 }, // D5
  { freq: 523.25, beats: 2.0 }, // C5
  // Happy birthday dear friend
  { freq: 392.0, beats: 0.75 }, // G4
  { freq: 392.0, beats: 0.25 }, // G4
  { freq: 783.99, beats: 1.0 }, // G5
  { freq: 659.25, beats: 1.0 }, // E5
  { freq: 523.25, beats: 1.0 }, // C5
  { freq: 493.88, beats: 1.0 }, // B4
  { freq: 440.0, beats: 1.5 },  // A4
  { freq: 0, beats: 0.5 },
  // Happy birthday to you
  { freq: 698.46, beats: 0.75 }, // F5
  { freq: 698.46, beats: 0.25 }, // F5
  { freq: 659.25, beats: 1.0 },  // E5
  { freq: 523.25, beats: 1.0 },  // C5
  { freq: 587.33, beats: 1.0 },  // D5
  { freq: 523.25, beats: 2.2 },  // C5
  { freq: 0, beats: 1.0 },
];

const BEAT_DURATION_SEC = 0.38;

export class BirthdayMelodyPlayer {
  private ctx: AudioContext | null = null;
  private loopTimer: number | null = null;
  private activeNodes: Set<AudioNode> = new Set();
  private playing = false;

  public isPlaying(): boolean {
    return this.playing;
  }

  public start(): boolean {
    if (this.playing) return true;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      return false;
    }
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.playing = true;
      this.scheduleSequence();
      return true;
    } catch {
      this.playing = false;
      return false;
    }
  }

  public stop(): void {
    this.playing = false;
    if (this.loopTimer !== null) {
      window.clearTimeout(this.loopTimer);
      this.loopTimer = null;
    }
    for (const node of this.activeNodes) {
      try {
        if ('stop' in node && typeof (node as OscillatorNode).stop === 'function') {
          (node as OscillatorNode).stop();
        }
        node.disconnect();
      } catch {
        // Ignore already-stopped oscillators
      }
    }
    this.activeNodes.clear();
  }

  public destroy(): void {
    this.stop();
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
  }

  private scheduleSequence(): void {
    if (!this.playing || !this.ctx) return;

    const ctx = this.ctx;
    let cursor = ctx.currentTime + 0.05;
    let totalSeconds = 0;

    for (const step of BIRTHDAY_MELODY) {
      const duration = step.beats * BEAT_DURATION_SEC;
      if (step.freq > 0) {
        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(step.freq, cursor);

        overtone.type = 'sine';
        overtone.frequency.setValueAtTime(step.freq * 2, cursor);

        const overtoneGain = ctx.createGain();
        overtoneGain.gain.setValueAtTime(0.08, cursor);

        gain.gain.setValueAtTime(0.0001, cursor);
        gain.gain.exponentialRampToValueAtTime(0.11, cursor + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.04, cursor + duration * 0.72);
        gain.gain.exponentialRampToValueAtTime(0.0001, cursor + duration - 0.015);

        osc.connect(gain);
        overtone.connect(overtoneGain);
        overtoneGain.connect(gain);
        gain.connect(ctx.destination);

        osc.start(cursor);
        overtone.start(cursor);
        osc.stop(cursor + duration);
        overtone.stop(cursor + duration);

        this.activeNodes.add(osc);
        this.activeNodes.add(overtone);
        this.activeNodes.add(gain);

        osc.onended = () => {
          this.activeNodes.delete(osc);
          this.activeNodes.delete(overtone);
          this.activeNodes.delete(gain);
        };
      }
      cursor += duration;
      totalSeconds += duration;
    }

    this.loopTimer = window.setTimeout(() => {
      if (this.playing) {
        this.scheduleSequence();
      }
    }, Math.round(totalSeconds * 1000) + 120);
  }
}
