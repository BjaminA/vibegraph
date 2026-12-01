import textkit


def test_slug():
    assert textkit.slug(" A B ") == "a-b"
