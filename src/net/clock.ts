/**
 * Estimates the offset between this phone's clock and the server's, NTP style: ask the server for
 * its time several times, keep the sample with the shortest round trip, and assume the reply was
 * sent half way through it. serverNow() then gives the server's time in milliseconds.
 */
export class ServerClock {
  offset = 0;
  rtt = Infinity;
  constructor(private fetchServerMs: () => Promise<number>) {}

  async sync(samples = 5) {
    for (let i = 0; i < samples; i++) {
      const t0 = performance.timeOrigin + performance.now();
      const server = await this.fetchServerMs();
      const t1 = performance.timeOrigin + performance.now();
      if (t1 - t0 < this.rtt) { this.rtt = t1 - t0; this.offset = server - (t0 + t1) / 2; }
    }
    return this;
  }

  now() { return performance.timeOrigin + performance.now() + this.offset; }
}

/** Seconds since a race's start time, on the server's clock. */
export const elapsedSince = (clock: ServerClock, startAtMs: number) => (clock.now() - startAtMs) / 1000;
