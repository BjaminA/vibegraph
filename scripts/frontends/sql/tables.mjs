// SQL's own functions (2026-11-01, M-SQL). A call to one of these inside a
// statement is part of the statement, not a step of the thread: the SQL
// frontend mints a nested call only for a name this table does not hold
// (which may be a function the project defines, or one an extension or the
// database provides). There is no runtime to ask for the list, so it is
// written by hand from the standard, PostgreSQL, SQLite and MySQL manuals:
// the C++ precedent. A name missing here is minted, never dropped.

export const SQL_BUILTINS = new Set([
  // aggregates and windows
  "count", "sum", "avg", "min", "max", "every", "bool_and", "bool_or", "array_agg", "string_agg", "json_agg", "jsonb_agg",
  "json_object_agg", "jsonb_object_agg", "group_concat", "stddev", "variance", "percentile_cont", "percentile_disc", "mode",
  "row_number", "rank", "dense_rank", "percent_rank", "cume_dist", "ntile", "lag", "lead", "first_value", "last_value", "nth_value",
  // conditionals and comparison
  "coalesce", "nullif", "greatest", "least", "ifnull", "iif", "if", "isnull", "nvl",
  // strings
  "lower", "upper", "length", "char_length", "character_length", "octet_length", "substr", "substring", "trim", "ltrim", "rtrim",
  "btrim", "replace", "concat", "concat_ws", "left", "right", "lpad", "rpad", "repeat", "reverse", "position", "strpos", "instr",
  "split_part", "initcap", "format", "quote_ident", "quote_literal", "quote_nullable", "md5", "sha256", "encode", "decode",
  "regexp_replace", "regexp_match", "regexp_matches", "regexp_split_to_array", "regexp_split_to_table", "string_to_array",
  "array_to_string", "translate", "ascii", "chr", "char", "unicode", "hex", "unhex", "to_hex", "starts_with", "like", "glob",
  // numbers
  "abs", "ceil", "ceiling", "floor", "round", "trunc", "mod", "power", "pow", "sqrt", "exp", "ln", "log", "log10", "sign",
  "random", "setseed", "pi", "div", "width_bucket", "to_number",
  // dates and times
  "now", "current_date", "current_time", "current_timestamp", "localtime", "localtimestamp", "clock_timestamp", "statement_timestamp",
  "transaction_timestamp", "timeofday", "date_trunc", "date_part", "extract", "age", "make_date", "make_time", "make_timestamp",
  "make_timestamptz", "make_interval", "to_timestamp", "to_date", "to_char", "date", "time", "datetime", "julianday", "strftime",
  "unixepoch", "date_add", "date_sub", "datediff", "dateadd", "timestampdiff", "unix_timestamp", "from_unixtime", "date_format",
  // json
  "json_build_object", "jsonb_build_object", "json_build_array", "jsonb_build_array", "json_object", "jsonb_object", "json_array",
  "to_json", "to_jsonb", "row_to_json", "json_extract", "json_extract_path", "json_extract_path_text", "jsonb_extract_path",
  "jsonb_extract_path_text", "json_array_length", "jsonb_array_length", "json_each", "jsonb_each", "json_each_text",
  "jsonb_each_text", "json_array_elements", "jsonb_array_elements", "json_array_elements_text", "jsonb_array_elements_text",
  "jsonb_set", "jsonb_insert", "jsonb_strip_nulls", "jsonb_pretty", "json_typeof", "jsonb_typeof", "json_valid", "json_set",
  "json_insert", "json_replace", "json_remove", "json_group_array", "json_group_object", "json_type", "json_quote", "jsonb_path_query",
  // arrays, sets and rows
  "unnest", "array_length", "array_append", "array_prepend", "array_cat", "array_remove", "array_position", "array_positions",
  "cardinality", "generate_series", "generate_subscripts", "exists", "any", "all", "some", "row", "array",
  // types, ids and the session
  "cast", "convert", "typeof", "pg_typeof", "gen_random_uuid", "uuid_generate_v4", "uuid", "nextval", "currval", "setval", "lastval",
  "last_insert_rowid", "changes", "total_changes", "last_insert_id", "row_count", "found_rows", "current_user", "session_user", "user",
  "current_schema", "current_database", "version", "pg_sleep", "sleep", "to_tsvector", "to_tsquery", "plainto_tsquery",
  "websearch_to_tsquery", "phraseto_tsquery", "ts_rank", "ts_rank_cd", "ts_headline", "setweight", "similarity", "word_similarity",
  "st_distance", "st_dwithin", "st_makepoint", "st_setsrid", "st_point", "st_contains", "st_intersects", "st_asgeojson", "st_transform",
]);

export const isSqlBuiltin = (name) => SQL_BUILTINS.has(String(name).toLowerCase().split(".").pop());
