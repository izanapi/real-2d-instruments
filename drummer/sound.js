import {clamp} from './ui.js';

const drums = ['hiHat','crash','snare','highTom','lowTom','ride','kick'];
const pans = {hiHat:-.38,crash:-.25,snare:-.09,highTom:.10,lowTom:.27,ride:.39,kick:0,metronome:0};
const settings = {dry:['acoustic',6,.65],rock:['rock',3,1],synth:[null,6,1]};
const tau = Math.PI * 2;
const frequencies = [2137,2789,3681,4693,6319];
const durations = {hiHat:.20,crash:1.43,snare:.33,highTom:.47,lowTom:.58,ride:1.03,kick:.40,metronome:.075};

function synth(ctx, drum, index) {
  const duration = durations[drum];
  const sampleRate = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, Math.ceil(duration * sampleRate), sampleRate);
  const data = buffer.getChannelData(0);
  const strong = [.21,.57,1][index >> 1];
  const tuning = index % 2 ? 1.009 : .991;
  let seed = 35 + drums.indexOf(drum) * 471 + index * 6173;
  let mid = 0, low = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / sampleRate;
    const fade = Math.min(1, t / .0006, (duration - t) / .022);
    seed = (Math.imul(seed,1664525) + 1013904223) | 0;
    const white = (seed >>> 8) / 8388608 - 1;
    mid += (white - mid) * .45;
    low += (white - low) * .083;
    const bright = white - mid, middle = mid - low;
    const decay = seconds => Math.exp(-t / seconds);
    const sine = frequency => Math.sin(tau * tuning * frequency * t);
    let sound = 0;
    if (drum === 'metronome') {
      sound = .32 * sine(strong > .8 ? 1590 : 1140) * decay(.015) + .044 * bright * decay(.005);
    } else if (drum === 'kick') {
      const phase = tau * tuning * (53*t + (59+25*strong)*.024*(1-decay(.024)));
      sound = .67*Math.sin(phase)*decay(.072) + (.28*Math.sin(2*phase)+.105*Math.sin(3*phase))*decay(.038)
            + (.045+.105*strong)*bright*decay(.010);
    } else if (drum === 'snare') {
      sound = (.29*sine(185)+.11*sine(323)+.043*sine(517))*decay(.044)
            + (.25*middle+(.27+.31*strong)*bright)*decay(.046+.022*strong)*(.84+.16*Math.cos(tau*79*t));
    } else if (drum === 'highTom' || drum === 'lowTom') {
      const frequency = drum === 'highTom' ? 157 : 107;
      const phase = tau * tuning * (frequency*t+(39+20*strong)*.027*(1-decay(.027)));
      sound = .51*Math.sin(phase)*decay(frequency > 125 ? .083 : .106)
            + (.175*Math.sin(1.54*phase)+.12*Math.sin(2*phase))*decay(.055)
            + (.093+.084*strong)*bright*decay(.012);
    } else {
      const partials = frequencies.reduce((sum,frequency,j) => sum + [.28,.25,.21,.16,.10][j]*sine(frequency),0);
      if (drum === 'hiHat') sound = ((.31+.2*strong)*bright+.23*partials)*decay(.023+.016*strong);
      if (drum === 'ride') sound = (.21*sine(2321)+.09*sine(3773))*decay(.106)
          + (.12*partials+.19*bright)*decay(.24)+(.11+.12*strong)*middle*decay(.018);
      if (drum === 'crash') sound = ((.38+.16*strong)*bright+.20*middle+.19*partials)*decay(.24+.1*strong)
          + .23*bright*decay(.028);
    }
    data[i] = sound * fade;
  }
  return buffer;
}

export class DrumSound {
  context = null;
  kit = 'dry';
  banks = new Map();
  loads = new Map();
  fetches = new Map();
  takes = {};
  voices = new Set();

  prefetch(kit) {
    const [prefix,count] = settings[kit];
    if (!prefix || this.fetches.has(kit)) return;
    const bytes = Promise.all(drums.map(async drum => [drum, await Promise.all(
      Array.from({length:count}, async (_, index) => {
        const response = await fetch(`samples/${prefix}-${drum}-${index}.wav`);
        if (!response.ok) throw Error('Audio file unavailable');
        return response.arrayBuffer();
      })
    )]));
    bytes.catch(() => this.fetches.delete(kit));
    this.fetches.set(kit, bytes);
  }

  async enable(kit) {
    if (!this.context) {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) throw Error('Web Audio unavailable');
      this.context = new Context({latencyHint:'interactive'});
      const compressor = this.context.createDynamicsCompressor();
      compressor.threshold.value = -6;
      compressor.knee.value = 2;
      compressor.ratio.value = 12;
      compressor.attack.value = .002;
      compressor.release.value = .08;
      this.bus = this.context.createGain();
      this.bus.gain.value = .65;
      this.bus.connect(compressor).connect(this.context.destination);
      this.clicks = [synth(this.context, 'metronome', 2), synth(this.context, 'metronome', 5)];
    }
    const resumed = this.context.resume();
    await Promise.all([resumed, this.load(kit)]);
  }

  load(kit) {
    if (this.banks.has(kit)) return Promise.resolve();
    if (this.loads.has(kit)) return this.loads.get(kit);
    const [prefix,count] = settings[kit];
    this.prefetch(kit);
    const load = Promise.resolve().then(async () => {
      const bank = {};
      if (prefix) {
        const bytes = await this.fetches.get(kit);
        await Promise.all(bytes.map(async ([drum,data]) => {
          bank[drum] = await Promise.all(data.map(buffer => this.context.decodeAudioData(buffer.slice(0))));
        }));
        this.fetches.delete(kit);
      } else {
        for (const drum of drums) bank[drum] = Array.from({length:count}, (_, i) => synth(this.context,drum,i));
      }
      this.banks.set(kit,bank);
    }).finally(() => this.loads.delete(kit));
    this.loads.set(kit,load);
    return load;
  }

  hit(drum, force, time = this.context?.currentTime) {
    if (!this.context || this.context.state !== 'running') return;
    const bank = this.banks.get(this.kit)?.[drum];
    if (!bank && drum !== 'metronome') return;
    const layer = Math.min(2,Math.floor(clamp(force,0,1)*3));
    const perLayer = bank ? bank.length / 3 : 1;
    const key = this.kit + drum;
    const take = this.takes[key] || 0;
    this.takes[key] = (take+1) % perLayer;
    const source = this.context.createBufferSource();
    source.buffer = drum === 'metronome' ? this.clicks[force > .8 ? 1 : 0] : bank[layer*perLayer+take];
    const volume = this.context.createGain();
    volume.gain.value = .19*Math.min(1,force/.44)+.81*Math.pow(force,.85);
    source.connect(volume);
    let pan;
    if (this.context.createStereoPanner) {
      pan = this.context.createStereoPanner();
      pan.pan.value = (pans[drum] || 0) * settings[this.kit][2];
      volume.connect(pan).connect(this.bus);
    } else {
      volume.connect(this.bus);
    }
    this.voices.add(source);
    source.onended = () => {
      this.voices.delete(source);
      source.disconnect();
      volume.disconnect();
      pan?.disconnect();
    };
    if (this.voices.size > 56) this.voices.values().next().value.stop();
    source.start(time);
    return source;
  }
}
