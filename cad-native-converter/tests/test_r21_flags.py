from pathlib import Path
import unittest
from cad_native.binary import DwgError
from cad_native.r21container import R21Container

FILE=Path(__file__).resolve().parents[1]/'E1 - Standard/lineweights.dwg'


@unittest.skipUnless(FILE.is_file(),'Local Autodesk sample is not committed')
class R21FlagsTests(unittest.TestCase):
    def test_unknown_flag_is_read_but_checksums_remain_verified(self):
        container=R21Container(FILE.read_bytes())
        section=container.sections['AcDb:FileDepList']
        self.assertEqual(section['encrypted'],2)
        self.assertEqual(len(container.read(section['name'])),section['size'])
        self.assertTrue(any('FileDepList/' in c and 'crc64' in c for c in container.integrity))

    def test_actual_encryption_enum_is_still_blocked(self):
        container=R21Container(FILE.read_bytes());container.sections['AcDb:FileDepList']['encrypted']=1
        with self.assertRaisesRegex(DwgError,'Encrypted R21'):container.read('AcDb:FileDepList')

    def test_corruption_is_not_accepted_with_unknown_flag(self):
        data=bytearray(FILE.read_bytes());container=R21Container(data)
        page=container.sections['AcDb:FileDepList']['pages'][0]
        address=container.pages[page['pageId']][0];data[address]^=1
        with self.assertRaises(DwgError):container.read('AcDb:FileDepList')
