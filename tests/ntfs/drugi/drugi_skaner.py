#!/usr/bin/env python3
"""The second NTFS scanner: slow, simple and independent of the program's own engine, which it checks.

The engine reads the file table from the first record to the last. This one starts at the root folder and goes down the
folder indexes ($INDEX_ROOT, $INDEX_ALLOCATION); the record of every file found there is read one by one. What no index
leads to is looked up afterwards in the table's own bitmap. Two different roads that end in the same numbers are a proof;
the same road walked twice is not.

  python3 drugi_skaner.py <image | \\\\.\\X:> [--pliki] [--wynik out.json] [--wolne BYTES] [--zablokuj]

  --pliki   adds every name of every file, with the clusters of each of its attributes
  --wynik   writes the JSON to a file instead of the standard output
  --zablokuj  Windows: locks the volume for the time of the scan; fails when somebody has a file open there
  --wolne   free bytes according to Windows ("total free" of GetDiskFreeSpaceEx): gives the account "reserved"

The numbers mean what docs/kontrakty.md, chapter 1, says. The exit code is 0 also when the clusters do not add up: the
difference is in the result ("mapa"), and it is the reader who decides.
"""
import argparse
import functools
import json
import struct
import sys

MFT, MFTMIRR, LOGFILE, VOLUME, ATTRDEF, ROOT, BITMAP, BOOT, BADCLUS, SECURE, UPCASE, EXTEND = range(12)
FIRST_ORDINARY = 24  # records 0-23 are kept for the file system

ATTRIBUTE_LIST, FILE_NAME, DATA, INDEX_ROOT, INDEX_ALLOCATION, BITMAP_ATTR = 0x20, 0x30, 0x80, 0x90, 0xA0, 0xB0
END = 0xFFFFFFFF
DOS_ONLY = 2  # the namespace of a bare 8.3 name
I30 = '$I30'
ORPHANS = '(bez folderu)'
LISTED = 50  # how many ranges of clusters the result names
CHUNK = 1 << 16

ACCOUNTS = ['mft', 'logfile', 'bitmap', 'badclusters', 'indexes', 'usn', 'txf', 'deleted', 'metadata']
ACCOUNT_OF_RECORD = {MFT: 'mft', MFTMIRR: 'mft', LOGFILE: 'logfile', BITMAP: 'bitmap', BADCLUS: 'badclusters'}
ACCOUNT_OF_EXTEND = {'$UsnJrnl': 'usn', '$RmMetadata': 'txf', '$Deleted': 'deleted'}


class Damaged(Exception):
    """A structure on the disk that cannot be read."""


def u16(b, at):
    return struct.unpack_from('<H', b, at)[0]


def u32(b, at):
    return struct.unpack_from('<I', b, at)[0]


def u64(b, at):
    return struct.unpack_from('<Q', b, at)[0]


def split_reference(value):
    """A file reference: the number of the record and the sequence it had when the reference was made."""
    return value & 0xFFFFFFFFFFFF, value >> 48


def utf16(b):
    # surrogatepass: NTFS allows half of a pair in a name, and it has to come out as it is.
    return b.decode('utf-16-le', 'surrogatepass')


def units(text):
    """The text as UTF-16 code units, big-endian, so that comparing bytes compares the units."""
    return text.encode('utf-16-be', 'surrogatepass')


def fix_up(block, signature, what):
    """Checks the signature and puts back the last two bytes of every 512, which NTFS replaces to detect torn writes."""
    if block[:4] != signature:
        raise Damaged('%s: sygnatura %r zamiast %r' % (what, bytes(block[:4]), signature))
    at, count = u16(block, 4), u16(block, 6)
    if count != len(block) // 512 + 1 or at + 2 * count > 510:
        raise Damaged('%s: zła tablica poprawek' % what)
    fixed = bytearray(block)
    for i in range(1, count):
        end = i * 512 - 2
        if fixed[end:end + 2] != block[at:at + 2]:
            raise Damaged('%s: niepełny zapis w sektorze %d' % (what, i - 1))
        fixed[end:end + 2] = block[at + 2 * i:at + 2 * i + 2]
    return bytes(fixed)


