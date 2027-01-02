import { useEffect, useReducer, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import Editor from '@monaco-editor/react';
import type { editor as MonacoEditor } from 'monaco-editor';
import {
  AlertCircle, ArrowLeft, ArrowRight, Check, ChevronDown,
  Code2, Cpu, ExternalLink, Moon, Pause, Play, RotateCcw,
  Sun, Terminal, UserRound, X,
} from 'lucide-react';
import { demos } from './simulation';
import type { Chart, DemoKey } from './simulation';
import { createSimulation, simulationReducer, visibleEvaluation } from './state';

type ComponentKey = 'user' | 'frontend' | 'backend' | 'code' | 'result';
type WorkspaceView = 'code' | 'preview';

const componentInfo: Record<ComponentKey, { title: string; body: string; detail: string }> = {
  user: { title: 'You', body: 'The person using the app in a browser.', detail: 'Typing or selecting a widget changes its value in the browser. Streamlit then communicates that interaction for the current app session.' },
  frontend: { title: 'Streamlit frontend', body: 'The page you see and interact with.', detail: 'The frontend renders elements produced by Python and reports widget interactions. It is not running your Python script in the browser.' },
  backend: { title: 'Streamlit backend', body: 'The Python process running your app.', detail: 'The backend executes the script, keeps session state for widgets, and creates updates for the frontend.' },
  code: { title: 'Python code', body: 'Your app script, evaluated top to bottom.', detail: 'Calls such as st.title() describe output. When a widget changes, Streamlit reruns the script and makes the latest widget value available at its call.' },
  result: { title: 'Rendered result', body: 'The updated interface in the browser.', detail: 'The browser displays the elements produced by the latest script run. The arrows here represent a conceptual flow, not packets or a live network trace.' },
};

const iconFor: Record<ComponentKey, typeof UserRound> = { user: UserRound, frontend: ExternalLink, backend: Cpu, code: Code2, result: Terminal };
const phaseLabels = { ready: 'Ready to run', changed: 'Code changed', running: 'Running', paused: 'Paused', complete: 'Updated', error: 'Error' };

function App() {
  const [state, dispatch] = useReducer(simulationReducer, undefined, createSimulation);
  const { code, demoKey, program, currentStep, playing, steps, value, message } = state;
  const [dark, setDark] = useState(true);
  const [view, setView] = useState<WorkspaceView>('code');
  const [openComponent, setOpenComponent] = useState<ComponentKey | null>(null);
  const [editorInstance, setEditorInstance] = useState<MonacoEditor.IStandaloneCodeEditor | null>(null);
  const editorDecorations = useRef<string[]>([]);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const dialogTrigger = useRef<Element | null>(null);
  const activeStep = currentStep >= 0 ? steps[currentStep] : null;
  const done = steps.length > 0 && currentStep === steps.length - 1;
  const activeCodeLine = activeStep?.codeLine;
  const renderedEvaluation = visibleEvaluation(state);
  const hasPreview = program && (state.interaction || currentStep >= 1);
  const phase = state.error ? 'error' : currentStep < 0 ? (message === 'Code changed · run to simulate' ? 'changed' : 'ready') : done ? 'complete' : playing ? 'running' : 'paused';
  const flow = activeStep?.direction === 'frontend-backend' ? 'event' : activeStep?.direction === 'code-backend' ? 'execution' : activeStep?.direction === 'backend-frontend' ? 'response' : 'idle';

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => dispatch({ type: 'tick' }), 1100);
    return () => window.clearTimeout(timer);
  }, [playing, currentStep, state.evaluation]);

  useEffect(() => {
    if (!openComponent) return;
    const dialog = dialogRef.current!;
    const previousFocus = dialogTrigger.current;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, [openComponent]);

  useEffect(() => {
    if (!editorInstance) return;
    if (view === 'code') editorInstance.layout();
    if (activeCodeLine) {
      const line = activeCodeLine;
      editorDecorations.current = editorInstance.deltaDecorations(editorDecorations.current, [{
        range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 },
        options: { isWholeLine: true, className: 'execution-line', linesDecorationsClassName: 'execution-gutter' },
      }]);
      editorInstance.revealLineInCenter(line);
    } else {
      editorDecorations.current = editorInstance.deltaDecorations(editorDecorations.current, []);
    }
  }, [editorInstance, activeCodeLine, view]);

  const openDetails = (component: ComponentKey) => {
    dialogTrigger.current = document.activeElement;
    setOpenComponent(component);
  };

  const handleViewKey = (event: KeyboardEvent<HTMLDivElement>) => {
    let nextView: WorkspaceView;
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowRight': nextView = view === 'code' ? 'preview' : 'code'; break;
      case 'Home': nextView = 'code'; break;
      case 'End': nextView = 'preview'; break;
      default: return;
    }
    event.preventDefault();
    setView(nextView);
    event.currentTarget.querySelector<HTMLButtonElement>(`#${nextView}-tab`)!.focus();
  };

  const showSource = () => {
    setView('code');
    window.requestAnimationFrame(() => editorInstance?.focus());
  };
  const commitWidget = (nextValue: string) => dispatch({ type: 'commit', value: nextValue, submitted: false });
  const isActive = (edge: string) => activeStep?.direction === edge;

  return (
    <main className={dark ? 'app-shell dark' : 'app-shell light'} id="top">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Inside Streamlit home">
          <span className="brand-mark" aria-hidden="true"><span /><span /><span /></span>
          <span>inside<span className="brand-muted">streamlit</span></span>
        </a>
        <div className="topbar-right">
          <span className="topbar-note">An execution lab</span>
          <button className="theme-toggle" onClick={() => setDark(!dark)} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}>
            {dark ? <Sun size={20} /> : <Moon size={20} />}
          </button>
        </div>
      </header>

      <section className="intro">
        <h1>See your Python become a page.</h1>
        <p>Edit a script, run it, and follow each step from Python to the browser.</p>
      </section>

      <section className="workspace" id="workspace" aria-label="Execution workspace">
        <div className="workspace-toolbar">
          <div className="example-picker">
            <label htmlFor="example-select">Example</label>
            <select id="example-select" value={demoKey ?? ''} onChange={(event) => dispatch({ type: 'choose', key: event.currentTarget.value as DemoKey })}>
              {demoKey === null && <option value="" disabled>Custom code</option>}
              {demos.map((demo) => <option key={demo.key} value={demo.key}>{demo.name} — {demo.short}</option>)}
            </select>
          </div>
          <div className="toolbar-actions">
            <span className="simulation-status" data-phase={phase} role="status"><span className="status-dot" aria-hidden="true" />{phaseLabels[phase]}</span>
            <button className="run-button" onClick={() => dispatch({ type: 'run' })}><Play size={18} fill="currentColor" aria-hidden="true" /> Run simulation</button>
          </div>
        </div>

        {state.error && <div className="simulation-error" role="alert">
          <AlertCircle size={22} aria-hidden="true" />
          <div><strong>{message}</strong><p>{renderedEvaluation ? 'The last successful result is kept. ' : ''}{program ? 'Change the input, or correct the code and run again.' : 'Correct the indicated line, then choose Run simulation.'}</p></div>
        </div>}

        <div className="workspace-tabs" role="tablist" aria-label="Workspace view" onKeyDown={handleViewKey}>
          <button id="code-tab" role="tab" aria-controls="code-panel" aria-selected={view === 'code'} tabIndex={view === 'code' ? 0 : -1} onClick={() => setView('code')}><Code2 size={18} aria-hidden="true" />Code</button>
          <button id="preview-tab" role="tab" aria-controls="preview-panel" aria-selected={view === 'preview'} tabIndex={view === 'preview' ? 0 : -1} onClick={() => setView('preview')}><ExternalLink size={18} aria-hidden="true" />Preview</button>
        </div>

        <div className="main-grid">
          <section id="code-panel" role="tabpanel" aria-labelledby="code-tab" className={`editor-panel panel ${view === 'code' ? 'is-active' : ''}`} data-flow={flow}>
            <div className="panel-topline">
              <div className="panel-title"><Code2 size={18} aria-hidden="true" /><h2>app.py</h2><span className="file-pill">Python</span></div>
            </div>
            <div className="editor-wrap">
              <Editor
                height="100%" language="python" theme={dark ? 'vs-dark' : 'light'} value={code}
                onMount={(editor) => setEditorInstance(editor)}
                onChange={(nextCode) => dispatch({ type: 'edit', code: nextCode || '' })}
                options={{ ariaLabel: 'Python code', minimap: { enabled: false }, fontSize: 14, lineHeight: 24, padding: { top: 16, bottom: 16 }, scrollBeyondLastLine: false, wordWrap: 'on', lineNumbersMinChars: 2, renderLineHighlight: 'gutter', automaticLayout: true, tabSize: 4, fontFamily: 'ui-monospace, monospace', scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 } }}
              />
            </div>
            <div className="editor-footer"><span className="run-message">{activeCodeLine ? `Execution at line ${activeCodeLine}` : 'Edits are local to this page.'}</span><span>Python subset</span></div>
            <details className="supported-code"><summary>What code can I simulate?</summary><p>No Python is executed. This interpreter supports title/write, one text/number/select input, an optional button, numeric arithmetic, simple conditions, and line/bar charts from numeric lists or a single-column DataFrame. Unsupported syntax is reported, not approximated.</p></details>
          </section>

          <section id="preview-panel" role="tabpanel" aria-labelledby="preview-tab" className={`preview-panel panel ${view === 'preview' ? 'is-active' : ''}`} data-flow={flow}>
            <div className="panel-topline">
              <div className="panel-title"><ExternalLink size={18} aria-hidden="true" /><h2>Browser preview</h2></div>
              <span className="preview-status" role="status">{state.error ? 'Error' : currentStep < 0 ? 'Waiting' : done ? 'Updated' : playing ? 'Rendering' : 'Paused'}</span>
            </div>
            <div className="browser-frame">
              <div className="browser-bar"><span>localhost:8501</span><span>Simulated app</span></div>
              <div className="mock-app">
                <div className="mock-content">
                  {!hasPreview ? (
                    <div className="preview-empty"><Terminal size={28} aria-hidden="true" /><p>{currentStep === 0 ? 'Tracing the script…' : 'Your page will appear here.'}</p><p>Choose Run simulation to begin.</p></div>
                  ) : (
                    <div className="rendered-app">
                      <h3>{program.appTitle}</h3>
                      {program.widget && <>
                        <label htmlFor="demo-value">{program.widget.label}</label>
                        {program.widget.kind === 'select' ? (
                          <select id="demo-value" value={value} onChange={(event) => commitWidget(event.target.value)}>
                            {program.widget.options!.map((option) => <option key={option}>{option}</option>)}
                          </select>
                        ) : (
                          <input id="demo-value" type={program.widget.kind === 'number' ? 'number' : 'text'} value={value}
                            min={program.widget.min} max={program.widget.max} step={program.widget.step ?? 'any'}
                            onChange={(event) => {
                              const nextValue = event.target.value;
                              dispatch({ type: 'draft', value: nextValue });
                              if (program.widget!.kind === 'number' && nextValue.trim() !== '' && Number.isFinite(Number(nextValue))) commitWidget(nextValue);
                            }}
                            onBlur={(event) => commitWidget(event.target.value)}
                            onKeyDown={(event) => { if (event.key === 'Enter') commitWidget(event.currentTarget.value); }} />
                        )}
                      </>}
                      {program.button && <button className="mock-submit" onClick={() => dispatch({ type: 'commit', value, submitted: true })}>{program.button.label}</button>}
                      <div aria-live="polite" aria-busy={playing}>
                        {renderedEvaluation?.outputs.map((output, index) => <p key={`${output.line}-${index}`} data-source-line={output.line} className={`mock-output${done && !state.error && output.line === activeCodeLine ? ' output-current' : ''}`}>{output.text}</p>)}
                        {renderedEvaluation?.chart && <MiniChart chart={renderedEvaluation.chart} />}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <p className="preview-caption">A local simulation, not a running Streamlit server.</p>
          </section>
        </div>

        <section className="timeline panel" data-flow={flow} aria-label="Execution trace">
          <div className="timeline-top">
            <div className="timeline-heading"><h2>Execution trace</h2></div>
            <div className="timeline-controls">
              <button aria-label="Restart" title="Restart" onClick={() => dispatch({ type: 'restart' })}><RotateCcw size={20} /></button>
              <button aria-label="Previous step" title="Previous step" onClick={() => dispatch({ type: 'previous' })} disabled={currentStep < 0}><ArrowLeft size={20} /></button>
              <button className="play-control" aria-label={playing ? 'Pause simulation' : 'Play simulation'} title={playing ? 'Pause' : 'Play'} onClick={() => dispatch({ type: 'toggle' })}>{playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}</button>
              <button aria-label="Next step" title="Next step" onClick={() => dispatch({ type: 'next' })} disabled={done}><ArrowRight size={20} /></button>
            </div>
          </div>
          <div className="step-track">
            {steps.map((step, index) => <button key={`${step.title}-${index}`} className={`step-marker ${currentStep === index ? 'current' : ''} ${currentStep > index ? 'passed' : ''}`} onClick={() => dispatch({ type: 'seek', index })} aria-current={currentStep === index ? 'step' : undefined} aria-label={`Go to step ${index + 1}: ${step.title}`}><span className="step-dot" aria-hidden="true">{currentStep > index ? <Check size={16} /> : index + 1}</span><span className="step-label">{step.title}</span></button>)}
          </div>
          <div className="step-detail-wrap">
            <div className="step-detail">
              <span className="detail-marker">{activeStep ? `Step ${currentStep + 1} of ${steps.length}` : 'Ready'}</span>
              <div className="detail-copy" role="status"><h3>{activeStep?.title || 'Start with a script'}</h3><p>{activeStep?.detail || 'Choose an example or edit the code, then run the simulation. Use the arrows to explore each step at your own pace.'}</p></div>
              {activeStep && <button className="code-location" onClick={showSource} aria-label={`Show line ${activeCodeLine} in code`}>app.py : {activeCodeLine}</button>}
            </div>
          </div>
        </section>

        <details className="architecture panel">
          <summary className="architecture-summary"><span><strong>Understand the architecture</strong><small>One script, two sides</small></span><ChevronDown size={20} aria-hidden="true" /></summary>
          <div className="architecture-head"><p>A widget event travels to Python; the script runs again and sends a page update. Select a component to learn its role.</p></div>
          <div className="diagram-scroll">
            <div className="architecture-diagram">
              <div className="system-boundary browser-boundary">
                <div className="boundary-heading"><span className="boundary-symbol browser-symbol"><ExternalLink size={18} /></span><span>In your browser</span></div>
                <div className="boundary-nodes">
                  <DiagramNode id="user" label="You" sub="interact" active={activeStep?.direction === 'frontend-backend'} onClick={() => openDetails('user')} />
                  <div className="local-flow"><span>uses</span><i /></div>
                  <DiagramNode id="frontend" label="Frontend" sub="page + widgets" active={activeStep?.direction === 'backend-frontend' || activeStep?.direction === 'frontend-backend'} onClick={() => openDetails('frontend')} />
                </div>
                <button className={`result-chip ${activeStep?.direction === 'backend-frontend' ? 'result-active' : ''}`} onClick={() => openDetails('result')}>
                  <span className="result-chip-dot" aria-hidden="true" /><span><b>Rendered result</b><small>Updated page shown here</small></span>
                </button>
              </div>
              <div className="bridge-flow">
                <div className={`bridge-row request-row ${isActive('frontend-backend') ? 'bridge-active' : ''}`}><span className="bridge-line"><i /></span><span className="bridge-label">Widget event to Python</span></div>
                <div className={`bridge-row response-row ${isActive('backend-frontend') ? 'bridge-active' : ''}`}><span className="bridge-line"><i /></span><span className="bridge-label">Page update to browser</span></div>
              </div>
              <div className="system-boundary server-boundary">
                <div className="boundary-heading"><span className="boundary-symbol server-symbol"><Cpu size={18} /></span><span>Python server</span></div>
                <div className="boundary-nodes">
                  <DiagramNode id="code" label="app.py" sub="top to bottom" active={activeStep?.direction === 'code-backend'} onClick={() => openDetails('code')} />
                  <div className={`local-flow execution-flow ${isActive('code-backend') ? 'local-active' : ''}`}><span>runs in</span><i /></div>
                  <DiagramNode id="backend" label="Backend" sub="Streamlit process" active={activeStep?.direction === 'code-backend' || activeStep?.direction === 'backend-frontend' || activeStep?.direction === 'frontend-backend'} onClick={() => openDetails('backend')} />
                </div>
                <div className="server-note"><span className="server-note-dot" aria-hidden="true" />Widget changes trigger a full script rerun.</div>
              </div>
            </div>
          </div>
          <div className="diagram-legend"><span><i className="legend-request" />Widget event</span><span><i className="legend-execution" />Python execution</span><span><i className="legend-response" />Page update</span><span className="simulation-caption">Conceptual flow, not live network traffic.</span></div>
        </details>

        <footer className="page-footer"><span>A small interpreter for learning how Streamlit works.</span><span>No Python is executed.</span></footer>
      </section>

      {openComponent && <dialog ref={dialogRef} className="component-popover" aria-modal="true" aria-labelledby="component-title" aria-describedby="component-body component-detail"
        onCancel={(event) => { event.preventDefault(); setOpenComponent(null); }}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) setOpenComponent(null);
        }}>
        <button className="popover-close" autoFocus onClick={() => setOpenComponent(null)} aria-label="Close"><X size={22} /></button>
        <div className="popover-icon">{(() => { const Icon = iconFor[openComponent]; return <Icon size={22} />; })()}</div>
        <h3 id="component-title">{componentInfo[openComponent].title}</h3><p id="component-body" className="popover-lead">{componentInfo[openComponent].body}</p><p id="component-detail" className="popover-detail">{componentInfo[openComponent].detail}</p>
      </dialog>}
    </main>
  );
}

