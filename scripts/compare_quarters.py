"""Сравнить текстиль с другими категориями SP → RJ по готовой выгрузке SQL."""

from pathlib import Path

import matplotlib.pyplot as plt
import pandas as pd


ROOT = Path(__file__).resolve().parents[1]


def quarterly_totals(monthly):
    # В 2016 году есть только октябрь, а летом 2018-го нет сентября.
    full = monthly[monthly["month"].between("2017-01", "2018-06")].copy()
    full["quarter"] = pd.to_datetime(full["month"], format="%Y-%m").dt.to_period("Q")

    # Сначала складываем заказы. Среднее месячных процентов даёт другой результат.
    columns = ["delivered", "late", "late_low", "pending_3d", "late_pending_3d"]
    groups = full.groupby(["quarter", "product_group"])
    if set(full["product_group"]) != {"textile", "other"}:
        raise ValueError("Ожидаются группы textile и other.")
    if full.duplicated(["month", "product_group"]).any():
        raise ValueError("Для одной группы товаров за месяц найдено несколько строк.")
    if len(groups) != 6 * 2 or not (groups.size() == 3).all():
        raise ValueError("В каждом из шести кварталов нужны три месяца по обеим группам.")

    totals = groups[columns].sum().reset_index()
    totals["late_pct"] = 100 * totals["late"] / totals["delivered"]
    totals["on_time_among_checked"] = totals["pending_3d"] - totals["late_pending_3d"]
    return totals


def plot_rates(totals, output):
    # Для каждой пары столбцов берём один квартал и две группы товаров.
    rates = totals.pivot(index="quarter", columns="product_group", values="late_pct")
    rates = rates[["textile", "other"]]
    rates.columns = ["Домашний текстиль", "Остальные категории"]

    colors = ["#ae492e", "#246c63"]
    ax = rates.plot.bar(figsize=(11, 4.5), width=0.72, color=colors, rot=0)
    ax.set_title("Доля опозданий по кварталам на направлении SP → RJ", loc="left",
                 fontsize=16, fontweight="bold", color="#202623", pad=40)
    ax.set_xlabel("Сан-Паулу → Рио-де-Жанейро   ·   Квартал покупки   ·   Olist", labelpad=14, color="#54605a")
    ax.set_xticklabels([f"{q.quarter} кв. {q.year}" for q in rates.index])
    upper = max(40, rates.max().max() + 5)
    ax.set_ylim(0, upper)
    ax.set_yticks(range(0, int(upper) + 1, 10))
    ax.yaxis.set_major_formatter("{x:.0f}%")
    ax.grid(axis="y", color="#e2e8e4")
    ax.set_axisbelow(True)
    ax.spines[:].set_visible(False)
    ax.tick_params(length=0, pad=8, colors="#364c44")
    ax.legend(loc="lower left", bbox_to_anchor=(0, 1), frameon=False, ncol=2, borderaxespad=0)

    for bars in ax.containers:
        labels = [f"{value:.1f}%".replace(".", ",") for value in bars.datavalues]
        ax.bar_label(bars, labels=labels, padding=4, fontsize=10, color="#202623")

    plt.tight_layout()
    plt.savefig(output, dpi=145)
    plt.close()


if __name__ == "__main__":
    monthly = pd.read_csv(ROOT / "results" / "route_monthly.csv")
    quarters = quarterly_totals(monthly)
    print(quarters.round(2).to_string(index=False))
    plot_rates(quarters, ROOT / "docs" / "quarters.png")
