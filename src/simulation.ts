export type DemoKey = 'hello' | 'input' | 'math' | 'select' | 'chart';

export type Demo = {
  key: DemoKey;
  name: string;
  short: string;
  description: string;
  code: string;
};

export const demos: Demo[] = [
  {
    key: 'hello', name: 'Hello, Streamlit', short: 'Text & title', description: 'Your first rendered elements',
    code: 'import streamlit as st\n\nst.title("Hello, Streamlit")\nst.write("A tiny app with a big idea.")',
  },
  {
    key: 'input', name: 'Say hello', short: 'Text input', description: 'A widget value survives a rerun',
    code: 'import streamlit as st\n\nst.title("My First App")\n\nname = st.text_input("Enter your name")\n\nif st.button("Submit"):\n    st.write("Hello", name)',
  },
  {
    key: 'math', name: 'Quick calculation', short: 'Number input', description: 'Use widget state in Python',
    code: 'import streamlit as st\n\nst.title("Double it")\n\nnumber = st.number_input("Pick a number", value=7)\n\nif st.button("Calculate"):\n    st.write("Twice your number:", number * 2)',
  },
  {
    key: 'select', name: 'Choose a greeting', short: 'Selectbox', description: 'Selection drives conditional logic',
    code: 'import streamlit as st\n\nst.title("Pick a greeting")\n\nstyle = st.selectbox("Choose a style", ["Friendly", "Formal", "Playful"])\n\nif style == "Friendly":\n    st.write("Hey there!")\nelif style == "Formal":\n    st.write("Good day to you.")\nelse:\n    st.write("Howdy, superstar!")',
  },
  {
    key: 'chart', name: 'Tiny chart', short: 'Data display', description: 'Python data becomes a visual',
    code: 'import streamlit as st\nimport pandas as pd\n\nst.title("Weekly visits")\n\ndata = pd.DataFrame({\n    "visits": [12, 19, 15, 26, 22, 34, 29]\n})\n\nst.line_chart(data)',
  },
];

export type Widget = {
  kind: 'text' | 'number' | 'select';
  label: string;
  initial: string;
  options?: string[];
  line: number;
  min?: number;
  max?: number;
  step?: number;
};
export type Chart = { kind: 'line' | 'bar'; values: number[]; label: string; line: number };
export type Evaluation = { outputs: { text: string; line: number }[]; chart?: Chart };
// Event origin is execution metadata, not an extra field in the public result shape.
const eventLines = new WeakMap<Evaluation, number>();
export type Program = {
  appTitle: string;
  widget: Widget | null;
  button: { label: string; line: number } | null;
  firstLine: number;
  renderLine: number;
  evaluate: (value: string, submitted: boolean) => Evaluation;
};
export type FlowStep = {
  title: string;
  detail: string;
  phase: 'run' | 'render' | 'event' | 'rerun' | 'response';
  codeLine: number;
  direction: 'code-backend' | 'backend-frontend' | 'frontend-backend' | 'none';
};

/** Expected source/input errors, safe for the UI to display without hiding programming errors. */
export class SimulationError extends Error {
  constructor(line: number, message: string) {
    super(`Line ${line}: ${message}`);
    this.name = 'SimulationError';
  }
}

function fail(line: number, message: string): never {
  throw new SimulationError(line, message);
}

type Token = { kind: 'name' | 'number' | 'string' | 'symbol' | 'newline' | 'indent' | 'dedent' | 'eof'; text: string; line: number };
const stringEscapes: Record<string, string> = { n: '\n', r: '\r', t: '\t', '\\': '\\', '"': '"', "'": "'" };

