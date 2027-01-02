import { describe, expect, it } from 'vitest';
import { demos } from './simulation';
import { createSimulation, simulationReducer, visibleEvaluation } from './state';
import type { SimulationState } from './state';

function finish(state: SimulationState): SimulationState {
  for (let index = 0; index < state.steps.length; index++) state = simulationReducer(state, { type: 'tick' });
  return state;
}

function run(code: string): SimulationState {
  return finish(simulationReducer(createSimulation(code, null), { type: 'run' }));
}

const numberCode = 'import streamlit as st\nn = st.number_input("Amount", value=7)\nif st.button("Triple"):\n    st.write("Result:", n * 3)';

describe('simulation transitions', () => {
  it('renders the initial select branch without inventing a widget event', () => {
    const state = run(demos[3].code);
    expect(visibleEvaluation(state)?.outputs.map((output) => output.text)).toEqual(['Hey there!']);
    expect(state.steps.map((step) => step.phase)).toEqual(['run', 'render', 'response']);
    expect(state.playing).toBe(false);
  });

  it('renders a committed button result only at the response step', () => {
    let state = run(numberCode);
    state = simulationReducer(state, { type: 'commit', value: '7', submitted: true });
    expect(visibleEvaluation(state)?.outputs).toEqual([]);
    expect(state.steps.map((step) => step.phase)).toEqual(['event', 'rerun', 'response']);
    state = finish(state);
    expect(visibleEvaluation(state)?.outputs.map((output) => output.text)).toEqual(['Result: 21']);
  });

  it('does not recompute a displayed result from uncommitted draft text', () => {
    let state = run(demos[1].code);
    state = finish(simulationReducer(state, { type: 'commit', value: 'Ada', submitted: true }));
    state = simulationReducer(state, { type: 'draft', value: 'Grace' });
    expect(visibleEvaluation(state)?.outputs.map((output) => output.text)).toEqual(['Hello Ada']);
    expect(state.committedValue).toBe('Ada');
  });

  it.each(['0', '-3'])('clears transient button output on a numeric change to %s', (value) => {
    let state = run(numberCode);
    state = finish(simulationReducer(state, { type: 'commit', value: '7', submitted: true }));
    state = simulationReducer(state, { type: 'commit', value, submitted: false });
    expect(visibleEvaluation(state)?.outputs[0].text).toBe('Result: 21');
    state = finish(state);
    expect(visibleEvaluation(state)?.outputs).toEqual([]);
    state = finish(simulationReducer(state, { type: 'commit', value, submitted: true }));
    expect(visibleEvaluation(state)?.outputs[0].text).toBe(`Result: ${Number(value) * 3}`);
  });

  it('invalidates the old scenario and ignores its queued tick on editing', () => {
    let state = simulationReducer(createSimulation(), { type: 'run' });
    state = simulationReducer(state, { type: 'edit', code: demos[4].code });
    state = simulationReducer(state, { type: 'tick' });
    expect(state.program).toBeNull();
    expect(state.currentStep).toBe(-1);
    expect(state.playing).toBe(false);
    state = finish(simulationReducer(state, { type: 'toggle' }));
    expect(visibleEvaluation(state)?.chart?.values).toEqual([12, 19, 15, 26, 22, 34, 29]);
  });

  it.each(['run', 'toggle', 'next'] as const)('validates unsupported code through %s', (type) => {
    const state = simulationReducer(createSimulation('print("not Streamlit")', null), { type });
    expect(state.error).toBe(true);
    expect(state.program).toBeNull();
    expect(state.steps).toEqual([]);
    expect(state.playing).toBe(false);
  });

  it('selecting another demo resets values, results and playback', () => {
    let state = run(numberCode);
    state = finish(simulationReducer(state, { type: 'commit', value: '9', submitted: true }));
    state = simulationReducer(state, { type: 'choose', key: 'select' });
    expect(state.program).toBeNull();
    expect(visibleEvaluation(state)).toBeNull();
    state = finish(simulationReducer(state, { type: 'run' }));
    expect(state.value).toBe('Friendly');
    expect(visibleEvaluation(state)?.outputs[0].text).toBe('Hey there!');
  });

  it('keeps the last successful snapshot on runtime error and permits recovery', () => {
    let state = run('import streamlit as st\nn = st.number_input("Divisor", value=2)\nst.write(12 / n)');
    expect(visibleEvaluation(state)?.outputs[0].text).toBe('6');
    state = simulationReducer(state, { type: 'commit', value: '0', submitted: false });
    expect(state.error).toBe(true);
    expect(state.message).toMatch(/zero/i);
    expect(visibleEvaluation(state)?.outputs[0].text).toBe('6');
    state = finish(simulationReducer(state, { type: 'commit', value: '2', submitted: false }));
    expect(state.error).toBe(false);
    expect(visibleEvaluation(state)?.outputs[0].text).toBe('6');
  });

  it('pauses, resumes, bounds manual navigation and restarts from source defaults', () => {
    let state = simulationReducer(createSimulation(numberCode, null), { type: 'run' });
    state = simulationReducer(state, { type: 'toggle' });
    state = simulationReducer(state, { type: 'tick' });
    expect(state.currentStep).toBe(0);
    state = simulationReducer(state, { type: 'toggle' });
    state = finish(state);
    state = simulationReducer(state, { type: 'next' });
    expect(state.currentStep).toBe(state.steps.length - 1);
    state = simulationReducer(state, { type: 'seek', index: 0 });
    state = simulationReducer(state, { type: 'previous' });
    state = simulationReducer(state, { type: 'previous' });
    expect(state.currentStep).toBe(-1);
    state = simulationReducer(state, { type: 'restart' });
    expect(visibleEvaluation(state)).toBeNull();
    state = simulationReducer(state, { type: 'next' });
    expect(state.value).toBe('7');
    expect(state.currentStep).toBe(0);
    expect(state.playing).toBe(false);
  });
});
