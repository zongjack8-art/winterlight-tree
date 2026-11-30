export function damp(current: number, target: number, speed: number, delta: number) {
  return target + (current - target) * Math.exp(-speed * delta);
}

export class Spring {
  value = 0;
  private velocity = 0;

  constructor(private readonly speed: number) {}

  step(target: number, delta: number) {
    const offset = this.value - target;
    const impulse = this.velocity + this.speed * offset;
    const decay = Math.exp(-this.speed * delta);
    this.value = target + (offset + impulse * delta) * decay;
    this.velocity = (this.velocity - impulse * this.speed * delta) * decay;
    if (Math.abs(this.value - target) < 0.0002 && Math.abs(this.velocity) < 0.002) {
      this.value = target;
      this.velocity = 0;
    }
    return this.value;
  }
}
