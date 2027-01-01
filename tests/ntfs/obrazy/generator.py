#!/usr/bin/env python3
"""Makes images of NTFS volumes that are hard to count. Linux, root, mkntfs and ntfs-3g.

  python3 generator.py --lista            names and descriptions, JSON
  python3 generator.py <name> [folder]    makes the image (once) and prints its path

Images stay in the temporary folder, never in the repository: RS_OBRAZY, or rs-ntfs-obrazy-<sum of these sources> in the
system's one, so a changed generator makes new images. The same image always holds the same files in the same clusters;
only times and the serial number differ.
"""
import contextlib
import hashlib
import json
import os
import random
import shutil
import struct
import subprocess
import sys
import tempfile
import time

sys.dont_write_bytecode = True  # no __pycache__ in the repository
from ntfs_surowy import Library, Raw  # noqa: E402

MB = 1 << 20
COMPRESSED, SPARSE, OFFLINE, SYSTEM, HIDDEN, RECALL, PINNED = 0x800, 0x200, 0x1000, 4, 2, 0x400000, 0x80000
HAS_EA = 0x40000  # in a record of the file table only; in a list of a folder the same bit is RECALL_ON_OPEN
TAG_WOF, TAG_CLOUD, TAG_JUNCTION, TAG_SYMLINK = 0x80000017, 0x9000601A, 0xA0000003, 0xA000000C
LIST = {}


def obraz(name, why, size=64 * MB, cluster=4096, sector=512, damaged=False, open_question=False):
    """`damaged`: a reader has to report something. `open_question`: the contract can be read in two ways."""
    def register(make):
        LIST[name] = {'nazwa': name, 'opis': why, 'rozmiar': size, 'klaster': cluster, 'sektor': sector,
                      'uszkodzony': damaged, 'niejednoznaczny': open_question, 'make': make}
        return make
    return register


class Image:
    def __init__(self, path):
        self.path = path
        self.random = random.Random(20260731)

    @contextlib.contextmanager
    def mounted(self, options=''):
        """Mounts the image and yields the folder as bytes: a name does not have to be correct UTF-8."""
        folder = tempfile.mkdtemp(prefix='rs-ntfs-')
        subprocess.run(['ntfs-3g', '-o', 'streams_interface=windows,compression' + options, self.path, folder], check=True)
        try:
            yield folder.encode()
        finally:
            for _ in range(50):
                if subprocess.run(['umount', folder], stderr=subprocess.DEVNULL).returncode == 0:
                    break
                time.sleep(0.1)
            os.rmdir(folder)
            # The driver writes the last records after umount returns.
            while subprocess.run(['pgrep', '-f', 'ntfs-3g .*' + folder], stdout=subprocess.DEVNULL).returncode == 0:
                time.sleep(0.02)

    def bytes(self, length):
        return self.random.randbytes(length)

    def file(self, folder, name, length, dir_fd=None):
        """A file of random bytes, which nothing can compress; returns its path."""
        path = os.path.join(folder, name if isinstance(name, bytes) else name.encode('utf-8', 'surrogatepass'))
        with open(os.open(path, os.O_WRONLY | os.O_CREAT, 0o644, dir_fd=dir_fd), 'wb') as f:
            f.write(self.bytes(length))
        return path


def folder(parent, name):
    path = os.path.join(parent, name if isinstance(name, bytes) else name.encode('utf-8', 'surrogatepass'))
    os.makedirs(path, exist_ok=True)
    return path


def write_at(path, pieces, length=None):
    """Writes [(offset, bytes)]; what lies between them stays a hole."""
    with open(os.open(path, os.O_WRONLY | os.O_CREAT, 0o644), 'wb') as f:
        for at, data in pieces:
            f.seek(at)
            f.write(data)
        if length is not None:
            f.truncate(length)


def set_attributes(path, value):
    os.setxattr(path, 'system.ntfs_attrib_be', struct.pack('>I', value))


def add_bits(image, bits):
    """{number of a record: bits}: what the driver leaves out of `set_attributes` without a word, though Windows writes it."""
    with Raw(image.path) as raw:
        for number, more in bits.items():
            b = raw.read(number)
            at = raw.find(b, 0x10)[0]
            at += struct.unpack_from('<H', b, at + 20)[0] + 32
            struct.pack_into('<I', b, at, struct.unpack_from('<I', b, at)[0] | more)
            raw.write(number, b)


def set_reparse(path, tag, data):
    os.setxattr(path, 'system.ntfs_reparse_data', struct.pack('<IHH', tag, len(data), 0) + data)