def read_runs(b, at, end, first_vcn):
    """The mapping pairs as (vcn, lcn, length); lcn None is a hole."""
    runs, vcn, lcn = [], first_vcn, 0
    while at < end and b[at]:
        length_bytes, offset_bytes = b[at] & 15, b[at] >> 4
        at += 1
        if not length_bytes or at + length_bytes + offset_bytes > end:
            raise Damaged('zła lista fragmentów')
        length = int.from_bytes(b[at:at + length_bytes], 'little', signed=True)
        at += length_bytes
        if length <= 0:
            raise Damaged('fragment o długości %d' % length)
        if offset_bytes:
            lcn += int.from_bytes(b[at:at + offset_bytes], 'little', signed=True)
            at += offset_bytes
        # NTFS before version 3.0 wrote a hole as the cluster -1 instead of leaving the offset out.
        runs.append((vcn, lcn if offset_bytes and lcn != -1 else None, length))
        vcn += length
    return runs


class Piece:
    """One attribute as it stands in one record. A large attribute has several, in several records."""

    def __init__(self, record, b, at):
        length = u32(b, at + 4)
        self.type = u32(b, at)
        self.record = record
        self.instance = u16(b, at + 14)
        self.name = utf16(b[at + u16(b, at + 10):at + u16(b, at + 10) + 2 * b[at + 9]])
        self.resident = b[at + 8] == 0
        self.value, self.runs, self.first_vcn, self.size = None, [], 0, 0
        if self.resident:
            start = at + u16(b, at + 20)
            self.value = b[start:start + u32(b, at + 16)]
            self.size = len(self.value)
        else:
            self.first_vcn = u64(b, at + 16)
            self.runs = read_runs(b, at + u16(b, at + 32), at + length, self.first_vcn)
            # Only the first piece carries the sizes.
            self.size = u64(b, at + 48) if self.first_vcn == 0 else 0


class Record:
    def __init__(self, number, block):
        b = fix_up(block, b'FILE', 'rekord %d' % number)
        self.number = number
        self.sequence = u16(b, 16)
        self.in_use = bool(u16(b, 22) & 1)
        self.is_folder = bool(u16(b, 22) & 2)
        self.base = u64(b, 32)
        self.pieces = []
        at, end = u16(b, 20), min(u32(b, 24), len(b))
        while at + 8 <= end and u32(b, at) != END:
            length = u32(b, at + 4)
            if length < 24 or at + length > end:
                raise Damaged('rekord %d: atrybut o długości %d' % (number, length))
            self.pieces.append(Piece(number, b, at))
            at += length


class Attribute:
    """A whole attribute: all its pieces put together, in the order of the clusters."""

    def __init__(self, pieces):
        pieces = sorted(pieces, key=lambda p: p.first_vcn)
        self.type, self.name, self.resident = pieces[0].type, pieces[0].name, pieces[0].resident
        self.value, self.size = pieces[0].value, pieces[0].size
        self.runs = [r for p in pieces for r in p.runs]
        vcn = 0
        for start, _, length in self.runs:
            if start != vcn:
                raise Damaged('atrybut 0x%X „%s”: brak fragmentów od VCN %d do %d' % (self.type, self.name, vcn, start))
            vcn += length

    @property
    def clusters(self):
        return sum(length for _, lcn, length in self.runs if lcn is not None)


