import datetime
import unittest
from pathlib import Path

class PrivateNativeInstantTest(unittest.TestCase):
    def setUp(self):
        source = Path("integrations/odoo/online/tngo_booking_operations_private_copy/actions/reserve_booking.xml").read_text()
        begin = source.index("def native_instant")
        end = source.index("\ndef scope", begin)
        namespace = {"datetime": datetime, "UserError": ValueError}
        exec(source[begin:end], namespace)
        self.convert = namespace["native_instant"]

    def test_preserves_instant_across_actual_aware_offsets(self):
        expected = datetime.datetime(2026, 10, 12, 11)
        for hour, offset in [(13, 2), (4, -7), (11, 0)]:
            value = datetime.datetime(2026, 10, 12, hour, tzinfo=datetime.timezone(datetime.timedelta(hours=offset)))
            self.assertEqual(self.convert(value), expected)
        self.assertEqual(self.convert("2026-10-12T13:00:00+02:00"), expected)
        self.assertEqual(self.convert("2026-10-12 11:00:00"), expected)

    def test_rejects_non_timestamp_native_values(self):
        for value in [None, False, 123, {}, "invalid"]:
            with self.assertRaises(ValueError):
                self.convert(value)

if __name__ == "__main__":
    unittest.main()
