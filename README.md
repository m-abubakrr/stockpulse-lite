# StockPulse Lite

StockPulse Lite is a small-business sales intelligence dashboard built around the UCI Online Retail II transaction dataset. It provides cleaned historical sales KPIs, product and country exploration, a time-ordered monthly revenue baseline/model, and a local knowledge assistant. It is an educational decision-support project, not an inventory or accounting system.

## Dataset and limitations

- Dataset: [Online Retail II — Kaggle](https://www.kaggle.com/datasets/mashlyn/online-retail-ii-uci) (originally from the UCI Machine Learning Repository).
- Place the source file at `data/online_retail_II.csv`.
- Revenue is derived from positive quantity × positive unit price after the documented cleaning rules.
- The supplied cleaned CSV is 93.26 MiB; `python backend\prepare_data.py` creates a 7.19 MiB Zstandard-compressed, category-encoded Parquet file for Render.
- The source does **not** contain cost, stock-on-hand, inventory availability, or profit. This project never calculates or presents profit. Low historical sales do not prove slow-moving stock.
- Rows without a customer identifier remain in sales totals, but are excluded from customer-repeat metrics.

## Architecture

- `notebooks/01_eda_and_cleaning.ipynb`: confirms the source schema, cleans transactions, writes `data/cleaned_retail.csv`, and saves nine EDA charts under `notebooks/charts/`.
- `notebooks/02_ml_model.ipynb`: aggregates product-month sales, builds calendar-month lag features, uses a chronological 80/20 split, compares a naive baseline with linear regression, and writes model artifacts.
- `backend/prepare_data.py`: converts the cleaned CSV to category-encoded, Zstandard-compressed Parquet for low-memory API loading.
- `backend/data/cleaned_retail.parquet`: deployable dataset artifact; kept in Git and loaded directly by FastAPI.
- `backend/main.py`: FastAPI analytics, prediction, and chat endpoints; it keeps Parquet dictionary columns Arrow-backed, applies date/country filters in one pass, and allows one data-heavy request at a time to bound RAM.
- `backend/rag.py`: local LangChain-compatible embeddings and FAISS document retrieval; knowledge answers quote retrieved source excerpts rather than inventing unsupported facts. This is extractive retrieval, not a generative LLM: it has no chat prompt to tune and is not trained when the retrieval behavior changes.
- `knowledge_base/`: data dictionary, KPI definitions, inventory guidance, and pricing guidance.
- `frontend/`: React/Vite dashboard with Recharts and Tailwind.

## Local setup

### 1. Prepare data and model artifacts

Create a Python environment, install analysis dependencies, and run the notebooks from the repository root:

```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install pandas numpy matplotlib seaborn scikit-learn==1.7.2 joblib ipykernel jupyter
jupyter notebook
```

Run `01_eda_and_cleaning.ipynb` first, then `02_ml_model.ipynb`, then prepare the compact API dataset:

```powershell
python backend\prepare_data.py
```

The original CSV and `data/cleaned_retail.csv` remain ignored by Git. The deployment Parquet file is stored in `backend/data/` and must remain below 25 MiB.

### 2. Start the API

```powershell
python -m pip install -r backend\requirements.txt
cd backend
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

At startup the API loads the compact Parquet dataset from `backend/data/` and the model from `backend/models/`, then loads or builds the local FAISS index from `knowledge_base/`. `FRONTEND_URL` accepts one or more comma-separated origins; localhost Vite and port 3000 origins are allowed by default.

### 3. Start the dashboard

In another terminal:

```powershell
cd frontend
npm install
npm run dev
```

The app reads `VITE_API_URL` at build time and defaults to `http://localhost:8000`. Copy `.env.example` to `.env` and adjust the API URL if needed. Vite uses the default local development port 5173.

The Render blueprint defines both the API and the static dashboard. Sync `render.yaml` in Render to create or update both services; the dashboard build receives the API URL automatically.

## Docker

Run from the repository root after producing `data/cleaned_retail.csv` and model artifacts:

```powershell
docker build -f backend\Dockerfile -t stockpulse-lite .
docker run --rm -p 8000:8000 -e PORT=8000 -e FRONTEND_URL=http://localhost:5173 stockpulse-lite
```

The Docker image contains `backend/data/`, `backend/models/`, and `backend/faiss_index/`, not the original Kaggle CSV. If the FAISS index files are absent, the vector index is built locally from the included knowledge files on first startup.

## API

Interactive API documentation is available at `http://localhost:8000/docs`.

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/api/health` | Readiness status and loaded row count |
| `GET` | `/api/kpis` | Revenue, invoices, units, AOV, active identified customers |
| `GET` | `/api/trends` | Monthly revenue and invoice volume |
| `GET` | `/api/products` | Searchable/sortable product list, top products, and low-revenue watchlist |
| `GET` | `/api/products/export` | Filtered product summary as CSV |
| `GET` | `/api/countries` | Country sales summary |
| `GET` | `/api/customers` | Repeat-purchase rate and order-value summary |
| `POST` | `/api/predict` | Monthly revenue estimate from historical sales features |
| `POST` | `/api/chat` | Dataset analytics routing or grounded knowledge retrieval |

Date/country filters are available where meaningful. The product list supports `search`, `sort_by`, `order`, `limit`, and `offset`. Prediction input is JSON with `prev_month_revenue`, `prev_2_month_revenue`, `prev_month_quantity`, and `month_number`.

## Model evaluation

The saved evaluation below uses the latest five calendar months as a chronological test set (80% earlier months for training). These metrics are recalculated by the notebook; they are not a performance guarantee.

| Model | MAE | RMSE | R² |
|---|---:|---:|---:|
| Previous-month naive baseline | 138.20 | 608.76 | 0.3964 |
| Linear Regression | 153.56 | 540.60 | 0.5240 |

The test period is August–December 2011. The model uses prior-month revenue, two-month-prior revenue, prior-month quantity, and calendar month number. It does not model stock availability, cost, profit, promotion, or external events.

## Validation

Both notebooks have been executed: the cleaning notebook generated the 1,007,913-row cleaned dataset and nine charts, and the forecasting notebook saved its pipeline and chronological holdout metrics. All API routes were exercised, including CSV export, filtered responses, prediction, both chat paths, and invalid-date validation. The React production build succeeds, and browser checks confirmed the six pages render, live data loads, prediction metrics and citations appear, and the browser console has no errors.

## Screenshots and deployment

- Dashboard screenshot: _add screenshot here_
- Live frontend URL (Render): _add URL here_
- Live backend URL (Render): _add URL here_