// Tokenize strings and comments before recognizing statements. Newlines inside brackets
// are continuations; indentation is meaningful only outside those brackets.
function tokenize(source: string): Token[] {
  if (source.length > 100_000) fail(1, 'This teaching subset supports scripts up to 100,000 characters.');
  const nullPosition = source.indexOf('\0');
  if (nullPosition !== -1) fail(source.slice(0, nullPosition).split('\n').length, 'NUL characters are not valid Python source, including inside strings.');
  const tokens: Token[] = [];
  const indentation = [0];
  const brackets: { text: string; line: number }[] = [];
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const line = index + 1;
    const text = lines[index];
    let cursor = 0;
    while (text[cursor] === ' ') cursor += 1;
    if (text[cursor] === '\t') fail(line, 'Use spaces, not tabs, for indentation.');
    if (cursor === text.length || text[cursor] === '#') continue;
    if (!brackets.length) {
      const current = indentation[indentation.length - 1];
      if (cursor > current) {
        indentation.push(cursor);
        if (indentation.length > 21) fail(line, 'At most 20 nested blocks are supported.');
        tokens.push({ kind: 'indent', text: '', line });
      } else if (cursor < current) {
        while (cursor < indentation[indentation.length - 1]) {
          indentation.pop();
          tokens.push({ kind: 'dedent', text: '', line });
        }
        if (cursor !== indentation[indentation.length - 1]) fail(line, 'Indentation does not match an enclosing block.');
      }
    }
    while (cursor < text.length) {
      const character = text[cursor];
      if (character === ' ' || character === '\t') { cursor += 1; continue; }
      if (character === '#') break;
      if (character === '"' || character === "'") {
        const quote = character;
        if (text.slice(cursor, cursor + 3) === quote.repeat(3)) fail(line, 'Triple-quoted strings are not supported.');
        let value = '';
        let closed = false;
        cursor += 1;
        while (cursor < text.length) {
          const next = text[cursor++];
          if (next === quote) { closed = true; break; }
          if (next !== '\\') { value += next; continue; }
          const escape = text[cursor++];
          if (!Object.prototype.hasOwnProperty.call(stringEscapes, escape)) fail(line, 'Unsupported string escape; use n, r, t, backslash or an escaped quote.');
          value += stringEscapes[escape];
        }
        if (!closed) fail(line, 'Unterminated string literal.');
        tokens.push({ kind: 'string', text: value, line });
        continue;
      }
      const rest = text.slice(cursor);
      const name = /^[A-Za-z_][A-Za-z_0-9]*/.exec(rest)?.[0];
      if (name) {
        tokens.push({ kind: 'name', text: name, line });
        cursor += name.length;
        continue;
      }
      const number = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(rest)?.[0];
      if (number) {
        if (/^0\d*[1-9]\d*$/.test(number)) fail(line, 'Decimal integers cannot have leading zeros.');
        finite(Number(number), line);
        tokens.push({ kind: 'number', text: number, line });
        cursor += number.length;
        continue;
      }
      const pair = text.slice(cursor, cursor + 2);
      const symbol = ['==', '!=', '<=', '>=', '//', '**'].includes(pair) ? pair : character;
      if (!'()[]{}.,:=+-*/%<>'.includes(character) && symbol !== '!=') fail(line, `Unsupported character ${JSON.stringify(character)}.`);
      if ('([{'.includes(symbol)) {
        brackets.push({ text: symbol, line });
        if (brackets.length > 40) fail(line, 'At most 40 nested expression delimiters are supported.');
      } else if (')]}'.includes(symbol)) {
        const opening = brackets.pop();
        if (!opening || '([{'.indexOf(opening.text) !== ')]}'.indexOf(symbol)) fail(line, `Unmatched closing ${symbol}.`);
      }
      tokens.push({ kind: 'symbol', text: symbol, line });
      cursor += symbol.length;
    }
    if (!brackets.length) tokens.push({ kind: 'newline', text: '', line });
    if (tokens.length > 15_000) fail(line, 'This teaching subset supports at most 15,000 tokens.');
  }
  if (brackets.length) {
    const opening = brackets[brackets.length - 1];
    fail(opening.line, `Unclosed ${opening.text}; the expression is incomplete.`);
  }
  while (indentation.length > 1) {
    indentation.pop();
    tokens.push({ kind: 'dedent', text: '', line: lines.length });
  }
  tokens.push({ kind: 'eof', text: '', line: lines.length });
  return tokens;
}

type Scalar = string | number | boolean | null;
type Expr = (
  | { kind: 'literal'; value: Scalar }
  | { kind: 'variable'; name: string }
  | { kind: 'list'; items: Expr[] }
  | { kind: 'dictionary'; entries: { key: Expr; value: Expr }[] }
  | { kind: 'unary'; operator: string; operand: Expr }
  | { kind: 'binary'; operator: string; left: Expr; right: Expr }
  | { kind: 'call'; path: string[]; args: { name?: string; value: Expr }[] }
) & { line: number };
type Statement = (
  | { kind: 'import'; module: string; alias: string }
  | { kind: 'assign'; name: string; value: Expr }
  | { kind: 'expression'; value: Expr }
  | { kind: 'if'; branches: { condition: Expr | null; body: Statement[] }[] }
) & { line: number };

const reserved = {
  if: true, elif: true, else: true, import: true, as: true, from: true, for: true,
  while: true, def: true, class: true, return: true, pass: true, try: true, except: true,
  with: true, lambda: true, and: true, or: true, not: true, in: true, is: true,
  True: true, False: true, None: true, break: true, continue: true, raise: true,
  assert: true, del: true, global: true, nonlocal: true, yield: true, async: true,
  await: true, finally: true,
};

