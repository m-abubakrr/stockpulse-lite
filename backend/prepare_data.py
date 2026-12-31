"""Prepare a compact, category-encoded Parquet dataset for the API deployment."""

from pathlib import Path

import pandas as pd


ROOT_DIR = Path(__file__).resolve().parent.parent
SOURCE_PATH = ROOT_DIR / "data" / "cleaned_retail.csv"
OUTPUT_DIR = Path(__file__).resolve().parent / "data"
OUTPUT_PATH = OUTPUT_DIR / "cleaned_retail.parquet"
MAX_SIZE_BYTES = 25_000_000
CATEGORY_COLUMNS = ["Invoice", "StockCode", "Description", "Customer ID", "Country"]


def main() -> None:
    if not SOURCE_PATH.exists():
        raise FileNotFoundError(f"Cleaned source CSV not found: {SOURCE_PATH}")

    frame = pd.read_csv(
        SOURCE_PATH,
        dtype={column: "string" for column in CATEGORY_COLUMNS},
        parse_dates=["InvoiceDate"],
        low_memory=False,
    )
    required = {
        "Invoice", "StockCode", "Description", "Quantity", "InvoiceDate",
        "Price", "Customer ID", "Country", "Revenue",
    }
    if not required.issubset(frame.columns):
        raise ValueError(f"Cleaned CSV is missing columns: {sorted(required - set(frame.columns))}")

    quantity = pd.to_numeric(frame["Quantity"], errors="raise")
    if quantity.min() < -(2**31) or quantity.max() > 2**31 - 1:
        raise ValueError("Quantity values do not fit safely in int32")
    frame["Quantity"] = quantity.astype("int32")
    for column in CATEGORY_COLUMNS:
        frame[column] = frame[column].astype("category")

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    frame.to_parquet(
        OUTPUT_PATH,
        engine="pyarrow",
        compression="zstd",
        compression_level=9,
        use_dictionary=CATEGORY_COLUMNS,
        index=False,
    )
    size = OUTPUT_PATH.stat().st_size
    print(f"Parquet output: {OUTPUT_PATH}")
    print(f"Size: {size:,} bytes ({size / 1024 / 1024:.2f} MiB)")
    print(f"DataFrame memory estimate: {frame.memory_usage(deep=True).sum() / 1024 / 1024:.2f} MiB")
    if size >= MAX_SIZE_BYTES:
        raise ValueError(f"Parquet file must be below 25 MB for GitHub; got {size / 1024 / 1024:.2f} MiB")


if __name__ == "__main__":
    main()
