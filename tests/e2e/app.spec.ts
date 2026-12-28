import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const slider = (page: Page) => page.getByRole('slider', { name: 'Step' });
const happening = (page: Page) => page.getByRole('region', { name: 'What is happening' });

async function write(page: Page, source: string): Promise<void> {
  await page.getByRole('textbox', { name: 'Python program' }).click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Delete');
  // In one piece, as a paste would be. Typing would trigger automatic indentation.
  await page.keyboard.insertText(source);
}

async function run(page: Page, source: string): Promise<void> {
  await write(page, source);
  const button = page.getByRole('button', { name: 'Run', exact: true });
  await button.click();
  // It says "Running…" until the program has ended.
  await expect(button).toBeEnabled();
}

/** Opens the page and waits for the example, which would otherwise replace what a test types. */
async function open(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByText('Step 50 of 143')).toBeVisible();
}

test('shows a recorded example before Python has loaded', async ({ page }) => {
  await page.route('**/engine/**', (route) => route.abort());
  await page.goto('/');
  await expect(page.getByText('Step 50 of 143')).toBeVisible();
  await expect(happening(page)).toContainText('Line 6 changed i from 1 to 2.');
});

test('records a pasted program and steps both ways', async ({ page }) => {
  await open(page);
  await run(page, 'total = 0\nfor n in [2, 3]:\n    total += n\nprint(total)\n');
  await expect(page.getByText('Step 1 of 8')).toBeVisible();
  await expect(happening(page)).toContainText('Ready to start.');
  await page.getByRole('button', { name: 'Step forward' }).click();
  await expect(happening(page)).toContainText('Line 1 set total to 0.');
  await page.getByRole('button', { name: 'Last step', exact: true }).click();
  await expect(happening(page)).toContainText('Line 4 printed "5".');
  await page.getByRole('button', { name: 'Step back' }).click();
  await page.getByRole('button', { name: 'Step back' }).click();
  await expect(happening(page)).toContainText('Line 3 changed total from 2 to 5.');
});

test('runs with the keyboard and moves with the arrow keys', async ({ page }) => {
  await open(page);
  await write(page, 'a = 1\nb = 2\nc = 3\n');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(page.getByText('Step 1 of 4')).toBeVisible();
  await slider(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'Step 2 of 4');
  await page.keyboard.press('End');
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'Step 4 of 4');
  await page.keyboard.press('ArrowLeft');
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'Step 3 of 4');
});

test('dragging the picture moves through time', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Step 50 of 143')).toBeVisible();
  const box = await slider(page).boundingBox();
  if (!box) throw new Error('The picture has no size');
  await page.mouse.move(box.x + 60, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width + 50, box.y + 40, { steps: 8 });
  await expect(page.getByText('Step 143 of 143')).toBeVisible();
  await page.mouse.move(box.x - 50, box.y + 40, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByText('Step 1 of 143')).toBeVisible();
});

test('plays and pauses', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect
    .poll(async () => Number(await slider(page).getAttribute('aria-valuenow')))
    .toBeGreaterThan(54);
  await page.getByRole('button', { name: 'Pause' }).click();
  const paused = await slider(page).getAttribute('aria-valuenow');
  await page.waitForTimeout(500);
  await expect(slider(page)).toHaveAttribute('aria-valuenow', paused ?? '');
});

test('marks two names of one list as the same object', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('combobox').selectOption('shared-list');
  await expect(page.getByText('Step 1 of 9')).toBeVisible();
  await slider(page).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await expect(happening(page)).toContainText("added 'eggs' to monday, which is also tuesday.");
  await expect(page.getByTitle('Every A is the same object')).toHaveCount(2);
});

test('stops an endless loop and keeps its steps', async ({ page }) => {
  await open(page);
  await run(page, 'n = 0\nwhile True:\n    n += 1\n');
  await expect(page.getByText('Stopped after 10,000 steps')).toBeVisible();
  await page.getByRole('button', { name: 'Go to the last step' }).click();
  await expect(page.getByText('Step 10,000 of 10,000')).toBeVisible();
});

test('ends a program that hangs, and can run another afterwards', async ({ page }) => {
  await open(page);
  await run(page, 'x = 1\ny = sum(range(10 ** 13))\n');
  await expect(page.getByText('one line took more than 5 seconds')).toBeVisible();
  await expect(page.getByText('Step 1 of 2')).toBeVisible();
  await page.getByRole('button', { name: 'Step forward' }).click();
  await expect(happening(page)).toContainText('Line 1 set x to 1.');
  await run(page, 'z = 3\n');
  await page.getByRole('button', { name: 'Last step', exact: true }).click();
  await expect(happening(page)).toContainText('Line 1 set z to 3.');
});

