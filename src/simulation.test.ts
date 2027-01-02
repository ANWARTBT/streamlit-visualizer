import { describe, expect, it } from 'vitest';
import { demos, inspectCode, SimulationError, stepsFor, type DemoKey, type Program } from './simulation';

function compile(source: string): Program {
  const result = inspectCode(source);
  if (!result.demo) throw new Error(result.message);
  return result.demo;
}

function builtin(key: DemoKey): Program {
  const demo = demos.find((candidate) => candidate.key === key);
  if (!demo) throw new Error(`Missing built-in ${key}`);
  return compile(demo.code);
}

function script(body: string): Program {
  return compile(`import streamlit as st\n${body}`);
}

describe('built-in scripts are interpreted, not replaced by templates', () => {
  it('renders the literal hello title and write on their source lines', () => {
    const program = builtin('hello');
    const evaluation = program.evaluate('', false);
    expect(program.appTitle).toBe('Hello, Streamlit');
    expect(program.widget).toBeNull();
    expect(program.button).toBeNull();
    expect(evaluation).toEqual({ outputs: [{ text: 'A tiny app with a big idea.', line: 4 }] });
    expect(stepsFor(program, evaluation).map((step) => [step.phase, step.codeLine])).toEqual([
      ['run', 1], ['render', 3], ['response', 4],
    ]);
  });

  it('keeps empty text empty and makes the button transient', () => {
    const program = builtin('input');
    expect(program.widget).toEqual({ kind: 'text', label: 'Enter your name', initial: '', line: 5 });
    expect(program.button).toEqual({ label: 'Submit', line: 7 });
    expect(program.evaluate('', false).outputs).toEqual([]);
    expect(program.evaluate('', true).outputs).toEqual([{ text: 'Hello ', line: 8 }]);
    expect(program.evaluate('Ada', true).outputs).toEqual([{ text: 'Hello Ada', line: 8 }]);
    expect(program.evaluate('Ada', false).outputs).toEqual([]);
  });

  it('uses the declared numeric default, zero and negative values without fallbacks', () => {
    const program = builtin('math');
    expect(program.widget?.initial).toBe('7');
    expect(program.evaluate('7', false).outputs).toEqual([]);
    expect(program.evaluate('7', true).outputs).toEqual([{ text: 'Twice your number: 14', line: 8 }]);
    expect(program.evaluate('0', true).outputs).toEqual([{ text: 'Twice your number: 0', line: 8 }]);
    expect(program.evaluate('-4', true).outputs).toEqual([{ text: 'Twice your number: -8', line: 8 }]);
    expect(program.evaluate('-4', false).outputs).toEqual([]);
  });

  it('renders the initial selection and each actual conditional branch', () => {
    const program = builtin('select');
    expect(program.widget).toEqual({
      kind: 'select', label: 'Choose a style', initial: 'Friendly',
      options: ['Friendly', 'Formal', 'Playful'], line: 5,
    });
    expect(program.evaluate('Friendly', false).outputs).toEqual([{ text: 'Hey there!', line: 8 }]);
    expect(program.evaluate('Formal', false).outputs).toEqual([{ text: 'Good day to you.', line: 10 }]);
    expect(program.evaluate('Playful', false).outputs).toEqual([{ text: 'Howdy, superstar!', line: 12 }]);
    const evaluation = program.evaluate('Playful', false);
    expect(stepsFor(program, evaluation, true).map((step) => [step.phase, step.codeLine])).toEqual([
      ['event', 5], ['rerun', 1], ['response', 12],
    ]);
  });

  it('renders the original chart data and highlights the chart call, not its closing brace', () => {
    const program = builtin('chart');
    const evaluation = program.evaluate('', false);
    expect(program.appTitle).toBe('Weekly visits');
    expect(evaluation).toEqual({ outputs: [], chart: {
      kind: 'line', label: 'visits', values: [12, 19, 15, 26, 22, 34, 29], line: 10,
    } });
    expect(stepsFor(program, evaluation).map((step) => step.codeLine)).toEqual([1, 4, 10]);
  });
});

