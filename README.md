# Inside Streamlit

An interactive visual guide to the lifecycle of a Streamlit app. Built with React, TypeScript, Tailwind CSS, Monaco Editor, and Framer Motion.

## Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite.

## How the simulation works

Choose one of the examples, edit its Python in the editor, and select **Run simulation**. The visualizer recognizes a small set of Streamlit patterns (`st.title`/`st.write`, text input plus button, number input, selectbox, and line/bar chart calls) and maps them to an instructional preview. It does not run Python or make Streamlit network requests.

For interactive examples, the first run pauses with widgets available in the preview. Changing or submitting a widget shows a conceptual widget event, a top-to-bottom rerun, and then the updated output. The arrows and timing are explanatory, not packet-level representations of Streamlit internals.
