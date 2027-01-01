"""Machine B: the Windows of windows-latest itself, driven through the desktop of its session. Usage: maszyna_b.py <name> <hours>"""
import base64, ctypes, subprocess, sys, time
from ctypes import wintypes
from PIL import ImageGrab
import kanal

u = ctypes.windll.user32
u.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
ULONG_PTR = ctypes.c_size_t


class MI(ctypes.Structure):
    _fields_ = [('dx', wintypes.LONG), ('dy', wintypes.LONG), ('data', wintypes.DWORD), ('flags', wintypes.DWORD), ('time', wintypes.DWORD), ('extra', ULONG_PTR)]


class KI(ctypes.Structure):
    _fields_ = [('vk', wintypes.WORD), ('scan', wintypes.WORD), ('flags', wintypes.DWORD), ('time', wintypes.DWORD), ('extra', ULONG_PTR)]


class UN(ctypes.Union):
    _fields_ = [('mi', MI), ('ki', KI)]


class INPUT(ctypes.Structure):
    _fields_ = [('type', wintypes.DWORD), ('u', UN)]


VK = {'ctrl': 0x11, 'shift': 0x10, 'alt': 0x12, 'altgr': 0xA5, 'win': 0x5B, 'enter': 13, 'esc': 27, 'tab': 9, 'spacja': 32, 'backspace': 8,
      'delete': 46, 'del': 46, 'insert': 45, 'home': 36, 'end': 35, 'pgup': 33, 'pageup': 33, 'pgdn': 34, 'pagedown': 34, 'up': 38, 'gora': 38,
      'down': 40, 'dol': 40, 'left': 37, 'lewo': 37, 'right': 39, 'prawo': 39, 'minus': 0xBD, 'plus': 0xBB, '+': 0xBB, '-': 0xBD, 'print': 44}
VK.update({f'f{i}': 0x6F + i for i in range(1, 13)})


def send(*items):
    a = (INPUT * len(items))(*items)
    u.SendInput(len(items), a, ctypes.sizeof(INPUT))
    time.sleep(0.03)


def mouse(flags, data=0):
    i = INPUT(type=0)
    i.u.mi = MI(0, 0, data & 0xffffffff, flags, 0, 0)
    send(i)


def key(vk, up=False, scan=0, uni=False):
    i = INPUT(type=1)
    ext = 1 if vk in (33, 34, 35, 36, 37, 38, 39, 40, 45, 46, 0x5B, 0xA5) else 0
    i.u.ki = KI(vk, scan, (2 if up else 0) | (4 if uni else 0) | ext, 0, 0)
    send(i)


class B(kanal.Machine):
    def shot(self):
        return ImageGrab.grab(all_screens=False)

    def move(self, x, y):
        u.SetCursorPos(x, y)
        mouse(1)
        time.sleep(0.05)

    def click(self, x, y, n=1, right=False):
        self.move(x, y)
        for _ in range(n):
            mouse(8 if right else 2)
            mouse(16 if right else 4)
            time.sleep(0.05)

    def do_klik(self, arg):
        a = arg.split()
        self.click(int(a[0]), int(a[1]), int(a[2]) if len(a) > 2 else 1)

    def do_dwuklik(self, arg): self.click(*map(int, arg.split()[:2]), n=2)

    def do_prawy(self, arg): self.click(*map(int, arg.split()[:2]), right=True)

    def do_ruch(self, arg): self.move(*map(int, arg.split()[:2]))

    def do_kolko(self, arg):
        x, y, n = map(int, arg.split()[:3])
        self.move(x, y)
        for _ in range(abs(n)):
            mouse(0x800, -120 if n > 0 else 120)

    def do_ciagnij(self, arg):
        x1, y1, x2, y2 = map(int, arg.split()[:4])
        self.move(x1, y1)
        mouse(2)
        for i in range(1, 13):
            self.move(x1 + (x2 - x1) * i // 12, y1 + (y2 - y1) * i // 12)
        time.sleep(0.2)
        mouse(4)

    def do_klawisz(self, arg):
        a = arg.split()
        codes = [VK.get(k) or ord(k.upper()) for k in a[0].lower().split('-') if k]
        for _ in range(int(a[1]) if len(a) > 1 else 1):
            for c in codes: key(c)
            for c in reversed(codes): key(c, True)

    def do_tekst(self, arg):
        for ch in arg:
            c = ord(ch)
            key(0, False, c, True)
            key(0, True, c, True)

    def run_ps(self, code, exe='powershell'):
        code = "$ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8;\n" + code
        open(r'C:\ProgramData\proba-s.ps1', 'w', encoding='utf-8-sig').write(code)
        # Output goes to files, not pipes: a program left running inherits the handle and would block a pipe read past the limit.
        o, e = r'C:\ProgramData\proba-o.txt', r'C:\ProgramData\proba-e.txt'
        self.nr = getattr(self, 'nr', 0) + 1
        o, e = o.replace('proba-o', f'proba-o{self.nr}'), e.replace('proba-e', f'proba-e{self.nr}')
        late = ''
        with open(o, 'wb') as fo, open(e, 'wb') as fe:
            p = subprocess.Popen([exe, '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', r'C:\ProgramData\proba-s.ps1'], stdout=fo, stderr=fe, stdin=subprocess.DEVNULL)
            try:
                p.wait(self.limit)
            except subprocess.TimeoutExpired:
                p.kill()
                late = f'\n(przerwane po {self.limit} s)'
        d = lambda f: open(f, 'rb').read().decode('utf8', 'replace').replace('\r', '')
        err = d(e)
        return (d(o) + (f'\n[błędy] {err}' if err.strip() else '') + late).strip('\n').rstrip()

    def do_ps(self, arg): return self.run_ps(arg)

    do_psu = do_psu_adm = do_ps

    def do_koniec(self, arg=''):
        self.stop = True
        return 'koniec'


if __name__ == '__main__':
    kanal.loop(B(), sys.argv[1], float(sys.argv[2]))
