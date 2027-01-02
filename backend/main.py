from __future__ import annotations

import io
import json
import os
import re
import threading
from contextlib import asynccontextmanager
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Generator, Literal, Optional

import joblib
import pandas as pd
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, field_validator

if __package__:
    from .rag import load_or_build_index, retrieve_answer
else:
    from rag import load_or_build_index, retrieve_answer


BACKEND_DIR = Path(__file__).resolve().parent
ROOT_DIR = BACKEND_DIR.parent
load_dotenv(ROOT_DIR / ".env")
DATA_PATH = BACKEND_DIR / "data" / "cleaned_retail.parquet"
MODEL_PATH = BACKEND_DIR / "models" / "revenue_model.pkl"
METRICS_PATH = BACKEND_DIR / "models" / "metrics.json"
KNOWLEDGE_DIR = ROOT_DIR / "knowledge_base"
INDEX_DIR = BACKEND_DIR / "faiss_index"
DATA_REQUEST_SLOTS = threading.BoundedSemaphore(1)


def load_runtime() -> dict[str, Any]:
    required = (DATA_PATH, MODEL_PATH, METRICS_PATH)
    missing = [str(path) for path in required if not path.exists()]
    if missing:
        raise FileNotFoundError(
            "Required StockPulse Lite artifacts are missing: " + ", ".join(missing)
        )
    frame = pd.read_parquet(DATA_PATH, engine="pyarrow", dtype_backend="pyarrow")
    required_columns = {
        "Invoice", "StockCode", "Description", "Quantity", "InvoiceDate",
        "Price", "Customer ID", "Country", "Revenue",
    }
    if not required_columns.issubset(frame.columns):
        raise ValueError(f"Optimized dataset is missing columns: {sorted(required_columns - set(frame.columns))}")
    dictionary_columns = ["Invoice", "StockCode", "Description", "Customer ID", "Country"]
    non_dictionary = [
        column for column in dictionary_columns
        if not str(frame[column].dtype).startswith("dictionary<")
    ]
    if non_dictionary:
        raise ValueError(f"Optimized dataset must dictionary-encode: {', '.join(non_dictionary)}")
    frame["InvoiceDate"] = frame["InvoiceDate"].astype("datetime64[ns]")
    model_bundle = joblib.load(MODEL_PATH)
    with METRICS_PATH.open(encoding="utf-8") as metrics_file:
        metrics = json.load(metrics_file)
    knowledge_index = load_or_build_index(KNOWLEDGE_DIR, INDEX_DIR)
    return {
        "data": frame,
        "pipeline": model_bundle["pipeline"],
        "features": model_bundle["features"],
        "metrics": metrics,
        "knowledge_index": knowledge_index,
    }


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.runtime = load_runtime()
    yield