class Parser {
  private cursor = 0;
  private depth = 0;
  constructor(private readonly tokens: Token[]) {}
  private get current(): Token { return this.tokens[this.cursor]; }
  private take(): Token { return this.tokens[this.cursor++]; }
  private at(text: string): boolean { return this.current.text === text && (this.current.kind === 'name' || this.current.kind === 'symbol'); }
  private accept(text: string): boolean { if (!this.at(text)) return false; this.take(); return true; }
  private expect(text: string): Token {
    if (!this.at(text)) fail(this.current.line, `Expected ${JSON.stringify(text)}; syntax is incomplete or unsupported.`);
    return this.take();
  }
  private identifier(): Token {
    const token = this.current;
    if (token.kind !== 'name' || Object.prototype.hasOwnProperty.call(reserved, token.text)) fail(token.line, 'Expected an identifier.');
    return this.take();
  }
  private endLine(): void {
    if (this.current.kind !== 'newline') fail(this.current.line, `Unexpected ${JSON.stringify(this.current.text)}; only one supported statement per line is allowed.`);
    this.take();
  }
  parse(): Statement[] {
    const result: Statement[] = [];
    while (this.current.kind !== 'eof') result.push(this.statement());
    return result;
  }
  private statement(): Statement {
    const token = this.current;
    if (token.kind === 'indent' || token.kind === 'dedent') fail(token.line, 'Unexpected indentation.');
    if (this.accept('import')) {
      const module = this.identifier().text;
      const alias = this.accept('as') ? this.identifier().text : module;
      this.endLine();
      return { kind: 'import', module, alias, line: token.line };
    }
    if (this.accept('if')) {
      const branches: Extract<Statement, { kind: 'if' }>['branches'] = [];
      branches.push({ condition: this.expression(), body: this.block() });
      while (this.accept('elif')) branches.push({ condition: this.expression(), body: this.block() });
      if (this.accept('else')) branches.push({ condition: null, body: this.block() });
      return { kind: 'if', branches, line: token.line };
    }
    if (token.kind === 'name' && Object.prototype.hasOwnProperty.call(reserved, token.text)) fail(token.line, `Statement ${JSON.stringify(token.text)} is not supported here.`);
    if (token.kind === 'name' && this.tokens[this.cursor + 1]?.text === '=') {
      const name = this.identifier().text;
      this.expect('=');
      const value = this.expression();
      this.endLine();
      return { kind: 'assign', name, value, line: token.line };
    }
    const value = this.expression();
    this.endLine();
    return { kind: 'expression', value, line: token.line };
  }
  private block(): Statement[] {
    this.expect(':');
    this.endLine();
    const opening = this.take();
    if (opening.kind !== 'indent') fail(opening.line, 'Expected an indented, nonempty branch.');
    const statements: Statement[] = [];
    while (this.current.kind !== 'dedent' && this.current.kind !== 'eof') statements.push(this.statement());
    if (!statements.length) fail(this.current.line, 'Empty branches are not supported.');
    if (this.current.kind !== 'dedent') fail(this.current.line, 'Incomplete branch.');
    this.take();
    return statements;
  }
  private guarded(read: () => Expr): Expr {
    this.depth += 1;
    if (this.depth > 80) fail(this.current.line, 'This expression is nested too deeply for the teaching subset.');
    const expression = read();
    this.depth -= 1;
    return expression;
  }
  private expression(): Expr { return this.guarded(() => this.logicalOr()); }
  private binary(read: () => Expr, operators: string[]): Expr {
    let left = read();
    while (operators.some((operator) => this.at(operator))) {
      const token = this.take();
      left = { kind: 'binary', operator: token.text, left, right: read(), line: token.line };
    }
    return left;
  }
  private logicalOr(): Expr { return this.binary(() => this.logicalAnd(), ['or']); }
  private logicalAnd(): Expr { return this.binary(() => this.logicalNot(), ['and']); }
  private logicalNot(): Expr {
    if (!this.at('not')) return this.comparison();
    const token = this.take();
    return { kind: 'unary', operator: 'not', operand: this.guarded(() => this.logicalNot()), line: token.line };
  }
  private comparison(): Expr {
    const left = this.addition();
    if (!['==', '!=', '<', '>', '<=', '>='].some((operator) => this.at(operator))) return left;
    const token = this.take();
    const result: Expr = { kind: 'binary', operator: token.text, left, right: this.addition(), line: token.line };
    if (['==', '!=', '<', '>', '<=', '>='].some((operator) => this.at(operator))) fail(this.current.line, 'Chained comparisons are not supported; combine comparisons with and/or.');
    return result;
  }
  private addition(): Expr { return this.binary(() => this.multiplication(), ['+', '-']); }
  private multiplication(): Expr { return this.binary(() => this.unary(), ['*', '/', '//', '%']); }
  private unary(): Expr {
    if (!this.at('+') && !this.at('-')) return this.power();
    const token = this.take();
    return { kind: 'unary', operator: token.text, operand: this.guarded(() => this.unary()), line: token.line };
  }
  private power(): Expr {
    const left = this.atom();
    if (!this.at('**')) return left;
    const token = this.take();
    return { kind: 'binary', operator: '**', left, right: this.guarded(() => this.unary()), line: token.line };
  }
  private commaItems<T>(closing: string, read: () => T): T[] {
    const items: T[] = [];
    if (this.accept(closing)) return items;
    do {
      items.push(read());
      if (this.accept(closing)) return items;
      this.expect(',');
    } while (!this.accept(closing));
    return items;
  }
  private atom(): Expr {
    const token = this.take();
    if (token.kind === 'number') return { kind: 'literal', value: Number(token.text), line: token.line };
    if (token.kind === 'string') return { kind: 'literal', value: token.text, line: token.line };
    if (token.kind === 'symbol' && token.text === '(') {
      const expression = this.expression();
      this.expect(')');
      return expression;
    }
    if (token.kind === 'symbol' && token.text === '[') {
      return { kind: 'list', items: this.commaItems(']', () => this.expression()), line: token.line };
    }
    if (token.kind === 'symbol' && token.text === '{') {
      const entries = this.commaItems('}', () => {
        const key = this.expression();
        this.expect(':');
        return { key, value: this.expression() };
      });
      return { kind: 'dictionary', entries, line: token.line };
    }
    if (token.kind !== 'name') fail(token.line, 'Expected an expression; syntax is incomplete or unsupported.');
    if (['True', 'False', 'None'].includes(token.text)) {
      return { kind: 'literal', value: token.text === 'None' ? null : token.text === 'True', line: token.line };
    }
    if (Object.prototype.hasOwnProperty.call(reserved, token.text)) fail(token.line, `Expression ${JSON.stringify(token.text)} is not supported.`);
    const path = [token.text];
    while (this.accept('.')) path.push(this.identifier().text);
    if (!this.accept('(')) {
      if (path.length !== 1) fail(token.line, 'Attribute access is supported only for the documented Streamlit/pandas calls.');
      return { kind: 'variable', name: token.text, line: token.line };
    }
    let hasKeyword = false;
    const names = new Set<string>();
    const args = this.commaItems(')', () => {
      let name: string | undefined;
      if (this.current.kind === 'name' && this.tokens[this.cursor + 1]?.text === '=') {
        name = this.identifier().text;
        this.expect('=');
        if (names.has(name)) fail(this.current.line, `Duplicate keyword ${name}.`);
        names.add(name);
        hasKeyword = true;
      } else if (hasKeyword) fail(this.current.line, 'Positional arguments cannot follow keyword arguments.');
      return { name, value: this.expression() };
    });
    return { kind: 'call', path, args, line: token.line };
  }
}

