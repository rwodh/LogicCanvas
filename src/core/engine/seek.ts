import type { GraphView } from '../graph/graph-view';
import { appendStepLog, apply, cloneValue, initialState } from './reducer';
import type { AlgorithmModule, Keyframe, Step, Trace, VisualState } from './types';

const KEYFRAME_BUDGET = 64 * 1024 * 1024;

/** Build snapshots of the recorded prefix. Index -1 is the initial state. */
export function buildKeyframes(g: GraphView, m: AlgorithmModule, steps: Step[]): Keyframe[] {
  const initial = initialState(g, m);
  const frames: Keyframe[] = [{ index: -1, state: withoutLog(initial) }];
  if (steps.length < 64) return frames;

  // Estimate from the final recorded state, including its log and matrices.
  const estimate = cloneValue(initial);
  steps.forEach((step, index) => apply(estimate, step, index));
  const estimatedBytes = Math.max(1, JSON.stringify(estimate).length * 2);
  const interval = Math.max(64, Math.ceil(steps.length * estimatedBytes / KEYFRAME_BUDGET));
  const current = cloneValue(initial);
  steps.forEach((step, index) => {
    apply(current, step, index);
    if ((index + 1) % interval === 0) frames.push({ index, state: withoutLog(current) });
  });
  return frames;
}

function withoutLog(state: VisualState): VisualState {
  const snapshot = cloneValue(state);
  snapshot.log = [];
  return snapshot;
}

/** Return an independent state after applying steps 0 through index, inclusive. */
export function stateAt(trace: Trace, index: number): VisualState {
  if (!Number.isInteger(index) || index < -1 || index >= trace.steps.length) {
    throw new RangeError('Step index must be between -1 and ' + (trace.steps.length - 1) + '.');
  }
  let low = 0;
  let high = trace.keyframes.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if ((trace.keyframes[mid] as Keyframe).index <= index) low = mid;
    else high = mid - 1;
  }
  const frame = trace.keyframes[low];
  if (!frame || frame.index > index) throw new Error('Trace has no initial keyframe.');
  const state = cloneValue(frame.state);
  state.log = [];
  for (let i = 0; i <= frame.index; i++) {
    const step = trace.steps[i];
    if (!step) throw new Error('Trace is missing step ' + i + '.');
    appendStepLog(state, step, i);
  }
  for (let i = frame.index + 1; i <= index; i++) {
    const step = trace.steps[i];
    if (!step) throw new Error('Trace is missing step ' + i + '.');
    apply(state, step, i);
  }
  return state;
}
