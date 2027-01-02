import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

const failures = new WeakMap<Page, string[]>();
const externalRequests = new WeakMap<Page, string[]>();

const preservedCode = 'import streamlit as st\nst.title("Preserved workspace")\nn = st.number_input("Amount", value=4)\nst.write("Preserved:", n * 3)';
const divisorCode = 'import streamlit as st\nst.title("Readable preview")\nn = st.number_input("Divisor", value=2)\nst.write(12 / n)';

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  const external: string[] = [];
  failures.set(page, errors);
  externalRequests.set(page, external);
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', async (route) => {
    const url = route.request().url();
    if (new URL(url).hostname !== '127.0.0.1') {
      external.push(url);
      await route.abort();
    } else await route.continue();
  });
  await page.goto('./');
  await expect(page.getByLabel('Python code')).toBeVisible({ timeout: 15_000 });
});

test.afterEach(async ({ page }) => {
  expect(externalRequests.get(page)).toEqual([]);
  expect(failures.get(page)).toEqual([]);
});

async function finishTrace(page: Page) {
  const pause = page.getByRole('button', { name: 'Pause simulation', exact: true });
  if (await pause.isVisible()) await pause.click();
  const next = page.getByRole('button', { name: 'Next step', exact: true });
  const stepCount = await page.locator('.step-marker').count();
  for (let index = 0; index < stepCount && await next.isEnabled(); index++) await next.click();
  await expect(page.locator('.preview-status')).toHaveText('Updated');
}

async function runSimulation(page: Page) {
  await page.getByRole('button', { name: 'Run simulation', exact: true }).click();
  await finishTrace(page);
}

async function selectView(page: Page, name: 'Code' | 'Preview') {
  const tab = page.getByRole('tab', { name, exact: true });
  if (await tab.isVisible()) await tab.click();
}

async function editCode(page: Page, code: string) {
  await selectView(page, 'Code');
  await page.getByLabel('Python code').focus();
  await page.keyboard.press('Control+A');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate((text) => navigator.clipboard.writeText(text), code);
  await page.keyboard.press('Control+V');
  await expect(page.locator('.preview-status')).toHaveText('Waiting');
  await expect(page.locator('.simulation-status')).toHaveAttribute('data-phase', 'changed');
  await expect(page.locator('.simulation-status')).toHaveText('Code changed');
  await expect(page.getByRole('combobox', { name: 'Example', exact: true })).toHaveValue('');
  await expect(page.getByRole('option', { name: 'Custom code' })).toBeDisabled();
}

async function readEditorCode(page: Page) {
  await page.getByLabel('Python code').focus();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Control+C');
  const code = await page.evaluate(() => navigator.clipboard.readText());
  await page.keyboard.press('ArrowLeft');
  return code;
}

async function expectTouchTarget(control: Locator) {
  await expect(control).toBeVisible();
  const box = await control.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThanOrEqual(44);
  expect(box!.height).toBeGreaterThanOrEqual(44);
}

async function expectReadableText(page: Page, selectors: string[]) {
  const samples = await page.locator(selectors.join(', ')).evaluateAll((elements) => {
    type Color = [number, number, number, number];
    const parse = (value: string): Color => {
      const match = /^rgba?\(([^)]+)\)$/.exec(value);
      if (!match) throw new Error(`Unsupported computed color: ${value}`);
      const [red, green, blue, alpha = 1] = match[1].split(/[,\s/]+/).filter(Boolean).map(Number);
      return [red, green, blue, alpha];
    };
    const over = (front: Color, back: Color): Color => {
      const alpha = front[3] + back[3] * (1 - front[3]);
      return [
        (front[0] * front[3] + back[0] * back[3] * (1 - front[3])) / alpha,
        (front[1] * front[3] + back[1] * back[3] * (1 - front[3])) / alpha,
        (front[2] * front[3] + back[2] * back[3] * (1 - front[3])) / alpha,
        alpha,
      ];
    };
    const luminance = (color: Color) => {
      const channels = color.slice(0, 3).map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    };
    return elements.filter((element) => element.checkVisibility()).map((element) => {
      const ancestors: Element[] = [];
      for (let current: Element | null = element; current; current = current.parentElement) ancestors.unshift(current);
      const background = ancestors.reduce<Color>((color, ancestor) => over(parse(getComputedStyle(ancestor).backgroundColor), color), [255, 255, 255, 1]);
      const foreground = over(parse(getComputedStyle(element).color), background);
      const a = luminance(foreground);
      const b = luminance(background);
      return { text: element.textContent?.trim(), ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
    });
  });
  expect(samples.length).toBeGreaterThan(0);
  for (const sample of samples) expect(sample.ratio, `Text contrast: ${sample.text}`).toBeGreaterThanOrEqual(4.5);
}