type Column = { label: string; values: number[] };
type Value = Scalar | number[] | string[] | Column;
type ValueType = 'string' | 'number' | 'boolean' | 'none' | 'numbers' | 'strings' | 'empty-list' | 'column' | 'frame';
type Context = { value: string; submitted: boolean; variables: Map<string, Value>; evaluation: Evaluation; renders: number[] };
type Expression = { type: ValueType; constant?: Value; read: (context: Context) => Value };
type Action = (context: Context) => void;
type Call = Extract<Expr, { kind: 'call' }>;

function fixed(type: ValueType, value: Value): Expression { return { type, constant: value, read: () => value }; }
function scalar(type: ValueType): boolean { return ['string', 'number', 'boolean', 'none'].includes(type); }
function finite(value: number, line: number): number {
  if (!Number.isFinite(value)) fail(line, 'The numeric result is not finite; use smaller finite values.');
  if (Math.abs(value) > Number.MAX_SAFE_INTEGER) fail(line, 'Numbers must stay within the safe numeric range (±9,007,199,254,740,991).');
  return value;
}
function display(value: Value): string {
  if (value === null) return 'None';
  if (typeof value === 'boolean') return value ? 'True' : 'False';
  return String(value);
}

class Compiler {
  private readonly modules = new Map<string, string>();
  private readonly variables = new Map<string, Expression>();
  private hasStreamlit = false;
  private titleLine: number | undefined;
  private chartLine: number | undefined;
  private renderCount = 0;
  private expressionDepth = 0;
  appTitle = 'Streamlit app';
  widget: Widget | null = null;
  button: { label: string; line: number } | null = null;

