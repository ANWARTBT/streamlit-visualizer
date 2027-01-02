import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { UserEvent } from '@testing-library/user-event';
import App from './App';

vi.mock('@monaco-editor/react', () => ({
  default: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <textarea aria-label="Python code" value={value} onChange={(event) => onChange(event.target.value)} />
  ),
}));

const numberCode = 'import streamlit as st\nn = st.number_input("Amount", value=7)\nif st.button("Triple"):\n    st.write("Result:", n * 3)';

async function finishTrace(user: UserEvent) {
  await user.click(screen.getByRole('button', { name: 'Next step' }));
  await user.click(screen.getByRole('button', { name: 'Next step' }));
}

async function runSimulation(user: UserEvent) {
  await user.click(screen.getByRole('button', { name: 'Run simulation' }));
  await finishTrace(user);
}

describe('interactive visualizer', () => {
  it('invalidates the initial branch and renders edited calculations', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Example' }), 'select');
    await runSimulation(user);
    expect(await screen.findByText('Hey there!')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Python code'), { target: { value: numberCode } });
    expect(screen.getByRole('combobox', { name: 'Example' })).toHaveValue('');
    expect(screen.getByRole('option', { name: 'Custom code' })).toBeDisabled();
    await waitFor(() => expect(screen.queryByText('Hey there!')).not.toBeInTheDocument());
    await runSimulation(user);
    expect(await screen.findByLabelText('Amount')).toHaveValue(7);
    await user.click(screen.getByRole('button', { name: 'Triple' }));
    await finishTrace(user);
    expect(screen.getByText('Result: 21')).toBeInTheDocument();
  });

  it('commits an edited select option through its own rerun', async () => {
    const user = userEvent.setup();
    render(<App />);
    fireEvent.change(screen.getByLabelText('Python code'), { target: { value: 'import streamlit as st\nst.title("Options")\nx = st.selectbox("Pick", ["A", "B"])\nst.write(x)' } });
    await runSimulation(user);
    await user.selectOptions(await screen.findByLabelText('Pick'), 'B');
    expect(document.querySelector('.mock-output')).toHaveTextContent('A');
    await finishTrace(user);
    expect(document.querySelector('.mock-output')).toHaveTextContent('B');
  });

  it('keeps committed results while typing and preserves success on runtime errors', async () => {
    const user = userEvent.setup();
    render(<App />);
    await runSimulation(user);
    await user.type(await screen.findByLabelText('Enter your name'), 'Ada');
    expect(screen.queryByText('Hello Ada')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await finishTrace(user);
    expect(screen.getByText('Hello Ada')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Enter your name'), 'X');
    expect(screen.getByText('Hello Ada')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Python code'), { target: { value: 'import streamlit as st\nn = st.number_input("Divisor", value=2)\nst.write(12 / n)' } });
    await runSimulation(user);
    const divisor = await screen.findByLabelText('Divisor');
    expect(screen.getByText('6')).toBeInTheDocument();
    await user.clear(divisor);
    await user.type(divisor, '0');
    expect(screen.getByRole('alert')).toHaveTextContent(/zero/i);
    expect(document.querySelector('.preview-status')).toHaveTextContent('Error');
    expect(document.querySelector('.simulation-status')).toHaveAttribute('data-phase', 'error');
    expect(screen.getByText('6')).toBeInTheDocument();
    await user.clear(divisor);
    await user.type(divisor, '2');
    await finishTrace(user);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('6')).toBeInTheDocument();
  });

  it('renders bar data and rejects invalid code through Run, Play and Next', async () => {
    const user = userEvent.setup();
    render(<App />);
    fireEvent.change(screen.getByLabelText('Python code'), { target: { value: 'import streamlit as st\nst.bar_chart([4, 8, 2])' } });
    await runSimulation(user);
    expect(await screen.findByRole('img', { name: 'Bar chart of value: 4, 8, 2' })).toBeInTheDocument();
    await screen.findByText('app.py : 2');

    fireEvent.change(screen.getByLabelText('Python code'), { target: { value: 'print("unsupported")' } });
    for (const name of ['Run simulation', 'Play simulation', 'Next step']) {
      await user.click(screen.getByRole('button', { name }));
      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Next step' })).toBeEnabled();
    }
    await waitFor(() => expect(screen.queryByText('app.py : 2')).not.toBeInTheDocument());
  });

  it('changes the editor theme and keeps its accessible label', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByLabelText('Python code')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Switch to light mode' }));
    expect(screen.getByRole('button', { name: 'Switch to dark mode' })).toBeInTheDocument();
    expect(document.querySelector('.app-shell')).toHaveClass('light');
  });
});
