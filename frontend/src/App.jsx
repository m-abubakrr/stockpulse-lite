import { useEffect, useState } from "react";
import {
  Activity, ArrowDownToLine, BarChart3, BookOpen, Boxes, BrainCircuit,
  ChevronDown, CircleHelp, Compass, Database, Globe2, LayoutDashboard,
  LoaderCircle, Menu, MessageCircle, RefreshCw, Search, Send, Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  Area, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis, BarChart, Bar,
} from "recharts";

const defaultApiUrl = typeof window !== "undefined"
  && ["localhost", "127.0.0.1"].includes(window.location.hostname)
  ? "http://localhost:8000"
  : "https://stockpulse-lite-api.onrender.com";
const API_URL = (import.meta.env.VITE_API_URL || defaultApiUrl).replace(/\/$/, "");
const NAV_ITEMS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "explore", label: "Explore Data & Products", icon: Compass },
  { id: "eda", label: "EDA & Insights", icon: BarChart3 },
  { id: "predictions", label: "Predictions", icon: TrendingUp },
  { id: "assistant", label: "AI Knowledge Assistant", icon: BrainCircuit },
  { id: "about", label: "About & Methodology", icon: BookOpen },
];
const COLORS = ["#38bdf8", "#60a5fa", "#94a3b8", "#7dd3fc", "#64748b", "#cbd5e1"];

function queryString(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") search.set(key, value);
  });
  return search.toString();
}

async function request(path, options) {
  const response = await fetch(`${API_URL}${path}`, options);
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      message = body.detail || message;
    } catch {
      // Keep the HTTP status when the server does not return JSON.
    }
    throw new Error(message);
  }
  return response;
}

function useResource(path, enabled = true) {
  const [state, setState] = useState({ data: null, loading: Boolean(enabled), error: "" });
  useEffect(() => {
    let active = true;
    if (!enabled) {
      setState({ data: null, loading: false, error: "" });
      return () => { active = false; };
    }
    setState((old) => ({ ...old, loading: true, error: "" }));
    request(path)
      .then((response) => response.json())
      .then((data) => { if (active) setState({ data, loading: false, error: "" }); })
      .catch((error) => { if (active) setState({ data: null, loading: false, error: error.message }); });
    return () => { active = false; };
  }, [path, enabled]);
  return state;
}

function useFilters() {
  const [filters, setFilters] = useState({ start_date: "", end_date: "", country: "" });
  const dateQuery = queryString({ start_date: filters.start_date, end_date: filters.end_date });
  const countryResource = useResource(`/api/countries${dateQuery ? `?${dateQuery}` : ""}`);
  const countries = countryResource.data?.countries || [];
  const filteredQuery = queryString(filters);
  return { filters, setFilters, query: filteredQuery, countries, countriesLoading: countryResource.loading };
}

