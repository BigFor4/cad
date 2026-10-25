import unittest
from cad_native.conversion import request_signature


class RequestCacheTests(unittest.TestCase):
    def test_order_and_explicit_defaults_share_signature(self):
        base={'sourceVersionId':'source','formatForm':'DWG','formatTo':'SVG'}
        reordered={'formatTo':'SVG','formatForm':'DWG','sourceVersionId':'source','mode':'geometry',
            'targetOptions':{'paper':True,'profile':'static-2d-subset','curveTolerance':{'unit':'drawing-unit','value':1}}}
        self.assertEqual(request_signature(base),request_signature(reordered))
        fine={**base,'targetOptions':{'curveTolerance':{'value':.01,'unit':'drawing-unit'}}}
        self.assertNotEqual(request_signature(base),request_signature(fine))


if __name__=='__main__':unittest.main()