describe('supported source edits change the evaluated page', () => {
  it('reflects the audit tripling example, labels, defaults and numeric constraints', () => {
    const program = script([
      'st.title("Triple it")',
      'number = st.number_input("Amount", min_value=-10, max_value=20, value=0, step=0.5)',
      'if st.button("Multiply"):',
      '    st.write("Tripled:", number * 3)',
    ].join('\n'));
    expect(program.appTitle).toBe('Triple it');
    expect(program.widget).toEqual({ kind: 'number', label: 'Amount', initial: '0', min: -10, max: 20, step: 0.5, line: 3 });
    expect(program.button?.label).toBe('Multiply');
    expect(program.evaluate('7', true).outputs).toEqual([{ text: 'Tripled: 21', line: 5 }]);
    expect(program.evaluate('-2.5', true).outputs).toEqual([{ text: 'Tripled: -7.5', line: 5 }]);
    expect(program.evaluate('0', true).outputs).toEqual([{ text: 'Tripled: 0', line: 5 }]);
  });

  it('reflects edited text defaults and multiple writes without a button', () => {
    const program = script([
      'st.title("")',
      'name = st.text_input(label="Who?", value="Grace")',
      'st.write("Welcome", name)',
      'st.write(name, "!")',
    ].join('\n'));
    expect(program.appTitle).toBe('');
    expect(program.widget).toEqual({ kind: 'text', label: 'Who?', initial: 'Grace', line: 3 });
    expect(program.evaluate('Grace', false).outputs).toEqual([
      { text: 'Welcome Grace', line: 4 }, { text: 'Grace !', line: 5 },
    ]);
    expect(program.evaluate('', false).outputs).toEqual([
      { text: 'Welcome ', line: 4 }, { text: ' !', line: 5 },
    ]);
  });

  it('uses edited select options, index, comparisons and branch output', () => {
    const program = script([
      'mode = st.selectbox("Language", ["English", "French", "Empty"], index=1)',
      'if mode == "English":',
      '    st.write("Hello")',
      'elif mode == "French":',
      '    st.write("Bonjour")',
      'else:',
      '    st.write("")',
    ].join('\n'));
    expect(program.widget).toEqual({ kind: 'select', label: 'Language', initial: 'French', options: ['English', 'French', 'Empty'], line: 2 });
    expect(program.evaluate('French', false).outputs).toEqual([{ text: 'Bonjour', line: 6 }]);
    expect(program.evaluate('English', false).outputs).toEqual([{ text: 'Hello', line: 4 }]);
    expect(program.evaluate('Empty', false).outputs).toEqual([{ text: '', line: 8 }]);
    expect(() => program.evaluate('not an option', false)).toThrow(SimulationError);
  });

  it('retains an empty select option instead of choosing a fabricated fallback', () => {
    const program = script('choice = st.selectbox("Choice", ["", "Other"])\nst.write(choice)');
    expect(program.widget?.initial).toBe('');
    expect(program.evaluate('', false).outputs).toEqual([{ text: '', line: 3 }]);
  });

  it('honors import aliases, a changed DataFrame column and a bar chart', () => {
    const program = compile([
      'import streamlit as ui',
      'import pandas as table',
      'ui.title("Changed data")',
      'visits = table.DataFrame({',
      '    "downloads": [0, -5, 3 * 4, 2.5], # not template data',
      '})',
      'ui.bar_chart(visits)',
    ].join('\n'));
    expect(program.evaluate('', false).chart).toEqual({ kind: 'bar', label: 'downloads', values: [0, -5, 12, 2.5], line: 7 });
  });

  it('supports unaliased imports and a direct numeric list, including an empty chart', () => {
    const program = compile('import streamlit\nstreamlit.bar_chart([0, -2, 4])');
    expect(program.evaluate('', false).chart).toEqual({ kind: 'bar', label: 'value', values: [0, -2, 4], line: 2 });
    expect(script('st.line_chart([])').evaluate('', false).chart?.values).toEqual([]);
  });

  it('evaluates chart data from the current numeric widget rather than fixed values', () => {
    const program = script('n = st.number_input("n", value=2)\nst.line_chart([n, n * 3, -1])');
    expect(program.evaluate('0', false).chart?.values).toEqual([0, 0, -1]);
    expect(program.evaluate('-2', false).chart?.values).toEqual([-2, -6, -1]);
  });

  it('does not let a consumer mutation of chart results overwrite the script data', () => {
    const program = script('st.line_chart([1, 2, 3])');
    const first = program.evaluate('', false);
    first.chart!.values[0] = 99;
    expect(program.evaluate('', false).chart?.values).toEqual([1, 2, 3]);
  });

  it('supports named constants, numeric defaults and Streamlit positional number arguments', () => {
    const program = script([
      'label = "Count"',
      'factor = 3',
      'n = st.number_input(label, -5, 5, -2, 1)',
      'answer = n * factor + 1',
      'st.write(answer)',
    ].join('\n'));
    expect(program.widget).toEqual({ kind: 'number', label: 'Count', initial: '-2', min: -5, max: 5, step: 1, line: 4 });
    expect(program.evaluate('-2', false).outputs).toEqual([{ text: '-5', line: 6 }]);
    expect(script('n = st.number_input("n")\nst.write(n)').widget?.initial).toBe('0');
    expect(script('n = st.number_input("n", min_value=2)\nst.write(n)').widget?.initial).toBe('2');
  });

  it('preserves numeric precedence, floor division, modulo and right-associative powers', () => {
    const program = script('n = st.number_input("n", value=-3)\nst.write(-n ** 2, (-n) ** 2, n // 2, n % 2, n / 2, 2 ** -2, 2 ** 3 ** 2, 1 + 2 * 3)');
    expect(program.evaluate('-3', false).outputs).toEqual([{ text: '-9 9 -2 1 -1.5 0.25 512 7', line: 3 }]);
    expect(script('st.write(3 % -2, -3 // -2)').evaluate('', false).outputs[0].text).toBe('-1 1');
    expect(script('st.write(1.0 // 0.1, 5.5 % 2)').evaluate('', false).outputs[0].text).toBe('9 1.5');
  });

  it('supports nested branches, scalar truthiness and short-circuited boolean guards', () => {
    const program = script([
      'n = st.number_input("n", value=2)',
      'if n != 0 and 6 / n > 1:',
      '    if not (n < 0):',
      '        st.write("positive", n)',
      'elif n == 0:',
      '    st.write("zero")',
      'else:',
      '    st.write("negative")',
    ].join('\n'));
    expect(program.evaluate('2', false).outputs).toEqual([{ text: 'positive 2', line: 5 }]);
    expect(program.evaluate('0', false).outputs).toEqual([{ text: 'zero', line: 7 }]);
    expect(program.evaluate('-2', false).outputs).toEqual([{ text: 'negative', line: 9 }]);
    expect(script('name = st.text_input("Name")\nif name:\n    st.write(name)').evaluate('', false).outputs).toEqual([]);
  });

  it('supports a standalone button and an assigned button without fabricating an input', () => {
    const direct = script('if st.button("Go"):\n    st.write("Done")');
    expect(direct.widget).toBeNull();
    expect(direct.evaluate('', false).outputs).toEqual([]);
    expect(direct.evaluate('', true).outputs).toEqual([{ text: 'Done', line: 3 }]);
    const assigned = script('clicked = st.button("Go")\nif clicked:\n    st.write("Done")');
    expect(assigned.evaluate('', true).outputs).toEqual([{ text: 'Done', line: 4 }]);
    expect(assigned.evaluate('', false).outputs).toEqual([]);
  });
});