  private method(call: Call): string {
    const [alias, method, ...rest] = call.path;
    const module = this.modules.get(alias);
    if (!module) fail(call.line, `Undefined import alias or unsupported function ${call.path.join('.')}.`);
    if (!method || rest.length) fail(call.line, `Unsupported call ${call.path.join('.')}.`);
    return `${module}.${method}`;
  }
  private arguments(call: Call, parameters: string[], required: string[]): Map<string, Expr> {
    const result = new Map<string, Expr>();
    let position = 0;
    for (const argument of call.args) {
      const name = argument.name ?? parameters[position++];
      if (!name || !parameters.includes(name)) fail(argument.value.line, `Unsupported argument ${argument.name ?? 'position'} for ${call.path.join('.')}. Supported: ${parameters.join(', ')}.`);
      if (result.has(name)) fail(argument.value.line, `Argument ${name} was supplied more than once.`);
      result.set(name, argument.value);
    }
    for (const name of required) if (!result.has(name)) fail(call.line, `Missing required argument ${name} for ${call.path.join('.')}.`);
    return result;
  }
  private constant(expression: Expr, type: ValueType): Value {
    const result = this.expression(expression);
    if (result.type !== type) fail(expression.line, `Expected a ${type} value, not ${result.type}.`);
    if (result.constant === undefined) fail(expression.line, 'Titles and widget configuration must be constant, not depend on a widget/button value.');
    return result.constant;
  }
  private expression(expression: Expr): Expression {
    this.expressionDepth += 1;
    if (this.expressionDepth > 100) fail(expression.line, 'This expression is nested too deeply for the teaching subset.');
    try {
      return this.readExpression(expression);
    } finally {
      this.expressionDepth -= 1;
    }
  }
  private readExpression(expression: Expr): Expression {
    const line = expression.line;
    switch (expression.kind) {
      case 'literal': return fixed(expression.value === null ? 'none' : typeof expression.value as 'string' | 'number' | 'boolean', expression.value);
      case 'variable': {
        const variable = this.variables.get(expression.name);
        if (!variable) fail(line, `Undefined identifier ${JSON.stringify(expression.name)}.`);
        if (variable.constant !== undefined) return fixed(variable.type, variable.constant);
        return { type: variable.type, read: (context) => context.variables.get(expression.name)! };
      }
      case 'list': {
        const items = expression.items.map((item) => this.expression(item));
        const type = !items.length ? 'empty-list' : items[0].type === 'number' ? 'numbers' : 'strings';
        if (items.some((item) => !['number', 'string'].includes(item.type) || item.type !== items[0].type)) fail(line, 'Lists must contain only numbers or only strings.');
        const read = (context: Context): Value => items.map((item) => item.read(context)) as number[] | string[];
        if (items.every((item) => item.constant !== undefined)) return fixed(type, items.map((item) => item.constant) as number[] | string[]);
        return { type, read };
      }
      case 'dictionary': {
        if (expression.entries.length !== 1) fail(line, 'Only a single-column dictionary for pd.DataFrame is supported.');
        const entry = expression.entries[0];
        const label = this.constant(entry.key, 'string') as string;
        const values = this.expression(entry.value);
        if (values.type !== 'numbers' && values.type !== 'empty-list') fail(entry.value.line, 'DataFrame column values must be a numeric list.');
        if (values.constant !== undefined) return fixed('column', { label, values: values.constant as number[] });
        return { type: 'column', read: (context) => ({ label, values: values.read(context) as number[] }) };
      }
      case 'call': {
        if (this.method(expression) !== 'pandas.DataFrame') fail(line, `Unsupported expression call ${expression.path.join('.')}; widgets must be direct top-level calls/assignments and buttons may also be a top-level if condition.`);
        const args = this.arguments(expression, ['data'], ['data']);
        const data = this.expression(args.get('data')!);
        if (data.type !== 'column') fail(line, 'DataFrame requires a single-column dictionary of numeric values.');
        return { ...data, type: 'frame' };
      }
      case 'unary': {
        const operand = this.expression(expression.operand);
        const logical = expression.operator === 'not';
        if (logical ? !scalar(operand.type) : operand.type !== 'number') fail(line, `${expression.operator} requires ${logical ? 'a scalar' : 'a numeric'} operand.`);
        const apply = (value: Value): Value => logical ? !value : finite(expression.operator === '-' ? -(value as number) : +(value as number), line);
        const type = logical ? 'boolean' : 'number';
        return operand.constant !== undefined ? fixed(type, apply(operand.constant)) : { type, read: (context) => apply(operand.read(context)) };
      }
      case 'binary': {
        const left = this.expression(expression.left);
        const right = this.expression(expression.right);
        const operator = expression.operator;
        const logical = operator === 'and' || operator === 'or';
        const equality = operator === '==' || operator === '!=';
        const ordering = ['<', '>', '<=', '>='].includes(operator);
        if (logical && (left.type !== 'boolean' || right.type !== 'boolean')) fail(line, 'and/or require boolean operands; use explicit comparisons for text and numbers.');
        if (equality && (!scalar(left.type) || !scalar(right.type))) fail(line, 'Equality comparisons support only scalar values.');
        if (!logical && !equality && (left.type !== 'number' || right.type !== 'number')) fail(line, `${operator} requires numeric operands.`);
        const apply = (a: Value, b: Value): Value => {
          const x = a as number;
          const y = b as number;
          switch (operator) {
            case 'and': return Boolean(a && b);
            case 'or': return Boolean(a || b);
            case '==': return a === b || (typeof a === 'boolean' && typeof b === 'number' && Number(a) === b) || (typeof a === 'number' && typeof b === 'boolean' && a === Number(b));
            case '!=': return !(a === b || (typeof a === 'boolean' && typeof b === 'number' && Number(a) === b) || (typeof a === 'number' && typeof b === 'boolean' && a === Number(b)));
            case '<': return x < y;
            case '>': return x > y;
            case '<=': return x <= y;
            case '>=': return x >= y;
            case '+': return finite(x + y, line);
            case '-': return finite(x - y, line);
            case '*': return finite(x * y, line);
            case '/':
            case '//':
            case '%': {
              if (y === 0) fail(line, 'Division by zero. Change the input or guard this calculation with an if condition.');
              if (operator === '/') return finite(x / y, line);
              // Python derives floor division and modulo together, including the
              // rounding adjustment needed for cases such as 1.0 // 0.1.
              let remainder = x % y;
              let quotient = (x - remainder) / y;
              if (remainder !== 0 && (remainder < 0) !== (y < 0)) {
                remainder += y;
                quotient -= 1;
              }
              if (operator === '%') return finite(remainder, line);
              let floor = Math.floor(quotient);
              if (quotient - floor > 0.5) floor += 1;
              return finite(floor, line);
            }
            case '**': return finite(x ** y, line);
            default: return fail(line, `Unsupported operator ${operator}.`);
          }
        };
        const type = logical || equality || ordering ? 'boolean' : 'number';
        if (left.constant !== undefined && right.constant !== undefined) return fixed(type, apply(left.constant, right.constant));
        return { type, read: (context) => {
          const a = left.read(context);
          if (operator === 'and' && !a) return false;
          if (operator === 'or' && a) return true;
          return apply(a, right.read(context));
        } };
      }
    }
  }

