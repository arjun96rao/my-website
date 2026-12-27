/** The zipper-toothed ripcord: drag to pull, scored on speed and smoothness. */

const PITCH = 9;
const TEETH = 16;
const GEAR_R = (PITCH * TEETH) / (Math.PI * 2);
const GEAR_Y = 41 + GEAR_R;
const REACH = 41;
const BINS = 16;
const STALL_MS = 110;
/** Travel per second of the built-in steady pull. */
const STEADY = 5;

export interface PullResult {
  /** 0 to 1, drives launch spin. */
  quality: number;
  slips: number;
}

/**
 * Speed is read at evenly spaced teeth along the strip rather than evenly in
 * time, so a hand that hesitates shows up no matter how often it is sampled.
 */
export class Pull {
  travel = 0;
  slips = 0;
  private lastTime: number;
  private crossed = 0;
  private crossedAt: number;
  private raw: number[] = [];
  private speeds: number[] = [];
  private pace = 0;
  private slipping = false;

  constructor(time: number) {
    this.lastTime = time;
    this.crossedAt = time;
  }

  /** Feed a position (1 is the end stop, overshoot is fine). Returns true when the gear skips a tooth. */
  move(travel: number, time: number) {
    let slipped = false;
    const from = this.travel;
    if (travel > from) {
      while (this.crossed < BINS && (this.crossed + 1) / BINS <= travel + 1e-6) {
        const mark = (this.crossed + 1) / BINS;
        const at = this.lastTime + ((time - this.lastTime) * (mark - from)) / (travel - from);
        slipped = this.tooth(1000 / BINS / Math.max(0.5, at - this.crossedAt)) || slipped;
        this.crossed++;
        this.crossedAt = at;
      }
      this.travel = Math.min(1, travel);
    }
    this.lastTime = time;
    return slipped;
  }

  /** Call while the hand is still. A stop lets the strip ride off the gear. */
  stall(time: number) {
    if (this.slipping || this.crossed < 2 || this.crossed >= BINS - 1 || time - this.crossedAt < STALL_MS) return false;
    this.slipping = true;
    this.slips++;
    return true;
  }

  private tooth(raw: number) {
    // Three teeth are engaged at once, which also irons out sampling jitter.
    const { speeds } = this;
    this.raw.push(raw);
    const mesh = this.raw.slice(-3);
    const speed = mesh.length / mesh.reduce((sum, v) => sum + 1 / v, 0);
    const settled = speeds.length >= 4 && speeds.length < BINS - 1;
    speeds.push(speed);
    const jerk = settled && (speed < this.pace * 0.52 || speed > this.pace * 2.1);
    this.pace = speeds.length < 4 ? speed : this.pace * 0.7 + speed * 0.3;
    if (jerk && !this.slipping) {
      this.slipping = true;
      this.slips++;
      return true;
    }
    if (!jerk && speed > this.pace * 0.8) this.slipping = false;
    return false;
  }

  result(): PullResult {
    // The first and last teeth are the hand starting and stopping.
    const run = this.speeds.slice(3, Math.max(4, BINS - 1));
    if (!run.length) return { quality: 0.25, slips: this.slips };
    const seconds = run.reduce((sum, v) => sum + 1 / (v * BINS), 0);
    const speed = run.length / BINS / seconds;
    const mean = run.reduce((sum, v) => sum + v, 0) / run.length;
    let rough = 0;
    for (let i = 1; i < run.length; i++) rough += Math.abs(run[i] - run[i - 1]);
    rough /= mean * Math.max(1, run.length - 1);
    const smooth = Math.min(1, Math.max(0, 1.12 - rough * 2.2));
    const engaged = Math.min(1, this.travel / 0.9);
    const quality = (1 - Math.exp(-speed / 2.2)) * (0.68 + 0.32 * smooth) * 0.92 ** this.slips * engaged;
    return { quality: Math.min(1, Math.max(0.25, quality)), slips: this.slips };
  }
}

interface Handlers {
  onGrab(): void;
  /** Strip speed in travel per second. */
  onPull(speed: number): void;
  onSlip(count: number): void;
  onLaunch(result: PullResult): void;
  onCancel(): void;
}

const NS = 'http://www.w3.org/2000/svg';

export class Ripcord {
  private root: HTMLElement;
  private svg: SVGSVGElement;
  private strip: SVGGElement;
  private gear: SVGGElement;
  private marks: SVGGElement;
  private grip: HTMLElement;
  private handlers: Handlers;
  private gearX = 72;
  private length = 200;
  private travel = 0;
  private gearAngle = 0;
  private gearSpeed = 0;
  private pull: Pull | null = null;
  private auto = 0;
  private grabX = 0;
  private returning = false;
  private speed = 0;

  constructor(root: HTMLElement, handlers: Handlers) {
    this.root = root;
    this.handlers = handlers;
    this.svg = root.querySelector('svg')!;
    this.strip = root.querySelector('[data-strip]')!;
    this.gear = root.querySelector('[data-gear]')!;
    this.marks = root.querySelector('[data-marks]')!;
    this.grip = root.querySelector('[data-grip]')!;
    this.layout();
    new ResizeObserver(() => { if (!this.pull) this.layout(); }).observe(root);

    this.grip.addEventListener('pointerdown', (event) => {
      if (this.pull || event.button !== 0) return;
      event.preventDefault();
      this.grip.setPointerCapture(event.pointerId);
      this.grabX = event.clientX;
      this.begin(event.timeStamp);
    });
    this.grip.addEventListener('pointermove', (event) => {
      if (!this.pull || this.auto || !this.grip.hasPointerCapture(event.pointerId)) return;
      const coalesced = event.getCoalescedEvents?.() ?? [];
      for (const e of coalesced.length ? coalesced : [event]) {
        this.advance((e.clientX - this.grabX) / this.length, e.timeStamp);
        if (!this.pull) return;
      }
    });
    const release = () => {
      if (!this.pull || this.auto) return;
      if (this.travel > 0.4) this.launch();
      else this.cancel();
    };
    this.grip.addEventListener('pointerup', release);
    this.grip.addEventListener('pointercancel', release);
  }

