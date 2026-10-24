#!/bin/sh
set -eu
PROJECT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
cd "$PROJECT_DIR"
if [ -n "${PYTHON_BIN:-}" ]; then
    :
elif command -v python3 >/dev/null 2>&1 && python3 -c 'import sys; assert sys.version_info >= (3,10)' 2>/dev/null; then
    PYTHON_BIN=python3
elif command -v python >/dev/null 2>&1 && python -c 'import sys; assert sys.version_info >= (3,10)' 2>/dev/null; then
    PYTHON_BIN=python
elif command -v py >/dev/null 2>&1; then
    py -3 -c 'import sys; assert sys.version_info >= (3,10), "Python 3.10+ required"'
    exec py -3 -u -m cad_native.server "$@"
else
    echo 'Python 3.10+ is required. Set PYTHON_BIN to the Python executable.' >&2
    exit 1
fi
"$PYTHON_BIN" -c 'import sys; assert sys.version_info >= (3,10), "Python 3.10+ required"'
exec "$PYTHON_BIN" -u -m cad_native.server "$@"