function DiagramNode({ id, label, sub, active, onClick }: { id: ComponentKey; label: string; sub: string; active: boolean; onClick: () => void }) {
  const Icon = iconFor[id];
  return <button className={`diagram-node node-${id} ${active ? 'node-active' : ''}`} onClick={onClick} aria-label={`Learn about ${label}`}>
    <span className="node-icon"><Icon size={20} strokeWidth={1.7} /></span><span className="node-label">{label}</span><span className="node-sub">{sub}</span>
  </button>;
}

function MiniChart({ chart }: { chart: Chart }) {
  const { values, kind, label } = chart;
  const minimum = Math.min(0, ...values);
  const span = Math.max(0, ...values) - minimum || 1;
  const y = (value: number) => 112 - (value - minimum) / span * 84;
  const x = (index: number) => values.length === 1 ? 130 : 20 + index * 220 / (values.length - 1);
  const width = Math.min(24, 200 / Math.max(values.length, 1));
  const description = `${kind === 'bar' ? 'Bar' : 'Line'} chart of ${label}: ${values.join(', ')}`;
  return <div className="mini-chart"><div className="chart-head"><span>{label}</span><span>{values.length} values</span></div>
    <svg viewBox="0 0 260 125" role="img" aria-label={description}>
      <title>{description}</title><path d={`M12 ${y(0)}H250`} className="chart-grid" />
      {kind === 'bar' ? values.map((value, index) => <rect key={index} x={x(index) - width / 2} y={Math.min(y(0), y(value))} width={width} height={Math.abs(y(value) - y(0))} className="chart-bar" />) : <>
        <polyline points={values.map((value, index) => `${x(index)},${y(value)}`).join(' ')} className="chart-line" />
        {values.map((value, index) => <circle key={index} cx={x(index)} cy={y(value)} r="3.5" className="chart-point" />)}
      </>}
    </svg>
  </div>;
}

export default App;
