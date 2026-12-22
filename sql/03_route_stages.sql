-- Фиксированный кейс для воспроизводимого сравнения во времени.
-- Один заказ попадает в один штат продавца. Это приближение к месту отгрузки.
CREATE VIEW v_focus_orders AS
SELECT m.order_id, m.delay_days > 0 AS late,
       CASE
         WHEN o.approved_ts IS NULL OR o.carrier_ts IS NULL THEN 'missing'
         WHEN o.approved_ts < o.purchase_ts OR o.carrier_ts < o.approved_ts
              OR o.delivered_ts < o.carrier_ts THEN 'out_of_order'
         ELSE 'valid'
       END AS timeline,
       EXTRACT(EPOCH FROM o.approved_ts - o.purchase_ts) / 86400 AS approval,
       EXTRACT(EPOCH FROM o.carrier_ts - o.approved_ts) / 86400 AS handoff,
       EXTRACT(EPOCH FROM o.delivered_ts - o.carrier_ts) / 86400 AS transit,
       EXTRACT(EPOCH FROM o.delivered_ts - o.purchase_ts) / 86400 AS total_days,
       m.promised_date - m.purchase_date AS promised_calendar_days
FROM order_mart m
JOIN raw_orders o USING (order_id)
JOIN v_seller_origin s USING (order_id)
WHERE s.seller_state = 'SP' AND m.state = 'RJ' AND m.category = 'bed_bath_table';

-- Единый набор наблюдений для всех этапов. Средние складываются до округления.
CREATE VIEW v_route_stages AS
SELECT late,
       COUNT(*) AS delivered,
       COUNT(*) FILTER (WHERE timeline = 'missing') AS missing,
       COUNT(*) FILTER (WHERE timeline = 'out_of_order') AS out_of_order,
       COUNT(*) FILTER (WHERE timeline = 'valid') AS valid,
       ROUND(AVG(approval) FILTER (WHERE timeline = 'valid'), 2) AS approval_days,
       ROUND(AVG(handoff) FILTER (WHERE timeline = 'valid'), 2) AS handoff_days,
       ROUND(AVG(transit) FILTER (WHERE timeline = 'valid'), 2) AS transit_days,
       ROUND(AVG(total_days) FILTER (WHERE timeline = 'valid'), 2) AS total_days,
       ROUND(AVG(promised_calendar_days) FILTER (WHERE timeline = 'valid'), 2) AS promised_calendar_days,
       ROUND((PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY transit)
              FILTER (WHERE timeline = 'valid'))::numeric, 2) AS transit_p50,
       ROUND((PERCENTILE_CONT(0.9) WITHIN GROUP (ORDER BY transit)
              FILTER (WHERE timeline = 'valid'))::numeric, 2) AS transit_p90
FROM v_focus_orders
GROUP BY late;
