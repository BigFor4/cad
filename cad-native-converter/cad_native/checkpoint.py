"""Original bounded filesystem journal. CloudStore persists its immutable chunks.

Only closed batch boundaries are recorded. A torn tail is reconstructed from
verified chunks on resume; a manifest never points at an unfinished chunk.
"""
import hashlib
import json
import os
import time
from pathlib import Path, PurePosixPath

SCHEMA = 'cad-checkpoint-v1'
MAX_BYTES = 4 * 1024**3
MAX_CHUNKS = 20000

def large_input_threshold():
    """Shared cutoff for checkpointed work and the tiled DWG display profile."""
    return max(512 * 1024, min(128 * 1024**2, int(os.environ.get('CAD_LARGE_INPUT_BYTES', str(24 * 1024**2)))))

def max_cli_seconds():
    return max(60, min(86400, int(os.environ.get('CAD_JOB_MAX_SECONDS', '7200'))))


def atomic_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + '.tmp')
    with temporary.open('w', encoding='utf8') as stream:
        json.dump(value, stream, ensure_ascii=False, allow_nan=False, separators=(',', ':'))
        stream.flush()
        os.fsync(stream.fileno())
    for attempt in range(6):
        try:
            os.replace(temporary, path)
            break
        except PermissionError:
            if attempt == 5:
                raise
            time.sleep(.01 * 2**attempt)


def safe_name(name):
    p = PurePosixPath(name)
    if not name or p.is_absolute() or '..' in p.parts or '\\' in name or ':' in name:
        raise ValueError('Unsafe checkpoint path')
    if p.parts[0] not in ('work', 'output', 'native.json.gz'):
        raise ValueError('Unexpected checkpoint path')
    return p.as_posix()


def digest_file(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as stream:
        while block := stream.read(1024 * 1024):
            digest.update(block)
    return digest.hexdigest()


def validate(index, binding):
    if index.get('schemaVersion') != SCHEMA or index.get('binding') != binding:
        raise ValueError('Checkpoint binding mismatch')
    chunks, files = index.get('chunks', {}), index.get('files', {})
    if len(chunks) > MAX_CHUNKS or len(files) > 4096:
        raise ValueError('Checkpoint inventory limit')
    total = 0
    for sha, size in chunks.items():
        if len(sha) != 64 or any(c not in '0123456789abcdef' for c in sha) or type(size) is not int or not 0 < size <= MAX_BYTES:
            raise ValueError('Invalid checkpoint chunk')
        total += size
    if total > MAX_BYTES:
        raise ValueError('Checkpoint byte limit')
    for name, entry in files.items():
        safe_name(name)
        parts = entry.get('parts', [])
        if not isinstance(parts, list) or any(p not in chunks for p in parts):
            raise ValueError('Missing checkpoint part')
        if entry.get('size') != sum(chunks[p] for p in parts):
            raise ValueError('Checkpoint size mismatch')
    return index


class Checkpoint:
    def __init__(self, root, binding, restore=True):
        self.root, self.binding = Path(root), binding
        self.root.mkdir(parents=True, exist_ok=True)
        (self.root / '.chunks').mkdir(exist_ok=True)
        self.index = {'schemaVersion': SCHEMA, 'binding': binding, 'sequence': 0,
                      'files': {}, 'chunks': {}, 'phase': 'reading', 'completed': 0, 'total': None}
        path = self.root / 'checkpoint.json'
        if path.exists():
            self.index = validate(json.loads(path.read_text(encoding='utf8')), binding)
            if restore:
                self.restore()
        self.resumed = bool(self.index['sequence'])

    def restore(self):
        # Verify every chunk before replacing any working file.
        for sha, size in self.index['chunks'].items():
            path = self.root / '.chunks' / sha
            if not path.is_file() or path.stat().st_size != size or digest_file(path) != sha:
                raise ValueError('Checkpoint checksum mismatch')
        for name, entry in self.index['files'].items():
            destination = self.root / safe_name(name)
            destination.parent.mkdir(parents=True, exist_ok=True)
            temporary = destination.with_suffix(destination.suffix + '.restore')
            with temporary.open('wb') as target:
                for sha in entry['parts']:
                    with (self.root / '.chunks' / sha).open('rb') as source:
                        while block := source.read(1024 * 1024):
                            target.write(block)
            os.replace(temporary, destination)

    def has(self, path):
        name = Path(path).relative_to(self.root).as_posix()
        return name in self.index['files'] and Path(path).is_file()

    def capture(self, paths, phase, completed=0, total=None, append=()):
        append = {Path(p).relative_to(self.root).as_posix() for p in append}
        files = dict(self.index['files'])
        chunks = dict(self.index['chunks'])
        for path in paths:
            path = Path(path)
            name = safe_name(path.relative_to(self.root).as_posix())
            previous = files.get(name, {'size': 0, 'parts': []})
            offset = previous['size'] if name in append else 0
            size = path.stat().st_size
            if size < offset:
                raise ValueError('Checkpoint append file shrank')
            parts = list(previous['parts']) if name in append else []
            if size > offset:
                temporary = self.root / '.chunks' / 'writing.tmp'
                digest = hashlib.sha256()
                with path.open('rb') as source, temporary.open('wb') as target:
                    source.seek(offset)
                    remaining = size - offset
                    while remaining:
                        block = source.read(min(1024 * 1024, remaining))
                        if not block:
                            raise ValueError('Checkpoint file changed during capture')
                        target.write(block)
                        digest.update(block)
                        remaining -= len(block)
                    target.flush()
                    os.fsync(target.fileno())
                sha = digest.hexdigest()
                destination = self.root / '.chunks' / sha
                if destination.exists():
                    temporary.unlink()
                else:
                    os.replace(temporary, destination)
                chunks[sha] = size - offset
                parts.append(sha)
            files[name] = {'size': size, 'parts': parts}
        # Drop superseded replace-file chunks from the published inventory.
        used = {sha for entry in files.values() for sha in entry['parts']}
        chunks = {sha: size for sha, size in chunks.items() if sha in used}
        index = {**self.index, 'sequence': self.index['sequence'] + 1,
                 'files': files, 'chunks': chunks, 'phase': phase,
                 'completed': completed, 'total': total}
        validate(index, self.binding)
        atomic_json(self.root / 'checkpoint.json', index)
        self.index = index
        # Unreferenced local chunks are safe to retain until the job's temp
        # workspace is removed; a parent may still be uploading an older index.
        return index
