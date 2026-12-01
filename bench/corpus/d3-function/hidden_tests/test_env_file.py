"""Hidden tests for the d3 tasks: run by the oracle, never shown to the agent."""

import click
from click.testing import CliRunner


def command(**attrs):
    @click.command()
    @click.option("--tok", **attrs)
    def cmd(tok):
        click.echo(f"tok={tok}")

    return cmd


def run(cmd, env, **extra):
    return CliRunner().invoke(cmd, [], env=env, **extra)


def secret(tmp_path, text="s3cret\n"):
    path = tmp_path / "secret"
    path.write_text(text, encoding="utf-8")
    return str(path)


def test_the_value_comes_from_the_file(tmp_path):
    result = run(command(envvar="TOK"), {"TOK_FILE": secret(tmp_path)})
    assert result.exit_code == 0, result.output
    assert result.output == "tok=s3cret\n"


def test_the_variable_wins_over_its_file(tmp_path):
    result = run(command(envvar="TOK"), {"TOK": "direct", "TOK_FILE": secret(tmp_path)})
    assert result.output == "tok=direct\n"


def test_an_empty_variable_falls_to_its_file(tmp_path):
    result = run(command(envvar="TOK"), {"TOK": "", "TOK_FILE": secret(tmp_path)})
    assert result.output == "tok=s3cret\n"


def test_every_name_of_a_parameter_is_looked_at(tmp_path):
    result = run(command(envvar=["ONE", "TWO"]), {"TWO_FILE": secret(tmp_path)})
    assert result.output == "tok=s3cret\n"


def test_a_name_from_the_automatic_prefix(tmp_path):
    result = run(command(), {"APP_TOK_FILE": secret(tmp_path)}, auto_envvar_prefix="APP")
    assert result.output == "tok=s3cret\n"


def test_an_argument_reads_the_file_too(tmp_path):
    @click.command()
    @click.argument("tok", envvar="TOK")
    def cmd(tok):
        click.echo(f"tok={tok}")

    assert run(cmd, {"TOK_FILE": secret(tmp_path)}).output == "tok=s3cret\n"


def test_the_file_is_read_as_utf8(tmp_path):
    result = run(command(envvar="TOK"), {"TOK_FILE": secret(tmp_path, "café\n")})
    assert result.output == "tok=café\n"


def test_an_empty_file_counts_as_unset(tmp_path):
    result = run(command(envvar="TOK", default="fallback"), {"TOK_FILE": secret(tmp_path, "")})
    assert result.output == "tok=fallback\n"


def test_a_path_that_cannot_be_read_is_an_error_not_a_traceback(tmp_path):
    missing = str(tmp_path / "missing")
    result = run(command(envvar="TOK"), {"TOK_FILE": missing})
    assert result.exit_code != 0
    assert isinstance(result.exception, SystemExit), result.exception
    assert missing in result.output


def test_nothing_changes_without_a_file_variable():
    assert run(command(envvar="TOK"), {"TOK": "direct"}).output == "tok=direct\n"
    assert run(command(envvar="TOK"), {}).output == "tok=None\n"