test('all five examples render their actual data with local Monaco', async ({ page }) => {
  await expect(page.locator('.simulation-status')).toHaveText('Ready to run');
  await expect(page.locator('.simulation-status')).toHaveAttribute('data-phase', 'ready');
  await expect(page.locator('.monaco-editor .view-lines')).toContainText('import streamlit as st');
  const examples = page.getByRole('combobox', { name: 'Example', exact: true });
  await examples.selectOption('hello');
  await runSimulation(page);
  await expect(page.locator('.mock-output')).toHaveText('A tiny app with a big idea.');

  await examples.selectOption('input');
  await runSimulation(page);
  await expect(page.getByLabel('Enter your name')).toHaveValue('');
  await expect(page.locator('.mock-output')).toHaveCount(0);
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await finishTrace(page);
  await expect(page.locator('.mock-output')).toHaveText('Hello');
  await page.getByLabel('Enter your name').fill('Ada');
  await expect(page.locator('.mock-output')).toHaveText('Hello');
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await finishTrace(page);
  await expect(page.locator('.mock-output')).toHaveText('Hello Ada');

  await examples.selectOption('math');
  await runSimulation(page);
  await expect(page.getByLabel('Pick a number')).toHaveValue('7');
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await finishTrace(page);
  await expect(page.locator('.mock-output')).toHaveText('Twice your number: 14');

  await examples.selectOption('select');
  await runSimulation(page);
  await expect(page.locator('.mock-output')).toHaveText('Hey there!');
  await page.getByLabel('Choose a style').selectOption('Formal');
  await finishTrace(page);
  await expect(page.locator('.mock-output')).toHaveText('Good day to you.');
  await page.getByLabel('Choose a style').selectOption('Playful');
  await finishTrace(page);
  await expect(page.locator('.mock-output')).toHaveText('Howdy, superstar!');

  await examples.selectOption('chart');
  await runSimulation(page);
  await expect(page.getByRole('img', { name: 'Line chart of visits: 12, 19, 15, 26, 22, 34, 29' })).toBeVisible();
  await expect(page.locator('.code-location')).toHaveText('app.py : 10');
  await expect(page.locator('.execution-line')).toBeVisible();
});

test('edited metadata, calculations, zero, negative and chart values reach the preview', async ({ page }) => {
  await editCode(page, '\n# shifted source\nimport streamlit as st\nst.title("Tripler")\nn = st.number_input("Amount", value=7)\nif st.button("Triple"):\n    st.write("Result:", n * 3)');
  await runSimulation(page);
  await expect(page.getByRole('heading', { name: 'Tripler', exact: true })).toBeVisible();
  await expect(page.getByLabel('Amount')).toHaveValue('7');
  for (const [input, output] of [['7', '21'], ['0', '0'], ['-3', '-9']]) {
    await page.getByLabel('Amount').fill(input);
    await page.getByRole('button', { name: 'Triple', exact: true }).click();
    await finishTrace(page);
    await expect(page.locator('.mock-output')).toHaveText(`Result: ${output}`);
  }
  await expect(page.locator('.code-location')).toHaveText('app.py : 7');
  await expect(page.locator('.mock-output.output-current')).toHaveAttribute('data-source-line', '7');
  await expect(page.locator('.editor-footer')).toContainText('7');
  await editCode(page, 'import streamlit as st\nst.bar_chart([0, -5, 12, 2.5])');
  await runSimulation(page);
  await expect(page.getByRole('img', { name: 'Bar chart of value: 0, -5, 12, 2.5' })).toBeVisible();
  await expect(page.locator('.chart-bar')).toHaveCount(4);
  await expect(page.locator('.code-location')).toHaveText('app.py : 2');
  await editCode(page, 'import streamlit as st\nx = st.selectbox("Language", ["English", "French"], index=1)\nif x == "French":\n    st.write("Bonjour")\nelse:\n    st.write("Hello")');
  await runSimulation(page);
  await expect(page.locator('.mock-output')).toHaveText('Bonjour');
  await page.getByLabel('Language').selectOption('English');
  await finishTrace(page);
  await expect(page.locator('.mock-output')).toHaveText('Hello');
});