test('asks for input and continues with the answer', async ({ page }) => {
  await open(page);
  await run(page, 'name = input("Your name? ")\nprint("Hello", name)\n');
  await expect(page.getByText('The program is waiting for input')).toBeVisible();
  await page.getByRole('textbox', { name: 'Your answer' }).fill('Ada');
  await page.getByRole('button', { name: 'Answer' }).click();
  await expect(page.getByText('Step 1 of 3')).toBeVisible();
  await page.getByRole('button', { name: 'Last step', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Printed so far' })).toContainText('Hello Ada');
});

test('explains errors and points at the line', async ({ page }) => {
  await open(page);
  await run(page, 'print("a"\n');
  await expect(page.getByText('Python cannot read line 1')).toBeVisible();
  await run(page, 'x = [1]\nx[3]\n');
  await expect(page.getByText('IndexError on line 2')).toBeVisible();
  await page.getByRole('button', { name: 'Go to the error' }).click();
  await expect(happening(page)).toContainText('Line 2 failed: IndexError');
});

test('a program cannot reach the page or the network', async ({ page }) => {
  const requests: string[] = [];
  await open(page);
  await run(page, 'x = 1\n');
  await expect(page.getByText('Step 1 of 2')).toBeVisible();
  page.on('request', (request) => requests.push(request.url()));
  const source = `
found = []
def attempt(name, action):
    try:
        action()
        found.append(name)
    except Exception as error:
        print(name, "blocked")
def with_js():
    import js
def with_pyodide():
    from pyodide.http import open_url
    open_url("/index.html")
def with_run_js():
    from pyodide.code import run_js
    run_js("1")
def with_urllib():
    import urllib.request
    urllib.request.urlopen("http://localhost:4174/", timeout=1)
def with_socket():
    import socket
    socket.create_connection(("localhost", 4174), timeout=1)
for test in (with_js, with_pyodide, with_run_js, with_urllib, with_socket):
    attempt(test.__name__, test)
print("reached:", found)
`;
  await run(page, source);
  await page.getByRole('button', { name: 'Last step', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Printed so far' })).toContainText('reached: []');
  expect(requests).toEqual([]);
});

test('a shared link opens the program but does not run it', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL });
  await open(page);
  await write(page, 'greeting = "سلام"\n');
  await page.getByRole('button', { name: 'Share' }).click();
  await expect(page.getByText('Link copied')).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());

  const other = await context.newPage();
  await other.goto(link);
  await expect(other.getByRole('textbox', { name: 'Python program' })).toContainText('سلام');
  await expect(happening(other)).toContainText('Someone shared this program with you.');
  await other.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(other.getByText('Step 1 of 2')).toBeVisible();
});

test('a damaged link opens the first example', async ({ page }) => {
  await page.goto('/#code=%%%not-a-program');
  await expect(page.getByText('Step 50 of 143')).toBeVisible();
});

test('says so when Python cannot be loaded', async ({ page }) => {
  await page.route('**/engine/**', (route) => route.abort());
  await open(page);
  await run(page, 'x = 1\n');
  await expect(page.getByText('Python did not load')).toBeVisible();
});

for (const id of ['quicksort', 'linked-list', 'find-the-bug']) {
  test(`${id} has no accessibility violations or errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto('/');
    await page.getByRole('combobox').selectOption(id);
    await expect(page.getByText(/^Step 1 of/)).toBeVisible();
    await page.getByRole('button', { name: 'Last step', exact: true }).click();
    await page.getByRole('button', { name: 'Step back' }).click();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map(({ id: rule, nodes }) => `${rule}: ${nodes[0]?.html}`)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('nothing is cut off on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await expect(page.getByText(/^Step 50 of/)).toBeInViewport({ ratio: 1 });
  for (const name of ['Run', 'Share', 'About']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
  }
});

test('the security policy holds even when a program undoes the module block', async ({ page }) => {
  const reached: string[] = [];
  const server = createServer((request, response) => {
    reached.push(request.url ?? '');
    response.setHeader('access-control-allow-origin', '*');
    response.end('secret');
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await open(page);
    await run(
      page,
      `
import sys
del sys.modules["js"]
import js
target = "http://localhost:${port}/"
scope = js.Object.getPrototypeOf(js.Object.getPrototypeOf(js.self))
original = js.Object.getOwnPropertyDescriptor(scope, "fetch")
for name, attempt in {
    "eval": lambda: js.eval("1"),
    "import": lambda: js.Function.new("return import('" + target + "')")(),
    "fetch": lambda: original.value.call(js.self, target),
}.items():
    try:
        attempt()
        print(name, "started")
    except Exception as error:
        print(name, "refused")
`,
    );
    await page.getByRole('button', { name: 'Last step', exact: true }).click();
    const printed = page.getByRole('region', { name: 'Printed so far' });
    await expect(printed).toContainText('eval refused');
    await expect(printed).toContainText('import refused');
    await expect(printed).toContainText('fetch');
    await page.waitForTimeout(500);
    expect(reached).toEqual([]);
  } finally {
    server.close();
  }
});
