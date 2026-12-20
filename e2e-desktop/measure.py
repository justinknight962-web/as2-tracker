"""Measures the release binary (Linux): time until the UI is painted and memory
(PSS over the app and its WebKit processes) after an idle period.

  xvfb-run -a -s "-screen 0 1440x900x24" dbus-run-session -- python3 -I e2e-desktop/measure.py [HOME]

With no argument it uses a fresh throwaway HOME (first launch). Pass a HOME
kept by `KEEP_HOME=1 node e2e-desktop/smoke.mjs` to measure a used profile.
IDLE_S sets the idle time before measuring (default 8). Needs ImageMagick
`import` and Pillow."""
import os, subprocess, time, glob, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'test-results', 'desktop-measure')
os.makedirs(OUT, exist_ok=True)
home = sys.argv[1] if len(sys.argv) > 1 else f'{OUT}/home'
if len(sys.argv) == 1:
    subprocess.run(['rm', '-rf', home]); os.makedirs(home)
env = dict(os.environ, HOME=home, XDG_DATA_HOME=f'{home}/.local/share', XDG_CONFIG_HOME=f'{home}/.config', XDG_CACHE_HOME=f'{home}/.cache')
BIN = os.environ.get('AS2_TRACKER_BIN', os.path.join(ROOT, 'src-tauri', 'target', 'release', 'as2-tracker'))

def shot(path):
    subprocess.run(['import', '-window', 'root', path], check=True, capture_output=True)
    return Image.open(path).convert('RGB')

def painted(img):
    # The UI is painted when the window shows many distinct colours (text, cards).
    return len(img.resize((340, 215)).getcolors(100000) or []) > 40

t0 = time.monotonic()
p = subprocess.Popen([BIN], env=env, stdout=open(f'{OUT}/stdout.log', 'w'), stderr=subprocess.STDOUT)
first = None
while time.monotonic() - t0 < 30:
    if painted(shot(f'{OUT}/poll.png')):
        first = time.monotonic() - t0
        break
    time.sleep(0.25)
print('ui_painted_after_s', None if first is None else round(first, 2))
time.sleep(int(os.environ.get('IDLE_S', '8')))
shot(f'{OUT}/screen.png')

def tree(pid):
    out = [pid]
    for c in subprocess.run(['pgrep', '-P', str(pid)], capture_output=True, text=True).stdout.split():
        out += tree(int(c))
    return out

total = 0
for pid in tree(p.pid):
    try:
        pss = next(int(l.split()[1]) for l in open(f'/proc/{pid}/smaps_rollup') if l.startswith('Pss:'))
        name = open(f'/proc/{pid}/comm').read().strip()
    except Exception:
        continue
    print(f'  pid {pid} {name} pss_mb={pss/1024:.1f}')
    total += pss
print(f'total_pss_mb={total/1024:.1f}')
for f in sorted(glob.glob(f'{home}/**/*', recursive=True)):
    if os.path.isfile(f):
        print('file', f.replace(home, '~'), os.path.getsize(f))
p.terminate()
try:
    p.wait(10)
except subprocess.TimeoutExpired:
    p.kill()
print('exit', p.returncode)
