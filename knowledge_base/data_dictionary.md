# Online Retail II data dictionary

## Dataset

Source: UCI Machine Learning Repository, **Online Retail II** (also distributed through Kaggle). It contains transaction line items from a UK-based online retailer between December 2009 and December 2011. The source CSV in this project contains 1,067,371 rows.

## Fields

The transaction table's source columns are `Invoice`, `StockCode`, `Description`, `Quantity`, `InvoiceDate`, `Price`, `Customer ID`, and `Country`.

| Field | Meaning |
|---|---|
| `Invoice` | Invoice identifier. An identifier beginning with `C` marks a cancelled invoice. |
| `StockCode` | Product/stock identifier. |
| `Description` | Product description; blank descriptions are excluded during cleaning. |
| `Quantity` | Units on the transaction line. Positive quantities are retained; returns/non-positive quantities are excluded. |
| `InvoiceDate` | Date and time of the invoice line; parsed as a datetime. |
| `Price` | Recorded unit price. Non-positive values are excluded. |
| `Customer ID` | Customer identifier; missing IDs remain in sales totals but cannot be used for identified-customer analysis. |
| `Country` | Country recorded for the customer transaction. |
| `Revenue` | Derived as `Quantity * Price` for retained transaction lines. It is sales revenue, not profit. |

## Cleaning rules used in this project

1. Remove exact duplicate rows.
2. Exclude invoice identifiers beginning with `C`, ignoring case.
3. Exclude quantities less than or equal to zero.
4. Exclude prices less than or equal to zero.
5. Exclude missing or whitespace-only product descriptions.
6. Parse invoice dates; rows with an unparseable date are excluded.
7. Derive line revenue from retained quantity and price.

Customer IDs are not required to retain a valid sales line. The input has missing product descriptions and customer IDs; the cleaned output still contains unidentified sales lines. Customer-level metrics therefore apply only to transactions with an ID.

## Limitations

The dataset does **not** contain cost, stock-on-hand, inventory availability, supplier lead times, or profit. Never infer or calculate profit from revenue. Low sales are not proof of excess or slow-moving stock because stock availability is unknown. Historical revenue is not a forecast guarantee. Prices are kept in the source's recorded units; this project does not infer a currency conversion.