def link_data(tag, target):
    real, shown = ('\\??\\' + target).encode('utf-16-le'), target.encode('utf-16-le')
    head = struct.pack('<HHHH', 0, len(real), len(real) + 2, len(shown)) + (struct.pack('<I', 0) if tag == TAG_SYMLINK else b'')
    return head + real + b'\0\0' + shown + b'\0\0'


def sizes_around(cluster):
    """Lengths where something changes: empty, inside the record, just outside it, around a cluster."""
    return [0, 1, 300, 700, 1000, cluster - 1, cluster, cluster + 1, 3 * cluster + 17, 200000]


# The images


@obraz('podstawowy', 'Zwykłe pliki i foldery o rozmiarach wokół granic: pusty, w rekordzie, jeden klaster i bajt więcej.')
def basic(image):
    with image.mounted() as m:
        for i, name in enumerate(['Dokumenty', 'Dokumenty/Głębiej', 'Programy', 'Users/Test/AppData/Local', 'pusty']):
            f = folder(m, name)
            for size in [] if name == 'pusty' else sizes_around(4096):
                image.file(f, 'plik %d-%d.bin' % (i, size), size)
        image.file(m, 'w korzeniu.bin', 123456)


@obraz('dowiazania', 'Pliki z wieloma nazwami: 40 i 300 nazw, WinSxS i poza nim, remisy długości, kolejność według UTF-16.')
def hard_links(image):
    with image.mounted() as m:
        def many(length, *names):
            first = image.file(folder(m, os.path.dirname(names[0])), os.path.basename(names[0]), length)
            for name in names[1:]:
                os.link(first, os.path.join(folder(m, os.path.dirname(name)), os.path.basename(name).encode()))

        # The shortest name is in WinSxS and must not win.
        many(300000, 'Windows/WinSxS/a/b.dll', 'Windows/System32/dlugi folder/biblioteka.dll', 'Windows/SysWOW64/biblioteka numer dwa.dll')
        many(100000, 'Windows/WinSxS/x1/tylko.dll', 'Windows/WinSxS/x2/tylko.dll', 'Windows/WinSxS/y/tylko.dll')
        # Names that only begin like WinSxS lie outside it.
        many(50000, 'Windows/WinSxS/p/plik.dll', 'Windows/WinSxS2/pomocniczy/plik.dll')
        many(70000, 'Windows/WinSxS.dll', 'Windows/WinSxS/q/q.dll')
        # The same length, so the order of the units decides: capitals before small letters, 'Z' before 'a'.
        many(60000, 'Remis/b.bin', 'Remis/a.bin', 'Remis/Z.bin', 'Remis/ą.bin')
        # In UTF-16 a pair of surrogates (D83D) comes before U+FF21; ordered by code points it would come after it.
        many(65000, 'Remis/Ａ1.txt', 'Remis/😀.txt')
        # The same number of units, a different number of characters.
        many(80000, 'Remis/😀😀.dat', 'Remis/abcd.dat', 'Remis/zażó.dat')
        many(90000, *['Wiele/%s/nazwa %d.bin' % ('abcd'[i % 4], i) for i in range(40)])
        many(4000, *['Wiele/bardzo wiele nazw jednego pliku %03d.bin' % i for i in range(300)])
        # Small enough to sit in the record until the names push the data out of it.
        many(600, *['Wiele/maly %d.bin' % i for i in range(12)])


@obraz('strumienie', 'Dodatkowe strumienie danych: duże i małe, dziesiątki w jednym pliku, na folderach i na korzeniu dysku.')
def streams(image):
    with image.mounted() as m:
        f = folder(m, 'Strumienie')
        one = image.file(f, 'jeden.bin', 5000)
        write_at(one + b':Zone.Identifier', [(0, b'[ZoneTransfer]\r\nZoneId=3\r\n')])
        write_at(one + b':duzy', [(0, image.bytes(700000))])
        empty = image.file(f, 'pusty z duzym strumieniem.bin', 0)
        write_at(empty + b':ukryty', [(0, image.bytes(2 * MB))])
        many = image.file(f, 'wiele.bin', 100)
        for i in range(80):
            write_at(many + b':strumien %d' % i, [(0, image.bytes(97 * i))])
        write_at(many + 'zażółć'.encode().join([b':', b'']), [(0, image.bytes(9000))])
        write_at(many + b':dziury', [(0, image.bytes(5000)), (3 * MB, image.bytes(5000))])
        g = folder(f, 'folder')
        write_at(g + b':na folderze', [(0, image.bytes(150000))])
        for i in range(30):
            write_at(g + b':maly %d' % i, [(0, image.bytes(300))])
        image.file(g, 'w srodku.bin', 10000)
        write_at(os.path.join(m, b'.') + b':na korzeniu', [(0, image.bytes(40000))])


