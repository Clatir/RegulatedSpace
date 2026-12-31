"""Machine A: a real Windows 11 in QEMU with KVM, driven from outside (screen, mouse, keyboard), so the secure desktop of the
consent window, restarts and a cut of power are all within reach. Usage: maszyna_a.py <name> <folder with disks> <hours>"""
import base64, io, json, os, re, socket, subprocess, sys, time
from PIL import Image
import kanal

W = '/tmp/proba-gniazda'
SHIFT = {'!': '1', '@': '2', '#': '3', '$': '4', '%': '5', '^': '6', '&': '7', '*': '8', '(': '9', ')': '0', '_': 'minus',
         '+': 'equal', '{': 'bracket_left', '}': 'bracket_right', ':': 'semicolon', '"': 'apostrophe', '|': 'backslash',
         '<': 'comma', '>': 'dot', '?': 'slash'}
PLAIN = {' ': 'spc', '-': 'minus', '=': 'equal', '[': 'bracket_left', ']': 'bracket_right', ';': 'semicolon', "'": 'apostrophe',
         '`': 'grave_accent', '\\': 'backslash', ',': 'comma', '.': 'dot', '/': 'slash', '\n': 'ret', '\t': 'tab'}
POLISH = {'ą': 'a', 'ć': 'c', 'ę': 'e', 'ł': 'l', 'ń': 'n', 'ó': 'o', 'ś': 's', 'ź': 'x', 'ż': 'z'}
NAMES = {'win': 'meta_l', 'enter': 'ret', 'spacja': 'spc', 'altgr': 'alt_r', 'del': 'delete', 'gora': 'up', 'dol': 'down',
         'lewo': 'left', 'prawo': 'right', 'pageup': 'pgup', 'pagedown': 'pgdn', '+': 'equal', '-': 'minus', 'plus': 'equal'}


class Qmp:
    def __init__(self):
        self.s = socket.socket(socket.AF_UNIX)
        self.s.settimeout(900)
        self.s.connect(f'{W}/qmp.sock')
        self.f = self.s.makefile('rwb')
        self.f.readline()
        self('qmp_capabilities')

    def __call__(self, cmd, **args):
        self.f.write(json.dumps({'execute': cmd, 'arguments': args}).encode() + b'\n')
        self.f.flush()
        while True:
            line = self.f.readline()
            if not line:
                raise RuntimeError('QEMU zamknięty')
            m = json.loads(line)
            if 'return' in m:
                return m['return']
            if 'error' in m:
                raise RuntimeError(m['error']['desc'])


