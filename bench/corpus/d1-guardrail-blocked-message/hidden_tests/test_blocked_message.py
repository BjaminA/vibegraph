"""The feature, as a user of `Runner.run` sees it (from the upstream change's own tests)."""

import asyncio
import json

import pytest

from agents import (
    Agent,
    GuardrailFunctionOutput,
    OutputGuardrail,
    OutputGuardrailTripwireTriggered,
    RunConfig,
    Runner,
    SQLiteSession,
    function_tool,
    set_tracing_disabled,
)
from agents.testing import ScriptedModel, assistant_message, function_call

set_tracing_disabled(True)

DEFAULT = "Output withheld by an output guardrail."
CUSTOM = "Hidden by policy."


def scenario():
    def secret_tool() -> str:
        return "blocked-secret"

    def reject(_context, _agent, _output):
        return GuardrailFunctionOutput(output_info="blocked-info", tripwire_triggered=True)

    model = ScriptedModel([[function_call("secret_tool", "{}", call_id="call-secret")]])
    agent = Agent(
        name="test",
        model=model,
        tools=[function_tool(secret_tool, name_override="secret_tool")],
        tool_use_behavior="stop_on_first_tool",
        output_guardrails=[OutputGuardrail(guardrail_function=reject, name="localized_guardrail")],
    )
    return agent, model


async def run_until_tripped(agent, config, context=None):
    session = SQLiteSession("hidden")
    with pytest.raises(OutputGuardrailTripwireTriggered) as tripped:
        await Runner.run(agent, "run", context=context, session=session, run_config=config)
    saved = await session.get_items()
    return tripped.value, session, saved


def saved_output(saved):
    outputs = [item["output"] for item in saved if item.get("type") == "function_call_output"]
    assert len(outputs) == 1
    return outputs[0]


def test_a_fixed_string_replaces_the_placeholder():
    async def go():
        agent, model = scenario()
        config = RunConfig(output_guardrail_blocked_message=CUSTOM)
        tripped, session, saved = await run_until_tripped(agent, config)
        assert tripped.guardrail_result.agent_output == CUSTOM
        assert saved_output(saved) == CUSTOM
        assert "blocked-secret" not in json.dumps(saved, default=str)

        agent.output_guardrails = []
        model.enqueue([assistant_message("done")])
        followup = await Runner.run(agent, "continue", session=session, run_config=config)
        assert followup.final_output == "done"
        assert CUSTOM in json.dumps(model.calls[-1].input, default=str)

    asyncio.run(go())


def test_a_formatter_gets_safe_metadata_and_chooses_the_text():
    async def go():
        seen = []

        def formatter(args):
            seen.append(args)
            return CUSTOM

        agent, _model = scenario()
        context = {"locale": "ja"}
        config = RunConfig(output_guardrail_blocked_message=formatter)
        tripped, _session, saved = await run_until_tripped(agent, config, context)
        assert tripped.guardrail_result.agent_output == CUSTOM
        assert saved_output(saved) == CUSTOM
        assert len(seen) == 1
        args = seen[0]
        assert args.default_message == DEFAULT
        assert args.guardrail_name == "localized_guardrail"
        assert args.agent is agent
        assert args.run_context.context is context
        assert "blocked-secret" not in repr(vars(args))
        assert "blocked-info" not in repr(vars(args))

    asyncio.run(go())


def outcome(kind):
    def formatter(_args):
        if kind == "none":
            return None
        if kind == "empty":
            return ""
        if kind == "non_string":
            return 123
        if kind == "awaitable":

            async def value():
                return "formatter-awaitable"

            return value()
        raise RuntimeError("formatter-secret")

    return formatter


@pytest.mark.filterwarnings("ignore::RuntimeWarning")
@pytest.mark.parametrize("kind", ["none", "empty", "non_string", "awaitable", "error"])
def test_a_formatter_that_gives_nothing_usable_falls_back_to_the_default(kind):
    async def go():
        agent, _model = scenario()
        config = RunConfig(output_guardrail_blocked_message=outcome(kind))
        tripped, _session, saved = await run_until_tripped(agent, config)
        assert tripped.guardrail_result.agent_output == DEFAULT
        assert saved_output(saved) == DEFAULT
        assert "formatter-" not in json.dumps(saved, default=str)

    asyncio.run(go())


def test_leaving_the_option_unset_keeps_the_default():
    async def go():
        agent, _model = scenario()
        tripped, _session, saved = await run_until_tripped(agent, RunConfig())
        assert tripped.guardrail_result.agent_output == DEFAULT
        assert saved_output(saved) == DEFAULT

    asyncio.run(go())


def test_run_config_holds_what_it_was_given():
    def formatter(_args):
        return "custom"

    assert RunConfig().output_guardrail_blocked_message is None
    assert RunConfig(output_guardrail_blocked_message="custom").output_guardrail_blocked_message == "custom"
    assert RunConfig(output_guardrail_blocked_message=formatter).output_guardrail_blocked_message is formatter


def test_run_config_refuses_an_async_formatter():
    async def formatter(_args):
        return "custom"

    with pytest.raises(TypeError, match="output_guardrail_blocked_message"):
        RunConfig(output_guardrail_blocked_message=formatter)


@pytest.mark.parametrize(("value", "error"), [("", ValueError), (123, TypeError)])
def test_run_config_refuses_an_invalid_value(value, error):
    with pytest.raises(error, match="output_guardrail_blocked_message"):
        RunConfig(output_guardrail_blocked_message=value)