@obraz('rzadkie', 'Pliki rzadkie: dziury na początku, w środku i na końcu, same dziury, szachownica, długość większa niż dysk.')
def sparse(image):
    with image.mounted() as m:
        f = folder(m, 'Rzadkie')
        write_at(f + b'/poczatek.bin', [(5 * MB, image.bytes(100000))])
        write_at(f + b'/srodek.bin', [(0, image.bytes(100000)), (9 * MB, image.bytes(50000))])
        write_at(f + b'/koniec.bin', [(0, image.bytes(100000))], 20 * MB)
        write_at(f + b'/same dziury.bin', [], 30 * MB)
        write_at(f + b'/wiekszy niz dysk.bin', [(0, image.bytes(4096)), (3 << 40, image.bytes(4096))])
        write_at(f + b'/szachownica.bin', [(i * 65536, image.bytes(4096)) for i in range(700)])
        write_at(f + b'/nierowna.bin', [(1000 + i * i * 4096, image.bytes(1 + 37 * i)) for i in range(120)])


@obraz('kompresja', 'Kompresja NTFS: pliki, które się kompresują, które się nie kompresują, mieszane i zawierające same zera.')
def compression(image):
    with image.mounted() as m:
        f = folder(m, 'Skompresowane')
        set_attributes(f, COMPRESSED)
        text = b'To samo zdanie wiele razy, latwe do skompresowania. ' * 40000
        for name, data in [('tekst.txt', text), ('losowy.bin', image.bytes(500000)), ('zera.bin', bytes(3 * MB)), ('krotki.txt', text[:5000]),
                           ('na zmiane.bin', b''.join(image.bytes(30000) + bytes(35536) for _ in range(300))),
                           ('mieszany.bin', b''.join(text[:65536] if i % 3 else image.bytes(65536) for i in range(60)))]:
            with open(f + b'/' + name.encode(), 'wb') as out:
                out.write(data)
        write_at(f + b'/z dziura.txt', [(0, text[:200000]), (4 * MB, text[:200000])])
        image.file(folder(m, 'Zwykle'), 'obok.bin', 300000)


def crumble(image, m, every):
    """Fills the disk with tiny files and deletes one in `every`: only scattered clusters are left."""
    f, names = folder(m, 'Okruchy'), []
    size = max(1024, os.statvfs(m).f_bsize)  # anything shorter would sit in the record and take no cluster
    try:
        while True:
            names.append(image.file(f, 'o%05d' % len(names), size))
    except OSError:
        names.append(f + b'/o%05d' % len(names))
    for i, name in enumerate(names):
        if i % every == 0:
            os.path.exists(name) and os.unlink(name)
    return f


def fill(path, data):
    """Writes until the disk is full; returns how much went in."""
    done = 0
    with contextlib.suppress(OSError), open(path, 'wb', buffering=0) as f:
        while done < len(data):
            done += f.write(data[done:done + 65536])
    return done


@obraz('fragmentacja', 'Plik w tysiącach fragmentów: lista atrybutów i rekordy rozszerzające; obok sąsiad w kilku fragmentach.')
def fragments(image):
    with image.mounted() as m:
        crumble(image, m, 2)
        fill(m + b'/w tysiacach kawalkow.bin', image.bytes(14 * MB))
        fill(m + b'/reszta.bin', image.bytes(3 * MB))


@obraz('fragmentacja-listy', 'Tak wiele fragmentów, że sama lista atrybutów nie mieści się w rekordzie i ma własne klastry.', size=48 * MB, cluster=512)
def fragments_of_the_list(image):
    with image.mounted() as m:
        crumble(image, m, 2)
        fill(m + b'/w dziesiatkach tysiecy kawalkow.bin', image.bytes(12 * MB))


@obraz('fragmentacja-mft', 'Sama tablica plików w setkach fragmentów, opisana także w rekordach rozszerzających.', size=48 * MB)
def fragments_of_the_table(image):
    with image.mounted() as m:
        crumble(image, m, 3)
        f = folder(m, 'Drobne')
        with contextlib.suppress(OSError):
            for i in range(9000):
                image.file(f, 'd%05d' % i, 500)