class Volume:
    """Reads a volume or its image: bytes, clusters and records. Knows nothing about folders and accounts."""

    def __init__(self, path, lock=False):
        self.file = open(path, 'rb', buffering=0)
        if lock:
            lock_volume(self.file)
        self.sector = 4096  # until the boot sector says otherwise; a volume can be read only in whole sectors
        self.chunk = functools.lru_cache(maxsize=512)(self.read_chunk)
        boot = self.read_disk(0, 512)
        if boot[3:11] != b'NTFS    ':
            raise Damaged('to nie jest wolumin NTFS')
        self.sector = u16(boot, 11)
        per_cluster = boot[13]
        self.cluster = self.sector * (per_cluster if per_cluster <= 128 else 1 << (256 - per_cluster))
        self.clusters = u64(boot, 40) * self.sector // self.cluster
        per_record = struct.unpack_from('<b', boot, 64)[0]
        self.record_size = per_record * self.cluster if per_record > 0 else 1 << -per_record
        # The table describes itself. Its first piece is enough to find the records that describe the rest.
        first = Record(MFT, self.read(u64(boot, 48) * self.cluster, self.record_size))
        self.table = Attribute([p for p in first.pieces if p.type == DATA and p.first_vcn == 0])
        self.extensions = {}  # extension record → its base record
        for piece in self.listed_pieces(first):
            if piece.type == DATA and piece.first_vcn:
                self.table.runs += piece.runs
        self.records = self.table.size // self.record_size

    def read(self, at, length):
        """Records of one folder lie close together, so a small read brings its neighbours along: on a real disk with a million
        files that is minutes instead of an hour."""
        number, start = divmod(at, CHUNK)
        if start + length > CHUNK:
            return self.read_disk(at, length)
        got = self.chunk(number)[start:start + length]
        if len(got) != length:
            raise Damaged('nie da się odczytać %d bajtów od %d' % (length, at))
        return got

    def read_chunk(self, number):
        return self.read_disk(number * CHUNK, max(0, min(CHUNK, self.clusters * self.cluster - number * CHUNK)))

    def read_disk(self, at, length):
        start = at // self.sector * self.sector
        end = -(-(at + length) // self.sector) * self.sector
        self.file.seek(start)
        got = b''
        while len(got) < end - start:
            more = self.file.read(end - start - len(got))
            if not more:
                break
            got += more
        if len(got) < at - start + length:
            raise Damaged('nie da się odczytać %d bajtów od %d' % (length, at))
        return got[at - start:at - start + length]

    def read_attribute(self, attribute, at, length):
        """Bytes of an attribute; a hole reads as zeros."""
        if attribute.resident:
            return attribute.value[at:at + length]
        out = []
        for vcn, lcn, count in attribute.runs:
            start, end = max(at, vcn * self.cluster), min(at + length, (vcn + count) * self.cluster)
            if start < end:
                out.append(bytes(end - start) if lcn is None else self.read(lcn * self.cluster + start - vcn * self.cluster, end - start))
        out = b''.join(out)
        if len(out) != length:
            raise Damaged('atrybut 0x%X „%s” kończy się przed bajtem %d' % (attribute.type, attribute.name, at + length))
        return out

    def record(self, number):
        if number * self.record_size >= self.table.size:
            raise Damaged('rekord %d leży poza tablicą plików' % number)
        return Record(number, self.read_attribute(self.table, number * self.record_size, self.record_size))

    def listed_pieces(self, base):
        """The pieces of a file, its extension records included, exactly as its attribute list names them."""
        lists = [p for p in base.pieces if p.type == ATTRIBUTE_LIST]
        if not lists:
            yield from base.pieces
            return
        yield from lists
        entries = Attribute(lists)
        entries = self.read_attribute(entries, 0, entries.size)
        opened, at, listed = {base.number: base}, 0, 0
        while at + 26 <= len(entries):
            kind, length = u32(entries, at), u16(entries, at + 4)
            number, sequence = split_reference(u64(entries, at + 16))
            instance = u16(entries, at + 24)
            if length < 26:
                raise Damaged('rekord %d: zła lista atrybutów' % base.number)
            if number not in opened:
                opened[number] = extension = self.record(number)
                if not extension.in_use or extension.sequence != sequence or extension.base != base.number | base.sequence << 48:
                    raise Damaged('rekord %d: rekord rozszerzający %d należy do kogoś innego' % (base.number, number))
                self.extensions[number] = base.number
            match = [p for p in opened[number].pieces if p.type == kind and p.instance == instance]
            if len(match) != 1:
                raise Damaged('rekord %d: atrybutu 0x%X z listy nie ma w rekordzie %d' % (base.number, kind, number))
            yield match[0]
            listed += 1
            at += length
        if listed != sum(len(r.pieces) for r in opened.values()) - len(lists):
            raise Damaged('rekord %d: rekordy mają atrybuty, których nie ma na liście' % base.number)

    def attributes(self, base):
        groups = {}
        for i, p in enumerate(self.listed_pieces(base)):
            # Two names of a file are two attributes, not two pieces of one.
            groups.setdefault((p.type, p.name, i if p.resident else -1), []).append(p)
        return [Attribute(g) for g in groups.values()]


class File:
    """What the scan keeps about one record in use."""

    def __init__(self, record, attributes, cluster):
        self.number, self.sequence, self.is_folder = record.number, record.sequence, record.is_folder
        self.attributes = [(a.type, a.name, a.clusters * cluster) for a in attributes if not a.resident]
        main = [a for a in attributes if a.type == DATA and a.name == '']
        self.size = main[0].size if main and not self.is_folder else 0
        self.index = sum(size for kind, name, size in self.attributes if self.is_index(kind, name))
        self.alloc = sum(size for _, _, size in self.attributes) - self.index
        # Names in the record: (number of the folder, its sequence, name). The index only leads here.
        self.names = []
        for a in attributes:
            if a.type == FILE_NAME and a.value[65] != DOS_ONLY:
                self.names.append(split_reference(u64(a.value, 0)) + (utf16(a.value[66:66 + 2 * a.value[64]]),))
        self.found = []  # the names the walk came through
        self.nodes = []  # where the file stands in the result: (folder's record or None, name)
        self.account = None
        self.children = []

    def is_index(self, kind, name):
        return self.is_folder and kind in (INDEX_ALLOCATION, BITMAP_ATTR) and name == I30


def lock_volume(file):
    """
    FSCTL_LOCK_VOLUME. Windows lets go of the volume when the file is closed. Anything that has a file open there, if only for a
    moment (an antivirus), makes it refuse, so it is asked for half a minute.
    """
    import ctypes
    import msvcrt
    import time
    kernel, got = ctypes.WinDLL('kernel32', use_last_error=True), ctypes.c_ulong()
    handle = ctypes.c_void_p(msvcrt.get_osfhandle(file.fileno()))
    end = time.monotonic() + 30
    while not kernel.DeviceIoControl(handle, 0x90018, None, 0, None, 0, ctypes.byref(got), None):
        error = ctypes.get_last_error()
        if error != 5 or time.monotonic() > end:
            raise ctypes.WinError(error)
        time.sleep(0.25)


class Scan:
    def __init__(self, path, lock=False):
        self.volume = Volume(path, lock)
        self.files = {}
        self.useless = set()  # records that were looked at and hold no file
        self.damaged = set()
        self.cut = set()  # folders that lie in themselves
        self.errors = []
        self.accounts = {name: [0, 0] for name in ACCOUNTS}  # bytes, files
        self.owned = bytearray(self.volume.clusters)
        self.run()

    def error(self, text):
        self.errors.append(text)

    # Reading one file

    def load(self, number):
        """A record in use with its attributes. None: free, an extension of another record or damaged."""
        if number in self.useless:
            return None
        try:
            record = self.volume.record(number)
            if record.in_use and not record.base:
                attributes = self.volume.attributes(record)
                return File(record, attributes, self.volume.cluster), attributes
            if record.in_use:
                self.error('rekord %d rozszerza rekord %d, który o nim nie wie' % (number, split_reference(record.base)[0]))
        except Damaged as e:
            self.error(str(e))
            self.damaged.add(number)
        self.useless.add(number)
        return None

    def open(self, number):
        """Takes a record into the result and marks its clusters."""
        loaded = self.load(number)
        if loaded is None:
            return None
        file, attributes = loaded
        self.files[number] = file
        if not self.is_taken(number):
            self.error('rekord %d jest zajęty, choć mapa tablicy plików mówi, że wolny' % number)
        for a in attributes:
            for _, lcn, length in a.runs:
                if lcn is not None:
                    self.own(lcn, length, number)
        if file.is_folder:
            try:
                file.children = list(self.index_entries(attributes))
            except Damaged as e:
                self.error('folder w rekordzie %d: %s' % (number, e))
        return file

    def own(self, lcn, length, number):
        if lcn < 0 or lcn + length > len(self.owned):
            self.error('rekord %d: klastry %d+%d leżą poza woluminem' % (number, lcn, length))
            return
        twice = self.owned.count(1, lcn, lcn + length)
        if twice:
            self.error('rekord %d: %d klastrów z %d+%d ma już inny plik' % (number, twice, lcn, length))
        self.owned[lcn:lcn + length] = b'\1' * length

    # Folder indexes

    def index_entries(self, attributes):
        """All entries of the $I30 tree of a folder, in order: (record, sequence, name)."""
        by_type = {a.type: a for a in attributes if a.name == I30}
        root = by_type.get(INDEX_ROOT)
        if root is None:
            raise Damaged('brak indeksu')
        block_size = u32(root.value, 8)
        # The number of a block counts clusters, or sectors of 512 bytes when a cluster is larger than a block.
        step = self.volume.cluster if self.volume.cluster <= block_size else 512
        seen = set()

        def node(b, header):
            at, end = header + u32(b, header), header + u32(b, header + 4)
            while at + 16 <= end:
                length, key, flags = u16(b, at + 8), u16(b, at + 10), u16(b, at + 12)
                if length < 16:
                    raise Damaged('zły wpis indeksu')
                if flags & 1:
                    yield from block(u64(b, at + length - 8))
                if flags & 2:
                    return
                name = b[at + 16:at + 16 + key]
                if name[65] != DOS_ONLY:
                    yield split_reference(u64(b, at)) + (utf16(name[66:66 + 2 * name[64]]),)
                at += length
            raise Damaged('indeks bez ostatniego wpisu')

        def block(vcn):
            if vcn in seen or INDEX_ALLOCATION not in by_type:
                raise Damaged('indeks wskazuje na zły blok %d' % vcn)
            seen.add(vcn)
            b = fix_up(self.volume.read_attribute(by_type[INDEX_ALLOCATION], vcn * step, block_size), b'INDX', 'blok indeksu %d' % vcn)
            if u64(b, 16) != vcn:
                raise Damaged('blok indeksu %d ma numer %d' % (vcn, u64(b, 16)))
            yield from node(b, 24)

        yield from node(root.value, 16)

    # The walk

    def run(self):
        self.table_map = self.whole(MFT, BITMAP_ATTR)
        for number in range(FIRST_ORDINARY):
            # Windows leaves records 16-23 unwritten, without even a signature; the bitmap says that they are free.
            file = self.open(number) if self.is_taken(number) and number not in self.volume.extensions else None
            if file:
                self.charge(file, ACCOUNT_OF_RECORD.get(number, 'metadata'))
        if EXTEND in self.files:
            for child in self.files[EXTEND].children:
                self.walk(EXTEND, [child], ACCOUNT_OF_EXTEND.get(child[2], 'metadata'))
        if ROOT in self.files:
            self.walk(ROOT, self.files[ROOT].children, None)
        self.leftovers()
        self.settle_names()
        self.compare_with_bitmap()

    def charge(self, file, account):
        file.account = account
        self.accounts[account][0] += file.alloc
        self.accounts[account][1] += 1

    def walk(self, folder, entries, account):
        """Visits the entries of a folder and everything below it. `account` None: ordinary files."""
        waiting = [(folder, e) for e in entries]
        while waiting:
            parent, (number, sequence, name) = waiting.pop()
            if number < FIRST_ORDINARY:
                continue  # the system files stand in the root index too
            file = self.files.get(number)
            first = file is None
            if first:
                file = self.open(number)
            if file is None and number in self.damaged:
                continue  # already on the list of errors
            if file is None or file.sequence != sequence:
                self.error('wpis „%s” w folderze %d prowadzi do rekordu %d, który jest wolny albo zajęty ponownie' % (name, parent, number))
                continue
            file.found.append((parent, name))
            if first:
                file.account = account
                waiting += [(number, e) for e in file.children]
            elif file.is_folder:
                self.error('folder w rekordzie %d ma więcej niż jedno miejsce' % number)
            elif account is None:
                file.account = None  # a name outside $Extend makes it an ordinary file

    def leftovers(self):
        """Records in use that no index leads to."""
        for number in range(FIRST_ORDINARY, self.volume.records):
            if self.is_taken(number) and number not in self.files and number not in self.volume.extensions:
                self.place(number)

    def is_taken(self, number):
        return number >> 3 < len(self.table_map) and bool(self.table_map[number >> 3] >> (number & 7) & 1)

    def place(self, number):
        """Walks down from the highest lost folder above a lost record, until the record itself has been visited."""
        while number not in self.files and number not in self.useless:
            top = self.highest_lost(number)
            file = self.open(top)
            if file is None:
                continue
            above = next((self.files[p[0]] for p in file.names if p[0] in self.files and self.is_folder(p[0], p[1])), None)
            file.account = above.account if above and above.number != ROOT else None
            self.walk(top, file.children, file.account)

    def highest_lost(self, number):
        chain = [number]
        while True:
            loaded = self.load(chain[-1])
            parent = next((p[0] for p in loaded[0].names if self.is_folder(p[0], p[1])), None) if loaded else None
            if parent is None or parent in self.files:
                return chain[-1]
            if parent in chain:
                self.cut.add(chain[-1])
                return chain[-1]
            chain.append(parent)

    def is_folder(self, number, sequence):
        file = self.files.get(number)
        if file is None:
            loaded = self.load(number)
            file = loaded and loaded[0]
        return bool(file) and file.is_folder and file.sequence == sequence

    def settle_names(self):
        """The names are those in the record; the index is checked against them."""
        for file in self.files.values():
            if file.number < FIRST_ORDINARY:
                continue
            missing = list(file.found)
            for parent, sequence, name in file.names:
                if (parent, name) in missing:
                    missing.remove((parent, name))
                    file.nodes.append((parent, name))
                elif parent in self.files and file.number not in self.cut and self.is_folder(parent, sequence):
                    self.error('rekord %d: nazwy „%s” nie ma w indeksie folderu %d' % (file.number, name, parent))
                    file.nodes.append((parent, name))
                else:
                    file.nodes.append((None, name))
            for parent, name in missing:
                self.error('rekord %d nie ma nazwy „%s”, choć indeks folderu %d ją podaje' % (file.number, name, parent))
            if not file.nodes:
                file.nodes.append((None, 'rekord %d' % file.number))
            if file.account:
                self.charge(file, file.account)
            else:
                # A name inside $Extend (a file deleted while open that has another name) is not a node of the tree.
                file.nodes = [n for n in file.nodes if n[0] is None or n[0] == ROOT or self.files[n[0]].account is None] or file.nodes
        self.accounts['indexes'][0] = sum(f.index for f in self.files.values())
        self.accounts['indexes'][1] = sum(1 for f in self.files.values() if f.index)

    # The map of clusters

    def whole(self, number, kind):
        try:
            a = next(a for a in self.volume.attributes(self.volume.record(number)) if a.type == kind and a.name == '')
            return self.volume.read_attribute(a, 0, a.size)
        except (Damaged, StopIteration) as e:
            self.error('nie da się odczytać mapy z rekordu %d: %s' % (number, e))
            return b''

    def compare_with_bitmap(self):
        bits = [bytes(byte >> i & 1 for i in range(8)) for byte in range(256)]
        used = b''.join([bits[byte] for byte in self.whole(BITMAP, DATA)])[:len(self.owned)]
        self.used = used.count(1)
        self.nobodys = self.ranges(used, self.owned)
        self.marked_free = self.ranges(self.owned, used)

    @staticmethod
    def ranges(ones, zeros):
        """Ranges of clusters that are 1 in the first map and 0 in the second."""
        out, block = [], 4096
        for start in range(0, len(ones), block):
            a, b = ones[start:start + block], zeros[start:start + block]
            if a == b:
                continue
            for i, bit in enumerate(a):
                if bit and not (i < len(b) and b[i]):
                    if out and sum(out[-1]) == start + i:
                        out[-1][1] += 1
                    else:
                        out.append([start + i, 1])
        return out

    # The result

    def paths(self):
        """Folder's record → full path. Iterative: a path can be deeper than Python's stack."""
        known = {ROOT: ''}
        for start in [f.number for f in self.files.values() if f.is_folder and f.account is None and f.number >= FIRST_ORDINARY]:
            chain, number = [], start
            while number is not None and number not in known and number not in chain:
                chain.append(number)
                number = self.files[number].nodes[0][0]
            path = '\\' + ORPHANS if number is None or number in chain else known[number]
            for number in reversed(chain):
                path = known[number] = path + '\\' + self.files[number].nodes[0][1]
        return known

    @staticmethod
    def preference(path):
        """T8: outside WinSxS first, then the shortest path, then the order of the UTF-16 units."""
        return path.upper().startswith('\\WINDOWS\\WINSXS\\'), len(units(path)), units(path)

    def result(self, image, with_files, free):
        volume, folders, listed = self.volume, {}, []
        paths = self.paths()
        ordinary = [f for f in self.files.values() if f.account is None and f.number >= FIRST_ORDINARY]
        for number, path in paths.items():
            folders[number] = {'sciezka': path or '\\', 'rekord': number, 'bajty': 0, 'pliki': 0}
        for file in ordinary:
            names = [(('\\' + ORPHANS if parent is None else paths[parent]) + '\\' + name, parent) for parent, name in file.nodes]
            main = min(names, key=lambda n: self.preference(n[0]))
            for name in names if with_files else []:
                listed.append({'sciezka': name[0], 'rekord': file.number, 'folder': file.is_folder, 'glowna': name is main,
                               'bajty': file.alloc if name is main else 0, 'rozmiar': file.size,
                               'atrybuty': [[kind, attribute, size] for kind, attribute, size in file.attributes] if name is main else []})
            number, steps = file.number if file.is_folder else main[1], 0
            while True:
                if number is None and None not in folders:
                    folders[None] = {'sciezka': '\\' + ORPHANS, 'rekord': None, 'bajty': 0, 'pliki': 0}
                folders[number]['bajty'] += file.alloc
                folders[number]['pliki'] += not file.is_folder
                if number == ROOT or steps > len(paths):
                    break
                number, steps = ROOT if number is None else self.files[number].nodes[0][0], steps + 1
        accounts = {name: {'bajty': size, 'liczba': count} for name, (size, count) in self.accounts.items()}
        total = folders[ROOT]['bajty'] + sum(a['bajty'] for a in accounts.values()) if ROOT in folders else 0
        accounts['reserved'] = {'bajty': None if free is None else (volume.clusters - self.used) * volume.cluster - free, 'liczba': 0}
        out = {
            'format': 'drugi-skaner 1',
            'zrodlo': image,
            'wolumin': {'klaster': volume.cluster, 'klastry': volume.clusters, 'sektor': volume.sector, 'rekord': volume.record_size, 'rekordy': volume.records,
                        'fragmenty_tablicy': len(volume.table.runs), 'rekordy_rozszerzajace': len(volume.extensions)},
            'suma': total,
            'mapa': {
                'klastry': self.used,
                'bajty': self.used * volume.cluster,
                # Both kinds of difference count: a cluster too many must not hide a missing one.
                'roznica': sum(n for _, n in self.nobodys) + sum(n for _, n in self.marked_free),
                'niczyje': self.nobodys[:LISTED],
                'policzone_a_wolne': self.marked_free[:LISTED]
            },
            'konta': accounts,
            'foldery': sorted(folders.values(), key=lambda f: units(f['sciezka'])),
            'bledy': self.errors
        }
        if with_files:
            out['pliki'] = sorted(listed, key=lambda f: units(f['sciezka']))
        return out


def main(argv):
    parser = argparse.ArgumentParser(description='Drugi skaner NTFS: suma klastrów po indeksach folderów, do sprawdzenia głównego skanera.')
    parser.add_argument('zrodlo', help='obraz dysku albo wolumin (\\\\.\\X:)')
    parser.add_argument('--pliki', action='store_true', help='dodaj wynik na każdy plik')
    parser.add_argument('--wynik', help='plik JSON; bez niego wynik idzie na standardowe wyjście')
    parser.add_argument('--wolne', type=int, help='wolne bajty według Windowsa (konto „reserved”)')
    parser.add_argument('--zablokuj', action='store_true', help='zablokuj wolumin na czas skanu (tylko Windows)')
    args = parser.parse_args(argv)
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding='utf-8', errors='backslashreplace')
    try:
        scan = Scan(args.zrodlo, args.zablokuj)
    except (Damaged, OSError) as e:
        print('Nie da się przeskanować %s: %s' % (args.zrodlo, e), file=sys.stderr)
        return 2
    # ASCII only: half of a surrogate pair cannot be written as UTF-8.
    text = json.dumps(scan.result(args.zrodlo, args.pliki, args.wolne), ensure_ascii=True, indent=None if args.pliki else 1)
    if args.wynik:
        with open(args.wynik, 'w', encoding='ascii') as f:
            f.write(text)
    else:
        print(text)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
