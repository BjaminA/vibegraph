import pytest

from acme.money import AmountError, format_amount, parse_amount


@pytest.mark.parametrize("text, cents", [("12.50", 1250), ("3", 300), ("0.01", 1), (" 7.5 ", 750)])
def test_parse(text, cents):
    assert parse_amount(text) == cents


@pytest.mark.parametrize("text", ["", "abc", "1.005", "-2", "0", "nan", "inf"])
def test_parse_refuses(text):
    with pytest.raises(AmountError):
        parse_amount(text)


def test_zero_when_allowed():
    assert parse_amount("0", allow_zero=True) == 0


def test_format():
    assert format_amount(1250) == "12.50"
    assert format_amount(5) == "0.05"
    assert format_amount(-300) == "-3.00"