@obraz('lista-w-rekordzie', 'Krótkie listy atrybutów trzymane w samym rekordzie, tak jak robi to Windows: nazwy, strumienie, fragmenty.')
def short_lists(image):
    with image.mounted() as m:
        f, files = folder(m, 'Listy'), []
        for i in range(8):
            path = image.file(f, 'plik %d.bin' % i, 20000)
            links = [f + b'/' + b'kolejna dluga nazwa tego samego pliku, zeby rekord byl za maly %d-%d.bin' % (i, k) for k in range(8 + i % 4)]
            for name in links:
                os.link(path, name)
            # Every second name goes away again: that is the room the list will need.
            for name in links[::2]:
                os.unlink(name)
            files.append(path)
        for i in range(4):
            path = image.file(f, 'strumienie %d.bin' % i, 9000)
            for k in range(8 + i):
                write_at(path + b':strumien %d' % k, [(0, image.bytes(200))])
            for k in range(0, 8 + i, 2):
                os.unlink(path + b':strumien %d' % k)
            files.append(path)
        numbers = [record_of(p) for p in files]
    with Raw(image.path) as raw:
        moved = sum(raw.list_into_record(n) for n in numbers)
    if moved < 8:
        raise RuntimeError('tylko %d list trafiło do rekordów' % moved)


@obraz('wielki-folder', 'Folder z 30 000 wpisów i drugi, z którego większość usunięto: drzewo indeksu z pustymi blokami.')
def big_folder(image):
    with image.mounted() as m:
        f = folder(m, 'Wielki')
        for i in range(30000):
            image.file(f, 'plik o dosyc dlugiej nazwie numer %d.txt' % (i * 7919 % 30000), 3)
        g = folder(m, 'Po usuwaniu')
        names = [image.file(g, 'usuwany plik z dluga nazwa %05d.txt' % i, 3) for i in range(6000)]
        for i, name in enumerate(names):
            if i % 50:
                os.unlink(name)
        for i in range(200):
            image.file(g, 'nowy %d.bin' % i, 5000)


@obraz('dlugie-sciezki', 'Ścieżka o ponad 7000 znaków i folder zagłębiony 1500 razy.')
def long_paths(image):
    with image.mounted() as m:
        def dive(names, every):
            at = os.open(m, os.O_RDONLY)
            for i, name in enumerate(names):
                os.mkdir(name, dir_fd=at)
                deeper = os.open(name, os.O_RDONLY, dir_fd=at)
                os.close(at)
                at = deeper
                if i % every == 0 or i == len(names) - 1:
                    image.file(b'', 'plik %d.bin' % i, 5000 + i, dir_fd=at)
            os.close(at)

        dive(['%03d' % i + 'ż' * 100 + 'd' * 100 for i in range(35)], 5)
        dive(['g'] * 1500, 300)


@obraz('nazwy', 'Nietypowe nazwy: emoji, pół znaku, znaki sterujące, kropka na końcu, tylko wielkość liter, nazwy 8.3, 255 znaków.')
def names(image):
    with image.mounted() as m:
        f = folder(m, 'Nazwy')
        for i, name in enumerate(['kropka na końcu.', 'spacja na końcu ', ' spacja na początku', 'CON', 'nul.txt', 'zażółć gęślą jaźń', '日本語', '👨‍👩‍👧 rodzina',
                                  'pół znaku \ud83d', '\udc00 druga połowa', 'odwrotnie \udc00\ud83d', 'nowy\nwiersz', 'tabulator\ti\x01sterujący', 'cudzysłów "i" <znaki>|?*',
                                  'odwrócony\\ukośnik', '\u202eodwrócony kierunek', '\ufeffznacznik', 'n' * 255, '😀' * 127, '...', '(bez folderu)', '$MFT', '%SystemRoot%']):
            image.file(f, name, 5000 + i)
        for i, name in enumerate(['Plik.txt', 'plik.txt', 'PLIK.TXT']):
            image.file(f, name, 20000 * (i + 1))
        for i, name in enumerate(['Folder', 'FOLDER']):
            image.file(folder(f, name), 'plik.bin', 30000 * (i + 1))
        g = folder(m, 'Program Files')
        os.setxattr(g, 'system.ntfs_dos_name', b'PROGRA~1')
        for i in range(20):
            # The name 8.3 is a second name in the index; it must not be counted as a hard link.
            os.setxattr(image.file(g, 'Długa nazwa programu %d.exe' % i, 9000), 'system.ntfs_dos_name', b'DLUGA~%d.EXE' % i)
        both = image.file(g, 'krótka i dwie długie.exe', 77000)
        os.setxattr(both, 'system.ntfs_dos_name', b'KROTKA~1.EXE')
        os.link(both, os.path.join(f, b'druga.exe'))


