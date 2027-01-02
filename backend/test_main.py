import pandas as pd

from backend.main import dataset_answer, product_table


def _frame():
    return pd.DataFrame({
        "Invoice": ["1", "2", "3", "4"],
        "StockCode": ["85123A", "22423", "M", "DOT"],
        "Description": [
            "WHITE HANGING HEART T-LIGHT HOLDER",
            "REGENCY CAKESTAND 3 TIER",
            "Manual",
            "DOTCOM POSTAGE",
        ],
        "Quantity": [10, 5, 1, 1],
        "InvoiceDate": pd.to_datetime([
            "2026-01-01", "2026-01-01", "2026-01-01", "2026-01-01",
        ]),
        "Price": [20.0, 500.0, 1000.0, 900.0],
        "Customer ID": ["1", "2", "3", "4"],
        "Country": ["United Kingdom"] * 4,
        "Revenue": [200.0, 2500.0, 1000.0, 900.0],
    })


def test_product_table_excludes_service_and_manual_charges():
    products = product_table(_frame())

    assert set(products["StockCode"]) == {"85123A", "22423"}


def test_top_product_chat_returns_merchandise_only():
    answer = dataset_answer(_frame(), "Which products generated the most revenue?")

    assert "REGENCY CAKESTAND 3 TIER" in answer["answer"]
    assert "Manual" not in answer["answer"]
    assert "DOTCOM POSTAGE" not in answer["answer"]
