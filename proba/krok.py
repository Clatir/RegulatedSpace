#!/usr/bin/env python3
"""One step on a machine: the commands go in as a commit on the branch, the answer comes back from ci-wyniki.
  krok.py <machine> [--czekaj <seconds>] <<'K'
  klik 100 200
  K
  krok.py <machine> --odbierz <nnnn>     the answer to an earlier step that took long
Prints the text and the paths of the pictures (PNG, ready to look at)."""
import fcntl, os, subprocess, sys, time
from io import BytesIO
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.environ.get('PROBA_ZRZUTY', os.path.join(os.path.dirname(ROOT), 'zrzuty'))
BRANCH = 'claude/proba-kontroli'
TRAILER = '''Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017E2LShucxeX7Y77KKQY37b'''


def git(*a, check=True, raw=False):
    r = subprocess.run(['git', '-C', ROOT, *a], capture_output=True)
    if check and r.returncode:
        raise SystemExit(f'git {" ".join(a)}: {r.stderr.decode("utf8", "replace")}{r.stdout.decode("utf8", "replace")}')
    return r.stdout if raw else r.stdout.decode('utf8', 'replace').strip()


class Lock:
    def __enter__(self):
        self.f = open(os.path.join(os.path.dirname(ROOT), '.zamek'), 'w')
        fcntl.flock(self.f, fcntl.LOCK_EX)

    def __exit__(self, *a):
        self.f.close()


def send(m, text):
    with Lock():
        d = os.path.join(HERE, 'polecenia', m)
        os.makedirs(d, exist_ok=True)
        n = max([int(f[:4]) for f in os.listdir(d) if f[:4].isdigit()] or [0]) + 1
        p = f'proba/polecenia/{m}/{n:04d}.txt'
        open(os.path.join(ROOT, p), 'w', encoding='utf8').write(text)
        git('add', p)
        try:
            git('commit', '-q', '-m', f'Próba: {m} krok {n:04d}', '-m', TRAILER, '--', p)
        except SystemExit:
            git('reset', '-q', '--', p)
            os.remove(os.path.join(ROOT, p))
            raise
        for t in range(6):
            r = subprocess.run(['git', '-C', ROOT, 'push', '-q', 'origin', f'HEAD:refs/heads/{BRANCH}'], capture_output=True)
            if r.returncode == 0:
                return n
            time.sleep(2 ** t)
        raise SystemExit('push: ' + r.stderr.decode())


def receive(m, n, wait):
    want, seen, end = f'proba-kontroli/{m}/{n:04d}.txt', '', time.time() + wait
    while time.time() < end:
        out = git('ls-remote', 'origin', 'refs/heads/ci-wyniki', check=False).split()
        if out and out[0] != seen:
            seen = out[0]
            with Lock():
                git('fetch', '-q', '--depth', '1', 'origin', '+refs/heads/ci-wyniki:refs/remotes/origin/ci-wyniki', check=False)
            if git('ls-tree', 'origin/ci-wyniki', want):
                names = [x for x in git('ls-tree', '--name-only', 'origin/ci-wyniki', f'proba-kontroli/{m}/').splitlines() if os.path.basename(x).startswith(f'{n:04d}')]
                d = os.path.join(OUT, m)
                os.makedirs(d, exist_ok=True)
                print(git('show', f'origin/ci-wyniki:{want}'))
                for x in names:
                    if x.endswith('.webp'):
                        f = os.path.join(d, os.path.basename(x)[:-5] + '.png')
                        Image.open(BytesIO(git('show', f'origin/ci-wyniki:{x}', raw=True))).save(f)
                        print('OBRAZ', f)
                return True
        time.sleep(1)
    print(f'(krok {n:04d}: brak odpowiedzi po {wait} s; odbierz później: krok.py {m} --odbierz {n:04d})')
    return False


if __name__ == '__main__':
    a = sys.argv[1:]
    wait = 100
    if '--czekaj' in a:
        i = a.index('--czekaj')
        wait = int(a[i + 1])
        del a[i:i + 2]
    if '--odbierz' in a:
        sys.exit(0 if receive(a[0], int(a[a.index('--odbierz') + 1]), wait) else 1)
    text = sys.stdin.read()
    n = send(a[0], text)
    print(f'[{a[0]} krok {n:04d}]', flush=True)
    sys.exit(0 if receive(a[0], n, wait) else 1)