class A(kanal.Machine):
    def __init__(self, disks):
        self.d, self.p, self.q, self.rtc, self.cd, self.save, self.usb = disks, None, None, 'localtime', None, False, []

    # --- power ---
    def do_start(self, arg=''):
        if self.p and self.p.poll() is None:
            return 'już działa'
        os.makedirs(W, exist_ok=True)
        d = self.d
        disk = lambda i, n: ['-drive', f'id={n},if=none,file={d}/{n}.qcow2,format=qcow2,cache=writeback,discard=unmap,detect-zeroes=unmap',
                             '-device', f'ide-hd,drive={n},bus=ide.{i},rotation_rate=1,serial=PROBA{i}' + (',bootindex=1' if i == 0 else '')]
        args = ['qemu-system-x86_64', '-name', 'pc', '-machine', 'q35,accel=kvm', '-smp', '4,sockets=1,cores=4,threads=1',
                '-cpu', 'host,hv_relaxed,hv_vapic,hv_spinlocks=0x1fff,hv_vpindex,hv_runtime,hv_time,hv_synic,hv_stimer',
                '-m', os.environ.get('RAM', '8G'),
                '-drive', 'if=pflash,format=raw,readonly=on,file=/usr/share/OVMF/OVMF_CODE_4M.fd',
                '-drive', f'if=pflash,format=qcow2,file={d}/vars.qcow2', *disk(0, 'c')]
        if os.path.exists(f'{d}/d.qcow2'):
            args += disk(1, 'd')
        if self.cd:
            args += ['-drive', f'id=cd,if=none,media=cdrom,readonly=on,file={self.cd}', '-device', 'ide-cd,drive=cd,bus=ide.2,bootindex=2']
        args += ['-netdev', 'user,id=n0', '-device', 'e1000e,netdev=n0,id=nic0,mac=52:54:00:12:34:56',
                 '-device', 'qemu-xhci,id=xhci', '-device', 'usb-tablet,bus=xhci.0',
                 '-device', 'VGA,edid=on,xres=1440,yres=900,vgamem_mb=32',
                 '-device', 'virtio-serial-pci', '-chardev', f'socket,path={W}/ga.sock,server=on,wait=off,id=ga',
                 '-device', 'virtserialport,chardev=ga,name=org.qemu.guest_agent.0',
                 '-qmp', f'unix:{W}/qmp.sock,server=on,wait=off', '-rtc', f'base={self.rtc},clock=host,driftfix=slew',
                 '-display', 'none', '-serial', 'none', '-monitor', 'none']
        self.p = subprocess.Popen(args, stdout=open(f'{W}/qemu.log', 'ab'), stderr=subprocess.STDOUT, env={**os.environ, 'TZ': 'Europe/Warsaw'})
        for _ in range(60):
            time.sleep(0.5)
            if self.p.poll() is not None:
                raise RuntimeError(open(f'{W}/qemu.log').read()[-1500:])
            try:
                self.q = Qmp()
                return f'QEMU {self.p.pid}'
            except (FileNotFoundError, ConnectionRefusedError):
                pass
        raise RuntimeError('brak QMP')

    def do_prad(self, arg=''):
        """Power cut: the machine disappears between two instructions. `prad` starts it again, `prad zostaw` leaves it off."""
        self.ga_close()
        self.p.kill()
        self.p.wait()
        return 'prąd odcięty' + ('' if arg.strip() == 'zostaw' else '; ' + self.do_start())

    def do_zamknij(self, arg=''):
        """A clean shutdown through Windows; waits for it to end."""
        self.ga_close()
        try:
            self.ga('guest-shutdown', mode='powerdown')
        except Exception:
            self.q('system_powerdown')
        try:
            self.p.wait(300)
        except subprocess.TimeoutExpired:
            return 'Windows się nie zamknął w 300 s'
        return 'zamknięty'

    def do_restart_windows(self, arg=''):
        r = self.ps('shutdown /r /t 3', 30)
        self.ga_close()
        time.sleep(25)
        return r + self.do_czekaj_na_windows(arg)

    def do_czekaj_na_windows(self, arg=''):
        """Until the guest answers and the user's desktop is there."""
        end = time.time() + int(arg.strip() or 600)
        while time.time() < end:
            try:
                if 'explorer' in self.ps("(Get-Process explorer -ErrorAction Ignore).ProcessName; (Get-CimInstance Win32_OperatingSystem).LastBootUpTime", 20):
                    return 'pulpit jest'
            except Exception:
                pass
            time.sleep(3)
        return 'Windows nie odpowiada'

    def do_zegar(self, arg):
        """`zegar 2027-01-07T12:00:00`: the clock of the motherboard after the next start of the machine (it has to be off)."""
        self.rtc = arg.strip()
        return f'zegar płyty przy następnym starcie: {self.rtc}'

    def do_siec(self, arg):
        self.q('set_link', name='nic0', up=arg.strip() == 'on')
        return f'kabel sieciowy: {arg}'

    def do_koniec(self, arg=''):
        self.stop = True
        return 'koniec'

    def do_zapisz(self, arg=''):
        r = self.do_zamknij() if self.p.poll() is None else ''
        self.stop = self.save = True
        return r

    def hmp(self, line):
        return self.q('human-monitor-command', **{'command-line': line}).strip()

    def do_migawka(self, arg):
        return self.hmp(f'savevm {arg.strip()}') or 'zapisana'

    def do_wroc(self, arg):
        self.ga_close()
        if self.p.poll() is not None:
            self.do_start()
        return self.hmp(f'loadvm {arg.strip()}') or 'przywrócona (zegar Windowsa stoi na chwili migawki)'

    def do_usun_migawke(self, arg):
        return self.hmp(f'delvm {arg.strip()}') or 'usunięta'

    def do_migawki(self, arg=''):
        return self.hmp('info snapshots') + '\n' + subprocess.run(f'df -h {self.d} | tail -1', shell=True, capture_output=True, text=True).stdout

    def do_monitor(self, arg):
        return self.hmp(arg)

    # --- screen, mouse, keys ---
    def shot(self):
        self.q('screendump', filename=f'{W}/s.png', format='png')
        im = Image.open(f'{W}/s.png')
        im.load()
        self.size = im.size
        return im

    def move(self, x, y):
        if not hasattr(self, 'size'):
            self.shot()
        w, h = self.size
        self.q('input-send-event', events=[{'type': 'abs', 'data': {'axis': 'x', 'value': int((x + 0.5) * 32767 / w)}},
                                           {'type': 'abs', 'data': {'axis': 'y', 'value': int((y + 0.5) * 32767 / h)}}])
        time.sleep(0.06)

    def btn(self, b, down):
        self.q('input-send-event', events=[{'type': 'btn', 'data': {'button': b, 'down': down}}])
        time.sleep(0.05)

    def click(self, x, y, b='left', n=1):
        self.shot()
        self.move(x - 1, y)
        self.move(x, y)
        for _ in range(n):
            self.btn(b, True)
            self.btn(b, False)
            time.sleep(0.05)

    def do_klik(self, arg):
        a = arg.split()
        self.click(int(a[0]), int(a[1]), n=int(a[2]) if len(a) > 2 else 1)

    def do_dwuklik(self, arg): self.click(*map(int, arg.split()[:2]), n=2)

    def do_prawy(self, arg): self.click(*map(int, arg.split()[:2]), b='right')

    def do_ruch(self, arg): self.move(*map(int, arg.split()[:2]))

    def do_kolko(self, arg):
        """kolko x y n: n notches, down when positive."""
        x, y, n = map(int, arg.split()[:3])
        self.move(x, y)
        for _ in range(abs(n)):
            b = 'wheel-down' if n > 0 else 'wheel-up'
            self.btn(b, True)
            self.btn(b, False)

    def do_ciagnij(self, arg):
        x1, y1, x2, y2 = map(int, arg.split()[:4])
        self.move(x1, y1)
        self.btn('left', True)
        for i in range(1, 13):
            self.move(x1 + (x2 - x1) * i // 12, y1 + (y2 - y1) * i // 12)
        time.sleep(0.2)
        self.btn('left', False)

    def key(self, codes):
        ev = lambda c, d: {'type': 'key', 'data': {'down': d, 'key': {'type': 'qcode', 'data': c}}}
        for c in codes:
            self.q('input-send-event', events=[ev(c, True)])
        time.sleep(0.03)
        for c in reversed(codes):
            self.q('input-send-event', events=[ev(c, False)])
        time.sleep(0.02)

    def do_klawisz(self, arg):
        """klawisz ctrl-shift-esc [times]"""
        a = arg.split()
        for _ in range(int(a[1]) if len(a) > 1 else 1):
            self.key([NAMES.get(k, k) for k in a[0].lower().split('-') if k])
            time.sleep(0.05)

    def do_trzymaj(self, arg):
        """trzymaj ctrl 3: a key held for seconds"""
        k, s = arg.split()
        ev = lambda d: [{'type': 'key', 'data': {'down': d, 'key': {'type': 'qcode', 'data': NAMES.get(k, k)}}}]
        self.q('input-send-event', events=ev(True))
        time.sleep(float(s))
        self.q('input-send-event', events=ev(False))

    def do_tekst(self, arg):
        for ch in arg:
            low = ch.lower()
            if ch in PLAIN:
                self.key([PLAIN[ch]])
            elif ch == '~':
                self.key(['shift', 'grave_accent'])
                self.key(['spc'])
            elif ch in SHIFT:
                self.key(['shift', SHIFT[ch]])
            elif low in POLISH:
                self.key(['alt_r', POLISH[low]] if ch == low else ['shift', 'alt_r', POLISH[low]])
            elif re.match('[a-z0-9]', low):
                self.key([low] if ch == low else ['shift', low])
            else:
                return f'brak klawisza dla {ch!r}'

    # --- inside Windows, past the screen: evidence only ---
    gf = None

    def ga_open(self, timeout):
        """One connection kept open: a new one per question loses answers while the guest closes the old one."""
        if self.gf:
            self.gs.settimeout(timeout)
            return self.gf
        self.gs = socket.socket(socket.AF_UNIX)
        self.gs.settimeout(timeout)
        self.gs.connect(f'{W}/ga.sock')
        f = self.gs.makefile('rwb')
        n = int(time.time() * 1000) & 0x7fffffff
        f.write(b'\xff' + json.dumps({'execute': 'guest-sync', 'arguments': {'id': n}}).encode() + b'\n')
        f.flush()
        while True:
            line = f.readline()
            if not line:
                raise OSError('agent gościa milczy')
            try:
                if json.loads(line.lstrip(b'\xff')).get('return') == n:
                    break
            except ValueError:
                pass
        self.gf = f
        return f

    def ga_close(self):
        if self.gf:
            self.gf = None
            self.gs.close()

    def ga(self, cmd, timeout=20, **args):
        for t in range(4):
            sent = False
            try:
                f = self.ga_open(timeout if t else 8)
                f.write(json.dumps({'execute': cmd, 'arguments': args}).encode() + b'\n')
                f.flush()
                sent = True
                if cmd == 'guest-shutdown':
                    return None
                line = f.readline()
                if not line:
                    raise OSError('agent gościa zamknięty')
                m = json.loads(line)
                if 'error' in m:
                    raise RuntimeError(m['error']['desc'])
                return m['return']
            except (OSError, ValueError):
                self.ga_close()
                # A started program is never started twice.
                if t == 3 or (sent and cmd not in ('guest-exec-status', 'guest-ping')):
                    raise
                time.sleep(1.5)

    def guest_file(self, path, data):
        h = self.ga('guest-file-open', path=path, mode='wb')
        for i in range(0, len(data), 60000):
            self.ga('guest-file-write', handle=h, **{'buf-b64': base64.b64encode(data[i:i + 60000]).decode()})
        self.ga('guest-file-close', handle=h)

    def exec(self, path, args, timeout):
        pid = self.ga('guest-exec', path=path, arg=args, **{'capture-output': True})['pid']
        end = time.time() + timeout
        while True:
            time.sleep(0.3)
            try:
                r = self.ga('guest-exec-status', pid=pid)
            except (OSError, RuntimeError):
                # A busy guest answers late; the command itself goes on.
                if time.time() > end:
                    raise
                time.sleep(2)
                continue
            if r['exited']:
                dec = lambda k: base64.b64decode(r.get(k, '')).decode('utf8', 'replace').replace('\r', '')
                err = dec('err-data')
                if err.startswith('#< CLIXML'):
                    err = re.sub(r'_x000D__x000A_', '\n', ' '.join(re.findall(r'<S S="Error">(.*?)</S>', err, re.S)))
                return (dec('out-data') + ('\n[błędy] ' + err if err.strip() else '')).rstrip()
            if time.time() > end:
                return f'(po {timeout} s nadal pracuje, proces {pid})'

    def ps(self, code, timeout):
        code = "$ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; $OutputEncoding=[Text.Encoding]::UTF8;\n" + code
        b = base64.b64encode(code.encode('utf-16le')).decode()
        if len(b) < 20000:
            return self.exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', b], timeout)
        self.guest_file(r'C:\ProgramData\proba\s.ps1', b'\xef\xbb\xbf' + code.encode('utf8'))
        return self.exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', r'C:\ProgramData\proba\s.ps1'], timeout)

    def do_ps(self, arg):
        """As SYSTEM, invisible to the user."""
        return self.ps(arg, self.limit)

    def user(self, code, level):
        # A name of its own: a handle lost with an answer would keep the file locked.
        u = f'u{int(time.time() * 10) % 1000000}'
        self.guest_file(rf'C:\ProgramData\proba\{u}.ps1', b'\xef\xbb\xbf' + ("$ProgressPreference='SilentlyContinue'\n& {\n" + code + "\n} *>&1 | Out-String -Width 400 | Set-Content -Encoding utf8 C:\\ProgramData\\proba\\U.txt\nSet-Content C:\\ProgramData\\proba\\U.ok 1\n").replace('\\U.', f'\\{u}.').encode('utf8'))
        return self.ps(rf"""
Remove-Item C:\ProgramData\proba\{u}.txt, C:\ProgramData\proba\{u}.ok -ErrorAction Ignore
icacls C:\ProgramData\proba /grant '*S-1-5-32-545:(OI)(CI)M' | Out-Null
$a = New-ScheduledTaskAction -Execute conhost.exe -Argument '--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File C:\ProgramData\proba\{u}.ps1'
$p = New-ScheduledTaskPrincipal -UserId Test -LogonType Interactive -RunLevel {level}
$s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -ExecutionTimeLimit 0
Register-ScheduledTask -TaskName Proba -Action $a -Principal $p -Settings $s -Force | Out-Null
Start-ScheduledTask Proba
$t = Get-Date
while (-not (Test-Path C:\ProgramData\proba\{u}.ok) -and ((Get-Date) - $t).TotalSeconds -lt {self.limit}) {{ Start-Sleep -Milliseconds 300 }}
if (-not (Test-Path C:\ProgramData\proba\{u}.ok)) {{ '(nadal pracuje)' }}
Get-Content C:\ProgramData\proba\{u}.txt -Encoding utf8 -ErrorAction Ignore
Unregister-ScheduledTask Proba -Confirm:$false
Remove-Item C:\ProgramData\proba\{u}.* -ErrorAction Ignore
""", self.limit + 30)

    def do_psu(self, arg):
        """In the session of the user Test, without administrator's rights."""
        return self.user(arg, 'Limited')

    def do_psu_adm(self, arg):
        """In the session of the user Test, as administrator (no consent window)."""
        return self.user(arg, 'Highest')

    def do_host(self, arg):
        r = subprocess.run(['sudo', f'DYSKI={self.d}', 'bash', '-c', arg], capture_output=True, text=True, timeout=self.limit)
        return (r.stdout + (f'\n[błędy] {r.stderr}' if r.stderr.strip() else '')).rstrip()

    def do_plyta(self, arg):
        self.cd = arg.strip() or None
        return f'płyta przy następnym starcie: {self.cd}'


if __name__ == '__main__':
    if sys.argv[1] == '--ps':  # --ps <ps|psu|psu!> <limit> < code: past the main process, for a machine started with older code
        m = A('')
        m.limit = int(sys.argv[3])
        print({'ps': m.do_ps, 'psu': m.do_psu, 'psu!': m.do_psu_adm}[sys.argv[2]](sys.stdin.read()))
        sys.exit()
    name, disks, hours = sys.argv[1], sys.argv[2], float(sys.argv[3])
    m = A(disks)
    m.cd = os.environ.get('PLYTA') or None
    print(m.do_start(), flush=True)
    kanal.loop(m, name, hours)
    if m.save and os.environ.get('GITHUB_OUTPUT'):
        open(os.environ['GITHUB_OUTPUT'], 'a').write('zapisz=true\n')
    if m.p.poll() is None:
        m.p.kill()
