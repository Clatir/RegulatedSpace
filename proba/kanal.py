"""Commands from the branch, results to ci-wyniki. Shared by both machines of the trial run.

A command is a text file proba/polecenia/<machine>/<nnnn>.txt; the answer is proba-kontroli/<machine>/<nnnn>.txt and .webp.
The token stays in this process: nothing it starts gets it in its environment, and nothing is written to disk.
"""
import base64, io, os, subprocess, sys, tempfile, time, traceback

REPO = os.environ.get('GITHUB_REPOSITORY', '')
TOKEN = os.environ.pop('GH_TOKEN', '')
BRANCH = 'claude/proba-kontroli'
RESULTS = 'ci-wyniki'


def git(*args, cwd=None, stdin=None, env=None, check=True):
    e = dict(os.environ)
    auth = base64.b64encode(f'x-access-token:{TOKEN}'.encode()).decode()
    e.update({'GIT_CONFIG_COUNT': '3', 'GIT_CONFIG_KEY_0': 'http.https://github.com/.extraheader',
              'GIT_CONFIG_VALUE_0': f'AUTHORIZATION: basic {auth}', 'GIT_CONFIG_KEY_1': 'core.autocrlf',
              'GIT_CONFIG_VALUE_1': 'false', 'GIT_CONFIG_KEY_2': 'gc.auto', 'GIT_CONFIG_VALUE_2': '0', 'GIT_TERMINAL_PROMPT': '0'})
    e.update(env or {})
    r = subprocess.run(['git', *args], cwd=cwd, input=stdin, env=e, capture_output=True, timeout=180)
    if check and r.returncode:
        raise RuntimeError(f'git {args[0]}: {r.stderr.decode("utf8", "replace")[-400:]}')
    return r.stdout


class Channel:
    def __init__(self, machine):
        self.m = machine
        self.dir = tempfile.mkdtemp(prefix='kanal')
        git('init', '-q', '-b', 'x', self.dir)
        git('remote', 'add', 'origin', f'https://github.com/{REPO}.git', cwd=self.dir)
        self.seen = ''
        self.next = 1

    def poll(self):
        """The next command's (number, text), or None."""
        out = git('ls-remote', 'origin', f'refs/heads/{BRANCH}', cwd=self.dir).decode().split()
        sha = out[0] if out else ''
        if sha and sha != self.seen:
            git('fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', BRANCH, cwd=self.dir)
            git('update-ref', 'refs/pol', 'FETCH_HEAD', cwd=self.dir)
            self.seen = sha
        path = f'proba/polecenia/{self.m}/{self.next:04d}.txt'
        if not self.seen:
            return None
        r = git('ls-tree', 'refs/pol', path, cwd=self.dir)
        if not r.strip():
            return None
        n, self.next = self.next, self.next + 1
        return n, git('show', f'refs/pol:{path}', cwd=self.dir).decode('utf8')

    def push(self, files, msg):
        """files: {name: bytes} into the machine's folder on ci-wyniki. Ordinary commits, a retry on top of others'."""
        blobs = {k: git('hash-object', '-w', '--stdin', cwd=self.dir, stdin=v).decode().strip() for k, v in files.items()}
        env = {'GIT_INDEX_FILE': os.path.join(self.dir, 'idx'), 'GIT_AUTHOR_NAME': 'RegulatedSpace CI',
               'GIT_AUTHOR_EMAIL': 'ci@users.noreply.github.com', 'GIT_COMMITTER_NAME': 'RegulatedSpace CI',
               'GIT_COMMITTER_EMAIL': 'ci@users.noreply.github.com'}
        for t in range(12):
            try:
                git('fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', RESULTS, cwd=self.dir)
                head = git('rev-parse', 'FETCH_HEAD', cwd=self.dir).decode().strip()
                git('read-tree', head, cwd=self.dir, env=env)
                for k, b in blobs.items():
                    git('update-index', '--add', '--cacheinfo', f'100644,{b},proba-kontroli/{self.m}/{k}', cwd=self.dir, env=env)
                tree = git('write-tree', '--missing-ok', cwd=self.dir, env=env).decode().strip()
                c = git('commit-tree', tree, '-p', head, '-m', msg, cwd=self.dir, env=env).decode().strip()
                git('push', '-q', 'origin', f'{c}:refs/heads/{RESULTS}', cwd=self.dir)
                return
            except Exception as e:
                print('ponawiam zapis:', str(e)[:300], flush=True)
                time.sleep(1 + t)
        print('::warning::wynik nie zapisany', msg, flush=True)
        if msg.endswith('gotowa'):
            sys.exit('bez zapisu wyników maszyna jest bezużyteczna')


