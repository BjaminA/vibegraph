from calc import add


def test_add():
    assert add(1, 2) == 3


class TestMore:
    def test_zero(self):
        assert add(0, 0) == 0