test('runtime errors keep the last result and recover with a valid number', async ({ page }) => {
  await editCode(page, 'import streamlit as st\nn = st.number_input("Divisor", value=2)\nst.write(12 / n)');
  await runSimulation(page);
  await expect(page.locator('.mock-output')).toHaveText('6');
  await page.getByLabel('Divisor').fill('0');
  await expect(page.locator('.simulation-error[role="alert"]')).toContainText(/zero/i);
  await expect(page.locator('.preview-status')).toHaveText('Error');
  await expect(page.locator('.simulation-status')).toHaveText('Error');
  await expect(page.locator('.simulation-status')).toHaveAttribute('data-phase', 'error');
  await expect(page.locator('.mock-output')).toHaveText('6');
  await page.getByLabel('Divisor').fill('2');
  await finishTrace(page);
  await expect(page.locator('.simulation-error[role="alert"]')).toHaveCount(0);
  await expect(page.locator('.mock-output')).toHaveText('6');
});

test('editing during playback invalidates it and every start control validates source', async ({ page }) => {
  await page.getByRole('button', { name: 'Run simulation' }).click();
  await expect(page.getByRole('button', { name: 'Pause simulation' })).toBeVisible();
  await editCode(page, 'import streamlit as st\nst.write("Changed during playback")');
  await expect(page.getByRole('button', { name: 'Play simulation' })).toBeVisible();
  await expect(page.locator('.mock-output')).toHaveCount(0);
  await page.getByRole('button', { name: 'Next step' }).click();
  await expect(page.locator('.step-marker[aria-current="step"]')).toContainText('The script starts');
  await finishTrace(page);
  await expect(page.locator('.mock-output')).toHaveText('Changed during playback');
  await editCode(page, 'import streamlit as st\nst.slider("Unsupported")');
  for (const name of ['Run simulation', 'Play simulation', 'Next step']) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.locator('.simulation-error[role="alert"]')).toContainText(/Line 2.*Unsupported/);
    await expect(page.locator('.preview-status')).toHaveText('Error');
    await expect(page.locator('.step-marker')).toHaveCount(0);
  }
  await editCode(page, 'import streamlit as st\nst.write(');
  await page.getByRole('button', { name: 'Run simulation' }).click();
  await expect(page.locator('.simulation-error[role="alert"]')).toContainText(/Line 2/);
});

