/** Fixed-size ring of the most recent audio samples (for the classifier's window). */
export class SampleRing {
  private readonly buf: Float32Array;
  private head = 0;
  private filled = 0;

  constructor(readonly capacity: number) {
    this.buf = new Float32Array(capacity);
  }

  get size(): number {
    return this.filled;
  }

  clear(): void {
    this.head = 0;
    this.filled = 0;
  }

  push(samples: Float32Array): void {
    const n = samples.length;
    if (n >= this.capacity) {
      this.buf.set(samples.subarray(n - this.capacity));
      this.head = 0;
      this.filled = this.capacity;
      return;
    }
    const first = Math.min(n, this.capacity - this.head);
    this.buf.set(samples.subarray(0, first), this.head);
    if (first < n) this.buf.set(samples.subarray(first), 0);
    this.head = (this.head + n) % this.capacity;
    this.filled = Math.min(this.capacity, this.filled + n);
  }

  /** The latest `n` samples, oldest first, copied into a new array (it is handed to a worker). */
  latest(n: number): Float32Array {
    const count = Math.min(n, this.filled);
    const out = new Float32Array(count);
    const start = (this.head - count + this.capacity) % this.capacity;
    const first = Math.min(count, this.capacity - start);
    out.set(this.buf.subarray(start, start + first));
    if (first < count) out.set(this.buf.subarray(0, count - first), first);
    return out;
  }
}