app = FastAPI(title="StockPulse Lite API", version="1.0.0", lifespan=lifespan)
allowed_origins = {
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
}
allowed_origins.update(
    origin.strip()
    for origin in os.getenv("FRONTEND_URL", "").split(",")
    if origin.strip()
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=sorted(allowed_origins),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def runtime(request: Request) -> dict[str, Any]:
    state = getattr(request.app.state, "runtime", None)
    if state is None:
        raise HTTPException(status_code=503, detail="Application data is not loaded")
    return state


def limit_data_request() -> Generator[None, None, None]:
    if not DATA_REQUEST_SLOTS.acquire(timeout=30):
        raise HTTPException(status_code=503, detail="Data analytics is busy; retry shortly")
    try:
        yield
    finally:
        DATA_REQUEST_SLOTS.release()


def filtered_data(
    frame: pd.DataFrame,
    start_date: Optional[date],
    end_date: Optional[date],
    country: Optional[str],
) -> pd.DataFrame:
    if start_date and end_date and start_date > end_date:
        raise HTTPException(status_code=422, detail="start_date must be on or before end_date")
    mask = pd.Series(True, index=frame.index)
    if start_date:
        mask &= frame["InvoiceDate"] >= pd.Timestamp(start_date)
    if end_date:
        mask &= frame["InvoiceDate"] < pd.Timestamp(end_date + timedelta(days=1))
    if country:
        country_lookup = {
            str(value).casefold(): value
            for value in frame["Country"].dropna().unique().tolist()
        }
        category = country_lookup.get(country.casefold())
        if category is None:
            return frame.iloc[0:0]
        mask &= frame["Country"] == category
    return frame.loc[mask]


def _filter_args(
    start_date: Optional[date],
    end_date: Optional[date],
    country: Optional[str],
) -> tuple[Optional[date], Optional[date], Optional[str]]:
    return start_date, end_date, country


def product_table(frame: pd.DataFrame) -> pd.DataFrame:
    if frame.empty:
        return pd.DataFrame(columns=["StockCode", "Description", "Revenue", "Quantity", "Orders"])

    excluded_codes = {
        "M", "DOT", "POSTAGE", "AMAZONFEE", "BANK CHARGES",
        "CRUK", "D", "ADJUST", "ADJUST2", "S",
    }
    excluded_code_values = {
        value
        for value in frame["StockCode"].dropna().unique().tolist()
        if str(value).strip().upper() in excluded_codes
    }
    excluded_description_values = {
        value
        for value in frame["Description"].dropna().unique().tolist()
        if re.search(
            r"\b(?:manual|postage|amazon fee|bank charge|adjustment|carriage)\b",
            str(value).strip(),
            flags=re.IGNORECASE,
        )
    }
    merchandise_mask = (
        ~frame["StockCode"].isin(excluded_code_values)
        & ~frame["Description"].isin(excluded_description_values)
    )
    merchandise = frame.loc[merchandise_mask]
    if merchandise.empty:
        return pd.DataFrame(columns=["StockCode", "Description", "Revenue", "Quantity", "Orders"])

    return (
        merchandise.groupby("StockCode", as_index=False, dropna=False, observed=True)
        .agg(
            Description=("Description", "first"),
            Revenue=("Revenue", "sum"),
            Quantity=("Quantity", "sum"),
            Orders=("Invoice", "nunique"),
        )
    )


@app.get("/api/health")
def health(request: Request):
    state = runtime(request)
    return {"status": "ok", "rows": int(len(state["data"]))}


@app.get("/api/kpis", dependencies=[Depends(limit_data_request)])
def get_kpis(
    request: Request,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    country: Optional[str] = None,
):
    frame = filtered_data(runtime(request)["data"], start_date, end_date, country)
    revenue = float(frame["Revenue"].sum())
    orders = int(frame["Invoice"].nunique())
    return {
        "total_revenue": revenue,
        "total_orders": orders,
        "units_sold": int(frame["Quantity"].sum()),
        "aov": revenue / orders if orders else 0.0,
        "active_customers": int(frame["Customer ID"].nunique()),
    }


@app.get("/api/trends", dependencies=[Depends(limit_data_request)])
def get_trends(
    request: Request,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    country: Optional[str] = None,
):
    frame = filtered_data(runtime(request)["data"], start_date, end_date, country)
    if frame.empty:
        return {"trends": []}
    grouped = (
        frame.assign(month=frame["InvoiceDate"].dt.to_period("M"))
        .groupby("month", as_index=False)
        .agg(revenue=("Revenue", "sum"), orders=("Invoice", "nunique"), units_sold=("Quantity", "sum"))
        .sort_values("month")
    )
    grouped["month"] = grouped["month"].astype(str)
    return {"trends": grouped.to_dict(orient="records")}


def _products_response(
    frame: pd.DataFrame,
    search: Optional[str],
    sort_by: str,
    order: str,
    limit: int,
    offset: int,
) -> dict[str, Any]:
    products = product_table(frame)
    low = products.sort_values(["Revenue", "Quantity"], ascending=True).head(10)
    top = products.sort_values(["Revenue", "Quantity"], ascending=False).head(10)
    if search:
        descriptions = products["Description"].astype("string[python]")
        stock_codes = products["StockCode"].astype("string[python]")
        mask = (
            descriptions.str.contains(search, case=False, na=False, regex=False)
            | stock_codes.str.contains(search, case=False, na=False, regex=False)
        )
        products = products.loc[mask]
    ascending = order.casefold() == "asc"
    products = products.sort_values(sort_by, ascending=ascending, kind="stable")
    return {
        "products": products.iloc[offset : offset + limit].to_dict(orient="records"),
        "total": int(len(products)),
        "top_products": top.to_dict(orient="records"),
        "low_performing": low.to_dict(orient="records"),
    }


@app.get("/api/products", dependencies=[Depends(limit_data_request)])
def get_products(
    request: Request,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    country: Optional[str] = None,
    search: Optional[str] = None,
    sort_by: Literal["Revenue", "Quantity", "Orders", "Description", "StockCode"] = "Revenue",
    order: Literal["asc", "desc"] = "desc",
    limit: int = Query(100, ge=1, le=1000),
    offset: int = Query(0, ge=0),
):
    frame = filtered_data(runtime(request)["data"], *_filter_args(start_date, end_date, country))
    return _products_response(frame, search, sort_by, order, limit, offset)


@app.get("/api/products/export", dependencies=[Depends(limit_data_request)])
def export_products(
    request: Request,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    country: Optional[str] = None,
    search: Optional[str] = None,
):
    frame = filtered_data(runtime(request)["data"], *_filter_args(start_date, end_date, country))
    products = product_table(frame)
    if search:
        descriptions = products["Description"].astype("string[python]")
        stock_codes = products["StockCode"].astype("string[python]")
        mask = (
            descriptions.str.contains(search, case=False, na=False, regex=False)
            | stock_codes.str.contains(search, case=False, na=False, regex=False)
        )
        products = products.loc[mask]
    buffer = io.StringIO()
    products.sort_values("Revenue", ascending=False).to_csv(buffer, index=False)
    buffer.seek(0)
    return StreamingResponse(
        iter([buffer.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=stockpulse_products.csv"},
    )


@app.get("/api/countries", dependencies=[Depends(limit_data_request)])
def get_countries(
    request: Request,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    country: Optional[str] = None,
):
    frame = filtered_data(runtime(request)["data"], start_date, end_date, country)
    result = (
        frame.groupby("Country", as_index=False, observed=True)
        .agg(
            revenue=("Revenue", "sum"),
            orders=("Invoice", "nunique"),
            units_sold=("Quantity", "sum"),
            customers=("Customer ID", "nunique"),
        )
        .sort_values("revenue", ascending=False)
    )
    return {"countries": result.to_dict(orient="records")}


@app.get("/api/customers", dependencies=[Depends(limit_data_request)])
def get_customers(
    request: Request,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    country: Optional[str] = None,
):
    frame = filtered_data(runtime(request)["data"], start_date, end_date, country)
    identified = frame.dropna(subset=["Customer ID"])
    customer_orders = identified.groupby("Customer ID", observed=True)["Invoice"].nunique()
    repeat_customers = int(customer_orders.gt(1).sum())
    identified_customers = int(len(customer_orders))
    order_values = frame.groupby("Invoice", observed=True)["Revenue"].sum()
    return {
        "identified_customers": identified_customers,
        "repeat_customers": repeat_customers,
        "one_time_customers": int(customer_orders.eq(1).sum()),
        "repeat_purchase_rate": repeat_customers / identified_customers if identified_customers else 0.0,
        "orders": int(len(order_values)),
        "mean_order_value": float(order_values.mean()) if len(order_values) else 0.0,
        "median_order_value": float(order_values.median()) if len(order_values) else 0.0,
        "note": "Repeat-purchase metrics exclude transactions without a Customer ID.",
    }


class PredictionRequest(BaseModel):
    prev_month_revenue: float = Field(ge=0, allow_inf_nan=False)
    prev_2_month_revenue: float = Field(ge=0, allow_inf_nan=False)
    prev_month_quantity: float = Field(ge=0, allow_inf_nan=False)
    month_number: int = Field(ge=1, le=12)


@app.post("/api/predict")
def predict(request: PredictionRequest, http_request: Request):
    state = runtime(http_request)
    features = pd.DataFrame(
        [[
            request.prev_month_revenue,
            request.prev_2_month_revenue,
            request.prev_month_quantity,
            request.month_number,
        ]],
        columns=state["features"],
    )
    estimate = float(state["pipeline"].predict(features)[0])
    return {
        "estimated_revenue": estimate,
        "metrics": state["metrics"],
        "limitations": "Historical sales-only estimate; it does not model stock availability, cost, profit, promotions, or external events.",
    }


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=1000)

    @field_validator("question")
    @classmethod
    def reject_blank_question(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("question must not be blank")
        return value


def dataset_answer(frame: pd.DataFrame, question: str) -> Optional[dict[str, Any]]:
    q = question.casefold()
    if frame.empty:
        return {
            "answer": "No sales records match the current dataset selection.",
            "sources": [],
        }

    asks_for_definition = any(
        phrase in q for phrase in ("what is", "what are", "define", "definition", "meaning", "how to")
    )
    asks_about_method = any(
        phrase in q
        for phrase in (
            "in the dataset", "in this data", "in our data", "for this period",
            "by country", "per country",
        )
    )
    asks_for_guidance = any(
        phrase in q for phrase in ("how should", "how can", "how do i", "what should", "best way to")
    )
    asks_about_inventory = any(
        term in q for term in ("inventory", "stock", "slow-moving", "slow moving")
    )
    if not asks_about_method and (
        asks_for_definition or (asks_for_guidance and asks_about_inventory)
    ):
        return None
    asks_about_countries = "country" in q or "countries" in q
    asks_about_months = any(term in q for term in ("monthly", "trend", "over time"))
    if asks_about_countries and asks_about_months:
        return None
    if asks_about_countries and any(
        term in q for term in ("product", "products", "item", "items")
    ):
        return None
    products = product_table(frame)

    if any(term in q for term in ("how many rows", "number of rows", "how many transactions", "how many records", "line items")):
        return {
            "answer": f"The cleaned dataset selection contains {len(frame):,} retained sales-line records.",
            "sources": [],
        }
    if not asks_about_countries and any(
        term in q
        for term in ("units sold", "how many units", "quantity sold", "total units")
    ):
        positive_quantity = frame["Quantity"].clip(lower=0).sum()
        return {
            "answer": f"{int(positive_quantity):,} positive units were sold in the retained rows of the selected dataset.",
            "sources": [],
        }
    if not asks_about_countries and any(
        term in q
        for term in ("active customer", "active customers", "customer count", "how many customers")
    ):
        identified = int(frame["Customer ID"].nunique())
        return {
            "answer": f"There are {identified:,} distinct identified customers in the selected dataset. Sales rows with a missing Customer ID are excluded.",
            "sources": [],
        }
    if any(term in q for term in ("best-selling", "best selling", "top product", "top 5 products")) and any(
        term in q for term in ("unit", "quantity", "sold")
    ):
        ranked = products.nlargest(5, "Quantity")
        summary = "; ".join(
            f"{row.Description} ({row.StockCode}): {int(row.Quantity):,} units"
            for row in ranked.itertuples(index=False)
        )
        return {
            "answer": "Top products by quantity sold in the selected dataset: " + summary,
            "sources": [],
        }
    if not asks_about_countries and (
        any(term in q for term in (
            "top product", "most revenue", "most money", "highest revenue",
            "best-selling", "best selling", "revenue leader", "generated the most",
        ))
        or ("product" in q and "revenue" in q)
    ):
        ranked = products.nlargest(5, "Revenue")
        summary = "; ".join(
            f"{row.Description} ({row.StockCode}): {row.Revenue:,.2f}"
            for row in ranked.itertuples(index=False)
        )
        return {"answer": "Top products by revenue in the selected dataset: " + summary, "sources": []}
    if any(term in q for term in ("lowest", "low-performing", "low performing", "least revenue", "slow-moving", "slow moving")):
        ranked = products.nsmallest(5, "Revenue")
        summary = "; ".join(
            f"{row.Description} ({row.StockCode}): {row.Revenue:,.2f}"
            for row in ranked.itertuples(index=False)
        )
        return {
            "answer": "Lowest-revenue products in the selected dataset: " + summary + ". Low sales do not establish stock-on-hand or inventory turnover.",
            "sources": [],
        }
    if asks_about_countries:
        grouped = frame.groupby("Country", observed=True)
        if any(term in q for term in ("repeat", "returning customer")):
            identified = frame.dropna(subset=["Customer ID"])
            customer_orders = identified.groupby(
                ["Country", "Customer ID"], observed=True
            )["Invoice"].nunique()
            repeat_counts = customer_orders.gt(1).groupby(level="Country").sum()
            customer_counts = customer_orders.groupby(level="Country").size()
            country_names = frame["Country"].dropna().unique().tolist()
            repeat_counts = repeat_counts.reindex(country_names, fill_value=0)
            customer_counts = customer_counts.reindex(country_names, fill_value=0)
            if any(term in q for term in ("rate", "percentage", "percent")):
                ranked = (
                    (repeat_counts / customer_counts)
                    .where(customer_counts.gt(0), 0.0)
                    .sort_values(ascending=False)
                    .head(5)
                )
                metric = "repeat purchase rate"
                summaries = (
                    f"{name}: {value:.1%}" for name, value in ranked.items()
                )
            else:
                ranked = repeat_counts.nlargest(5)
                metric = "repeat customers"
                summaries = (
                    f"{name}: {int(value):,}" for name, value in ranked.items()
                )
            return {
                "answer": f"{metric.title()} by country (identified customers only): "
                + "; ".join(summaries),
                "sources": [],
            }
        if any(term in q for term in ("customer", "customers")):
            ranked = grouped["Customer ID"].nunique().nlargest(5)
            metric = "identified customers"
        elif any(term in q for term in ("order", "orders", "invoice", "invoices")):
            ranked = grouped["Invoice"].nunique().nlargest(5)
            metric = "orders"
        elif any(term in q for term in ("unit", "units", "quantity", "quantities")):
            ranked = grouped["Quantity"].sum().nlargest(5)
            metric = "units sold"
        elif any(term in q for term in ("revenue", "sales", "money")):
            ranked = grouped["Revenue"].sum().nlargest(5)
            metric = "revenue"
        else:
            return None
        if metric == "revenue":
            summaries = (f"{name}: {value:,.2f}" for name, value in ranked.items())
        else:
            summaries = (f"{name}: {int(value):,}" for name, value in ranked.items())
        return {
            "answer": f"Countries by {metric}: "
            + "; ".join(summaries),
            "sources": [],
        }
    if any(term in q for term in ("repeat", "returning customer", "one-time", "one time")):
        identified = frame.dropna(subset=["Customer ID"])
        count = identified.groupby("Customer ID", observed=True)["Invoice"].nunique()
        rate = count.gt(1).mean() * 100 if len(count) else 0
        return {
            "answer": f"{rate:.1f}% of {len(count):,} identified customers made repeat purchases in the selected data. Rows without a Customer ID are excluded.",
            "sources": [],
        }
    if any(term in q for term in ("monthly", "trend", "over time")) and any(term in q for term in ("revenue", "sales", "order")):
        monthly = frame.assign(month=frame["InvoiceDate"].dt.to_period("M")).groupby("month", observed=True).agg(
            revenue=("Revenue", "sum"), orders=("Invoice", "nunique")).tail(5)
        return {
            "answer": "Most recent monthly results (revenue; distinct invoices): "
            + "; ".join(f"{month}: {row.revenue:,.2f}; {row.orders:,} orders" for month, row in monthly.iterrows()),
            "sources": [],
        }
    if any(term in q for term in ("aov", "average order value", "total revenue", "total sales", "how much revenue")):
        revenue = float(frame["Revenue"].sum())
        orders = int(frame["Invoice"].nunique())
        return {
            "answer": f"Selected data: total revenue {revenue:,.2f} across {orders:,} distinct invoices; AOV is {revenue / orders:,.2f}." if orders else "No sales match the selected data filters.",
            "sources": [],
        }
    return None


@app.post("/api/chat", dependencies=[Depends(limit_data_request)])
def chat(payload: ChatRequest, request: Request):
    state = runtime(request)
    numeric = dataset_answer(state["data"], payload.question)
    if numeric is not None:
        return numeric
    return retrieve_answer(state["knowledge_index"], payload.question)