test('pause, resume, restart and manual navigation control the real trace', async ({ page }) => {
  await editCode(page, preservedCode);
  await page.getByRole('button', { name: 'Run simulation' }).click();
  await expect(page.locator('.simulation-status')).toHaveText('Running');
  await expect(page.locator('.simulation-status')).toHaveAttribute('data-phase', 'running');
  await page.getByRole('button', { name: 'Pause simulation' }).click();
  await expect(page.locator('.preview-status')).toHaveText('Paused');
  await expect(page.locator('.simulation-status')).toHaveText('Paused');
  await expect(page.locator('.simulation-status')).toHaveAttribute('data-phase', 'paused');
  await expect(page.locator('.timeline')).toHaveAttribute('data-flow', 'execution');
  await expect(page.locator('.step-marker[aria-current="step"]')).toContainText('The script starts');
  await page.getByRole('button', { name: 'Play simulation' }).click();
  await expect(page.locator('.preview-status')).toHaveText('Updated', { timeout: 5_000 });
  await expect(page.locator('.simulation-status')).toHaveText('Updated');
  await expect(page.locator('.simulation-status')).toHaveAttribute('data-phase', 'complete');
  await expect(page.getByRole('button', { name: 'Next step' })).toBeDisabled();
  await page.getByRole('button', { name: 'Previous step' }).click();
  await expect(page.locator('.step-marker[aria-current="step"]')).toContainText('The script builds the page');
  await page.getByRole('button', { name: /Go to step 1:/ }).click();
  await page.getByRole('button', { name: 'Previous step' }).click();
  await expect(page.getByRole('button', { name: 'Previous step' })).toBeDisabled();
  await expect(page.locator('.simulation-status')).toHaveText('Ready to run');
  await expect(page.locator('.simulation-status')).toHaveAttribute('data-phase', 'ready');
  await expect(page.getByRole('combobox', { name: 'Example', exact: true })).toHaveValue('');
  await page.getByRole('button', { name: 'Next step' }).click();
  await expect(page.locator('.simulation-status')).toHaveText('Paused');
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect(page.locator('.preview-status')).toHaveText('Waiting');
  await expect(page.locator('.simulation-status')).toHaveText('Ready to run');
  await expect(page.locator('.simulation-status')).toHaveAttribute('data-phase', 'ready');
  await expect(page.getByRole('combobox', { name: 'Example', exact: true })).toHaveValue('');
  await page.getByRole('button', { name: 'Play simulation' }).click();
  await expect(page.locator('.preview-status')).toHaveText('Updated', { timeout: 5_000 });
});

test('native modal contains keyboard focus, closes with Escape and restores trigger', async ({ page }) => {
  const summary = page.locator('summary.architecture-summary');
  await expect(page.locator('details.architecture')).not.toHaveAttribute('open');
  await summary.click();
  const opener = page.getByRole('button', { name: 'Learn about Backend' });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Streamlit backend' });
  const close = page.getByRole('button', { name: 'Close', exact: true });
  await expect(dialog).toBeVisible();
  await expect(close).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(opener).not.toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(opener).toBeFocused();
  await opener.click();
  await close.click();
  await expect(opener).toBeFocused();
});

