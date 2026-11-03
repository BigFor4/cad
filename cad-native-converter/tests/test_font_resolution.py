import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from cad_native.text_layout import font


class FontResolutionTests(unittest.TestCase):
    def test_requested_face_and_filename_are_resolved_before_arial_fallback(self):
        face, _, _ = font('Arial')
        if face is None:
            self.skipTest('No test TrueType font installed')
        with tempfile.TemporaryDirectory() as directory:
            Path(directory, 'Project Face.ttf').write_bytes(face.data)
            with patch.dict(os.environ, {'CAD_FONT_DIR': directory}):
                font.cache_clear()
                resolved, family, substituted = font(r'C:\CAD\Project Face.ttf')
                self.assertEqual(resolved.sha256, face.sha256)
                self.assertEqual(family, 'Project Face')
                self.assertFalse(substituted)
        font.cache_clear()

    def test_missing_shx_remains_an_explicit_substitution(self):
        self.assertTrue(font('unavailable-project-font.shx')[2])
