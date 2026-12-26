// The workers inside the page itself: for the single file, which has nothing beside it to fetch.
import Predict from './predict.worker?worker&inline';
import Trials from './trials.worker?worker&inline';
export const predictWorker = () => new Predict();
export const trialsWorker = () => new Trials();