  private input(call: Call, method: string): Expression {
    if (this.widget) fail(call.line, 'Only one input widget is supported per script.');
    const parameters = method === 'text_input' ? ['label', 'value'] : method === 'selectbox' ? ['label', 'options', 'index'] : ['label', 'min_value', 'max_value', 'value', 'step'];
    const args = this.arguments(call, parameters, method === 'selectbox' ? ['label', 'options'] : ['label']);
    const label = this.constant(args.get('label')!, 'string') as string;
    const widget: Widget = { kind: method === 'text_input' ? 'text' : method === 'selectbox' ? 'select' : 'number', label, initial: '', line: call.line };
    if (widget.kind === 'text') {
      widget.initial = args.has('value') ? this.constant(args.get('value')!, 'string') as string : '';
    } else if (widget.kind === 'select') {
      const optionsExpression = args.get('options')!;
      const options = this.constant(optionsExpression, 'strings') as string[];
      const index = args.has('index') ? this.constant(args.get('index')!, 'number') as number : 0;
      if (!Number.isInteger(index) || index < 0 || index >= options.length) fail(call.line, 'Selectbox index must identify an existing option in a nonempty string list.');
      if (new Set(options).size !== options.length) fail(call.line, 'Duplicate selectbox options are not supported.');
      widget.options = options;
      widget.initial = options[index];
    } else {
      for (const [argument, field] of [['min_value', 'min'], ['max_value', 'max'], ['step', 'step']] as const) {
        const expression = args.get(argument);
        if (!expression) continue;
        const value = this.expression(expression);
        if (argument !== 'step' && value.type === 'none') continue;
        widget[field] = this.constant(expression, 'number') as number;
      }
      if (widget.min !== undefined && widget.max !== undefined && widget.min > widget.max) fail(call.line, 'number_input min_value must not exceed max_value.');
      if (widget.step !== undefined && widget.step <= 0) fail(call.line, 'number_input step must be positive.');
      const initial = args.has('value') ? this.constant(args.get('value')!, 'number') as number : widget.min ?? 0;
      widget.initial = String(initial);
      this.numericValue(widget, widget.initial);
    }
    this.widget = widget;
    this.renderCount += 1;
    return { type: widget.kind === 'number' ? 'number' : 'string', read: (context) => {
      context.renders.push(call.line);
      if (widget.kind === 'number') return this.numericValue(widget, context.value);
      if (widget.kind === 'select' && !widget.options!.includes(context.value)) fail(call.line, 'Choose one of the selectbox options.');
      return context.value;
    } };
  }
  private numericValue(widget: Widget, text: string): number {
    const trimmed = text.trim();
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) fail(widget.line, `Enter a finite number for ${JSON.stringify(widget.label)}; an empty value is not a number.`);
    const value = finite(Number(trimmed), widget.line);
    if (widget.min !== undefined && value < widget.min) fail(widget.line, `The number must be at least ${widget.min}.`);
    if (widget.max !== undefined && value > widget.max) fail(widget.line, `The number must be at most ${widget.max}.`);
    return value;
  }
  private buttonExpression(call: Call): Expression {
    if (this.button) fail(call.line, 'Only one button is supported per script.');
    const args = this.arguments(call, ['label'], ['label']);
    this.button = { label: this.constant(args.get('label')!, 'string') as string, line: call.line };
    this.renderCount += 1;
    return { type: 'boolean', read: (context) => { context.renders.push(call.line); return context.submitted; } };
  }
  private topExpression(expression: Expr): Expression {
    if (expression.kind === 'call') {
      const method = this.method(expression);
      if (['streamlit.text_input', 'streamlit.number_input', 'streamlit.selectbox'].includes(method)) return this.input(expression, method.split('.')[1]);
      if (method === 'streamlit.button') return this.buttonExpression(expression);
    }
    return this.expression(expression);
  }
  private statement(statement: Statement, depth: number): Action {
    if (statement.kind === 'import') {
      if (depth) fail(statement.line, 'Imports inside branches are not supported.');
      if (!['streamlit', 'pandas'].includes(statement.module)) fail(statement.line, `Unsupported import ${JSON.stringify(statement.module)}; only streamlit and pandas are supported.`);
      if (this.modules.has(statement.alias) || this.variables.has(statement.alias)) fail(statement.line, `Identifier ${statement.alias} is already defined.`);
      this.modules.set(statement.alias, statement.module);
      if (statement.module === 'streamlit') this.hasStreamlit = true;
      return () => {};
    }
    if (statement.kind === 'assign') {
      if (depth) fail(statement.line, 'Assignments inside branches are not supported; branch bodies support writes, charts and nested conditions.');
      if (this.modules.has(statement.name) || this.variables.has(statement.name)) fail(statement.line, `Reassigning identifier ${JSON.stringify(statement.name)} is not supported.`);
      const value = this.topExpression(statement.value);
      if (value.type === 'column') fail(statement.line, 'A dictionary is supported only as DataFrame data, not as a standalone variable.');
      this.variables.set(statement.name, value);
      return (context) => { context.variables.set(statement.name, value.read(context)); };
    }
    if (statement.kind === 'if') {
      const branches = statement.branches.map((branch, index) => {
        let condition: Expression | null = null;
        if (branch.condition) {
          const source = branch.condition;
          condition = !depth && index === 0 && source.kind === 'call' && this.method(source) === 'streamlit.button' ? this.buttonExpression(source) : this.expression(source);
          if (!scalar(condition.type)) fail(source.line, 'Conditions must be scalar values or comparisons.');
        }
        const body = branch.body.map((child) => this.statement(child, depth + 1));
        return { condition, body };
      });
      return (context) => {
        for (const branch of branches) {
          if (!branch.condition || branch.condition.read(context)) {
            for (const action of branch.body) action(context);
            break;
          }
        }
      };
    }
    const source = statement.value;
    if (source.kind !== 'call') fail(statement.line, 'Only supported Streamlit calls may be standalone expressions.');
    const method = this.method(source);
    if (method === 'streamlit.title') {
      if (depth) fail(source.line, 'Conditional titles are not supported.');
      if (this.titleLine !== undefined) fail(source.line, 'Only one title is supported.');
      const args = this.arguments(source, ['body'], ['body']);
      this.appTitle = this.constant(args.get('body')!, 'string') as string;
      this.titleLine = source.line;
      this.renderCount += 1;
      return (context) => { context.renders.push(source.line); };
    }
    if (method === 'streamlit.write') {
      if (!source.args.length) fail(source.line, 'write requires at least one scalar argument.');
      const values = source.args.map((argument) => {
        if (argument.name !== undefined) fail(argument.value.line, `Unsupported write keyword ${argument.name}.`);
        const value = this.expression(argument.value);
        if (!scalar(value.type)) fail(argument.value.line, 'write supports only strings, numbers, booleans and None.');
        return value;
      });
      this.renderCount += 1;
      return (context) => {
        context.renders.push(source.line);
        context.evaluation.outputs.push({ text: values.map((value) => display(value.read(context))).join(' '), line: source.line });
      };
    }
    if (method === 'streamlit.line_chart' || method === 'streamlit.bar_chart') {
      if (this.chartLine !== undefined) fail(source.line, 'Only one chart call is supported per script, including branches.');
      const args = this.arguments(source, ['data'], ['data']);
      const data = this.expression(args.get('data')!);
      if (!['numbers', 'empty-list', 'frame'].includes(data.type)) fail(source.line, 'Charts require a numeric list or a single-column DataFrame.');
      this.chartLine = source.line;
      this.renderCount += 1;
      return (context) => {
        const value = data.read(context);
        const column = data.type === 'frame' ? value as Column : { label: 'value', values: value as number[] };
        context.renders.push(source.line);
        context.evaluation.chart = { kind: method === 'streamlit.bar_chart' ? 'bar' : 'line', values: column.values.slice(), label: column.label, line: source.line };
      };
    }
    if (!depth && ['streamlit.text_input', 'streamlit.number_input', 'streamlit.selectbox', 'streamlit.button'].includes(method)) {
      const value = this.topExpression(source);
      return (context) => { value.read(context); };
    }
    fail(source.line, `Unsupported statement call ${source.path.join('.')}${depth ? '; branch bodies support writes, charts and nested conditions' : ''}.`);
  }
  compile(statements: Statement[]): Program {
    const actions = statements.map((statement) => this.statement(statement, 0));
    const firstLine = statements[0]?.line ?? 1;
    if (!this.hasStreamlit) fail(firstLine, 'Import streamlit (optionally using an alias) before calling its functions.');
    if (!this.renderCount) fail(firstLine, 'The script has no supported Streamlit elements to render.');
    const run = (value: string, submitted: boolean): Context => {
      const context: Context = { value, submitted, variables: new Map(), evaluation: { outputs: [] }, renders: [] };
      for (const action of actions) action(context);
      return context;
    };
    const initial = run(this.widget?.initial ?? '', false);
    // A script whose only output is a false conditional has no initial render;
    // the condition itself is the truthful source location for that empty page.
    const renderLine = initial.renders[0] ?? statements.find((statement) => statement.kind !== 'import')?.line ?? firstLine;
    return {
      appTitle: this.appTitle, widget: this.widget, button: this.button, firstLine, renderLine,
      evaluate: (value, submitted) => {
        const evaluation = run(value, submitted).evaluation;
        eventLines.set(evaluation, submitted && this.button ? this.button.line : this.widget?.line ?? this.button?.line ?? renderLine);
        return evaluation;
      },
    };
  }
}