@obraz('punkty', 'Dowiązania symboliczne i junction: pętla, korzeń, donikąd, bardzo długi cel, dowiązania z podsystemu Linux.')
def links(image):
    with image.mounted(',special_files=wsl') as m:
        f = folder(m, 'Punkty')
        image.file(folder(m, 'Cel'), 'liczy się raz.bin', 500000)
        for name, target in [('do celu', 'X:\\Cel'), ('petla', 'X:\\Punkty'), ('korzen', 'X:\\'), ('donikad', 'Q:\\nie ma'), ('wolumin', 'Volume{00000000-1111-2222-3333-444444444444}\\'),
                             ('dlugi cel', 'X:\\' + '\\'.join(['bardzo dlugi folder %d' % i for i in range(150)]))]:
            set_reparse(folder(f, 'junction ' + name), TAG_JUNCTION, link_data(TAG_JUNCTION, target))
            set_reparse(folder(f, 'symlink ' + name), TAG_SYMLINK, link_data(TAG_SYMLINK, target))
            set_reparse(image.file(f, 'symlink pliku ' + name, 0), TAG_SYMLINK, link_data(TAG_SYMLINK, target))
        os.symlink(b'../Cel', f + b'/z linuksa')
        os.symlink(b'x' * 3000, f + b'/z linuksa dlugi')


@obraz('sekwencje', 'Rekordy użyte ponownie: plik po folderze, folder po pliku, wolne rekordy ze starymi listami fragmentów.')
def reused(image):
    with image.mounted() as m:
        for turn in range(6):
            f = folder(m, 'Tura %d' % turn)
            for i in range(300):
                name = 'wpis %d' % i
                if (i + turn) % 3:
                    image.file(f, name, 2000 * (i % 7))
                else:
                    image.file(folder(f, name), 'w srodku.bin', 9000)
            # Data in many pieces and many names, so that extension records are freed and used again too.
            for i in range(3):
                write_at(f + b'/rozbity %d' % i, [(k * 8192, image.bytes(4096)) for k in range(400)])
            for i in range(30):
                os.link(f + b'/wpis 1', f + b'/kolejna nazwa pliku numer %d' % i) if turn % 3 != 2 else None
            if turn < 5:
                shutil.rmtree(f)
        image.file(m, 'na koniec.bin', 40000)


def fill_up(image, small):
    with image.mounted() as m:
        f = folder(m, 'Dane')
        for i in range(small):
            image.file(f, 'maly %d.bin' % i, 100 * i)
        fill(f + b'/duzy.bin', image.bytes(80 * MB))
        with contextlib.suppress(OSError):
            for i in range(20000):
                image.file(f, 'na koniec %d' % i, 1)
        fill(f + b'/ostatni.bin', image.bytes(MB))


@obraz('pelny', 'Dysk zapełniony do ostatniego klastra.', size=32 * MB)
def full(image):
    fill_up(image, 300)


def mixed(image, compress=False, entries=2500):
    """A bit of everything, for the images that differ in the size of a cluster or a sector."""
    with image.mounted() as m:
        cluster = os.statvfs(m).f_bsize
        f = folder(m, 'Rózne')
        for size in sizes_around(cluster):
            image.file(f, 'plik %d.bin' % size, size)
        write_at(f + b'/plik 700.bin:strumien', [(0, image.bytes(3 * cluster + 1))])
        write_at(f + b'/rzadki.bin', [(0, image.bytes(100)), (40 * cluster, image.bytes(100)), (90 * cluster, image.bytes(cluster + 1))], 200 * cluster)
        for i in range(25):
            os.link(f + b'/plik 200000.bin', folder(m, 'Windows/WinSxS') + b'/nazwa %d.bin' % i)
        g = folder(m, 'Wpisy')
        for i in range(entries):
            image.file(g, 'wpis o dlugiej nazwie %d.txt' % i, i % 900)
        write_at(folder(f, 'folder') + b':strumien', [(0, image.bytes(cluster + 5))])
        if compress:
            h = folder(m, 'Skompresowane')
            set_attributes(h, COMPRESSED)
            with open(h + b'/tekst.txt', 'wb') as out:
                out.write(b'latwe do skompresowania ' * 50000)


@obraz('klastry-512', 'Klastry po 512 bajtów: indeksy i rekordy większe niż klaster.', cluster=512)
def clusters_512(image):
    mixed(image, compress=True)


@obraz('klastry-2k', 'Klastry po 2 KB.', cluster=2048)
def clusters_2k(image):
    mixed(image, compress=True)


@obraz('klastry-64k', 'Klastry po 64 KB: bloki indeksu mniejsze niż klaster, więc numerowane co 512 bajtów.', size=256 * MB, cluster=65536)
def clusters_64k(image):
    mixed(image)


@obraz('klastry-2m', 'Klastry po 2 MB: rozmiar w sektorze rozruchowym zapisany jako potęga dwójki.', size=768 * MB, cluster=2 * MB)
def clusters_2m(image):
    mixed(image, entries=400)


