// A worker in a file of its own, which has to be fetched and may not come.
/** Whether a worker's error means that its file never came (no connection, or a version that has since been replaced):
 *  the browser has nothing to say about it, unlike an error in its code. */
export const neverCame = (e: Event) => !(e as ErrorEvent).message;

/** A worker that is made again when its file did not come. What it is told to remember is kept until it has started. */
export class Helper<Told, Answer> {
  private w!: Worker; private kept: Map<string, Told> | null = new Map(); private tries = 0;
  /** `missing`: its file did not come, for the `n`-th time running. */
  constructor(private make: () => Worker, private answer: (a: Answer) => void, private failed: (message: string) => void, private missing: (n: number) => void) { this.start(); }
  private start() {
    const w = this.w = this.make();
    w.onmessage = (e: MessageEvent<Answer | 'ready'>) => { if (e.data === 'ready') { this.kept = null; this.tries = 0; } else this.answer(e.data); };
    w.onerror = e => {
      if (!this.kept || !neverCame(e)) { this.failed(e.message); return; }
      w.terminate(); this.missing(++this.tries);
      setTimeout(() => this.start(), Math.min(30000, 1000 * 2 ** this.tries));
    };
    for (const m of this.kept?.values() ?? []) w.postMessage(m);
  }
  /** Something to remember; `about` what: a later word about the same takes its place. */
  tell(about: string, m: Told) { this.kept?.set(about, m); this.w.postMessage(m); }
  /** Something to work out now. Not kept: by the time a new one has come it is out of date. */
  ask(m: unknown) { this.w.postMessage(m); }
}
