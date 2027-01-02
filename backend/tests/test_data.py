import unittest
from datetime import date

import pandas as pd

from backend.main import filtered_data


class FilteredDataTests(unittest.TestCase):
    def test_combines_date_and_case_insensitive_country_filters(self):
        frame = pd.DataFrame(
            {
                "InvoiceDate": pd.to_datetime(
                    ["2024-01-01", "2024-01-02", "2024-01-03"]
                ),
                "Country": ["Alpha", "Beta", "Alpha"],
            }
        )

        result = filtered_data(
            frame,
            date(2024, 1, 2),
            date(2024, 1, 3),
            "alpha",
        )

        self.assertEqual(result.index.tolist(), [2])

    def test_unknown_country_returns_empty_frame(self):
        frame = pd.DataFrame(
            {
                "InvoiceDate": pd.to_datetime(["2024-01-01"]),
                "Country": ["Alpha"],
            }
        )

        result = filtered_data(frame, None, None, "Unknown")

        self.assertTrue(result.empty)


if __name__ == "__main__":
    unittest.main()
