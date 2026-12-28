#!/usr/bin/env python3
"""Compares a scan by the program's engine (RSSCAN01) with the result of the second scanner (JSON).

  python3 porownaj.py <scan.rss> <second.json>

Every account, the sum of every folder and, when the JSON was made with --pliki, every name of every file. Prints the first
50 differences. Exit code: 0 the same, 1 different or the file breaks the format, 2 a file cannot be read.

The reader follows docs/kontrakty.md, chapter 2, and shares nothing with the program's own: a mistake in both would hide.
"""
import array
import json
import struct
import sys
from collections import Counter

DIR, LINK, MULTI = 1, 1024, 2048
SHOWN = 50
COLUMNS = [('alloc', 'd'), ('size', 'd'), ('parent', 'i'), ('primary', 'i'), ('record', 'I'), ('nameAt', 'I'), ('flags', 'I'),
           ('mtime', 'I'), ('atime', 'I'), ('ctime', 'I'), ('seq', 'H'), ('nameLen', 'B')]


def printable(text):
    """A path for a console or a log: line breaks, control characters and halves of pairs as codes."""
    return ''.join(c if c.isprintable() else '\\u%04x' % ord(c) for c in text)


def read_scan(path):
    """The header, the columns and the names; the second value lists what breaks the format."""
    with open(path, 'rb') as f:
        data = f.read()
    if data[:8] != b'RSSCAN01':
        raise ValueError('to nie jest plik RSSCAN01')
    problems = []
    header_bytes, n, name_units, zero = struct.unpack_from('<IIII', data, 8)
    if zero:
        problems.append('pole pod adresem 20 ma wartość %d zamiast 0' % zero)
    header = json.loads(data[24:24 + header_bytes].rstrip(b'\0').decode('utf-8'))
    at = 24 + header_bytes

    def skip_padding(at, what):
        end = (at + 7) // 8 * 8
        if data[at:end] != bytes(end - at):
            problems.append('po bloku „%s” nie ma samych zer do wielokrotności 8 bajtów' % what)
        return end

    at = skip_padding(at, 'nagłówek')
    scan = {'header': header, 'n': n}
    for name, kind in COLUMNS:
        column = array.array(kind)
        length = n * struct.calcsize('<' + kind)
        if at + length > len(data):
            raise ValueError('plik kończy się w kolumnie „%s”' % name)
        column.frombytes(data[at:at + length])
        if sys.byteorder == 'big':
            column.byteswap()
        scan[name] = column
        at = skip_padding(at + length, name)
    scan['names'] = data[at:at + 2 * name_units]
    at = skip_padding(at + 2 * name_units, 'nazwy')
    if at != len(data):
        problems.append('plik ma %d bajtów, a z nagłówka wychodzi %d' % (len(data), at))
    return scan, problems


def name_of(scan, i):
    start = 2 * scan['nameAt'][i]
    return scan['names'][start:start + 2 * scan['nameLen'][i]].decode('utf-16-le', 'surrogatepass')


def check_nodes(scan, problems):
    """Rules of the contract that the sums alone would not show."""
    n, parent, primary, flags, alloc = scan['n'], scan['parent'], scan['primary'], scan['flags'], scan['alloc']
    bad = Counter()
    if not n or parent[0] != -1 or scan['nameLen'][0]:
        problems.append('węzeł 0 nie jest korzeniem')
    for i in range(1, n):
        if not 0 <= parent[i] < n:
            raise ValueError('węzeł %d ma rodzica %d' % (i, parent[i]))
        bad['węzły, których rodzic nie jest folderem'] += not flags[parent[i]] & DIR
        bad['nazwy wychodzące poza tekst nazw'] += scan['nameAt'][i] + scan['nameLen'][i] > len(scan['names']) // 2
        bad['dodatkowe nazwy z rozmiarem na dysku'] += bool(flags[i] & LINK and alloc[i])
        bad['główne węzły, które nie wskazują na siebie'] += bool(flags[i] & MULTI) != (primary[i] == i)
        if flags[i] & LINK:
            p = primary[i]
            bad['dodatkowe nazwy bez głównego węzła'] += not (0 <= p < n and flags[p] & MULTI and scan['record'][p] == scan['record'][i])
        elif not flags[i] & MULTI:
            bad['pliki z jedną nazwą, które wskazują na inny węzeł'] += primary[i] != -1
    problems += ['%s: %d' % (what, count) for what, count in bad.items() if count]