@obraz('sektory-4k', 'Dysk z sektorami 4 KB: rekord tablicy plików ma 4 KB zamiast 1 KB.', size=128 * MB, sector=4096)
def sectors_4k(image):
    mixed(image, compress=True)


@obraz('wof', 'Pliki skompresowane przez Windows (WOF): treść w strumieniu WofCompressedData, a główny strumień to sama dziura.')
def wof(image):
    with image.mounted() as m:
        f = folder(m, 'WOF')
        for i, algorithm in enumerate([0, 1, 2, 3]):  # XPRESS4K, LZX, XPRESS8K, XPRESS16K
            for size, packed in [(3 * MB, 900000), (50000, 20000), (3000, 500), (9 * MB, 5 * MB)]:
                path = f + b'/program %d-%d.exe' % (i, size)
                write_at(path, [], size)
                write_at(path + b':WofCompressedData', [(0, image.bytes(packed))])
                if i == 1:
                    write_at(path + b':Zone.Identifier', [(0, b'[ZoneTransfer]\r\nZoneId=3\r\n')])
                set_attributes(path, SPARSE)
                set_reparse(path, TAG_WOF, struct.pack('<IIII', 1, 2, 1, algorithm))
        image.file(f, 'zwykly.exe', 200000)


@obraz('chmura', 'Pliki OneDrive: tylko w chmurze, częściowo i całkiem na dysku; foldery ze znacznikiem chmury, które mają zawartość.')
def cloud(image):
    with image.mounted() as m:
        top = folder(m, 'Users/Test/OneDrive')
        marked = []
        for i in range(4):
            f = folder(top, 'Folder %d' % i)
            write_at(f + b'/tylko w chmurze.mp4', [], 700 * MB)
            write_at(f + b'/czesciowo.mp4', [(0, image.bytes(65536)), (10 * MB, image.bytes(131072))], 50 * MB)
            image.file(f, 'na dysku.docx', 250000)
            image.file(f, 'na zawsze.docx', 150000)
            image.file(f, 'maly.txt', 100)
            marked += [(f + b'/tylko w chmurze.mp4', SPARSE | OFFLINE | RECALL), (f + b'/czesciowo.mp4', SPARSE | OFFLINE | RECALL), (f + b'/na dysku.docx', 0),
                       (f + b'/na zawsze.docx', PINNED), (f + b'/maly.txt', 0), (f, 0)]
        bits = {record_of(path): attributes for path, attributes in marked}
        # Files first, folders last: the driver does not enter a folder with a tag it does not know.
        for path, attributes in marked + [(top, 0)]:
            set_attributes(path, attributes)
            set_reparse(path, TAG_CLOUD, struct.pack('<HH', 1, 200) + image.bytes(200))
    add_bits(image, bits)


@obraz('prawa', 'Pliki i foldery bez dostępu dla kogokolwiek, tysiąc różnych list uprawnień ($Secure z własnymi indeksami).')
def permissions(image):
    nobody = struct.pack('<BBHIIII', 1, 0, 0x8004, 20, 36, 0, 52) + 2 * (struct.pack('<BB', 1, 2) + b'\0\0\0\0\0\5' + struct.pack('<II', 32, 544)) + struct.pack('<BBHHH', 2, 0, 8, 0, 0)
    with image.mounted(',permissions') as m:
        f = folder(m, 'Różne prawa')
        for i in range(1000):
            path = image.file(f, 'plik %d.bin' % i, 1500)
            os.chown(path, 10000 + i, 20000 + i)
        g = folder(m, 'Zakazany')
        image.file(folder(g, 'Głębiej'), 'tajny.bin', 600000)
        for path in [g + '/Głębiej/tajny.bin'.encode(), g + '/Głębiej'.encode(), g]:
            os.setxattr(path, 'system.ntfs_acl', nobody)


@obraz('atrybuty', 'Rozszerzone atrybuty ($EA) i dane punktu ponownej analizy z własnymi klastrami, identyfikatory obiektów, nieznany typ.')
def other_attributes(image):
    with image.mounted() as m:
        f = folder(m, 'Atrybuty')
        for name in ['ea.bin', 'reparse.bin', 'logged.bin', 'zwykly.bin']:
            image.file(f, name, 6000)
        for i in range(400):
            os.setxattr(image.file(f, 'obiekt %d' % i, 1), 'system.ntfs_object_id', image.bytes(16))
        g = folder(f, 'folder')
        image.file(g, 'w srodku.bin', 1)
        bits = {record_of(path): HAS_EA for path in [f + b'/ea.bin', g]}
    ea = b''.join(struct.pack('<IBBH', 4096, 0, 3, 4084) + b'EA%d\0' % i + image.bytes(4084) for i in range(10))
    with Library(image.path) as lib:
        lib.write('/Atrybuty/ea.bin', 0xE0, '', ea)
        lib.write('/Atrybuty/folder', 0xE0, '', ea[:4096 * 3])
        lib.write('/Atrybuty/reparse.bin', 0xC0, '', struct.pack('<IHH', 0x80000099, 12000, 0) + image.bytes(12000))
        lib.write('/Atrybuty/logged.bin', 0x100, '$EFS', image.bytes(9000))
    add_bits(image, bits)


