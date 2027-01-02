# Inside Streamlit

An interactive visual guide to the lifecycle of a Streamlit app. Built with React, TypeScript, Tailwind CSS, and Monaco Editor.

## Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite.

## How the simulation works

Choose an **Example** from the toolbar, edit its Python in the editor, and select **Run simulation**. Editing an example changes the selection to **Custom code**. The visualizer interprets a small, explicit subset of Streamlit calls and renders an instructional preview from the parsed source. It does not run Python or make Streamlit network requests.

On screens up to 800 pixels wide, use the **Code** and **Preview** tabs to switch workspace views; wider screens show both panels together. Switching tabs does not change your code, widget values, output, execution step, or playback. Run and error messages do not switch views automatically. With a tab focused, use Left/Right Arrow to move between tabs (wrapping at either end), or Home/End to select the first/last tab.

The workspace badge reports **Ready to run**, **Code changed**, **Running**, **Paused**, **Updated**, or **Error**. The preview has its own **Waiting**, **Rendering**, **Paused**, **Updated**, and **Error** status. Errors remain visible above either mobile workspace view. Use the **Execution trace** controls to pause, resume, restart, or inspect a step, including its source line and highlighted output.

Expand **Understand the architecture** to inspect the browser/server diagram and open component explanations; it starts collapsed so the workspace stays in focus. Light and dark themes, visible keyboard focus, reduced-motion support, and touch controls sized for at least 44 × 44 pixels are accessibility goals of the interface.

The preview is an explicit Python subset interpreter, not an approximation of arbitrary code. It supports `st.title`/`st.write`, a single text, number or select widget, an optional button, basic numeric arithmetic and simple widget conditions, plus line/bar charts from numeric lists or a single-column `pd.DataFrame`. Title, labels, defaults, select options, branches and numeric expressions are read from the source; comments and strings do not select a scenario. Anything else is reported with a line number instead of being simulated. The exact accepted grammar is implemented in `src/simulation.ts` and covered by its tests. Python code is never sent to a server or executed in the browser.

The initial run produces the initial branch output (including a selectbox's configured default option). Widget events start a separate event/rerun/response trace. Text is committed on blur or Enter and number changes are committed for finite values; buttons are transient. The preview only changes at the final step, using the committed values of that run. Editing source invalidates the active simulation, and a failed evaluation leaves the last successful output visible alongside the error. The timeline highlights actual parsed source lines. The arrows and timing remain explanatory, not packet-level representations of Streamlit internals.

The subset is deliberately narrower than Python: widget configuration and titles must be constant, each variable is assigned once, and branches cannot create inputs or assignments. Unsupported imports, calls and keyword arguments are rejected even in inactive branches. Constant arithmetic is validated eagerly. Numbers use finite JavaScript arithmetic within ±`Number.MAX_SAFE_INTEGER`, not Python's arbitrary-precision integers; display does not preserve integer-versus-float formatting. Scripts are limited to 100,000 characters, 15,000 tokens and bounded nesting.

## Verification

```bash
npm ci
npm run check
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Node 22 is pinned in `.nvmrc`. Monaco and its worker are bundled locally; there is no runtime CDN request. The component explanations use a native modal dialog with focus restoration and Escape dismissal.

## Rights and third-party components

See [LICENSE](LICENSE). The project does not grant a license to reuse its original source; third-party dependencies remain under their own licenses. This is not an open-source license grant.
