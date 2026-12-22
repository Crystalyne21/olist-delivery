"""Собираем данные, стили и код в один HTML. Дашборд можно открыть без сервера."""
import json
from pathlib import Path

dashboard = Path(__file__).resolve().parent
data = json.loads((dashboard / "dashboard-data.json").read_text(encoding="utf-8-sig"))
required = {
    "summary", "severity", "severity_by_state", "monthly", "monthly_by_state",
    "segments", "route_stages", "route_monthly",
}
if required - data.keys() or any(not data[key] for key in required):
    raise SystemExit("Для дашборда не хватает данных. Проверьте выгрузки из SQL.")

# Не показываем неполный квартал как полностью наблюдаемый.
for year, last_month in [(2017, 12), (2018, 6)]:
    for month in range(1, last_month + 1):
        key = f"{year}-{month:02d}"
        groups = [row["product_group"] for row in data["route_monthly"] if row["month"] == key]
        if sorted(groups) != ["other", "textile"]:
            raise SystemExit(f"{key}: ожидается по одной строке для каждой группы SP → RJ.")

template = (dashboard / "index.template.html").read_text(encoding="utf-8")
styles = (dashboard / "dashboard.css").read_text(encoding="utf-8")
script = (dashboard / "dashboard.js").read_text(encoding="utf-8")
embedded = json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)

for key in ["__OLIST_STYLES__", "__OLIST_SCRIPT__", "__OLIST_AGGREGATES__"]:
    if template.count(key) != 1:
        raise SystemExit(f"В HTML-шаблоне нужна одна метка {key}.")

html = template.replace("__OLIST_STYLES__", styles).replace("__OLIST_SCRIPT__", script)
html = html.replace("__OLIST_AGGREGATES__", embedded.replace("<", r"\u003c"))
output = dashboard.parent / "docs" / "dashboard"
output.mkdir(parents=True, exist_ok=True)
(output / "index.html").write_text(html, encoding="utf-8", newline="\r\n")
