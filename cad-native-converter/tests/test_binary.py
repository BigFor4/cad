import struct
import unittest
from cad_native.binary import Bits,DwgError,crc16,modular
from cad_native.container import decompress
from cad_native.r21codec import literal_order,decompress_r21,crc64,seed64
from cad_native.r21container import verified_rs


class BinaryTests(unittest.TestCase):
    def test_cross_byte_and_bounds(self):
        stream=Bits(bytes.fromhex('abcd'),4)
        self.assertEqual(stream.u8(),0xBC)
        with self.assertRaises(DwgError):stream.u8()

    def test_bulk_unaligned_reads_match_independent_bit_oracle(self):
        import random
        data=random.Random(701).randbytes(8193)
        bits=''.join(f'{value:08b}' for value in data)
        for start in range(16):
            for count in (0,1,2,4,8,31,128,4096):
                stream=Bits(data,start)
                expected=bytes(int(bits[p:p+8],2) for p in range(start,start+count*8,8))
                self.assertEqual(stream.raw(count),expected)
                self.assertEqual(stream.position,start+count*8)
        stream=Bits(data,3,66)
        with self.assertRaises(DwgError):stream.raw(8)
        self.assertEqual(stream.position,3)
        with self.assertRaises(DwgError):stream.raw(-1)

    def test_bitshort_constants(self):
        stream=Bits(bytes([0b10110000]))
        self.assertEqual(stream.bs(),0)
        self.assertEqual(stream.bs(),256)

    def test_signed_modular_and_unsigned_handle_delta(self):
        self.assertEqual(modular(bytes([0xC1,0x40]),0,signed=True),( -65,2))
        self.assertEqual(modular(bytes([0xC1,0x40]),0),(8257,2))
        with self.assertRaises(DwgError):modular(bytes([128]),0)

    def test_standard_crc16_modbus_vector(self):
        self.assertEqual(crc16(b'123456789',0xFFFF),0x4B37)

    def test_r18_overlap_and_limit(self):
        self.assertEqual(decompress(b'\x01ABCD\x40\x00\x11'),b'ABCDDDD')
        with self.assertRaises(DwgError):decompress(b'\x01ABCD\x40\x00\x11',6)
        with self.assertRaises(DwgError):decompress(b'\x40\xff')

    def test_r21_literal_golden_permutations(self):
        self.assertEqual(literal_order(bytes(range(7))),bytes([6,5,1,2,3,4,0]))
        self.assertEqual(literal_order(bytes(range(18))),bytes([17,*range(9,17),*range(1,9),0]))
        self.assertEqual(literal_order(bytes(range(32))),bytes([*range(24,32),*range(16,24),*range(8,16),*range(8)]))
        for size in range(1,33):
            self.assertEqual(sorted(literal_order(bytes(range(size)))),list(range(size)))

    def test_r21_overlap_and_literal(self):
        self.assertEqual(decompress_r21(b'\x20\0\0\x04ABCD',4),b'ABCD')
        self.assertEqual(decompress_r21(b'\0abcdefgh\x80\0',16),b'abcdefghhhhhhhhh')
        with self.assertRaises(DwgError):decompress_r21(b'\0abc',8)

    def test_crc64_bitwise_reference(self):
        data=bytes(range(8))
        seed=seed64(0,8,2)
        expected=seed
        for byte in (6,7,4,5,2,3,0,1):
            expected^=byte<<56
            for _ in range(8):
                expected=((expected<<1)^(0x42F0E1EBA9EA3693 if expected&(1<<63) else 0))&((1<<64)-1)
        expected=(~expected)&((1<<64)-1)
        self.assertEqual(crc64(data,seed,False),expected)

    def test_rs_rejects_corrupted_codeword(self):
        self.assertEqual(verified_rs(bytes(255),1,239),bytes(239))
        with self.assertRaises(DwgError):verified_rs(b'\x01'+bytes(254),1,239)


if __name__=='__main__':unittest.main()
