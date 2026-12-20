// Desktop smoke test: drives the release binary (real Rust backend and
// SQLite) through tauri-driver using the W3C WebDriver protocol. No npm
// dependencies. Linux only for now; see docs/TESTING.md.
//
//   xvfb-run -a dbus-run-session -- node e2e-desktop/smoke.mjs
//
// It uses a throwaway HOME, so your real data is never touched.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const BIN = process.env.AS2_TRACKER_BIN ?? join(ROOT, 'src-tauri/target/release/as2-tracker');
const OUT = process.env.SMOKE_OUT ?? join(ROOT, 'test-results/desktop');
const PORT = 4444;
if (!existsSync(BIN)) throw new Error(`Build the app first (npx tauri build): ${BIN} not found`);

const home = mkdtempSync(join(tmpdir(), 'as2-tracker-smoke-'));
const env = { ...process.env, HOME: home, XDG_DATA_HOME: join(home, '.local/share'), XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache') };
const driver = spawn('tauri-driver', ['--port', String(PORT)], { env, stdio: ['ignore', 'ignore', 'inherit'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function wd(method, path, body) {
  const res = await fetch(`http://127.0.0.1:${PORT}${path}`, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json();
  if (!res.ok) throw new Error(`${method} ${path}: ${json.value?.message ?? res.status}`);
  return json.value;
}

async function until(what, fn, timeout = 15000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (e) {
      last = e;
    }
    await sleep(200);
  }
  throw new Error(`Timed out waiting for ${what}${last ? `: ${last.message}` : ''}`);
}

class App {
  static async launch() {
    await until('tauri-driver', () => fetch(`http://127.0.0.1:${PORT}/status`).then((r) => r.ok), 10000);
    const s = await wd('POST', '/session', { capabilities: { alwaysMatch: { 'tauri:options': { application: BIN } } } });
    return new App(s.sessionId);
  }
  constructor(id) { this.id = id; }
  run(script, args = []) { return wd('POST', `/session/${this.id}/execute/sync`, { script, args }); }
  text() { return this.run('return document.body.innerText'); }
  waitText(t, timeout) { return until(`"${t}"`, async () => (await this.text()).includes(t), timeout); }
  /**
   * Clicks the first enabled button (or element matching `selector`) whose
   * text is exactly `label`, or, with `partial`, contains it.
   */
  click(label, { selector = 'button', partial = false } = {}) {
    return until(`button "${label}"`, () => this.run(
      `const [label, sel, partial] = arguments;
       const match = (b) => { const t = b.innerText.trim(); const a = b.getAttribute('aria-label') ?? ''; return partial ? t.includes(label) || a.includes(label) : t === label || a === label; };
       const el = [...document.querySelectorAll(sel)].find((b) => !b.disabled && match(b));
       if (!el) return false; el.click(); return true;`, [label, selector, partial]));
  }
  /** Types into the input labelled `label` the way React expects. */
  fill(label, value) {
    return until(`field "${label}"`, () => this.run(
      `const [label, value] = arguments;
       const l = [...document.querySelectorAll('label')].find((x) => x.innerText.trim() === label);
       const input = l && (l.control ?? document.getElementById(l.htmlFor));
       if (!input) return false;
       const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
       setter.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); return true;`, [label, value]));
  }
  go(hash) { return this.run('location.hash = arguments[0]; return true', [hash]); }
  async screenshot(name) { writeFileSync(join(OUT, `${name}.png`), Buffer.from(await wd('GET', `/session/${this.id}/screenshot`), 'base64')); }
  handles() { return wd('GET', `/session/${this.id}/window/handles`); }
  switchTo(handle) { return wd('POST', `/session/${this.id}/window`, { handle }); }
  url() { return wd('GET', `/session/${this.id}/url`); }
  setRect(rect) { return wd('POST', `/session/${this.id}/window/rect`, rect); }
  /** Runs `fn` with the window whose URL contains `part` focused, then returns to the main window. */
  async inWindow(part, fn) {
    const main = await wd('GET', `/session/${this.id}/window`);
    for (const h of await this.handles()) {
      await this.switchTo(h);
      if ((await this.url()).includes(part)) {
        try { return await fn(); } finally { await this.switchTo(main); }
      }
    }
    await this.switchTo(main);
    throw new Error(`no window with ${part}`);
  }
  quit() { return wd('DELETE', `/session/${this.id}`); }
}

const results = [];
async function step(name, fn) {
  const t = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - t });
    console.log(`  ok   ${name} (${Date.now() - t} ms)`);
  } catch (e) {
    results.push({ name, ok: false, error: e.message });
    console.log(`  FAIL ${name}: ${e.message}`);
    throw e;
  }
}

let app;
try {
  const { mkdirSync } = await import('node:fs');
  mkdirSync(OUT, { recursive: true });
  console.log(`Desktop smoke test\n  binary: ${BIN}\n  home:   ${home}`);
  await step('launch and show the first-run setup', async () => {
    app = await App.launch();
    await app.waitText('Setup · step 1 of 10', 30000);
    if ((await app.text()).includes('Browser preview')) throw new Error('running against the preview backend, not Rust');
  });
  await step('complete onboarding with a character', async () => {
    for (let i = 0; i < 4; i++) await app.click('Next');
    await app.fill('Character name', 'Aria');
    for (let i = 0; i < 4; i++) await app.click('Next');
    await app.click('I understand how my data is handled.', { selector: 'label', partial: true });
    await app.click('Next');
    await app.click('Open AS2 Tracker');
    await app.waitText('Daily reset');
    await app.screenshot('dashboard');
  });
  await step('run a demo fight and save it', async () => {
    await app.go('#/dps');
    await app.click('Start demo fight');
    await app.waitText('Demo Daeva (you)', 10000);
    await sleep(2500);
    await app.screenshot('live-dps');
    await app.click('End and save', { partial: true });
    await app.waitText('Fight saved to history');
    await app.click('Stop demo');
  });
  await step('open the saved fight from history', async () => {
    await app.go('#/history');
    await app.waitText('Training Construct');
    await app.click('Training Construct', { selector: '[role=row]', partial: true });
    await app.waitText('Demo Strike');
    await app.screenshot('history-detail');
  });
  await step('close and reopen the DPS overlay window', async () => {
    // The PvE profile chosen during setup opens the DPS and Daily overlays.
    await app.go('#/overlays');
    await app.waitText('Overlay Manager');
    const before = (await app.handles()).length;
    if (before !== 3) throw new Error(`expected the main window and 2 overlays, found ${before} windows`);
    await app.click('Hide DPS meter overlay');
    await until('the DPS overlay to close', async () => (await app.handles()).length === before - 1);
    await app.click('Show DPS meter overlay');
    await until('the DPS overlay to reopen', async () => (await app.handles()).length === before);
  });
  await step('move and resize the DPS overlay; the app saves it', async () => {
    await app.inWindow('#/overlay/dps', async () => {
      await app.waitText('DPS');
      await app.setRect({ x: 200, y: 150, width: 400, height: 260 });
    });
    await sleep(2500); // geometry is written about once a second
    await app.go('#/dashboard');
    await app.go('#/overlays');
    await app.waitText('Position: 200, 150').catch(async (e) => {
      const rect = await app.inWindow('#/overlay/dps', () => wd('GET', `/session/${app.id}/window/rect`));
      const shown = (await app.text()).split('\n').filter((l) => l.startsWith('Position'));
      throw new Error(`${e.message}; window rect ${JSON.stringify(rect)}; page shows ${JSON.stringify(shown)}`);
    });
  });
  await step('keep data after a restart', async () => {
    await app.quit();
    app = await App.launch();
    await app.waitText('Daily reset', 30000);
    const t = await app.text();
    if (t.includes('Setup · step 1 of 10')) throw new Error('onboarding shown again');
    if (!t.includes('Aria')) throw new Error('character missing after restart');
    await app.go('#/history');
    await app.waitText('Training Construct');
    await until('the 2 overlays to be restored', async () => (await app.handles()).length === 3);
    await app.go('#/overlays');
    await app.waitText('Position: 200, 150');
    await app.screenshot('after-restart-overlays');
  });
  console.log(`\n${results.filter((r) => r.ok).length}/${results.length} steps passed`);
} catch {
  if (app) await app.screenshot('failure').catch(() => {});
  console.log(`\n${results.filter((r) => r.ok).length}/${results.length} steps passed (stopped at the first failure)`);
  process.exitCode = 1;
} finally {
  if (app) await app.quit().catch(() => {});
  driver.kill();
  // WebKit helper processes can still be writing caches for a moment after the app quits.
  if (!process.env.KEEP_HOME) {
    try {
      rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    } catch (e) {
      console.warn(`could not remove the throwaway home ${home}: ${e.code ?? e.message}`);
    }
  }
}
