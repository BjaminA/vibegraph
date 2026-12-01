from app import health


def test_health_probe_is_a_constant_query():
    assert health() == {"sql": "select 1"}