  /** The no-drag alternative: a decent, perfectly even pull. */
  steady() {
    if (this.pull) return;
    this.begin(performance.now());
    this.auto = performance.now();
  }

  private begin(time: number) {
    this.travel = 0;
    this.returning = false;
    this.marks.replaceChildren();
    this.pull = new Pull(time);
    this.root.dataset.pulling = '';
    this.handlers.onGrab();
  }

  private advance(target: number, time: number) {
    const pull = this.pull;
    if (!pull) return;
    // The launcher ratchets, so the strip never pushes back in.
    const travel = Math.min(1, Math.max(this.travel, target));
    const slipped = pull.move(target, time);
    this.gearAngle += ((travel - this.travel) * this.length) / GEAR_R;
    this.travel = travel;
    if (slipped) this.slip();
    if (travel >= 0.985) this.launch();
  }

  private slip() {
    const pull = this.pull!;
    this.gearAngle -= PITCH / GEAR_R / 2;
    const mark = document.createElementNS(NS, 'path');
    const x = this.gearX - this.travel * this.length;
    mark.setAttribute('d', `M${x - 4} 17 L${x} 11 L${x + 4} 17`);
    this.marks.append(mark);
    this.gear.classList.remove('skip');
    void this.root.offsetWidth;
    this.gear.classList.add('skip');
    navigator.vibrate?.(12);
    this.handlers.onSlip(pull.slips);
  }

  private launch() {
    const result = this.pull!.result();
    this.gearSpeed = 26 * result.quality;
    this.finish();
    this.handlers.onLaunch(result);
  }

  private cancel() {
    this.finish();
    this.handlers.onCancel();
  }

  private finish() {
    this.pull = null;
    this.auto = 0;
    this.speed = 0;
    this.returning = true;
    delete this.root.dataset.pulling;
  }

  private layout() {
    const width = this.root.clientWidth;
    if (!width) return;
    this.gearX = Math.min(160, Math.max(64, width - 430));
    this.length = Math.min(320, width - this.gearX - REACH - 56);
    this.svg.setAttribute('viewBox', `0 0 ${width} 92`);
    this.root.style.setProperty('--gear-x', `${this.gearX}px`);

    // Rack teeth hang off the strip exactly one gear pitch apart.
    const right = this.gearX + REACH;
    const left = right - REACH - this.length + 14;
    let teeth = '';
    for (let x = this.gearX + 27; x > left + 4; x -= PITCH) teeth = `L${x - 3.4} 34 L${x - 2} 41 L${x + 2} 41 L${x + 3.4} 34 ${teeth}`;
    this.root.querySelector('[data-rack]')!.setAttribute('d', `M${left} 23 V34 ${teeth} H${right + 4} V23 Z`);
    this.root.querySelector('[data-handle]')!.setAttribute('transform', `translate(${right} 0)`);
    this.root.querySelector('[data-housing]')!.setAttribute('transform', `translate(${this.gearX} 0)`);
    const end = right + this.length + 50;
    this.root.querySelector('[data-guide]')!.setAttribute('d', `M${this.gearX + 44} 28.5 H${end} M${end} 23 v11`);

    let gear = '';
    for (let i = 0; i < TEETH; i++) {
      const a = -Math.PI / 2 + ((i + 0.5) / TEETH) * Math.PI * 2;
      for (const [r, off] of [[GEAR_R - 5, -0.13], [GEAR_R + 2.6, -0.055], [GEAR_R + 2.6, 0.055], [GEAR_R - 5, 0.13]])
        gear += `${gear ? 'L' : 'M'}${(Math.cos(a + off) * r).toFixed(2)} ${(Math.sin(a + off) * r).toFixed(2)}`;
    }
    this.root.querySelector('[data-cog]')!.setAttribute('d', `${gear}Z`);
    this.draw();
  }

  private draw() {
    const x = this.travel * this.length;
    this.strip.setAttribute('transform', `translate(${x.toFixed(2)} 0)`);
    this.grip.style.transform = `translateX(${(this.gearX + REACH - 14 + x).toFixed(2)}px)`;
    this.gear.setAttribute('transform', `translate(${this.gearX} ${GEAR_Y}) rotate(${((this.gearAngle * 180) / Math.PI).toFixed(2)})`);
  }

  /** Once per animation frame. */
  tick(now: number, dt: number) {
    const before = this.travel;
    if (this.pull && this.auto) this.advance(((now - this.auto) / 1000) * STEADY, now);
    else if (this.pull?.stall(now)) this.slip();

    if (this.pull) {
      const speed = (this.travel - before) / Math.max(dt, 1e-3);
      this.speed += (Math.max(speed, 0) - this.speed) * Math.min(1, dt * 14);
      this.handlers.onPull(this.speed);
    } else if (this.returning) {
      // Free of the gear, the strip slides home while the gear coasts.
      this.travel *= Math.exp(-dt * 9);
      if (this.travel < 0.002) { this.travel = 0; this.returning = false; }
    }
    if (!this.pull && this.gearSpeed > 0.05) {
      this.gearAngle += this.gearSpeed * dt;
      this.gearSpeed *= Math.exp(-dt * 2.2);
      if (this.gearSpeed <= 0.05) {
        const tooth = (Math.PI * 2) / TEETH;
        this.gearAngle = Math.round(this.gearAngle / tooth) * tooth;
      }
    }
    this.draw();
  }
}
