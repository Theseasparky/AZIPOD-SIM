// The two calculations that run beside the app: the predictor, and the trials the menu shows. Each is a file of its own,
// fetched when it is first needed. The offline single file has them inside it instead (./workers.inline).
export const predictWorker = () => new Worker(new URL('./predict.worker.ts', import.meta.url), { type: 'module' });
export const trialsWorker = () => new Worker(new URL('./trials.worker.ts', import.meta.url), { type: 'module' });