export function inspectCode(code: string): { demo: Program | null; message: string } {
  try {
    const statements = new Parser(tokenize(code)).parse();
    return { demo: new Compiler().compile(statements), message: 'Supported subset validated. This simulation interprets the displayed script; it does not run Python.' };
  } catch (error) {
    if (!(error instanceof SimulationError)) throw error;
    return { demo: null, message: error.message };
  }
}

export function stepsFor(program: Program, evaluation: Evaluation, interaction = false): FlowStep[] {
  const outputLine = evaluation.outputs[0]?.line ?? evaluation.chart?.line ?? program.renderLine;
  if (interaction) {
    const eventLine = eventLines.get(evaluation) ?? program.widget?.line ?? program.button?.line ?? program.renderLine;
    return [
      { title: 'A widget event arrives', detail: 'The browser sends the committed input value or button click for this session. This is a teaching simulation, not a packet trace.', phase: 'event', codeLine: eventLine, direction: 'frontend-backend' },
      { title: 'The script reruns', detail: 'The supported script is evaluated from the top with the new widget value. A button is true only for its click event.', phase: 'rerun', codeLine: program.firstLine, direction: 'code-backend' },
      { title: 'The page updates', detail: 'The browser displays the writes and chart produced by the branch actually taken on this run.', phase: 'response', codeLine: outputLine, direction: 'backend-frontend' },
    ];
  }
  return [
    { title: 'The script starts', detail: 'The initial run starts at the first statement, using the defaults declared in the script.', phase: 'run', codeLine: program.firstLine, direction: 'code-backend' },
    { title: 'The script builds the page', detail: 'The supported Streamlit calls describe the page elements and input controls.', phase: 'render', codeLine: program.renderLine, direction: 'backend-frontend' },
    { title: 'The initial page appears', detail: 'The browser displays the result of this initial run. Conditional writes appear only when their condition is true.', phase: 'response', codeLine: outputLine, direction: 'backend-frontend' },
  ];
}