const fmtCurrency = (value, fractionDigits = 0) => new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
  minimumFractionDigits: fractionDigits,
  maximumFractionDigits: fractionDigits,
}).format(Number(value || 0));
const fmtNumber = (value) => new Intl.NumberFormat().format(Number(value || 0));
const fmtPercent = (value) => `${(Number(value || 0) * 100).toFixed(1)}%`;
const localDateString = (date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const sparklinePath = (values) => {
  const series = values.map(Number).filter(Number.isFinite);
  if (!series.length) return "M0 24 L96 24";
  const min = Math.min(...series);
  const range = Math.max(...series) - min || 1;
  return series.map((value, index) => {
    const x = series.length === 1 ? 48 : (index / (series.length - 1)) * 96;
    const y = 26 - ((value - min) / range) * 21;
    return `${index ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(" ");
};

function ErrorState({ message, onRetry }) {
  return (
    <div className="error-state" role="alert">
      <div className="error-icon"><CircleHelp size={18} /></div>
      <div><strong>Couldn’t load this data</strong><p>{message}</p></div>
      {onRetry && <button className="icon-button retry-button" onClick={onRetry} aria-label="Retry"><RefreshCw size={16} /></button>}
    </div>
  );
}

function Loading({ label = "Loading live data…" }) {
  return <div className="loading-state"><LoaderCircle className="spin" size={18} /> {label}</div>;
}

function Panel({ title, subtitle, action, children, className = "" }) {
  return (
    <section className={`panel ${className}`}>
      {(title || action) && <div className="panel-heading">
        <div>{title && <h2>{title}</h2>}{subtitle && <p>{subtitle}</p>}</div>
        {action}
      </div>}
      {children}
    </section>
  );
}

function MetricCard({ title, value, caption, badge, sparkline }) {
  return (
    <div className="metric-card">
      <div className="metric-top"><span>{title}</span><span className="metric-badge" title="Change vs previous month">{badge}</span></div>
      <strong className="metric-value">{value}</strong>
      <span className="metric-caption">{caption}</span>
      <svg className="metric-sparkline" viewBox="0 0 96 30" aria-hidden="true">
        <defs><linearGradient id={`spark-${title.replace(/\W/g, "")}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity=".22" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
        </linearGradient></defs>
        <path d={`${sparkline} L96 30 L0 30 Z`} fill={`url(#spark-${title.replace(/\W/g, "")})`} />
        <path d={sparkline} fill="none" stroke="#38bdf8" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

function PageTitle({ eyebrow, title, description, right }) {
  return <div className="page-title">
    <div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>
    {right && <div className="page-title-right">{right}</div>}
  </div>;
}

function FilterBar({ filters, setFilters, countries, countriesLoading, onExport, exportLoading, exportError, showExport }) {
  const setRange = (preset) => {
    if (preset === "all") {
      setFilters((current) => ({ ...current, start_date: "", end_date: "" }));
      return;
    }
    const today = new Date();
    const end = localDateString(today);
    const start = preset === "ytd"
      ? `${today.getFullYear()}-01-01`
      : localDateString(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 89));
    setFilters((current) => ({ ...current, start_date: start, end_date: end }));
  };
  const today = new Date();
  const preset = !filters.start_date && !filters.end_date ? "all"
    : filters.start_date === `${today.getFullYear()}-01-01` && filters.end_date === localDateString(today) ? "ytd"
      : filters.start_date === localDateString(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 89)) && filters.end_date === localDateString(today) ? "90d"
        : "";
  return (
    <>
    <div className="filter-bar">
      <div className="segmented-control date-presets" aria-label="Date range">
        <button className={preset === "90d" ? "selected" : ""} onClick={() => setRange("90d")} aria-pressed={preset === "90d"}>Last 90d</button>
        <button className={preset === "ytd" ? "selected" : ""} onClick={() => setRange("ytd")} aria-pressed={preset === "ytd"}>YTD</button>
        <button className={preset === "all" ? "selected" : ""} onClick={() => setRange("all")} aria-pressed={preset === "all"}>All</button>
      </div>
      <label className="filter-field custom-date"><span>From</span><input aria-label="Start date" type="date" value={filters.start_date} onChange={(e) => setFilters((f) => ({ ...f, start_date: e.target.value }))} /></label>
      <label className="filter-field custom-date"><span>To</span><input aria-label="End date" type="date" value={filters.end_date} onChange={(e) => setFilters((f) => ({ ...f, end_date: e.target.value }))} /></label>
      <label className="filter-field country-field"><span className="country-label">Country</span><span className="select-wrap"><select value={filters.country} onChange={(e) => setFilters((f) => ({ ...f, country: e.target.value }))} aria-label="Country filter">
        <option value="">All countries</option>
        {countries.map((country) => <option key={country.Country} value={country.Country}>{country.Country}</option>)}
      </select><ChevronDown size={14} /></span></label>
      {countriesLoading && <span className="filter-refresh"><LoaderCircle size={13} className="spin" /></span>}
      {showExport && <button className="button button-outline export-button" onClick={onExport} disabled={exportLoading}>{exportLoading ? <LoaderCircle size={15} className="spin" /> : <ArrowDownToLine size={15} />}{exportLoading ? "Preparing…" : "Export CSV"}</button>}
    </div>
    {showExport && exportError && <div className="filter-export-error"><ErrorState message={`Could not export products: ${exportError}`} /></div>}
    </>
  );
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const title = /^\d{4}-\d{2}$/.test(label)
    ? new Date(`${label}-01T00:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" })
    : label;
  const items = payload.filter((item, index) => payload.findIndex((entry) => entry.dataKey === item.dataKey) === index);
  return <div className="chart-tooltip"><strong>{title}</strong>{items.map((item) => <div key={item.dataKey} className="tooltip-line"><i style={{ background: item.color }} />{item.name}: <b>{item.dataKey === "orders" ? fmtNumber(item.value) : fmtCurrency(item.value)}</b></div>)}</div>;
}

function RevenueChart({ trends, loading, error }) {
  const [showRevenue, setShowRevenue] = useState(true);
  const [showOrders, setShowOrders] = useState(true);
  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} />;
  if (!trends.length) return <div className="empty-state">No monthly sales found for these filters.</div>;
  return <><div className="chart-controls">
    <div className="segmented-control">
      <button className={showRevenue ? "selected" : ""} onClick={() => setShowRevenue((value) => !value)} aria-pressed={showRevenue}>Revenue (£)</button>
      <button className={showOrders ? "selected" : ""} onClick={() => setShowOrders((value) => !value)} aria-pressed={showOrders}>Orders</button>
    </div>
    <div className="segmented-control">
      <button className="selected" aria-pressed="true">Monthly</button>
      <button disabled title="Daily trends are not available from the current API">Daily</button>
    </div>
  </div><div className="chart-wrap"><ResponsiveContainer width="100%" height="100%">
    <LineChart data={trends} margin={{ top: 8, right: 12, left: -12, bottom: 2 }}>
      <defs><linearGradient id="revenueGradient" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#38bdf8" stopOpacity=".16" /><stop offset="100%" stopColor="#38bdf8" stopOpacity="0" /></linearGradient></defs>
      <CartesianGrid stroke="rgba(255,255,255,.04)" strokeDasharray="3 5" vertical={false} />
      <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fill: "#94a3b8", fontSize: 11 }} />
      <YAxis yAxisId="revenue" tickLine={false} axisLine={false} tick={{ fill: "#94a3b8", fontSize: 11 }} tickFormatter={(value) => value >= 1000000 ? `${(value / 1000000).toFixed(1)}m` : value >= 1000 ? `${Math.round(value / 1000)}k` : value} hide={!showRevenue} />
      <Tooltip content={<ChartTooltip />} cursor={{ stroke: "rgba(255,255,255,.18)", strokeDasharray: "3 4" }} />
      {showRevenue && <Area yAxisId="revenue" type="monotone" dataKey="revenue" name="Revenue" stroke="none" fill="url(#revenueGradient)" />}
      {showRevenue && <Line yAxisId="revenue" type="monotone" dataKey="revenue" name="Revenue" stroke="#38bdf8" strokeWidth={2} dot={false} activeDot={{ r: 4, fill: "#38bdf8", stroke: "#06080c", strokeWidth: 2 }} />}
      {showOrders && <Line yAxisId="orders" type="monotone" dataKey="orders" name="Orders" stroke="#94a3b8" strokeWidth={1.5} dot={false} activeDot={{ r: 3, fill: "#94a3b8", stroke: "#06080c", strokeWidth: 2 }} />}
      <YAxis yAxisId="orders" orientation="right" tickLine={false} axisLine={false} width={34} tick={{ fill: "#94a3b8", fontSize: 10 }} hide={!showOrders} />
    </LineChart>
  </ResponsiveContainer></div></>;
}

function Overview({ query, setFilters, onAskAI }) {
  const suffix = query ? `?${query}` : "";
  const kpis = useResource(`/api/kpis${suffix}`);
  const trends = useResource(`/api/trends${suffix}`);
  const countryData = useResource(`/api/countries${suffix}`);
  const products = useResource(`/api/products?${query ? `${query}&` : ""}limit=6&sort_by=Revenue&order=desc`);
  const reload = () => window.dispatchEvent(new Event("stockpulse-refresh"));
  const monthlyTrends = trends.data?.trends || [];
  const monthlyChange = (selectValue) => {
    if (monthlyTrends.length < 2) return "—";
    const previous = Number(selectValue(monthlyTrends[monthlyTrends.length - 2]));
    const current = Number(selectValue(monthlyTrends[monthlyTrends.length - 1]));
    if (!Number.isFinite(previous) || !Number.isFinite(current) || previous === 0) return "—";
    const change = ((current - previous) / Math.abs(previous)) * 100;
    return `${change > 0 ? "+" : ""}${change.toFixed(1)}%`;
  };
  const monthlyAov = (item) => item.orders ? item.revenue / item.orders : 0;
  const metrics = [
    { title: "Total revenue", value: fmtCurrency(kpis.data?.total_revenue), caption: "Recorded sales in selected period", badge: monthlyChange((item) => item.revenue), sparkline: sparklinePath(monthlyTrends.map((item) => item.revenue)) },
    { title: "Orders", value: fmtNumber(kpis.data?.total_orders), caption: "Distinct invoices", badge: monthlyChange((item) => item.orders), sparkline: sparklinePath(monthlyTrends.map((item) => item.orders)) },
    { title: "Units sold", value: fmtNumber(kpis.data?.units_sold), caption: "Total quantity purchased", badge: monthlyChange((item) => item.units_sold), sparkline: sparklinePath(monthlyTrends.map((item) => item.units_sold)) },
    { title: "Average order value", value: fmtCurrency(kpis.data?.aov, 2), caption: `${fmtNumber(kpis.data?.active_customers)} active customers`, badge: monthlyChange(monthlyAov), sparkline: sparklinePath(monthlyTrends.map(monthlyAov)) },
  ];
  const [marketMetric, setMarketMetric] = useState("revenue");
  const marketCountries = [...(countryData.data?.countries || [])].sort((a, b) => b[marketMetric] - a[marketMetric]).slice(0, 5);
  const marketTotal = (countryData.data?.countries || []).reduce((sum, item) => sum + Number(item[marketMetric] || 0), 0) || 1;
  const leadingCountry = marketCountries[0];
  const peakMonth = (trends.data?.trends || []).reduce((best, item) => !best || item.revenue > best.revenue ? item : best, null);
  return <>
    <PageTitle eyebrow="YOUR BUSINESS, IN FOCUS" title="Overview" description="A clear pulse on retail performance, grounded in your sales data." />
    {kpis.error ? <ErrorState message={kpis.error} onRetry={reload} /> : kpis.loading ? <div className="metric-grid">{metrics.map((m) => <div className="metric-card metric-loading" key={m.title}><Loading label="Loading metric…" /></div>)}</div> :
      <div className="metric-grid">{metrics.map((metric) => <MetricCard key={metric.title} {...metric} />)}</div>}
    <div className="dashboard-grid overview-grid">
      <Panel title="Revenue & order trends" subtitle="Monthly performance across your selected date range" className="trend-panel">
        <RevenueChart trends={trends.data?.trends || []} loading={trends.loading} error={trends.error} />
      </Panel>
      <Panel title="Top markets" subtitle={marketMetric === "revenue" ? "Revenue by country" : "Orders by country"} className="market-panel" action={<div className="segmented-control compact-segment"><button className={marketMetric === "revenue" ? "selected" : ""} onClick={() => setMarketMetric("revenue")}>By Revenue</button><button className={marketMetric === "orders" ? "selected" : ""} onClick={() => setMarketMetric("orders")}>By Orders</button></div>}>
        {countryData.loading ? <Loading /> : countryData.error ? <ErrorState message={countryData.error} /> :
          <div className="rank-list">{marketCountries.map((country, index) => {
            const amount = Number(country[marketMetric] || 0);
            const share = amount / marketTotal;
            return <button className="rank-row" key={country.Country} onClick={() => setFilters((current) => ({ ...current, country: country.Country }))} aria-label={`Filter by ${country.Country}`}>
              <span className="rank-index">{String(index + 1).padStart(2, "0")}</span>
              <span className="rank-main"><span className="rank-label"><strong>{country.Country}</strong><span>{marketMetric === "revenue" ? fmtCurrency(amount) : fmtNumber(amount)}</span><em>{fmtPercent(share)}</em></span><span className="rank-track"><i style={{ width: `${Math.max(3, share * 100)}%` }} /></span></span>
            </button>;
          })}{!marketCountries.length && <div className="empty-state">No country sales in this period.</div>}</div>}
      </Panel>
    </div>
    <div className="insight-assistant-bar"><span className="insight-spark"><Sparkles size={17} /></span><p>{leadingCountry ? <><strong>{leadingCountry.Country}</strong> is the leading market{marketMetric === "revenue" ? ` with ${fmtCurrency(leadingCountry.revenue)} in revenue` : ` with ${fmtNumber(leadingCountry.orders)} orders`}{peakMonth ? `; ${peakMonth.month} was the strongest month.` : "."}</> : "Explore your retail performance and ask questions about the data."}</p><button onClick={onAskAI}>Ask AI Assistant <span>→</span></button></div>
    <Panel title="Products leading the way" subtitle="Highest revenue products in the selected data" action={<span className="subtle-link">Explore all products <span>↗</span></span>}>
      <ProductTable products={products.data?.products || []} loading={products.loading} error={products.error} compact />
    </Panel>
  </>;
}

function ProductTable({ products, loading, error, compact = false, onSort, sortBy, order }) {
  if (loading) return <Loading label="Loading products…" />;
  if (error) return <ErrorState message={error} />;
  if (!products.length) return <div className="empty-state">No products match the current filters.</div>;
  const headers = [["Description", "Product"], ["StockCode", "Code"], ["Revenue", "Revenue"], ["Quantity", "Units"], ["Orders", "Orders"]];
  return <div className="table-scroll"><table><thead><tr>{headers.map(([key, label]) => <th key={key} className={key === "Description" ? "product-name-col" : ""}>{onSort ? <button className="sort-button" onClick={() => onSort(key)}>{label}{sortBy === key ? <span>{order === "desc" ? " ↓" : " ↑"}</span> : ""}</button> : label}</th>)}</tr></thead>
    <tbody>{products.map((product) => <tr key={product.StockCode}><td className="product-name-cell"><strong title={product.Description}>{product.Description || "Unspecified product"}</strong>{compact && <span>{product.StockCode}</span>}</td><td><span className="code-pill">{product.StockCode}</span></td><td className="table-money">{fmtCurrency(product.Revenue)}</td><td>{fmtNumber(product.Quantity)}</td><td>{fmtNumber(product.Orders)}</td></tr>)}</tbody>
  </table></div>;
}

function Explore({ query, initialSearch = "" }) {
  const [search, setSearch] = useState(initialSearch);
  const [sortBy, setSortBy] = useState("Revenue");
  const [order, setOrder] = useState("desc");
  const [offset, setOffset] = useState(0);
  const [exportLoading, setExportLoading] = useState(false);
  const [exportError, setExportError] = useState("");
  useEffect(() => { if (initialSearch) setSearch(initialSearch); }, [initialSearch]);
  const limit = 12;
  const params = queryString({ ...Object.fromEntries(new URLSearchParams(query)), search, sort_by: sortBy, order, limit, offset });
  const resource = useResource(`/api/products?${params}`);
  const countries = useResource(`/api/countries${query ? `?${query}` : ""}`);
  const runSort = (field) => { setSortBy(field); setOrder((current) => sortBy === field && current === "desc" ? "asc" : "desc"); setOffset(0); };
  const exportCsv = async () => {
    setExportLoading(true);
    setExportError("");
    try {
      const exportParams = queryString({ ...Object.fromEntries(new URLSearchParams(query)), search });
      const response = await request(`/api/products/export${exportParams ? `?${exportParams}` : ""}`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "stockpulse_products.csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (error) { setExportError(error.message); }
    finally { setExportLoading(false); }
  };
  return <>
    <PageTitle eyebrow="PRODUCT EXPLORER" title="Explore your catalog" description="Search, compare, and export product performance across the selected sales data." />
    <Panel title="Product performance" subtitle={`${fmtNumber(resource.data?.total)} matching products`} action={<button className="button button-outline" onClick={exportCsv} disabled={exportLoading}>{exportLoading ? <LoaderCircle size={15} className="spin" /> : <ArrowDownToLine size={16} />} {exportLoading ? "Preparing…" : "Download CSV"}</button>}>
      <div className="table-toolbar"><label className="search-box"><Search size={16} /><input placeholder="Search products or codes…" value={search} onChange={(e) => { setSearch(e.target.value); setOffset(0); }} aria-label="Search products" /><kbd>⌘ K</kbd></label><span className="toolbar-note">Sorted by {sortBy.toLowerCase()} · {order === "desc" ? "highest first" : "lowest first"}</span></div>
      {exportError && <ErrorState message={`Could not export products: ${exportError}`} />}
      <ProductTable products={resource.data?.products || []} loading={resource.loading} error={resource.error} onSort={runSort} sortBy={sortBy} order={order} />
      <div className="table-footer"><span>Showing {resource.data?.total ? offset + 1 : 0}–{Math.min(offset + limit, resource.data?.total || 0)} of {fmtNumber(resource.data?.total)} products</span><div className="pagination"><button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - limit))}>Previous</button><button disabled={offset + limit >= (resource.data?.total || 0)} onClick={() => setOffset(offset + limit)}>Next</button></div></div>
    </Panel>
    <div className="dashboard-grid">
      <Panel title="Top products by revenue" subtitle="Highest historical revenue in the selected data">
        {resource.loading ? <Loading /> : resource.error ? <ErrorState message={resource.error} /> : <ProductRevenueChart items={resource.data?.top_products || []} />}
      </Panel>
      <Panel title="Lowest-revenue products" subtitle="Sales watchlist, not a stock-on-hand measure">
        {resource.loading ? <Loading /> : resource.error ? <ErrorState message={resource.error} /> : <ProductRevenueChart items={resource.data?.low_performing || []} />}
      </Panel>
    </div>
    <Panel title="Country comparison" subtitle="Revenue by country in the selected period">
      {countries.loading ? <Loading /> : countries.error ? <ErrorState message={countries.error} /> : <CountryRevenueChart countries={countries.data?.countries || []} />}
    </Panel>
  </>;
}

function ProductRankPanel({ title, subtitle, items, loading, error }) {
  return <Panel title={title} subtitle={subtitle}>{loading ? <Loading /> : error ? <ErrorState message={error} /> :
    <div className="mini-product-list">{items.slice(0, 5).map((item, index) => <div className="mini-product" key={item.StockCode}><span className="mini-product-num">{String(index + 1).padStart(2, "0")}</span><div><strong>{item.Description || "Unspecified product"}</strong><span>{item.StockCode}</span></div><b>{fmtCurrency(item.Revenue)}</b></div>)}</div>}</Panel>;
}

function ProductRevenueChart({ items }) {
  const chartItems = items.slice(0, 8).reverse();
  if (!chartItems.length) return <div className="empty-state">No product sales in this period.</div>;
  return <div className="chart-wrap medium-chart"><ResponsiveContainer width="100%" height="100%">
    <BarChart data={chartItems} layout="vertical" margin={{ top: 4, right: 12, bottom: 4, left: 4 }}>
      <CartesianGrid stroke="rgba(255,255,255,.04)" horizontal={false} />
      <XAxis type="number" tickLine={false} axisLine={false} tick={{ fill: "#94a3b8", fontSize: 10 }} tickFormatter={(value) => fmtNumber(value)} />
      <YAxis type="category" dataKey="Description" width={142} tickLine={false} axisLine={false} tick={{ fill: "#94a3b8", fontSize: 9 }} tickFormatter={(value) => value.length > 22 ? `${value.slice(0, 21)}…` : value} />
      <Tooltip content={<ChartTooltip />} />
      <Bar dataKey="Revenue" name="Revenue" fill="#38bdf8" radius={[0, 4, 4, 0]} />
    </BarChart>
  </ResponsiveContainer></div>;
}

function CountryRevenueChart({ countries }) {
  const rows = countries.slice(0, 8);
  if (!rows.length) return <div className="empty-state">No country sales in this period.</div>;
  return <div className="chart-wrap medium-chart"><ResponsiveContainer width="100%" height="100%">
    <BarChart data={rows} margin={{ top: 8, right: 12, left: -12, bottom: 34 }}>
      <CartesianGrid stroke="rgba(255,255,255,.04)" vertical={false} />
      <XAxis dataKey="Country" angle={-25} textAnchor="end" interval={0} tickLine={false} axisLine={false} tick={{ fill: "#94a3b8", fontSize: 9 }} />
      <YAxis tickLine={false} axisLine={false} tick={{ fill: "#94a3b8", fontSize: 10 }} tickFormatter={(value) => fmtNumber(value)} />
      <Tooltip content={<ChartTooltip />} />
      <Bar dataKey="revenue" name="Revenue" fill="#60a5fa" radius={[4, 4, 0, 0]} />
    </BarChart>
  </ResponsiveContainer></div>;
}

function Eda({ query }) {
  const suffix = query ? `?${query}` : "";
  const trends = useResource(`/api/trends${suffix}`);
  const countries = useResource(`/api/countries${suffix}`);
  const customers = useResource(`/api/customers${suffix}`);
  const products = useResource(`/api/products?${query ? `${query}&` : ""}limit=8&sort_by=Revenue&order=desc`);
  const countryRows = countries.data?.countries || [];
  const scatterRows = countryRows.slice(0, 7).map((item) => ({ name: item.Country, revenue: item.revenue, orders: item.orders }));
  const customerStats = customers.data;
  const topCountry = countryRows[0];
  const peakMonth = (trends.data?.trends || []).reduce((best, item) => !best || item.revenue > best.revenue ? item : best, null);
  return <>
    <PageTitle eyebrow="DISCOVERY & ANALYSIS" title="EDA & insights" description="Explore the patterns behind sales, markets, and customer behavior." />
    <div className="dashboard-grid">
      <Panel title="Revenue by month" subtitle="Sales movement over time" className="wide-panel"><RevenueChart trends={trends.data?.trends || []} loading={trends.loading} error={trends.error} /></Panel>
      <Panel title="Customer behavior" subtitle="Identified customers only">
        {customers.loading ? <Loading /> : customers.error ? <ErrorState message={customers.error} /> : customerStats &&
          <><div className="customer-highlight"><span className="highlight-icon"><Globe2 size={19} /></span><div><strong>{fmtPercent(customerStats.repeat_purchase_rate)}</strong><span>repeat purchase rate</span></div></div>
            <div className="customer-breakdown"><div><span>Identified customers</span><b>{fmtNumber(customerStats.identified_customers)}</b></div><div><span>Repeat customers</span><b>{fmtNumber(customerStats.repeat_customers)}</b></div><div><span>One-time customers</span><b>{fmtNumber(customerStats.one_time_customers)}</b></div><div><span>Median order value</span><b>{fmtCurrency(customerStats.median_order_value)}</b></div></div>
            <p className="data-note">{customerStats.note}</p></>}
      </Panel>
    </div>
    <Panel title="Key findings" subtitle="Computed from the current date and country filters">
      {customers.loading || countries.loading || trends.loading ? <Loading /> : customers.error || countries.error || trends.error ? <ErrorState message={customers.error || countries.error || trends.error} /> :
        <div className="insight-list">
          <p>{topCountry ? <><strong>{topCountry.Country}</strong> leads the selected countries with {fmtCurrency(topCountry.revenue)} in revenue.</> : "No country sales are available for this selection."}</p>
          <p>{peakMonth ? <><strong>{peakMonth.month}</strong> is the highest-revenue month in the selected period ({fmtCurrency(peakMonth.revenue)}).</> : "No monthly sales are available for this selection."}</p>
          <p>Identified customers have a <strong>{fmtPercent(customerStats?.repeat_purchase_rate)}</strong> repeat-purchase rate; records without a customer ID are excluded.</p>
        </div>}
    </Panel>
    <div className="dashboard-grid">
      <Panel title="Market comparison" subtitle="Revenue and order volume by leading countries">
        {countries.loading ? <Loading /> : countries.error ? <ErrorState message={countries.error} /> : !scatterRows.length ? <div className="empty-state">No markets to compare.</div> :
          <div className="chart-wrap medium-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={scatterRows} margin={{ top: 8, right: 8, left: -12, bottom: 38 }}>
            <CartesianGrid stroke="rgba(255,255,255,.04)" vertical={false} /><XAxis dataKey="name" angle={-30} textAnchor="end" interval={0} tickLine={false} axisLine={false} tick={{ fill: "#94a3b8", fontSize: 10 }} />
            <YAxis tickLine={false} axisLine={false} tick={{ fill: "#94a3b8", fontSize: 10 }} tickFormatter={(v) => v >= 1000000 ? `${(v / 1000000).toFixed(1)}m` : `${Math.round(v / 1000)}k`} />
            <Tooltip content={<ChartTooltip />} /><Bar dataKey="revenue" name="Revenue" fill="#38bdf8" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>}
      </Panel>
      <Panel title="Revenue mix" subtitle="Share among the leading markets">
        {countries.loading ? <Loading /> : countries.error ? <ErrorState message={countries.error} /> : !scatterRows.length ? <div className="empty-state">No sales data to display.</div> :
          <div className="donut-layout"><div className="donut-chart"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={scatterRows} dataKey="revenue" nameKey="name" innerRadius={55} outerRadius={83} paddingAngle={2} stroke="none">{scatterRows.map((entry, index) => <Cell key={entry.name} fill={COLORS[index % COLORS.length]} />)}</Pie><Tooltip formatter={(value) => fmtCurrency(value)} /></PieChart></ResponsiveContainer></div>
            <div className="legend-list">{scatterRows.slice(0, 5).map((item, index) => <div key={item.name}><i style={{ background: COLORS[index % COLORS.length] }} /><span>{item.name}</span><b>{fmtCurrency(item.revenue)}</b></div>)}</div></div>}
      </Panel>
    </div>
    <Panel title="Low-Performing Product Watchlist" subtitle="Lowest historical revenue products; this is not an inventory-on-hand measure">
      {products.error ? <ErrorState message={products.error} /> : products.loading ? <Loading /> :
        <><div className="mini-product-list">{(products.data?.low_performing || []).slice(0, 8).map((item, index) => <div className="mini-product" key={item.StockCode}><span className="mini-product-num">{String(index + 1).padStart(2, "0")}</span><div><strong>{item.Description || "Unspecified product"}</strong><span>{item.StockCode}</span></div><b>{fmtCurrency(item.Revenue)}</b></div>)}</div><p className="data-note">Low sales do not establish stock availability, inventory turnover, or excess inventory.</p></>}
    </Panel>
    <Panel title="Product performance snapshot" subtitle="Revenue leaders in this selection"><ProductTable products={products.data?.products || []} loading={products.loading} error={products.error} compact /></Panel>
  </>;
}

function Predictions() {
  const [form, setForm] = useState({ prev_month_revenue: "", prev_2_month_revenue: "", prev_month_quantity: "", month_number: "1" });
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const update = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    setLoading(true); setError(""); setResult(null);
    try {
      const response = await request("/api/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prev_month_revenue: Number(form.prev_month_revenue),
          prev_2_month_revenue: Number(form.prev_2_month_revenue),
          prev_month_quantity: Number(form.prev_month_quantity),
          month_number: Number(form.month_number),
        }),
      });
      setResult(await response.json());
    } catch (requestError) {
      setError(requestError.message);
    } finally { setLoading(false); }
  };
  return <>
    <PageTitle eyebrow="FORECASTING STUDIO" title="Revenue predictions" description="Estimate next-month revenue from recent sales patterns. Use recent monthly totals as model inputs." />
    <div className="prediction-layout">
      <Panel title="Prediction inputs" subtitle="Enter historical monthly values to generate an estimate">
        <form className="prediction-form" onSubmit={submit}>
          <label>Previous month revenue (recorded units) <input required min="0" step="0.01" type="number" value={form.prev_month_revenue} onChange={update("prev_month_revenue")} placeholder="e.g. 125000" /></label>
          <label>Revenue two months ago (recorded units) <input required min="0" step="0.01" type="number" value={form.prev_2_month_revenue} onChange={update("prev_2_month_revenue")} placeholder="e.g. 118000" /></label>
          <label>Previous month units sold <input required min="0" step="1" type="number" value={form.prev_month_quantity} onChange={update("prev_month_quantity")} placeholder="e.g. 24000" /></label>
          <label>Target month <select value={form.month_number} onChange={update("month_number")}>{["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"].map((month, index) => <option key={month} value={index + 1}>{month}</option>)}</select></label>
          <button className="button button-primary prediction-submit" disabled={loading}>{loading ? <><LoaderCircle size={16} className="spin" /> Calculating…</> : <><Sparkles size={16} /> Generate estimate</>}</button>
        </form>
        {error && <ErrorState message={error} />}
        {result && <div className="prediction-result"><div className="result-label"><span className="result-spark"><Sparkles size={15} /></span> Estimated revenue (recorded units)</div><strong>{fmtCurrency(result.estimated_revenue)}</strong><span className="result-footnote">For {["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][Number(form.month_number) - 1]}, based on your inputs</span></div>}
      </Panel>
      <div className="prediction-side">
        <Panel title="Model performance" subtitle="Evaluation metrics from the trained model">
          {!result ? <div className="metric-placeholder"><div className="placeholder-symbol"><Activity size={21} /></div><p>Submit a prediction to load the model’s evaluation metrics.</p></div> :
            <><div className="model-metrics">{["baseline", "linear_regression"].map((model) => <div key={model}><span>{model === "baseline" ? "Naive baseline" : "Linear regression"}</span><b>MAE {Number(result.metrics?.[model]?.mae || 0).toFixed(2)}</b><b>RMSE {Number(result.metrics?.[model]?.rmse || 0).toFixed(2)}</b><b>R² {Number(result.metrics?.[model]?.r2 || 0).toFixed(3)}</b></div>)}</div><p className="data-note">Holdout: {result.metrics?.test_month_start} to {result.metrics?.test_month_end}</p></>}
        </Panel>
        <div className="limitation-card"><div className="limitation-heading"><span><CircleHelp size={16} /></span><strong>Keep in mind</strong></div><p>{result?.limitations || "This is a historical sales-only estimate. The model does not account for stock availability, cost, profit, promotions, or external events."}</p></div>
      </div>
    </div>
    <div className="prediction-disclaimer"><span>ⓘ</span><p><strong>Decision support, not a guarantee.</strong> Forecasts are estimates derived from historical patterns and should be considered alongside operational context.</p></div>
  </>;
}

function Assistant({ initialQuestion = "" }) {
  const [question, setQuestion] = useState(initialQuestion);
  const [messages, setMessages] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { if (initialQuestion) setQuestion(initialQuestion); }, [initialQuestion]);
  const prompts = [
    "Which products generated the most revenue?",
    "How are monthly sales trending?",
    "What is the repeat purchase rate?",
    "How many units were sold?",
    "Which country generated the most revenue?",
    "What is the difference between revenue and profit?",
  ];
  const send = async (value = question) => {
    const text = value.trim();
    if (!text || sending) return;
    setQuestion(""); setError(""); setSending(true);
    setMessages((old) => [...old, { role: "user", text }]);
    try {
      const response = await request("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: text }) });
      const answer = await response.json();
      setMessages((old) => [...old, { role: "assistant", text: answer.answer || "I couldn't find an answer for that question.", sources: answer.sources || [] }]);
    } catch (requestError) {
      setError(requestError.message);
    } finally { setSending(false); }
  };
  return <>
    <PageTitle eyebrow="ASK YOUR DATA" title="AI knowledge assistant" description="Ask questions about the retail dataset and the project’s supporting knowledge base." />
    <div className="assistant-layout">
      <Panel title="Conversation" subtitle="Answers use live dataset calculations or retrieved reference material" className="chat-panel">
        <div className="chat-body">
          {!messages.length && <div className="chat-welcome"><div className="assistant-orb"><BrainCircuit size={25} /></div><h3>What would you like to know?</h3><p>Try a question about products, sales trends, countries, or repeat customers.</p><div className="suggested-prompts">{prompts.map((prompt) => <button key={prompt} onClick={() => send(prompt)}>{prompt}<span>↗</span></button>)}</div></div>}
          {messages.map((message, index) => <div className={`chat-message ${message.role}`} key={`${message.role}-${index}`}><div className="message-avatar">{message.role === "assistant" ? <BrainCircuit size={15} /> : "Y"}</div><div className="message-content"><span className="message-author">{message.role === "assistant" ? "StockPulse assistant" : "You"}</span><p>{message.text}</p>{message.sources?.length > 0 && <div className="citations"><span>Sources</span>{message.sources.map((source, sourceIndex) => <details key={`${source.source || source.title || sourceIndex}`}><summary><BookOpen size={12} />{source.title || source.source || `Reference ${sourceIndex + 1}`}</summary><p>{source.snippet}</p></details>)}</div>}</div></div>)}
          {sending && <div className="chat-message assistant"><div className="message-avatar"><BrainCircuit size={15} /></div><div className="message-content"><span className="message-author">StockPulse assistant</span><div className="thinking"><i /><i /><i /></div></div></div>}
          {error && <ErrorState message={error} />}
        </div>
        <form className="chat-composer" onSubmit={(event) => { event.preventDefault(); send(); }}><input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask a question about your data…" aria-label="Ask the assistant" /><button className="send-button" disabled={!question.trim() || sending} aria-label="Send question"><Send size={17} /></button></form>
      </Panel>
      <aside className="assistant-info"><div className="assistant-info-icon"><Sparkles size={19} /></div><h3>Grounded answers</h3><p>Answers about the dataset are calculated from the selected retail records. General methodology questions can include citations from the knowledge base.</p><div className="assistant-topics"><span>Products</span><span>Sales trends</span><span>Markets</span><span>Customers</span></div><div className="privacy-note"><MessageCircle size={15} /><span>Questions are sent to the StockPulse API for a response.</span></div></aside>
    </div>
  </>;
}

function About() {
  const health = useResource("/api/health");
  const rows = health.data?.rows;
  return <>
    <PageTitle eyebrow="PROJECT NOTES" title="About & methodology" description="Understand the data, calculations, and boundaries behind StockPulse Lite." />
    <div className="about-hero"><div><span className="about-mark"><Activity size={22} /></span><span className="eyebrow">STOCKPULSE LITE</span><h2>Retail intelligence,<br />made approachable.</h2><p>A lightweight analytics experience for exploring historical retail sales, comparing product and market performance, and creating a simple revenue estimate.</p></div><div className="about-stat"><span>API connection</span><strong className={health.error ? "status-bad" : health.loading ? "status-wait" : "status-good"}>{health.loading ? "Checking…" : health.error ? "Unavailable" : "Connected"}</strong><small>{health.error ? health.error : rows != null ? `${fmtNumber(rows)} source rows available` : "Live connection to the sales API"}</small></div></div>
    <div className="dashboard-grid methodology-grid">
      <Panel title="Data source" subtitle="What powers these views"><p className="body-copy">Dashboard values come from the connected StockPulse API and its cleaned retail transaction dataset. Date and country filters are applied by the API to the relevant metrics, trends, product, customer, and market endpoints.</p><p className="body-copy"><a href="https://www.kaggle.com/datasets/mashlyn/online-retail-ii-uci" target="_blank" rel="noreferrer">Online Retail II dataset on Kaggle ↗</a></p><div className="method-chip"><Database size={16} /> Live API · {API_URL}</div></Panel>
      <Panel title="Metric definitions" subtitle="How to read the key measures"><div className="definition-list"><div><strong>Revenue</strong><span>Sum of transaction-level revenue in the selected records.</span></div><div><strong>Orders</strong><span>Distinct invoice identifiers; this is used as the order count.</span></div><div><strong>Average order value</strong><span>Total revenue divided by the number of distinct invoices.</span></div><div><strong>Repeat purchase rate</strong><span>Identified customers with more than one invoice divided by identified customers.</span></div></div></Panel>
    </div>
    <div className="dashboard-grid methodology-grid">
      <Panel title="Prediction approach" subtitle="A narrow, transparent use case"><p className="body-copy">The prediction endpoint accepts prior monthly revenue, revenue from two months ago, prior-month quantity, and the target month number. It returns an estimated revenue and the backend’s evaluation metrics.</p><div className="notice-box"><CircleHelp size={17} /><span>The historical sales-only model does not account for stock availability, cost, profit, promotions, or external events.</span></div></Panel>
      <Panel title="Interpret with care" subtitle="Dataset and model limitations"><ul className="limitations-list"><li>Historical transaction patterns are not a guarantee of future performance.</li><li>Repeat-customer metrics exclude records without a customer identifier.</li><li>Low revenue is not evidence of stock-on-hand or inventory turnover.</li><li>Use forecasts alongside operational knowledge and other business context.</li></ul></Panel>
    </div>
    <Panel title="Cleaning rules & technology" subtitle="How the transaction data and dashboard are prepared">
      <ul className="limitations-list"><li>Exact duplicates, cancelled invoices, returns/non-positive quantities, and non-positive prices are excluded.</li><li>Rows with missing or blank product descriptions and unparseable invoice dates are excluded.</li><li>Revenue is derived as quantity multiplied by unit price; missing customer IDs remain in sales totals but not repeat-customer metrics.</li><li>React, Vite, Tailwind CSS, Recharts, FastAPI, Pandas, scikit-learn, LangChain, and FAISS.</li><li>Amounts are shown in the dataset’s recorded units; no currency conversion is applied.</li></ul>
    </Panel>
  </>;
}

function App() {
  const [page, setPage] = useState("overview");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { filters, setFilters, query, countries, countriesLoading } = useFilters();
  const [sidebarSearch, setSidebarSearch] = useState("");
  const [workspaceSearch, setWorkspaceSearch] = useState("");
  const [catalogSearch, setCatalogSearch] = useState("");
  const [assistantQuestion, setAssistantQuestion] = useState("");
  const [exportLoading, setExportLoading] = useState(false);
  const [exportError, setExportError] = useState("");
  const active = NAV_ITEMS.find((item) => item.id === page);
  const [healthTick, setHealthTick] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);
  const health = useResource(`/api/health?check=${healthTick}`);
  useEffect(() => {
    const refresh = () => {
      setHealthTick((value) => value + 1);
      setRefreshTick((value) => value + 1);
    };
    window.addEventListener("stockpulse-refresh", refresh);
    return () => window.removeEventListener("stockpulse-refresh", refresh);
  }, []);
  const choosePage = (nextPage) => { setPage(nextPage); setMobileNavOpen(false); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const exportCsv = async () => {
    setExportLoading(true);
    setExportError("");
    try {
      const response = await request(`/api/products/export${query ? `?${query}` : ""}`);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "stockpulse_products.csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (error) {
      setExportError(error.message);
    } finally {
      setExportLoading(false);
    }
  };
  const submitSidebarSearch = (event) => {
    event.preventDefault();
    setCatalogSearch(sidebarSearch.trim());
    choosePage("explore");
  };
  const submitWorkspaceSearch = (event) => {
    event.preventDefault();
    setAssistantQuestion(workspaceSearch.trim());
    choosePage("assistant");
  };
  const filterPages = ["overview", "explore", "eda"];
  return <div className="app-shell">
    {mobileNavOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
    <aside className={`sidebar ${mobileNavOpen ? "sidebar-open" : ""}`}>
      <div className="brand"><div className="brand-icon"><Activity size={21} strokeWidth={2.5} /></div><div><strong>stockpulse<span>lite</span></strong><small>RETAIL INTELLIGENCE</small></div></div>
      <form className="sidebar-search" onSubmit={submitSidebarSearch}><Search size={15} /><input value={sidebarSearch} onChange={(event) => setSidebarSearch(event.target.value)} placeholder="Search workspace…" aria-label="Search workspace" /><kbd>⌘K</kbd></form>
      <div className="nav-caption">WORKSPACE</div>
      <nav className="side-nav">{NAV_ITEMS.map((item) => { const Icon = item.icon; return <button key={item.id} className={`nav-item ${page === item.id ? "active" : ""}`} onClick={() => choosePage(item.id)}><Icon size={17} strokeWidth={1.9} /><span>{item.label}</span>{page === item.id && <i />}</button>; })}</nav>
      <div className="sidebar-bottom"><div className="sidebar-status"><i className={health.error ? "offline" : health.loading ? "checking" : ""} />{health.error ? "Connection unavailable" : health.loading ? "Connecting · API v1.0" : "Connected · API v1.0"}</div></div>
    </aside>
    <main className="main-area">
      <header className="topbar"><button className="mobile-menu icon-button" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation"><Menu size={19} /></button><div className="breadcrumb"><span>Workspace</span><b>/</b><strong>{active?.label}</strong></div><form className="workspace-search" onSubmit={submitWorkspaceSearch}><Search size={15} /><input value={workspaceSearch} onChange={(event) => setWorkspaceSearch(event.target.value)} placeholder="Search or ask AI…" aria-label="Search or ask AI" /><kbd>⌘K</kbd></form><div className="topbar-right"><span className="api-indicator"><i className={health.error ? "offline" : health.loading ? "checking" : ""} />{health.loading ? "Connecting" : health.error ? "API Offline" : "API Online"}</span><span className="avatar">SP</span></div></header>
      <div className="content-area">
        {filterPages.includes(page) && <FilterBar filters={filters} setFilters={setFilters} countries={countries} countriesLoading={countriesLoading} onExport={exportCsv} exportLoading={exportLoading} exportError={exportError} showExport={page === "overview"} />}
        {page === "overview" && <Overview key={`overview-${query}-${refreshTick}`} query={query} setFilters={setFilters} onAskAI={() => choosePage("assistant")} />}
        {page === "explore" && <Explore key={`explore-${query}-${refreshTick}`} query={query} initialSearch={catalogSearch} />}
        {page === "eda" && <Eda key={`eda-${query}-${refreshTick}`} query={query} />}
        {page === "predictions" && <Predictions />}
        {page === "assistant" && <Assistant initialQuestion={assistantQuestion} />}
        {page === "about" && <About key={`about-${healthTick}`} />}
        <footer className="app-footer"><span>StockPulse Lite</span><span>Historical sales analytics · Treat estimates as decision support</span></footer>
      </div>
    </main>
  </div>;
}

export default App;
