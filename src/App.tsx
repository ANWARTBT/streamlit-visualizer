import { useEffect, useMemo, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import type { editor as MonacoEditor } from 'monaco-editor';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDown, ArrowLeft, ArrowRight, Check, CircleHelp,
  Code2, Cpu, ExternalLink, Moon, Pause, Play, RotateCcw,
  Sun, Terminal, UserRound, X,
} from 'lucide-react';
import { Demo, DemoKey, demos, inspectCode, stepsFor } from './simulation';

type ComponentKey = 'user' | 'frontend' | 'backend' | 'code' | 'result';

const componentInfo: Record<ComponentKey, { title: string; body: string; detail: string }> = {
  user: { title: 'You', body: 'The person using the app in a browser.', detail: 'Typing or selecting a widget changes its value in the browser. Streamlit then communicates that interaction for the current app session.' },
  frontend: { title: 'Streamlit frontend', body: 'The page you see and interact with.', detail: 'The frontend renders elements produced by Python and reports widget interactions. It is not running your Python script in the browser.' },
  backend: { title: 'Streamlit backend', body: 'The Python process running your app.', detail: 'The backend executes the script, keeps session state for widgets, and creates updates for the frontend.' },
  code: { title: 'Python code', body: 'Your app script, evaluated top to bottom.', detail: 'Calls such as st.title() describe output. When a widget changes, Streamlit reruns the script and makes the latest widget value available at its call.' },
  result: { title: 'Rendered result', body: 'The updated interface in the browser.', detail: 'The browser displays the elements produced by the latest script run. The arrows here represent a conceptual flow, not packets or a live network trace.' },
};

const iconFor: Record<ComponentKey, typeof UserRound> = { user: UserRound, frontend: ExternalLink, backend: Cpu, code: Code2, result: Terminal };