describe('comments, strings and source positions', () => {
  it('never discovers widgets, charts or imports inside comments and strings', () => {
    const program = script([
      '# st.number_input("fake") and st.button("fake")',
      'st.title("A # selectbox, bar_chart and text_input")',
      'st.write("literal st.line_chart(data) and import os")',
    ].join('\n'));
    expect(program.widget).toBeNull();
    expect(program.button).toBeNull();
    expect(program.evaluate('', false)).toEqual({ outputs: [{ text: 'literal st.line_chart(data) and import os', line: 4 }] });
    expect(inspectCode('# import streamlit as st\n"st.title(\'not a real call\')"').demo).toBeNull();
  });

  it('decodes supported quoted escapes without interpreting string contents as source', () => {
    const program = script("st.title('User\\'s # page')\nst.write(\"quote: \\\" # still string\", 'line\\nnext', 'tab\\tend', 'C:\\\\tmp')");
    expect(program.appTitle).toBe("User's # page");
    expect(program.evaluate('', false).outputs).toEqual([{ text: 'quote: " # still string line\nnext tab\tend C:\\tmp', line: 3 }]);
  });

  it('keeps blank/comment shifts and the source of each distinct widget event', () => {
    const source = demos.find((demo) => demo.key === 'math')!.code;
    const program = compile(`\n# introduction\n\n${source}`);
    expect(program.firstLine).toBe(4);
    expect(program.renderLine).toBe(6);
    expect(program.widget?.line).toBe(8);
    expect(program.button?.line).toBe(10);
    const click = program.evaluate('4', true);
    const input = program.evaluate('5', false);
    expect(stepsFor(program, click, true).map((step) => step.codeLine)).toEqual([10, 4, 11]);
    expect(stepsFor(program, input, true).map((step) => step.codeLine)).toEqual([8, 4, 6]);
    expect(stepsFor(program, program.evaluate('7', false)).map((step) => step.phase)).toEqual(['run', 'render', 'response']);
  });

  it('uses the render line when a title or control is the only initial output', () => {
    const program = script('st.title("Waiting")\nif st.button("Run"):\n    st.write("Now")');
    const initial = program.evaluate('', false);
    expect(initial.outputs).toEqual([]);
    expect(stepsFor(program, initial)[2].codeLine).toBe(2);
  });
});