def extend(lib, image):
    """What Windows keeps in $Extend: the change journal, transactions."""
    journal = lib.create('/$Extend', '$UsnJrnl')
    lib.write(journal, 0x80, '$Max', bytes(32))
    lib.write(journal, 0x80, '$J', image.bytes(3 * MB), at=20 * MB)
    manager = lib.create('/$Extend', '$RmMetadata', True)
    lib.write(lib.create(manager, '$Repair'), 0x80, '$Config', bytes(8))
    log = lib.create(manager, '$TxfLog', True)
    lib.write(lib.create(log, '$TxfLog.blf'), 0x80, '', image.bytes(65536))
    lib.write(lib.create(log, '$TxfLogContainer00000000000000000001'), 0x80, '', image.bytes(MB))
    lib.create(manager, '$Txf', True)
    return lib.create('/$Extend', '$Deleted', True)


@obraz('extend', 'Zawartość $Extend jak w Windowsie: dziennik zmian z dziurą na początku, transakcje, pliki usunięte, ale otwarte.')
def extend_folder(image):
    with image.mounted() as m:
        image.file(folder(m, 'Zwykłe'), 'plik.bin', 100000)
    with Library(image.path) as lib:
        deleted = extend(lib, image)
        for i in range(60):  # enough for an index with blocks of its own
            lib.write(lib.create(deleted, '%016x%08x' % (0x1000000000040 + i, i)), 0x80, '', image.bytes(3000 * i))
        inside = lib.create(deleted, '00010000000001FF00000001', True)
        lib.write(lib.create(inside, 'plik w usuniętym folderze.bin'), 0x80, '', image.bytes(50000))


@obraz('usuniete-z-druga-nazwa', 'Plik usunięty, ale otwarty, który ma jeszcze drugą nazwę w zwykłym folderze.', open_question=True)
def deleted_with_another_name(image):
    # Longer than the path in $Deleted: the shortest name of all would be the wrong one.
    where = '/Zwykłe/folder z nazwą dłuższą niż ścieżka usuniętego'
    with image.mounted() as m:
        f = folder(m, where[1:])
        image.file(f, 'zostaje.bin', 100000)
        os.link(image.file(f, 'dwie nazwy.bin', 70000), f + b'/druga nazwa.bin')
    with Library(image.path) as lib:
        deleted = extend(lib, image)
        lib.link(where + '/zostaje.bin', deleted, '000100000000004100000001')
        lib.link(where + '/dwie nazwy.bin', deleted, '000100000000004200000002')


@obraz('uszkodzone-klastry', 'Klastry oznaczone jako uszkodzone w $BadClus.')
def bad_clusters(image):
    with image.mounted() as m:
        image.file(m, 'plik.bin', 100000)
    with Raw(image.path) as raw:
        bad = [(9000, 1), (9005, 3), (12000, 40)]
        runs, at = [], 0
        for lcn, length in bad:
            runs += [(None, lcn - at), (lcn, length)]
            at = lcn + length
            for bit in range(lcn, at):
                raw.set_bit(6, 0x80, bit, 1)
        raw.write(8, raw.replace_runs(raw.read(8), 0x80, '$Bad', runs + [(None, raw.clusters - at)]))


def record_of(path):
    return os.stat(path).st_ino


