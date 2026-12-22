-- Поле ok должно быть равно 1 у всех проверок согласованности.
CREATE VIEW v_checks AS
WITH reference AS (
    SELECT
        COUNT(*) AS delivered,
        COUNT(score) AS rated,
        COUNT(*) FILTER (WHERE score BETWEEN 1 AND 2) AS low,
        COUNT(*) FILTER (WHERE delivered_date > promised_date) AS late,
        COUNT(*) FILTER (WHERE delivered_date > promised_date AND score BETWEEN 1 AND 2) AS late_low,
        COUNT(category_code) AS category_orders
    FROM order_mart
),
checks AS (
    SELECT 'mart_has_rows' AS check_name, (SELECT COUNT(*) FROM order_mart) AS actual, 1 AS expected
    UNION ALL
    SELECT 'one_row_per_order', (SELECT COUNT(order_id) FROM order_mart),
           (SELECT COUNT(DISTINCT order_id) FROM order_mart)
    UNION ALL
    SELECT 'source_delivered_eligible',
           (SELECT delivered FROM reference),
           (SELECT COUNT(*) FROM raw_orders WHERE order_status = 'delivered'
            AND delivered_ts::date >= purchase_ts::date AND promised_ts::date >= purchase_ts::date)
    UNION ALL
    SELECT 'summary_rated', (SELECT rated FROM v_summary), (SELECT rated FROM reference)
    UNION ALL
    SELECT 'summary_low', (SELECT low FROM v_summary), (SELECT low FROM reference)
    UNION ALL
    SELECT 'summary_late', (SELECT late FROM v_summary), (SELECT late FROM reference)
    UNION ALL
    SELECT 'summary_late_low', (SELECT late_low FROM v_summary), (SELECT late_low FROM reference)
    UNION ALL
    SELECT 'monthly_delivered', (SELECT SUM(delivered) FROM v_monthly), (SELECT delivered FROM reference)
    UNION ALL
    SELECT 'monthly_late_low', (SELECT SUM(late_low) FROM v_monthly), (SELECT late_low FROM reference)
    UNION ALL
    SELECT 'state_scope', (SELECT SUM(delivered) FROM v_segments WHERE segment_type = 'state'),
           (SELECT delivered FROM reference)
    UNION ALL
    SELECT 'category_scope', (SELECT SUM(delivered) FROM v_segments WHERE segment_type = 'category'),
           (SELECT category_orders FROM reference)
    UNION ALL
    SELECT 'state_category_scope', (SELECT SUM(delivered) FROM v_segments WHERE segment_type = 'state_category'),
           (SELECT category_orders FROM reference)
    UNION ALL
    SELECT 'same_calendar_day_is_on_time',
           (SELECT COUNT(*) FROM order_mart WHERE delivered_date = promised_date AND bucket <> 'on_time'), 0
    UNION ALL
    SELECT 'valid_severity_denominators',
           (SELECT COUNT(*) FROM v_severity WHERE low > rated OR rated > delivered
            OR low_after_delivery > rated_after_delivery OR rated_after_delivery > rated), 0
    UNION ALL
    SELECT 'route_total', COUNT(*), (SELECT COALESCE(SUM(delivered), 0) FROM v_routes
        WHERE seller_state = 'SP' AND customer_state = 'RJ' AND category = 'bed_bath_table')
    FROM v_focus_orders
    -- Месяцы и группы товаров должны давать те же итоги, что и срез по категориям.
    UNION ALL
    SELECT 'route_monthly_delivered', (SELECT SUM(delivered) FROM v_route_monthly),
           (SELECT SUM(delivered) FROM v_routes WHERE seller_state = 'SP' AND customer_state = 'RJ')
    UNION ALL
    SELECT 'route_monthly_late', (SELECT SUM(late) FROM v_route_monthly),
           (SELECT SUM(late) FROM v_routes WHERE seller_state = 'SP' AND customer_state = 'RJ')
    UNION ALL
    SELECT 'route_checklist_counts', COUNT(*), 0 FROM v_route_monthly
    WHERE pending_3d > delivered OR late_pending_3d > pending_3d OR late_pending_3d > late
       OR late - late_pending_3d > delivered - pending_3d
    UNION ALL
    SELECT 'route_timeline', COUNT(*), 0 FROM v_route_stages
    WHERE delivered <> missing + out_of_order + valid
    UNION ALL
    SELECT 'route_duration', COUNT(*), 0 FROM v_focus_orders
    WHERE timeline = 'valid' AND (LEAST(approval, handoff, transit) < 0
        OR ABS(approval + handoff + transit - total_days) > 0.000001)
)
SELECT check_name, actual, expected,
       CASE
           WHEN check_name = 'mart_has_rows' AND actual >= expected THEN 1
           WHEN check_name <> 'mart_has_rows' AND actual = expected THEN 1
           ELSE 0
       END AS ok
FROM checks;

-- Наблюдения о покрытии и аномалиях. Ненулевые значения ожидаемы.
CREATE VIEW v_coverage AS
SELECT 'raw_orders' AS metric, COUNT(*) AS value FROM raw_orders
UNION ALL
SELECT 'status_delivered', COUNT(*) FROM raw_orders WHERE order_status = 'delivered'
UNION ALL
SELECT 'excluded_delivered', COUNT(*) FROM raw_orders AS orders
WHERE orders.order_status = 'delivered'
  AND NOT EXISTS (SELECT 1 FROM order_mart AS mart WHERE mart.order_id = orders.order_id)
UNION ALL
SELECT 'orders_with_multiple_review_rows', COUNT(*) FROM (
    SELECT order_id FROM raw_reviews GROUP BY order_id HAVING COUNT(*) > 1
) AS repeated_reviews
UNION ALL
SELECT 'reviews_missing_in_mart', COUNT(*) FROM order_mart WHERE score IS NULL
UNION ALL
SELECT 'answers_before_purchase', COUNT(*) FROM order_mart AS mart JOIN raw_orders AS orders USING (order_id)
WHERE mart.answered_ts < orders.purchase_ts
UNION ALL
SELECT 'answers_before_delivery', COUNT(*) FROM order_mart
WHERE answered_ts < delivered_ts
UNION ALL
SELECT 'late_8_plus_answers_before_delivery', COUNT(*) FROM order_mart
WHERE bucket = 'late_8_plus' AND answered_ts < delivered_ts
UNION ALL
SELECT 'late_8_plus_answers_before_delivery_after_promised_day', COUNT(*) FROM order_mart
WHERE bucket = 'late_8_plus'
  AND answered_ts < delivered_ts
  AND answered_ts::date > promised_date
UNION ALL
SELECT 'category_' || category_status, COUNT(*) FROM order_mart GROUP BY category_status;

-- Любая ошибка проверки прерывает транзакцию сборки.
DO $$
DECLARE
    failed_checks text;
BEGIN
    SELECT STRING_AGG(check_name, ', ' ORDER BY check_name)
    INTO failed_checks
    FROM v_checks
    WHERE ok IS DISTINCT FROM 1;

    IF failed_checks IS NOT NULL THEN
        RAISE EXCEPTION 'Не пройдены проверки %', failed_checks;
    END IF;
END;
$$;