describe('explicit rejection instead of guessing or discarding code', () => {
  it.each([
    { body: 'import os\nst.title("x")', line: 2, reason: /Unsupported import/ },
    { body: 'from streamlit import title\nst.title("x")', line: 2, reason: /not supported/ },
    { body: 'ui.title("x")', line: 2, reason: /Undefined import alias/ },
    { body: 'st.markdown("x")', line: 2, reason: /Unsupported statement call/ },
    { body: 'st.title("x", help="ignored?")', line: 2, reason: /Unsupported argument help/ },
    { body: 'name = st.text_input("Name", key="id")', line: 2, reason: /Unsupported argument key/ },
    { body: 'st.write("x", unsafe_allow_html=True)', line: 2, reason: /Unsupported write keyword/ },
    { body: 'st.line_chart([1], width=500)', line: 2, reason: /Unsupported argument width/ },
    { body: 'st.title("x")\nfor x in [1, 2]:\n    st.write(x)', line: 3, reason: /not supported/ },
    { body: 'st.title("x")\nprint("not discarded")', line: 3, reason: /unsupported function/ },
    { body: 'st.write(__import__("os"))', line: 2, reason: /unsupported function/ },
    { body: 'st.write(missing)', line: 2, reason: /Undefined identifier/ },
    { body: 'st.title("x")\nif False:\n    st.write(missing)', line: 4, reason: /Undefined identifier/ },
    { body: 'st.title("x")\nif True:\n    st.write("ok")\nelse:\n    st.write(missing)', line: 6, reason: /Undefined identifier/ },
    { body: 'st.title("x")\nif False:\n    st.write("x", help=True)', line: 4, reason: /Unsupported write keyword/ },
    { body: 'st.title("x")\nif False:\n    st.slider("Hidden")', line: 4, reason: /Unsupported statement call/ },
    { body: 'if True:\n    x = 2\nst.write("x")', line: 3, reason: /Assignments inside branches/ },
    { body: 'if True:\n    st.text_input("Conditional")', line: 3, reason: /Unsupported statement call/ },
    { body: 'st.text_input("a")\nst.number_input("b")', line: 3, reason: /Only one input/ },
    { body: 'st.title("a")\nst.title("b")', line: 3, reason: /Only one title/ },
    { body: 'st.button("a")\nst.button("b")', line: 3, reason: /Only one button/ },
    { body: 'st.line_chart([1])\nst.bar_chart([2])', line: 3, reason: /Only one chart/ },
    { body: 'x = 1\nx = 2\nst.write(x)', line: 3, reason: /Reassigning identifier/ },
    { body: 'st = 2\nst.write(st)', line: 2, reason: /Reassigning identifier/ },
    { body: 'name = st.text_input("Name")\nst.title(name)', line: 3, reason: /must be constant/ },
    { body: 'st.selectbox("Pick", [])', line: 2, reason: /Expected a strings value/ },
    { body: 'st.selectbox("Pick", ["a"], index=1)', line: 2, reason: /index must identify/ },
    { body: 'st.selectbox("Pick", ["a", "a"])', line: 2, reason: /Duplicate selectbox/ },
    { body: 'st.number_input("n", value="7")', line: 2, reason: /Expected a number/ },
    { body: 'st.number_input("n", min_value=2, max_value=1)', line: 2, reason: /min_value/ },
    { body: 'st.number_input("n", step=0)', line: 2, reason: /step must be positive/ },
    { body: 'st.write("x" * 3)', line: 2, reason: /requires numeric operands/ },
    { body: 'st.write([1, 2])', line: 2, reason: /write supports only/ },
    { body: 'st.bar_chart([1, "two"])', line: 2, reason: /Lists must contain only/ },
    { body: 'st.write(1 < 2 < 3)', line: 2, reason: /Chained comparisons/ },
    { body: 'st.write(f"value {1}")', line: 2, reason: /Expected/ },
    { body: 'st.write("x"); st.write("y")', line: 2, reason: /Unsupported character/ },
    { body: 'st.write(1 + )', line: 2, reason: /Expected an expression/ },
    { body: 'st.write("unfinished)', line: 2, reason: /Unterminated string/ },
    { body: 'st.write([1, 2)', line: 2, reason: /Unmatched closing/ },
    { body: 'st.write([1, 2]', line: 2, reason: /Unclosed/ },
    { body: 'if True\n    st.write("x")', line: 2, reason: /Expected/ },
    { body: 'if True:\nst.write("x")', line: 3, reason: /indented/ },
    { body: 'st.title("x")\nelse:\n    st.write("orphan")', line: 3, reason: /not supported/ },
    { body: '    st.title("indented")', line: 2, reason: /Unexpected indentation/ },
    { body: 'if True:\n\tst.write("tab")', line: 3, reason: /Use spaces/ },
    { body: 'st.write(07)', line: 2, reason: /leading zeros/ },
    { body: 'st.text_input("x", value="a", value="b")', line: 2, reason: /Duplicate keyword/ },
    { body: 'st.text_input("x", label="y")', line: 2, reason: /supplied more than once/ },
  ])('rejects $body at line $line', ({ body, line, reason }) => {
    const result = inspectCode(`import streamlit as st\n${body}`);
    expect(result.demo).toBeNull();
    expect(result.message).toContain(`Line ${line}:`);
    expect(result.message).toMatch(reason);
  });

  it('requires a real, correctly cased import before use and rejects incomplete imports', () => {
    for (const source of ['st.title("x")', 'import Streamlit as st\nst.title("x")', 'import streamlit as', '# import streamlit as st']) {
      const result = inspectCode(source);
      expect(result.demo).toBeNull();
      expect(result.message).toMatch(/^Line \d+:/);
    }
  });

  it('validates DataFrame structure and kwargs instead of dropping columns', () => {
    for (const call of [
      'pd.DataFrame({"a": [1], "b": [2]})',
      'pd.DataFrame({"a": ["not numeric"]})',
      'pd.DataFrame({"a": [1]}, index=[0])',
      'pd.DataFrame([1, 2])',
    ]) {
      const result = inspectCode(`import streamlit as st\nimport pandas as pd\nst.line_chart(${call})`);
      expect(result.demo).toBeNull();
      expect(result.message).toMatch(/^Line 3:/);
    }
  });

  it('bounds adversarial expression depth with a normal source error, not a stack crash', () => {
    const unary = inspectCode(`import streamlit as st\nst.write(${'-'.repeat(300)}1)`);
    const addition = inspectCode(`import streamlit as st\nst.write(${Array.from({ length: 300 }, () => '1').join('+')})`);
    expect(unary.demo).toBeNull();
    expect(unary.message).toMatch(/^Line 2:.*deeply/);
    expect(addition.demo).toBeNull();
    expect(addition.message).toMatch(/^Line 2:.*deeply/);
  });
});

