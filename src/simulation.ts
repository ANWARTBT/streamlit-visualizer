export type DemoKey = 'hello' | 'input' | 'math' | 'select' | 'chart';

export type Demo = {
  key: DemoKey;
  name: string;
  short: string;
  description: string;
  code: string;
  appTitle: string;
  widget: 'text' | 'button' | 'number' | 'select' | 'chart';
  result: (value: string, submitted: boolean) => string;
  chart?: number[];
};

export const demos: Demo[] = [
  {
    key: 'hello', name: 'Hello, Streamlit', short: 'Text & title', description: 'Your first rendered elements',
    code: 'import streamlit as st\n\nst.title("Hello, Streamlit")\nst.write("A tiny app with a big idea.")',
    appTitle: 'Hello, Streamlit', widget: 'button', result: () => 'A tiny app with a big idea.',
  },
  {
    key: 'input', name: 'Say hello', short: 'Text input', description: 'A widget value survives a rerun',
    code: 'import streamlit as st\n\nst.title("My First App")\n\nname = st.text_input("Enter your name")\n\nif st.button("Submit"):\n    st.write("Hello", name)',
    appTitle: 'My First App', widget: 'text', result: (value, submitted) => submitted ? `Hello ${value || 'there'}` : '',
  },
  {
    key: 'math', name: 'Quick calculation', short: 'Number input', description: 'Use widget state in Python',
    code: 'import streamlit as st\n\nst.title("Double it")\n\nnumber = st.number_input("Pick a number", value=7)\n\nif st.button("Calculate"):\n    st.write("Twice your number:", number * 2)',
    appTitle: 'Double it', widget: 'number', result: (value, submitted) => submitted ? `Twice your number:  ${Number(value || 7) * 2}` : '',
  },
  {
    key: 'select', name: 'Choose a greeting', short: 'Selectbox', description: 'Selection drives conditional logic',
    code: 'import streamlit as st\n\nst.title("Pick a greeting")\n\nstyle = st.selectbox("Choose a style", ["Friendly", "Formal", "Playful"])\n\nif style == "Friendly":\n    st.write("Hey there!")\nelif style == "Formal":\n    st.write("Good day to you.")\nelse:\n    st.write("Howdy, superstar!")',
    appTitle: 'Pick a greeting', widget: 'select', result: (value) => ({ Friendly: 'Hey there!', Formal: 'Good day to you.', Playful: 'Howdy, superstar!' }[value] || 'Hey there!'),
  },
  {
    key: 'chart', name: 'Tiny chart', short: 'Data display', description: 'Python data becomes a visual',
    code: 'import streamlit as st\nimport pandas as pd\n\nst.title("Weekly visits")\n\ndata = pd.DataFrame({\n    "visits": [12, 19, 15, 26, 22, 34, 29]\n})\n\nst.line_chart(data)',
    appTitle: 'Weekly visits', widget: 'chart', result: () => '7 values rendered as a line chart.', chart: [12, 19, 15, 26, 22, 34, 29],
  },
];

export type FlowStep = { title: string; detail: string; phase: 'run' | 'render' | 'event' | 'rerun' | 'response'; codeLine: number; direction: 'code-backend' | 'backend-frontend' | 'frontend-backend' | 'none' };

const flow: FlowStep[] = [
  { title: 'The script starts', detail: 'Run tells Streamlit to execute your Python file. On a fresh app session, the script runs from its first line.', phase: 'run', codeLine: 1, direction: 'code-backend' },
  { title: 'Python builds the page', detail: 'Calls such as st.title() and st.text_input() describe elements. Streamlit turns those calls into a page update for the browser.', phase: 'render', codeLine: 3, direction: 'backend-frontend' },
  { title: 'A widget changes', detail: 'The browser sends the new widget value as an event. The value is associated with this app session; this is a teaching simulation, not a live network trace.', phase: 'event', codeLine: 5, direction: 'frontend-backend' },
  { title: 'The script reruns', detail: 'A widget interaction triggers a top-to-bottom rerun. At the widget call, Python reads the current value, then evaluates the rest of the script.', phase: 'rerun', codeLine: 5, direction: 'code-backend' },
  { title: 'The page updates', detail: 'Python evaluates the current state and sends the resulting elements to the browser. The app displays the new output.', phase: 'response', codeLine: 8, direction: 'backend-frontend' },
];

export function stepsFor(demo: Demo): FlowStep[] {
  if (demo.widget === 'button') return [flow[0], { ...flow[1], codeLine: 3, detail: 'Streamlit evaluates st.title() and st.write(), then sends those elements to the browser to display.' }, { title: 'No widget event yet', detail: 'This example has no interactive input. The browser shows the elements produced by the initial script run.', phase: 'response', codeLine: 4, direction: 'backend-frontend' }];
  if (demo.widget === 'chart') return [flow[0], { ...flow[1], codeLine: 4, title: 'Python builds the chart', detail: 'The Python script creates a small data frame. st.line_chart() turns it into a chart element in the page update.' }, { title: 'The chart appears', detail: 'The browser displays the chart data sent by the backend. The chart is a rendered result of the Python call.', phase: 'response', codeLine: 9, direction: 'backend-frontend' }];
  if (demo.widget === 'select') return [
    flow[0],
    { ...flow[1], codeLine: 3, detail: 'The title and selectbox call describe the initial page. Python sends those UI elements to the browser.' },
    { ...flow[2], codeLine: 5, title: 'A selection changes', detail: 'Choosing a different style in the browser sends the new selectbox value as a widget event for this app session.' },
    { ...flow[3], codeLine: 5, detail: 'The script reruns top to bottom. At st.selectbox(), Python gets the latest selection and evaluates the matching condition.' },
    { ...flow[4], codeLine: 8, detail: 'Python chooses the greeting branch for the selected style and sends the updated output to the browser.' },
  ];
  return flow;
}

export function inspectCode(code: string): { demo: Demo | null; message: string } {
  const lower = code.toLowerCase();
  if (!/import\s+streamlit\s+as\s+st/.test(lower) && !/import\s+streamlit/.test(lower)) return { demo: null, message: 'Add “import streamlit as st” to visualize a supported Streamlit example.' };
  const detected = lower.includes('text_input') && lower.includes('button') ? demos.find((demo) => demo.widget === 'text')
    : lower.includes('number_input') ? demos.find((demo) => demo.widget === 'number')
      : lower.includes('selectbox') ? demos.find((demo) => demo.widget === 'select')
        : lower.includes('line_chart') || lower.includes('bar_chart') ? demos.find((demo) => demo.widget === 'chart')
          : lower.includes('st.title') || lower.includes('st.write') ? demos.find((demo) => demo.widget === 'button') : undefined;
  if (!detected) return { demo: null, message: 'This visualizer supports title/write, text_input + button, number_input, selectbox, and chart examples.' };
  const title = code.match(/st\.title\(\s*['"]([^'"]+)['"]\s*\)/)?.[1];
  const custom = title ? { ...detected, appTitle: title } : detected;
  return { demo: custom, message: 'Supported Streamlit pattern detected. The simulation maps your code to this interaction model.' };
}
