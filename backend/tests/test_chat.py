import unittest

import pandas as pd

from backend.main import dataset_answer


def sales_frame():
    return pd.DataFrame(
        [
            {
                "Invoice": "1",
                "StockCode": "A",
                "Description": "Item A",
                "Quantity": 1,
                "Country": "Alpha",
                "Customer ID": 10,
                "Revenue": 10.0,
            },
            {
                "Invoice": "2",
                "StockCode": "A",
                "Description": "Item A",
                "Quantity": 1,
                "Country": "Alpha",
                "Customer ID": 10,
                "Revenue": 10.0,
            },
            {
                "Invoice": "3",
                "StockCode": "B",
                "Description": "Item B",
                "Quantity": 1,
                "Country": "Beta",
                "Customer ID": 20,
                "Revenue": 100.0,
            },
        ]
    )


class DatasetAnswerTests(unittest.TestCase):
    def test_repeat_purchase_rate_by_country_is_not_ranked_by_revenue(self):
        answer = dataset_answer(
            sales_frame(),
            "What is the repeat purchase rate by country?",
        )

        self.assertIn("Alpha: 100.0%", answer["answer"])
        self.assertIn("Beta: 0.0%", answer["answer"])

    def test_customer_question_by_country_uses_customer_counts(self):
        answer = dataset_answer(
            sales_frame(), "How many customers by country?"
        )

        self.assertIn("Alpha: 1", answer["answer"])
        self.assertIn("Beta: 1", answer["answer"])

    def test_repeat_customer_count_is_not_reported_as_a_rate(self):
        answer = dataset_answer(sales_frame(), "How many repeat customers by country?")

        self.assertIn("Repeat Customers by country", answer["answer"])
        self.assertIn("Alpha: 1", answer["answer"])

    def test_country_sales_question_still_ranks_by_revenue(self):
        answer = dataset_answer(sales_frame(), "What are sales by country?")

        self.assertIn("Countries by revenue", answer["answer"])
        self.assertLess(answer["answer"].index("Beta"), answer["answer"].index("Alpha"))

    def test_unsupported_country_question_does_not_return_revenue_ranking(self):
        answer = dataset_answer(sales_frame(), "Which country has the best products?")

        self.assertIsNone(answer)

    def test_country_and_monthly_question_does_not_return_country_totals(self):
        answer = dataset_answer(sales_frame(), "Show monthly sales by country.")

        self.assertIsNone(answer)

    def test_repeat_rate_includes_countries_without_identified_customers(self):
        frame = sales_frame()
        frame = pd.concat(
            [
                frame,
                pd.DataFrame(
                    [{
                        "Invoice": "4",
                        "StockCode": "C",
                        "Description": "Item C",
                        "Quantity": 1,
                        "Country": "Gamma",
                        "Customer ID": None,
                        "Revenue": 5.0,
                    }]
                ),
            ],
            ignore_index=True,
        )

        answer = dataset_answer(
            frame,
            "What is the repeat purchase rate by country?",
        )

        self.assertIn("Gamma: 0.0%", answer["answer"])


if __name__ == "__main__":
    unittest.main()
