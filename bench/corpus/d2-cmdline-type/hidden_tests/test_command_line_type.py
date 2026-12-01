"""Hidden tests for d2-cmdline-type: run by the oracle, never shown to the agent."""

import pytest

import click
from click.testing import CliRunner


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("", []),
        ("-v", ["-v"]),
        ("--name 'Ada Lovelace' -v", ["--name", "Ada Lovelace", "-v"]),
        ('--name "Ada Lovelace"', ["--name", "Ada Lovelace"]),
        ("one\\ word two", ["one word", "two"]),
        ("a  b\tc", ["a", "b", "c"]),
        ('"it\'s fine" x', ["it's fine", "x"]),
        ("#not-a-comment x", ["#not-a-comment", "x"]),
    ],
)
def test_convert(value, expected):
    assert click.CommandLine().convert(value, None, None) == expected


def test_an_option_hands_the_callback_the_list():
    @click.command()
    @click.option("--extra", type=click.CommandLine())
    def cmd(extra):
        click.echo(repr(extra))

    result = CliRunner().invoke(cmd, ["--extra", "--name 'Ada Lovelace' -v"])
    assert result.exit_code == 0, result.output
    assert result.output == "['--name', 'Ada Lovelace', '-v']\n"


def test_a_value_that_is_already_a_sequence_comes_back_as_a_list():
    kind = click.CommandLine()
    assert kind.convert(["a", "b c"], None, None) == ["a", "b c"]
    assert kind.convert(("a", "b c"), None, None) == ["a", "b c"]


def test_a_default_list_is_kept():
    @click.command()
    @click.option("--extra", type=click.CommandLine(), default=["-q"])
    def cmd(extra):
        click.echo(repr(extra))

    assert CliRunner().invoke(cmd, []).output == "['-q']\n"


def test_it_is_a_parameter_type():
    assert isinstance(click.CommandLine(), click.ParamType)