@obraz('sieroty', 'Pliki i foldery bez rodzica: rodzic nie istnieje albo jego rekord ma już kogoś innego (inna sekwencja).')
def orphans(image):
    second_name = 'druga, zagubiona nazwa tego samego pliku.bin'
    with image.mounted() as m:
        f = folder(m, 'Znika')
        lost = [image.file(f, 'sierota %d.bin' % i, 30000 + i) for i in range(5)]
        g = folder(f, 'folder sierota')
        image.file(folder(g, 'Głębiej'), 'w srodku.bin', 44000)
        for i in range(200):
            image.file(g, 'wpis z dluga nazwa %d' % i, 10)
        h = folder(m, 'Zostaje')
        wrong = image.file(h, 'inna sekwencja.bin', 55000)
        two = image.file(h, 'jedna z dwoch nazw.bin', 66000)
        os.link(two, h + b'/' + second_name.encode())
        numbers = {p: record_of(p) for p in lost + [f, g, h, wrong, two]}
    with Raw(image.path) as raw:
        keys = {p: raw.name(numbers[p])[1] for p in lost + [f, g, wrong]}
        second = raw.name(numbers[two], second_name)[1]
    with Library(image.path) as lib:
        for i, p in enumerate(lost):
            lib.forget('/Znika', '/Znika/sierota %d.bin' % i, keys[p])
        lib.forget('/Znika', '/Znika/folder sierota', keys[g])
        lib.forget('/', '/Znika', keys[f])
        lib.forget('/Zostaje', '/Zostaje/inna sekwencja.bin', keys[wrong])
        lib.forget('/Zostaje', '/Zostaje/jedna z dwoch nazw.bin', second)
    with Raw(image.path) as raw:
        # The folder itself is gone: its record is free and has the next sequence.
        b = raw.read(numbers[f])
        for _, lcn, length in raw.runs_of(b, 0xA0, '$I30'):
            for bit in range(lcn, lcn + length):
                raw.set_bit(6, 0x80, bit, 0)
        struct.pack_into('<H', b, 16, struct.unpack_from('<H', b, 16)[0] + 1)
        struct.pack_into('<H', b, 22, 0)
        raw.write(numbers[f], b)
        raw.set_bit(0, 0xB0, numbers[f], 0)
        for number, name in [(numbers[wrong], None), (numbers[two], second_name)]:
            b, at = raw.read(number), raw.name(number, name)[0]
            struct.pack_into('<H', b, at + 6, struct.unpack_from('<H', b, at + 6)[0] + 5)
            raw.write(number, b)


@obraz('uszkodzone-rekordy', 'Rekordy nieczytelne: zła sygnatura i niepełny zapis. Oba pliki mieszczą się w rekordzie, więc klastry się zgadzają.', damaged=True)
def damaged_records(image):
    with image.mounted() as m:
        f = folder(m, 'Uszkodzone')
        image.file(f, 'zdrowy.bin', 90000)
        bad, torn = record_of(image.file(f, 'zla sygnatura.txt', 50)), record_of(image.file(f, 'niepelny zapis.txt', 50))
    with Raw(image.path) as raw:
        raw.write_bytes(raw.place(bad), b'BAAD')
        raw.write_bytes(raw.place(torn) + 1022, b'\xAA\x55')


# Making and keeping them


def cache():
    here = os.path.dirname(os.path.abspath(__file__))
    total = hashlib.sha256(b''.join(open(os.path.join(here, n), 'rb').read() for n in ('generator.py', 'ntfs_surowy.py'))).hexdigest()[:12]
    return os.environ.get('RS_OBRAZY') or os.path.join(tempfile.gettempdir(), 'rs-ntfs-obrazy-' + total)


def zrob_obraz(name, where=None):
    """Makes the image unless it is already there. Returns its path."""
    if name not in LIST:
        raise SystemExit('Nie ma obrazu „%s”. Są: %s' % (name, ', '.join(LIST)))
    if sys.platform != 'linux' or os.geteuid() != 0 or not shutil.which('mkntfs') or not shutil.which('ntfs-3g'):
        raise SystemExit('Obrazy NTFS powstają tylko na Linuksie, na koncie root, z pakietem ntfs-3g (scripts/start.sh).')
    where = where or cache()
    os.makedirs(where, exist_ok=True)
    path, spec = os.path.join(where, name + '.img'), LIST[name]
    if os.path.exists(path):
        return path
    # Under another name until it is ready: an interrupted run must not leave half an image that looks whole.
    draft = '%s.%d.tmp' % (path, os.getpid())
    try:
        with open(draft, 'wb') as f:
            f.truncate(spec['rozmiar'])
        done = subprocess.run(['mkntfs', '-F', '-Q', '-T', '-q', '-c', str(spec['klaster']), '-s', str(spec['sektor']), '-L', name, draft], capture_output=True, text=True)
        if done.returncode:
            raise SystemExit('mkntfs: ' + done.stderr)
        spec['make'](Image(draft))
        os.rename(draft, path)
    finally:
        if os.path.exists(draft):
            os.unlink(draft)
    return path


def main(argv):
    if argv[:1] == ['--lista']:
        print(json.dumps([{k: v for k, v in spec.items() if k != 'make'} for spec in LIST.values()], ensure_ascii=False, indent=1))
    elif argv and not argv[0].startswith('-'):
        print(zrob_obraz(*argv[:2]))
    else:
        print(__doc__)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