function App() {
  const [demoKey, setDemoKey] = useState<DemoKey>('input');
  const [code, setCode] = useState(demos[1].code);
  const [customDemo, setCustomDemo] = useState<Demo | null>(null);
  const [currentStep, setCurrentStep] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [dark, setDark] = useState(true);
  const [openComponent, setOpenComponent] = useState<ComponentKey | null>(null);
  const [name, setName] = useState('Anouar');
  const [number, setNumber] = useState('7');
  const [choice, setChoice] = useState('Friendly');
  const [runMessage, setRunMessage] = useState('Ready to simulate');
  const [editorInstance, setEditorInstance] = useState<MonacoEditor.IStandaloneCodeEditor | null>(null);
  const editorDecorations = useRef<string[]>([]);

  const selectedDemo = useMemo(() => customDemo || demos.find((item) => item.key === demoKey) || demos[1], [customDemo, demoKey]);
  const steps = useMemo(() => stepsFor(selectedDemo), [selectedDemo]);
  const activeStep = currentStep >= 0 ? steps[currentStep] : null;
  const done = currentStep === steps.length - 1;
  const activeCodeLine = activeStep?.codeLine;
  const result = selectedDemo.result(
    selectedDemo.widget === 'text' ? name : selectedDemo.widget === 'number' ? number : choice,
    done,
  );

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      setCurrentStep((value) => {
        if (value < 0) return 0;
        if (value === 1 && ['text', 'number', 'select'].includes(selectedDemo.widget)) {
          setPlaying(false);
          return value;
        }
        if (value >= steps.length - 1) { setPlaying(false); return steps.length - 1; }
        return value + 1;
      });
    }, currentStep < 0 ? 500 : 1900);
    return () => window.clearTimeout(timer);
  }, [playing, currentStep, steps.length, selectedDemo.widget]);

  useEffect(() => {
    if (!editorInstance) return;
    if (activeCodeLine) {
      const line = Math.min(activeCodeLine, editorInstance.getModel()?.getLineCount() || activeCodeLine);
      editorDecorations.current = editorInstance.deltaDecorations(editorDecorations.current, [{
        range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 },
        options: { isWholeLine: true, className: 'execution-line', linesDecorationsClassName: 'execution-gutter' },
      }]);
      editorInstance.revealLineInCenter(line);
    } else {
      editorDecorations.current = editorInstance.deltaDecorations(editorDecorations.current, []);
    }
  }, [editorInstance, activeCodeLine]);

  const chooseDemo = (key: DemoKey) => {
    const next = demos.find((item) => item.key === key)!;
    setDemoKey(key); setCustomDemo(null); setCode(next.code); setCurrentStep(-1); setPlaying(false); setRunMessage('Ready to simulate');
  };

  const run = () => {
    const inspected = inspectCode(code);
    if (!inspected.demo) { setRunMessage(inspected.message); setPlaying(false); setCurrentStep(-1); return; }
    setCustomDemo(inspected.demo); setRunMessage(inspected.message); setCurrentStep(-1); setPlaying(true);
  };

  const togglePlay = () => {
    if (done) { setCurrentStep(-1); setPlaying(true); return; }
    setPlaying((value) => !value);
  };

  const restart = () => { setCurrentStep(-1); setPlaying(false); };
  const previous = () => { setPlaying(false); setCurrentStep((value) => Math.max(-1, value - 1)); };
  const next = () => { setPlaying(false); setCurrentStep((value) => Math.min(steps.length - 1, value + 1)); };

  const interact = () => {
    setPlaying(false);
    setCurrentStep(2);
    setPlaying(true);
  };

  const isActive = (edge: string) => activeStep?.direction === edge;

  return (
    <main className={dark ? 'app-shell dark' : 'app-shell light'}>
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Inside Streamlit home">
          <span className="brand-mark"><span /><span /><span /></span>
          <span>inside<span className="brand-muted">streamlit</span></span>
        </a>
        <div className="topbar-right">
          <span className="topbar-note"><span className="green-dot" /> Interactive guide</span>
          <button className="theme-toggle" onClick={() => setDark(!dark)} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}>
            {dark ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
      </header>

      <section className="intro" id="top">
        <div className="intro-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> HOW STREAMLIT WORKS</div>
          <h1>Python in.<br /><span>App out.</span></h1>
          <p>Follow a Streamlit script as it builds a page, listens for a widget, and runs again.</p>
        </div>
        <div className="intro-note">
          <div className="note-icon"><CircleHelp size={16} /></div>
          <p>Streamlit apps are Python scripts. When a widget changes, the script reruns top to bottom with the latest value.</p>
          <a href="#workspace">See it happen <ArrowDown size={13} /></a>
        </div>
      </section>

      <section className="workspace" id="workspace">
        <div className="workspace-heading">
          <div><span className="section-kicker">THE WORKSPACE</span><h2>Trace an app run</h2></div>
          <div className="sim-indicator"><span className={playing ? 'status-dot running' : 'status-dot'} /> {playing ? 'Simulation running' : 'Simulation only'}</div>
        </div>

        <div className="example-strip">
          <div className="examples-label">EXAMPLES</div>
          <div className="example-list">
            {demos.map((demo) => (
              <button key={demo.key} className={`example-button ${!customDemo && demoKey === demo.key ? 'selected' : ''}`} onClick={() => chooseDemo(demo.key)}>
                <span>{demo.name}</span><small>{demo.short}</small>
              </button>
            ))}
          </div>
        </div>

        <div className="main-grid">
          <section className="editor-panel panel">
            <div className="panel-topline">
              <div className="panel-title"><Code2 size={15} /><span>app.py</span><span className="file-pill">Python</span></div>
              <button className="run-button" onClick={run}><Play size={13} fill="currentColor" /> Run simulation</button>
            </div>
            <div className="editor-wrap">
              <Editor
                height="302px" language="python" theme={dark ? 'vs-dark' : 'light'} value={code}
                onMount={(editor) => setEditorInstance(editor)}
                onChange={(value) => { setCode(value || ''); setCustomDemo(null); setRunMessage('Code changed · run to simulate'); }}
                options={{ minimap: { enabled: false }, fontSize: 13, lineHeight: 22, padding: { top: 14, bottom: 12 }, scrollBeyondLastLine: false, wordWrap: 'on', lineNumbersMinChars: 2, renderLineHighlight: 'gutter', automaticLayout: true, tabSize: 4, fontFamily: "'IBM Plex Mono', monospace", scrollbar: { verticalScrollbarSize: 7, horizontalScrollbarSize: 7 } }}
              />
            </div>
            <div className="editor-footer"><span className="run-message" title={runMessage}>{runMessage}</span><span>Editable example</span></div>
          </section>

          <section className="preview-panel panel">
            <div className="panel-topline">
              <div className="panel-title"><span className="browser-lights"><i /><i /><i /></span><span>Browser preview</span></div>
              <span className="preview-status">{currentStep < 0 ? 'Waiting' : done ? 'Updated' : 'Rendering'}</span>
            </div>
            <div className="browser-frame">
              <div className="browser-bar"><span className="lock-mark">⌑</span><span>localhost:8501</span><span className="browser-menu">•••</span></div>
              <div className="mock-app">
                <div className="mock-app-head"><span className="streamlit-glyph">S</span><span>Streamlit app</span><span className="mock-menu">⋮</span></div>
                <div className="mock-content">
                  <AnimatePresence mode="wait">
                    {currentStep < 1 ? (
                      <motion.div key="empty" className="preview-empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                        <span className="empty-loader"><span /></span><p>{currentStep === 0 ? 'Python is starting…' : 'Run the simulation to render the app'}</p>
                      </motion.div>
                    ) : (
                      <motion.div key={`${selectedDemo.key}-${currentStep}`} className="rendered-app" initial={{ opacity: 0, y: 7 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: .2 }}>
                        <h3>{selectedDemo.appTitle}</h3>
                        {selectedDemo.widget === 'text' && <><label htmlFor="demo-name">Enter your name</label><input id="demo-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name" /><button className="mock-submit" onClick={interact}>Submit</button></>}
                        {selectedDemo.widget === 'number' && <><label htmlFor="demo-number">Pick a number</label><input id="demo-number" type="number" value={number} onChange={(event) => setNumber(event.target.value)} /><button className="mock-submit" onClick={interact}>Calculate</button></>}
                        {selectedDemo.widget === 'select' && <><label htmlFor="demo-choice">Choose a style</label><select id="demo-choice" value={choice} onChange={(event) => { setChoice(event.target.value); setCurrentStep(2); setPlaying(true); }}><option>Friendly</option><option>Formal</option><option>Playful</option></select>{done && <p className="mock-output">{selectedDemo.result(choice, true)}</p>}</>}
                        {selectedDemo.widget === 'button' && <p className="mock-output">{selectedDemo.result('', true)}</p>}
                        {selectedDemo.widget === 'chart' && <MiniChart values={selectedDemo.chart || []} />}
                        {selectedDemo.widget === 'text' && result && <motion.p className="mock-output" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{result}</motion.p>}
                        {selectedDemo.widget === 'number' && result && <motion.p className="mock-output" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{result}</motion.p>}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </div>
            <div className="preview-caption"><span className="caption-dot" /> A simplified browser view of the app</div>
          </section>
        </div>

        <section className="architecture panel">
          <div className="architecture-head">
            <div><div className="section-kicker">BEHIND THE PAGE</div><h3>One script, two sides</h3></div>
            <span className="click-hint">Select a component to learn its role</span>
          </div>
          <div className="diagram-scroll">
            <div className="architecture-diagram">
              <div className="system-boundary browser-boundary">
                <div className="boundary-heading"><span className="boundary-symbol browser-symbol"><ExternalLink size={13} /></span><span>IN YOUR BROWSER</span></div>
                <div className="boundary-nodes">
                  <DiagramNode id="user" label="You" sub="interact" active={activeStep?.direction === 'frontend-backend'} onClick={() => setOpenComponent('user')} />
                  <div className="local-flow"><span>uses</span><i /></div>
                  <DiagramNode id="frontend" label="Frontend" sub="page + widgets" active={activeStep?.direction === 'backend-frontend' || activeStep?.direction === 'frontend-backend'} onClick={() => setOpenComponent('frontend')} />
                </div>
                <button className={`result-chip ${activeStep?.direction === 'backend-frontend' ? 'result-active' : ''}`} onClick={() => setOpenComponent('result')}>
                  <span className="result-chip-dot" /><span><b>Rendered result</b><small>Updated page shown here</small></span>
                </button>
              </div>

              <div className="bridge-flow">
                <div className={`bridge-row request-row ${isActive('frontend-backend') ? 'bridge-active' : ''}`}>
                  <span className="bridge-line"><i /></span><span className="bridge-label">Widget event · to Python</span>
                </div>
                <div className={`bridge-row response-row ${isActive('backend-frontend') ? 'bridge-active' : ''}`}>
                  <span className="bridge-line"><i /></span><span className="bridge-label">UI update · to browser</span>
                </div>
                <span className="bridge-note">session communication</span>
              </div>

              <div className="system-boundary server-boundary">
                <div className="boundary-heading"><span className="boundary-symbol server-symbol"><Cpu size={13} /></span><span>PYTHON SERVER</span></div>
                <div className="boundary-nodes">
                  <DiagramNode id="code" label="app.py" sub="top → bottom" active={activeStep?.direction === 'code-backend'} onClick={() => setOpenComponent('code')} />
                  <div className={`local-flow execution-flow ${isActive('code-backend') ? 'local-active' : ''}`}><span>executes in</span><i /></div>
                  <DiagramNode id="backend" label="Backend" sub="Streamlit process" active={activeStep?.direction === 'code-backend' || activeStep?.direction === 'backend-frontend' || activeStep?.direction === 'frontend-backend'} onClick={() => setOpenComponent('backend')} />
                </div>
                <div className="server-note"><span className="server-note-dot" /> Widget changes trigger a full script rerun</div>
              </div>
            </div>
          </div>
          <div className="diagram-legend"><span><i className="legend-request" /> Widget event</span><span><i className="legend-execution" /> Python execution</span><span><i className="legend-response" /> UI update</span><span className="simulation-caption">Conceptual flow · not live network traffic</span></div>
        </section>

        <section className="timeline panel">
          <div className="timeline-top">
            <div className="timeline-heading"><div className="section-kicker">EXECUTION TRACE</div><h3>What happens, step by step</h3></div>
            <div className="timeline-controls">
              <button aria-label="Restart" title="Restart" onClick={restart}><RotateCcw size={15} /></button>
              <button aria-label="Previous step" title="Previous step" onClick={previous} disabled={currentStep < 0}><ArrowLeft size={15} /></button>
              <button className="play-control" aria-label={playing ? 'Pause simulation' : 'Play simulation'} title={playing ? 'Pause' : 'Play'} onClick={togglePlay}>{playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}</button>
              <button aria-label="Next step" title="Next step" onClick={next} disabled={done}><ArrowRight size={15} /></button>
            </div>
          </div>
          <div className="step-track">
            {steps.map((step, index) => <button key={`${step.title}-${index}`} className={`step-marker ${currentStep === index ? 'current' : ''} ${currentStep > index ? 'passed' : ''}`} onClick={() => { setPlaying(false); setCurrentStep(index); }} aria-label={`Go to step ${index + 1}: ${step.title}`}><span className="step-dot">{currentStep > index ? <Check size={11} /> : index + 1}</span><span className="step-label">{step.title}</span></button>)}
          </div>
          <div className="step-detail-wrap">
            <AnimatePresence mode="wait">
              <motion.div key={activeStep?.title || 'ready'} className="step-detail" initial={{ opacity: 0, x: 5 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -5 }} transition={{ duration: .16 }}>
                <span className="detail-marker">{activeStep ? `STEP ${currentStep + 1}` : 'READY'}</span>
                <div className="detail-copy"><h4>{activeStep?.title || 'Ready when you are'}</h4><p>{activeStep?.detail || 'Choose an example, edit the Python, then run the simulation to trace the app lifecycle.'}</p></div>
                {activeStep && <span className="code-location">app.py : {activeCodeLine}</span>}
              </motion.div>
            </AnimatePresence>
          </div>
        </section>

        <footer className="page-footer"><span>Built to make the invisible understandable.</span><span>Streamlit execution visualizer <span className="footer-version">· v1.0</span></span></footer>
      </section>

      <AnimatePresence>
        {openComponent && <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpenComponent(null)}>
          <motion.div className="component-popover" initial={{ opacity: 0, y: 10, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 5, scale: .98 }} onClick={(event) => event.stopPropagation()}>
            <button className="popover-close" onClick={() => setOpenComponent(null)} aria-label="Close"><X size={16} /></button>
            <div className="popover-icon">{(() => { const Icon = iconFor[openComponent]; return <Icon size={18} />; })()}</div>
            <div className="section-kicker">COMPONENT ROLE</div><h3>{componentInfo[openComponent].title}</h3><p className="popover-lead">{componentInfo[openComponent].body}</p><p className="popover-detail">{componentInfo[openComponent].detail}</p>
          </motion.div>
        </motion.div>}
      </AnimatePresence>
    </main>
  );
}

function DiagramNode({ id, label, sub, active, onClick }: { id: ComponentKey; label: string; sub: string; active: boolean; onClick: () => void }) {
  const Icon = iconFor[id];
  return <button className={`diagram-node node-${id} ${active ? 'node-active' : ''}`} onClick={onClick} aria-label={`Learn about ${label}`}>
    <span className="node-icon"><Icon size={16} strokeWidth={1.7} /></span><span className="node-label">{label}</span><span className="node-sub">{sub}</span>
  </button>;
}

function MiniChart({ values }: { values: number[] }) {
  const max = Math.max(...values, 1);
  const points = values.map((value, index) => `${16 + index * 36},${112 - value / max * 83}`).join(' ');
  return <div className="mini-chart"><div className="chart-head"><span>visits</span><span>weekly</span></div><svg viewBox="0 0 260 125" role="img" aria-label="Line chart of weekly visits"><path d="M12 112H250M12 70H250M12 28H250" className="chart-grid" /><polyline points={points} className="chart-line" />{values.map((value, index) => <circle key={index} cx={16 + index * 36} cy={112 - value / max * 83} r="3.5" className="chart-point" />)}</svg><div className="chart-days"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div></div>;
}

export default App;
