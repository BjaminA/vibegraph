ANALYZE;

SELECT coalesce(sum(n_live_tup), 0)::bigint
FROM pg_stat_user_tables
WHERE schemaname = 'public';
