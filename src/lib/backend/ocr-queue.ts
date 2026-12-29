type Release = () => void;
type Entry = { grant: () => void };

// One active job per process. Keep only callbacks in the waiting list.
export class OcrQueue {
  private active = false;
  private readonly waiting: Entry[] = [];
  constructor(private readonly capacity = 2, private readonly waitMs = 10000) {}

  acquire(signal: AbortSignal): Promise<Release | null> {
    if (signal.aborted) return Promise.resolve(null);
    if (!this.active) {
      this.active = true;
      return Promise.resolve(this.lease());
    }
    if (this.waiting.length >= this.capacity) return Promise.resolve(null);
    return new Promise(resolve => {
      const cleanup = () => {
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
      };
      const cancel = () => {
        const index = this.waiting.indexOf(entry);
        if (index < 0) return;
        this.waiting.splice(index, 1);
        cleanup();
        resolve(null);
      };
      const entry: Entry = {grant: () => {
        cleanup();
        resolve(this.lease());
      }};
      const timer = setTimeout(cancel, this.waitMs);
      this.waiting.push(entry);
      signal.addEventListener('abort', cancel, { once: true });
    });
  }

  private lease(): Release {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const next = this.waiting.shift();
      if (next) next.grant();
      else this.active = false;
    };
  }
}
