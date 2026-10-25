import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from cad_native.__main__ import write_json


class JsonWriteTests(unittest.TestCase):
    def test_transient_reader_lock_retries_without_truncating_target(self):
        with tempfile.TemporaryDirectory() as directory:
            target=Path(directory)/'job.json'
            target.write_text('{"status":"queued"}')
            replace=Path.replace
            attempts=[]
            def locked(source,destination):
                attempts.append(1)
                if len(attempts)==1:
                    self.assertEqual(json.loads(target.read_text())['status'],'queued')
                    raise PermissionError('Transient reader lock')
                return replace(source,destination)
            with patch.object(Path,'replace',locked),patch('cad_native.__main__.time.sleep'):
                write_json(target,{'status':'running'})
            self.assertEqual(len(attempts),2)
            self.assertEqual(json.loads(target.read_text())['status'],'running')
