"""Сверки готовых результатов Olist. Для запуска достаточно Python 3.10+."""

import csv
import json
from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[1]


def read_csv(name):
    with (ROOT / "results" / name).open(encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


def total(rows, column):
    return sum(int(row[column]) for row in rows)


class DeliveryTests(unittest.TestCase):
    def test_orders_and_reviews(self):
        # Доставки и отзывы сверяем отдельно, так как оценка есть не у каждого заказа.
        summary = read_csv("summary.csv")[0]
        for name in ["monthly.csv", "severity.csv"]:
            rows = read_csv(name)
            for column in ["delivered", "rated", "late", "late_rated", "late_low"]:
                self.assertEqual(total(rows, column), int(summary[column]), (name, column))

    def test_monthly_groups(self):
        rows = read_csv("route_monthly.csv")
        keys = [(row["month"], row["product_group"]) for row in rows]
        self.assertEqual(len(keys), len(set(keys)))
        self.assertEqual({group for _, group in keys}, {"textile", "other"})
        for year, last_month in [(2017, 12), (2018, 6)]:
            for month in range(1, last_month + 1):
                for group in ["textile", "other"]:
                    self.assertIn((f"{year}-{month:02d}", group), keys)

    def test_route_totals(self):
        rows = read_csv("route_monthly.csv")
        textile = [row for row in rows if row["product_group"] == "textile"]
        route = next(row for row in read_csv("priority_routes.csv") if row["seller_state"] == "SP")
        self.assertEqual((route["customer_state"], route["category"]), ("RJ", "bed_bath_table"))
        for column in ["delivered", "late", "late_low"]:
            self.assertEqual(total(textile, column), int(route[column]))
        self.assertEqual(total(textile, "delivered"), total(read_csv("route_stages.csv"), "delivered"))
        peak = [row for row in textile if "2017-10" <= row["month"] <= "2018-03"]
        self.assertEqual(total(peak, "late_low"), 114)
        self.assertEqual(total(textile, "late_low"), 133)

    def test_checklist_counts(self):
        for row in read_csv("route_monthly.csv"):
            pending = int(row["pending_3d"])
            delayed = int(row["late_pending_3d"])
            late = int(row["late"])
            delivered = int(row["delivered"])
            self.assertTrue(0 <= int(row["late_low"]) <= late <= delivered, row)
            self.assertTrue(0 <= delayed <= pending <= delivered, row)
            self.assertTrue(0 <= late - delayed <= delivered - pending, row)

    def test_first_quarter_2018(self):
        # Контрольный пример из исходных CSV. Проценты по месяцам не усредняем.
        quarter = [row for row in read_csv("route_monthly.csv") if "2018-01" <= row["month"] <= "2018-03"]
        textile = [row for row in quarter if row["product_group"] == "textile"]
        other = [row for row in quarter if row["product_group"] == "other"]
        self.assertEqual(total(textile, "delivered"), 242)
        self.assertEqual(total(textile, "late"), 86)
        self.assertEqual(total(textile, "pending_3d"), 107)
        self.assertEqual(total(textile, "late_pending_3d"), 86)
        self.assertEqual(total(other, "delivered"), 1450)
        self.assertEqual(total(other, "late"), 451)

    def test_dashboard_export(self):
        # Проверяем именно опубликованный HTML, чтобы заметить устаревшую сборку.
        html = (ROOT / "docs" / "dashboard" / "index.html").read_text(encoding="utf-8")
        embedded = html.split('id="olist-data">')[1].split("</script>")[0]
        data = json.loads(embedded)
        expected = read_csv("route_monthly.csv")
        self.assertEqual(len(data["route_monthly"]), len(expected))
        for actual, row in zip(data["route_monthly"], expected):
            for column, value in row.items():
                self.assertEqual(str(actual[column]), value, column)


if __name__ == "__main__":
    unittest.main()
