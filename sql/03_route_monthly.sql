-- Один заказ даёт одну строку. Штат продавца известен и совпадает у всех позиций.
-- Заказы, где неизвестна категория или их несколько, исключаем из обеих групп.
CREATE VIEW v_route_monthly AS
WITH route_orders AS (
    SELECT
        m.purchase_month AS month,
        CASE WHEN m.category = 'bed_bath_table' THEN 'textile' ELSE 'other' END AS product_group,
        m.delay_days > 0 AS late,
        m.score,
        -- На начало дня за трое суток до обещанной даты заказ уже есть,
        -- но отметки о вручении к концу предыдущего дня ещё нет.
        m.purchase_date < m.promised_date - 3
            AND m.delivered_date >= m.promised_date - 3 AS pending_3d
    FROM order_mart AS m
    JOIN v_seller_origin AS s ON s.order_id = m.order_id
    WHERE s.seller_state = 'SP'
      AND m.state = 'RJ'
      AND m.category_code IS NOT NULL
)
SELECT
    month,
    product_group,
    COUNT(*) AS delivered,
    COUNT(*) FILTER (WHERE late) AS late,
    COUNT(*) FILTER (WHERE late AND score IN (1, 2)) AS late_low,
    COUNT(*) FILTER (WHERE pending_3d) AS pending_3d,
    COUNT(*) FILTER (WHERE pending_3d AND late) AS late_pending_3d
FROM route_orders
GROUP BY month, product_group;