def webp(img, quality=58):
    b = io.BytesIO()
    img.convert('RGB').save(b, 'WEBP', quality=quality, method=4)
    return b.getvalue()


def split_steps(text):
    """Lines of the little language; `ps <<X … X` takes the lines between as one argument."""
    lines, out, i = text.splitlines(), [], 0
    while i < len(lines):
        s = lines[i]
        i += 1
        if not s.strip() or s.lstrip().startswith('#'):
            continue
        cmd, _, rest = s.strip().partition(' ')
        if rest.startswith('<<'):
            end, body = rest[2:].strip(), []
            while i < len(lines) and lines[i].strip() != end:
                body.append(lines[i])
                i += 1
            i += 1
            rest = '\n'.join(body)
        out.append((cmd, rest))
    return out


def changed(a, b):
    """Share of the picture that differs, on a small grey copy (a blinking caret or the clock does not count)."""
    if a is None or a.size != b.size:
        return 1.0
    from PIL import ImageChops
    s = (a.size[0] // 6, a.size[1] // 6)
    d = ImageChops.difference(a.convert('L').resize(s), b.convert('L').resize(s)).point(lambda v: 255 if v > 14 else 0)
    return d.histogram()[255] / (s[0] * s[1])


class Machine:
    """What a machine can do; the two kinds fill in shot, mouse, keys and ps."""
    stop = False

    def shot(self): raise NotImplementedError

    def calm(self, limit=8.0, quiet=1.0):
        prev, since, t0 = None, time.time(), time.time()
        while time.time() - t0 < limit:
            im = self.shot()
            if changed(prev, im) > 0.0012:
                since = time.time()
            prev = im
            if time.time() - since >= quiet:
                break
            time.sleep(0.35)
        return prev

    def run(self, n, text):
        log, files, last, shots = [], {}, None, True
        self.limit = 120
        for cmd, arg in split_steps(text):
            t = time.time()
            try:
                a = arg.split()
                if cmd == 'zrzut':
                    files[f'{n:04d}-{len(files) + 1}.webp'] = webp(self.shot())
                    r = ''
                elif cmd == 'wytnij':
                    x, y, w, h = map(int, a[:4])
                    im = self.shot().crop((x, y, x + w, y + h))
                    k = min(3, max(1, int(1400 / max(w, h))))
                    files[f'{n:04d}-{len(files) + 1}.webp'] = webp(im.resize((w * k, h * k)), 80)
                    r = ''
                elif cmd == 'bez-zrzutu':
                    shots, r = False, ''
                elif cmd == 'czekaj':
                    time.sleep(float(a[0]))
                    r = ''
                elif cmd == 'spokoj':
                    self.calm(float(a[0]) if a else 30)
                    r = ''
                elif cmd == 'limit':
                    self.limit = int(a[0])
                    r = ''
                else:
                    r = getattr(self, 'do_' + cmd.replace('-', '_').replace('!', '_adm'))(arg)
            except AttributeError as e:
                r = f'NIEZNANE POLECENIE albo błąd: {cmd}: {e}'
            except Exception as e:
                r = f'BŁĄD: {type(e).__name__}: {e}'
                print(traceback.format_exc(), flush=True)
            head = f'> {cmd} {arg if len(arg) < 160 else arg[:150].splitlines()[0] + " …"}  [{time.time() - t:.1f} s]'
            log.append(head + (f'\n{r}' if r else ''))
            if self.stop:
                break
        if shots and not self.stop:
            try:
                files[f'{n:04d}.webp'] = webp(self.calm())
            except Exception as e:
                log.append(f'(bez zrzutu: {e})')
        body = '\n'.join(log)
        if len(body) > 60000:
            body = body[:45000] + '\n…(ucięte)…\n' + body[-12000:]
        files[f'{n:04d}.txt'] = body.encode('utf8')
        return files


def loop(machine, name, hours):
    ch = Channel(name)
    end = time.time() + hours * 3600
    ch.push({'0000.txt': f'gotowa {time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime())} UTC bieg {os.environ.get("GITHUB_RUN_ID", "")}\n'.encode()}, f'{name}: gotowa')
    print('czekam na polecenia', flush=True)
    while not machine.stop and time.time() < end:
        try:
            c = ch.poll()
        except Exception as e:
            print('odczyt poleceń:', str(e)[:300], flush=True)
            time.sleep(5)
            continue
        if not c:
            time.sleep(1.2)
            continue
        n, text = c
        print(f'--- {n}\n{text}', flush=True)
        t = time.time()
        files = machine.run(n, text)
        print(f'    {time.time() - t:.1f} s', flush=True)
        ch.push(files, f'{name} {n:04d}')
    ch.push({'koniec.txt': b'koniec\n'}, f'{name}: koniec')