describe('numeric failures are useful, typed UI errors', () => {
  it.each(['', ' ', 'not a number', 'NaN', 'Infinity', '0x10', '1e999'])('rejects numeric widget value %j', (value) => {
    const program = builtin('math');
    expect(() => program.evaluate(value, true)).toThrow(SimulationError);
    expect(() => program.evaluate(value, true)).toThrow(/^Line 5:/);
  });

  it('reports division by zero at the calculation and permits subsequent valid runs', () => {
    const program = script('n = st.number_input("n", value=2)\nst.write(12 / n)');
    expect(() => program.evaluate('0', false)).toThrow(SimulationError);
    expect(() => program.evaluate('0', false)).toThrow('Line 3: Division by zero');
    expect(program.evaluate('3', false).outputs).toEqual([{ text: '4', line: 3 }]);
  });

  it('rejects invalid initial calculations with a useful source line', () => {
    const result = inspectCode('import streamlit as st\nn = st.number_input("n", value=0)\nst.write(1 / n)');
    expect(result.demo).toBeNull();
    expect(result.message).toContain('Line 3: Division by zero');
  });

  it('reports bounds, nonfinite results and unsafe numeric magnitudes', () => {
    const bounded = script('n = st.number_input("Bounded", min_value=-2, max_value=3, value=0)\nst.write(n)');
    expect(() => bounded.evaluate('-3', false)).toThrow('Line 2: The number must be at least -2');
    expect(() => bounded.evaluate('4', false)).toThrow('Line 2: The number must be at most 3');
    const power = script('n = st.number_input("n", value=1)\nst.write(n ** 1000)');
    expect(() => power.evaluate('10', false)).toThrow('Line 3: The numeric result is not finite');
    expect(() => power.evaluate('2', false)).toThrow('Line 3: Numbers must stay within the safe numeric range');
    expect(inspectCode('import streamlit as st\nst.write(9007199254740993)').message).toContain('Line 2: Numbers must stay within the safe numeric range');
  });
});