def summarize(scan):
    """Folders: path → (bytes, files) of everything below. Files: path → (bytes, size, main name)."""
    n, parent, flags = scan['n'], scan['parent'], scan['flags']
    order, children = [0], [[] for _ in range(n)]
    for i in range(1, n):
        children[parent[i]].append(i)
    paths = [''] * n
    for i in order:  # grows while it is read: parents before children, no recursion
        for child in children[i]:
            paths[child] = paths[i] + '\\' + name_of(scan, child)
            order.append(child)
    if len(order) != n:
        raise ValueError('%d węzłów nie prowadzi do korzenia' % (n - len(order)))
    bytes_below, files_below = [int(a) for a in scan['alloc']], [int(not f & (DIR | LINK)) for f in flags]
    for i in reversed(order[1:]):
        bytes_below[parent[i]] += bytes_below[i]
        files_below[parent[i]] += files_below[i]
    folders = [(paths[i] or '\\', scan['record'][i], (bytes_below[i], files_below[i])) for i in range(n) if flags[i] & DIR]
    files = [(paths[i], scan['record'][i], (int(scan['alloc'][i]), int(scan['size'][i]), not flags[i] & LINK)) for i in range(1, n)]
    return folders, files


def keyed(first, second):
    """Both lists as path → value; where a path stands more than once (lost files), with the number of the record."""
    twice = {p for rows in (first, second) for p, c in Counter(r[0] for r in rows).items() if c > 1}
    return [{'%s [rekord %s]' % (p, r) if p in twice else p: v for p, r, v in rows} for rows in (first, second)]


def compare(scan, second):
    """Yields (what, value of the engine, value of the second scanner)."""
    header = scan['header']
    ours, theirs = {a['id']: a['bytes'] for a in header['accounts']}, {k: v['bajty'] for k, v in second['konta'].items()}
    for name, size in theirs.items():
        # Without Windows nobody knows what it keeps in reserve.
        if name == 'reserved' and size is None:
            size = 0 if ours.get(name) == 0 else ours.get(name)
        if name not in ours or ours[name] != size:
            yield 'konto „%s”' % name, bytes_text(ours.get(name)), bytes_text(size)
    for name in ours.keys() - theirs.keys():
        yield 'konto „%s”' % name, bytes_text(ours[name]), bytes_text(None)
    if header.get('bitmapUsed') is not None and header['bitmapUsed'] != second['mapa']['bajty']:
        yield 'zajęte według mapy', bytes_text(header['bitmapUsed']), bytes_text(second['mapa']['bajty'])
    folders, files = summarize(scan)
    if 'pliki' in second:
        a, b = keyed(files, [(f['sciezka'], f['rekord'], (f['bajty'], f['rozmiar'], f['glowna'])) for f in second['pliki']])
        # The folder of lost files is made up by the scan and stands only among the folders of the second scanner.
        a.pop('\\(bez folderu)', None) if '\\(bez folderu)' not in b else None
        yield from differences(a, b, lambda v: '%s, długość %d, nazwa %s' % (bytes_text(v[0]), v[1], 'główna' if v[2] else 'dodatkowa'))
    a, b = keyed(folders, [(f['sciezka'], f['rekord'], (f['bajty'], f['pliki'])) for f in second['foldery']])
    yield from differences(a, b, lambda v: '%s, plików %d' % (bytes_text(v[0]), v[1]), 'folder ')


def bytes_text(size):
    return 'brak' if size is None else '%s B' % size


def differences(a, b, text, prefix=''):
    # The deepest first: a wrong file makes every folder above it wrong too.
    for path in sorted(a.keys() | b.keys(), key=lambda p: (-p.count('\\'), p)):
        if a.get(path) != b.get(path):
            yield prefix + path, *(text(side[path]) if path in side else 'nie ma' for side in (a, b))


def main(argv):
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding='utf-8', errors='backslashreplace')
    if len(argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2
    try:
        scan, problems = read_scan(argv[0])
        check_nodes(scan, problems)
        with open(argv[1], encoding='utf-8') as f:
            second = json.load(f)
        found = list(compare(scan, second))
    except (OSError, ValueError, KeyError, struct.error) as e:
        print('Nie da się porównać: %s' % printable('%s %s' % (type(e).__name__, e)), file=sys.stderr)
        return 2
    for problem in problems:
        print('Format: %s' % printable(problem))
    for what, ours, theirs in found[:SHOWN]:
        print('%s\n    główny skaner: %s\n    drugi skaner:  %s' % (printable(what), ours, theirs))
    if len(found) > SHOWN:
        print('… i jeszcze %d różnic' % (len(found) - SHOWN))
    if problems or found:
        print('Różnice: %d, błędy formatu: %d' % (len(found), len(problems)))
        return 1
    print('Zgodne: %d folderów, %d kont%s' % (len(second['foldery']), len(second['konta']), ', %d nazw plików' % len(second['pliki']) if 'pliki' in second else ''))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