test('mobile views preserve edited Monaco code, widget state, result, step and playback', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await editCode(page, preservedCode);
  await expect(page.locator('.monaco-editor .view-lines')).toContainText('Preserved workspace');
  const editorCode = await readEditorCode(page);
  expect(editorCode.split('\n').map((line) => line.trimEnd()).join('\n')).toBe(preservedCode);
  await runSimulation(page);
  await expect(page.getByRole('tab', { name: 'Code', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#code-panel')).toBeVisible();
  await expect(page.locator('#preview-panel')).not.toBeVisible();
  await selectView(page, 'Preview');
  await expect(page.getByLabel('Amount')).toHaveValue('4');
  await expect(page.locator('.mock-output')).toHaveText('Preserved: 12');
  await page.getByLabel('Amount').fill('9');
  await page.getByRole('button', { name: 'Pause simulation' }).click();
  const currentStep = await page.locator('.step-marker[aria-current="step"]').getAttribute('aria-label');
  await expect(page.locator('.preview-status')).toHaveText('Paused');
  await selectView(page, 'Code');
  expect(await readEditorCode(page)).toBe(editorCode);
  await expect(page.locator('.step-marker[aria-current="step"]')).toHaveAttribute('aria-label', currentStep!);
  await expect(page.getByRole('button', { name: 'Play simulation' })).toBeVisible();
  await selectView(page, 'Preview');
  await expect(page.getByLabel('Amount')).toHaveValue('9');
  await expect(page.locator('.mock-output')).toHaveText('Preserved: 12');
  await expect(page.locator('.step-marker[aria-current="step"]')).toHaveAttribute('aria-label', currentStep!);
  await expect(page.locator('.preview-status')).toHaveText('Paused');
  await page.getByRole('button', { name: 'Play simulation' }).click();
  await selectView(page, 'Code');
  await expect(page.getByRole('button', { name: 'Pause simulation' })).toBeVisible();
  await selectView(page, 'Preview');
  await expect(page.getByRole('button', { name: 'Pause simulation' })).toBeVisible();
  await expect(page.locator('.preview-status')).toHaveText('Updated', { timeout: 5_000 });
  await expect(page.locator('.mock-output')).toHaveText('Preserved: 27');
  await expect(page.getByLabel('Amount')).toHaveValue('9');
  await expect(page.locator('.simulation-status')).toHaveAttribute('data-phase', 'complete');
  await page.getByRole('button', { name: 'Show line 4 in code', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Code', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByLabel('Python code')).toBeFocused();
  await expect(page.locator('.execution-line')).toBeVisible();
  expect(await readEditorCode(page)).toBe(editorCode);
  await selectView(page, 'Preview');
  await expect(page.locator('.mock-output')).toHaveText('Preserved: 27');
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.locator('#code-panel')).toBeVisible();
  await expect(page.locator('#preview-panel')).toBeVisible();
  await expect(page.locator('#preview-panel')).toHaveClass(/is-active/);
  for (const theme of ['light', 'dark']) {
    await page.getByRole('button', { name: `Switch to ${theme} mode` }).click();
    await expect(page.locator('.mock-output')).toHaveText('Preserved: 27');
    await expect(page.getByLabel('Amount')).toHaveValue('9');
  }
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(page.getByRole('tab', { name: 'Preview', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#code-panel')).not.toBeVisible();
  await expect(page.locator('.mock-output')).toHaveText('Preserved: 27');
});

test('mobile tabs support roving keyboard selection and keep errors visible in either view', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const tabs = page.getByRole('tablist', { name: 'Workspace view' });
  const code = tabs.getByRole('tab', { name: 'Code', exact: true });
  const preview = tabs.getByRole('tab', { name: 'Preview', exact: true });
  await expect(code).toHaveAttribute('aria-selected', 'true');
  await expect(code).toHaveAttribute('tabindex', '0');
  await expect(preview).toHaveAttribute('tabindex', '-1');
  await code.focus();
  for (const [key, selected, other] of [
    ['ArrowLeft', preview, code], ['ArrowRight', code, preview],
    ['End', preview, code], ['Home', code, preview],
    ['ArrowRight', preview, code], ['ArrowLeft', code, preview],
  ] as const) {
    await page.keyboard.press(key);
    await expect(selected).toBeFocused();
    await expect(selected).toHaveAttribute('aria-selected', 'true');
    await expect(selected).toHaveAttribute('tabindex', '0');
    await expect(other).toHaveAttribute('aria-selected', 'false');
    await expect(other).toHaveAttribute('tabindex', '-1');
  }
  await editCode(page, 'import streamlit as st\nst.slider("Unsupported")');
  await selectView(page, 'Preview');
  await page.getByRole('button', { name: 'Run simulation' }).click();
  const error = page.getByRole('region', { name: 'Execution workspace' }).getByRole('alert');
  await expect(error).toBeVisible();
  await expect(error).toContainText(/Line 2.*Unsupported/);
  await expect(preview).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.preview-status')).toHaveText('Error');
  await selectView(page, 'Code');
  await expect(error).toBeVisible();
  await expect(page.getByLabel('Python code')).toBeVisible();
});

for (const width of [320, 390, 768, 1280]) {
  for (const theme of ['dark', 'light'] as const) {
    test(`${width}px ${theme} layout keeps content readable, contained and touch accessible`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      if (theme === 'light') await page.getByRole('button', { name: 'Switch to light mode' }).click();
      await editCode(page, divisorCode);
      await runSimulation(page);
      await selectView(page, 'Code');
      await expect(page.getByLabel('Python code')).toBeVisible();
      await expect.poll(() => page.locator('.monaco-editor').evaluate((editor) =>
        editor.getBoundingClientRect().bottom - document.querySelector('.editor-footer')!.getBoundingClientRect().top,
      )).toBeLessThanOrEqual(0);
      await expectReadableText(page, ['.editor-footer span']);
      await selectView(page, 'Preview');
      await expect(page.locator('.rendered-app')).toBeVisible();
      await expect(page.getByLabel('Divisor')).toBeVisible();
      await expect(page.locator('.mock-output')).toHaveText('6');
      expect(await page.locator('.rendered-app').evaluate((rendered) => {
        const content = rendered.getBoundingClientRect();
        const panel = document.querySelector('.preview-panel')!.getBoundingClientRect();
        const caption = document.querySelector('.preview-caption')!.getBoundingClientRect();
        const label = rendered.querySelector('label')!.getBoundingClientRect();
        const input = rendered.querySelector('input')!.getBoundingClientRect();
        const output = rendered.querySelector('.mock-output')!.getBoundingClientRect();
        return content.left >= panel.left && content.right <= panel.right && content.bottom <= caption.top
          && label.bottom <= input.top && input.bottom <= output.top;
      })).toBe(true);
      const summary = page.locator('summary.architecture-summary');
      await summary.click();
      await expect(page.getByRole('button', { name: 'Learn about app.py' })).toBeVisible();
      expect(await page.locator('.server-boundary').evaluate((boundary) => {
        const server = boundary.getBoundingClientRect();
        return [...boundary.querySelectorAll('button')].every((node) => {
          const box = node.getBoundingClientRect();
          return box.left >= server.left && box.right <= server.right && box.top >= server.top && box.bottom <= server.bottom;
        });
      })).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      const touchControls = page.locator('.theme-toggle, .run-button, .timeline-controls button, .step-marker, .workspace-tabs [role="tab"], summary.architecture-summary');
      for (const control of await touchControls.all()) {
        if (await control.isVisible()) await expectTouchTarget(control);
      }
      await expectReadableText(page, [
        '.simulation-status', '.preview-status', '.workspace-toolbar label', '.run-button',
        '.rendered-app label', '.mock-output', '.step-detail h3', '.architecture-summary strong',
      ]);
      await page.getByLabel('Divisor').fill('0');
      await expect(page.getByRole('region', { name: 'Execution workspace' }).getByRole('alert')).toBeVisible();
      await expect(page.locator('.preview-status')).toHaveText('Error');
      await expectReadableText(page, ['.simulation-status', '.preview-status', '.simulation-error', '.simulation-error p', '.simulation-error span']);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }
}

test('reduced motion presents each result and execution detail without entrance motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('combobox', { name: 'Example', exact: true }).selectOption('hello');
  await page.getByRole('button', { name: 'Next step' }).click();
  await expect(page.locator('.simulation-status')).toHaveAttribute('data-phase', 'paused');
  await page.getByRole('button', { name: 'Next step' }).click();
  await expect(page.locator('.rendered-app')).toBeVisible();
  for (const selector of ['.rendered-app', '.step-detail', '.run-button']) {
    const motion = await page.locator(selector).evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        opacity: style.opacity,
        transform: style.transform,
        transition: style.transitionDuration.split(',').map((duration) => Number.parseFloat(duration)),
        animation: style.animationName,
      };
    });
    expect(motion.opacity).toBe('1');
    expect(['none', 'matrix(1, 0, 0, 1, 0, 0)']).toContain(motion.transform);
    expect(motion.transition.every((duration) => duration === 0)).toBe(true);
    expect(motion.animation).toBe('none');
  }
  await page.getByRole('button', { name: 'Next step' }).click();
  await expect(page.locator('.mock-output')).toHaveText('A tiny app with a big idea.');
  await expect(page.locator('.simulation-status')).toHaveText('Updated');
  await expect(page.locator('.step-detail')).toHaveCSS('opacity', '1');
});
