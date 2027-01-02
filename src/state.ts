import { demos, inspectCode, SimulationError, stepsFor } from './simulation';
import type { DemoKey, Evaluation, FlowStep, Program } from './simulation';

export type SimulationState = {
  code: string;
  demoKey: DemoKey | null;
  program: Program | null;
  evaluation: Evaluation | null;
  previousEvaluation: Evaluation | null;
  steps: FlowStep[];
  currentStep: number;
  playing: boolean;
  interaction: boolean;
  value: string;
  committedValue: string;
  message: string;
  error: boolean;
};

export type SimulationAction =
  | { type: 'choose'; key: DemoKey }
  | { type: 'edit'; code: string }
  | { type: 'run' | 'toggle' | 'tick' | 'next' | 'previous' | 'restart' }
  | { type: 'seek'; index: number }
  | { type: 'draft'; value: string }
  | { type: 'commit'; value: string; submitted: boolean };

export function createSimulation(code = demos[1].code, demoKey: DemoKey | null = 'input'): SimulationState {
  return {
    code, demoKey, program: null, evaluation: null, previousEvaluation: null,
    steps: [], currentStep: -1, playing: false, interaction: false,
    value: '', committedValue: '', message: 'Ready to simulate', error: false,
  };
}

export function visibleEvaluation(state: SimulationState): Evaluation | null {
  return state.currentStep === state.steps.length - 1 && state.evaluation
    ? state.evaluation : state.previousEvaluation;
}

function start(state: SimulationState, playing: boolean): SimulationState {
  const inspected = inspectCode(state.code);
  if (!inspected.demo) {
    return { ...createSimulation(state.code, state.demoKey), message: inspected.message, error: true };
  }
  const program = inspected.demo;
  const value = program.widget?.initial ?? '';
  try {
    const evaluation = program.evaluate(value, false);
    return {
      ...createSimulation(state.code, state.demoKey), program, evaluation,
      steps: stepsFor(program, evaluation), currentStep: 0, playing,
      value, committedValue: value, message: inspected.message,
    };
  } catch (error) {
    if (!(error instanceof SimulationError)) throw error;
    return { ...createSimulation(state.code, state.demoKey), message: error.message, error: true };
  }
}

export function simulationReducer(state: SimulationState, action: SimulationAction): SimulationState {
  switch (action.type) {
    case 'choose': {
      const demo = demos.find((entry) => entry.key === action.key)!;
      return createSimulation(demo.code, action.key);
    }
    case 'edit':
      return action.code === state.code ? state : {
        ...createSimulation(action.code, null), message: 'Code changed · run to simulate',
      };
    case 'run':
      return start(state, true);
    case 'toggle':
      if (state.playing) return { ...state, playing: false };
      if (!state.program || state.currentStep < 0 || state.currentStep === state.steps.length - 1) {
        return start(state, true);
      }
      return { ...state, playing: true };
    case 'tick':
      if (!state.playing) return state;
      return {
        ...state, currentStep: Math.min(state.currentStep + 1, state.steps.length - 1),
        playing: state.currentStep + 1 < state.steps.length - 1,
      };
    case 'next':
      if (!state.program || state.currentStep < 0) return start(state, false);
      return { ...state, playing: false, currentStep: Math.min(state.currentStep + 1, state.steps.length - 1) };
    case 'previous':
      return { ...state, playing: false, currentStep: Math.max(-1, state.currentStep - 1) };
    case 'restart':
      return createSimulation(state.code, state.demoKey);
    case 'seek':
      return { ...state, playing: false, currentStep: action.index };
    case 'draft':
      return { ...state, value: action.value };
    case 'commit': {
      if (!state.program || (!state.error && !action.submitted && action.value === state.committedValue)) return state;
      try {
        const evaluation = state.program.evaluate(action.value, action.submitted);
        return {
          ...state, value: action.value, committedValue: action.value,
          previousEvaluation: visibleEvaluation(state), evaluation,
          steps: stepsFor(state.program, evaluation, true),
          interaction: true, currentStep: 0, playing: true,
          message: action.submitted ? 'Button event · tracing a rerun' : 'Widget changed · tracing a rerun',
          error: false,
        };
      } catch (error) {
        if (!(error instanceof SimulationError)) throw error;
        return { ...state, value: action.value, playing: false, message: error.message, error: true };
      }
    }
  }
}
