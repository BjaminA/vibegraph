<!-- vibegraph:begin hash=6e04f69682324079 text=bbb913c88c2ccd0d -->
## `src/agents/tracing/`: derived from the code by VibeGraph

Written by `vibegraph readme sync` for the code under `src/agents/tracing/`. The stated rules are in the top-level `CLAUDE.md`. Do not edit between the markers.

### Library · src/agents/tracing

Entry points (30):

- `src/agents/tracing/__init__.py` `set_tracing_export_api_key` (public_api): Set the OpenAI API key for the backend exporter.
- `src/agents/tracing/config.py` `include_task_and_turn_spans` (public_api): Resolve whether automatic runner task and turn spans are enabled.
- `src/agents/tracing/context.py` `TraceCtxManager` (public_api): Create a trace when none exists and manage its lifecycle for a run.
- `src/agents/tracing/context.py` `create_trace_for_run` (public_api): Return a trace object for this run when one is not already active.
- `src/agents/tracing/create.py` `get_current_trace` (public_api): Returns the currently active trace, if present.
- `src/agents/tracing/create.py` `trace` (public_api): Create a new trace. The trace will not be started automatically; you should either use
- `src/agents/tracing/processor_interface.py` `TracingExporter` (public_api): Exports traces and spans. For example, could log them or send them to a backend.
- `src/agents/tracing/processor_interface.py` `TracingProcessor` (public_api): Interface for processing and monitoring traces and spans in the OpenAI Agents system.
- `src/agents/tracing/processors.py` `default_processor` (public_api): The default processor, which exports traces and spans to the backend in batches.
- `src/agents/tracing/provider.py` `DefaultTraceProvider` (public_api)
- `src/agents/tracing/setup.py` `get_trace_provider` (public_api): Get the global trace provider used by tracing utilities.
- `src/agents/tracing/span_data.py` `AgentSpanData` (public_api): Represents an Agent Span in the trace.
- `src/agents/tracing/span_data.py` `CustomSpanData` (public_api): Represents a Custom Span in the trace.
- `src/agents/tracing/span_data.py` `FunctionSpanData` (public_api): Represents a Function Span in the trace.
- `src/agents/tracing/span_data.py` `GenerationSpanData` (public_api): Represents a Generation Span in the trace.
- `src/agents/tracing/span_data.py` `GuardrailSpanData` (public_api): Represents a Guardrail Span in the trace.
- `src/agents/tracing/span_data.py` `HandoffSpanData` (public_api): Represents a Handoff Span in the trace.
- `src/agents/tracing/span_data.py` `MCPListToolsSpanData` (public_api): Represents an MCP List Tools Span in the trace.
- `src/agents/tracing/span_data.py` `ResponseSpanData` (public_api): Represents a Response Span in the trace.
- `src/agents/tracing/span_data.py` `SpeechGroupSpanData` (public_api): Represents a Speech Group Span in the trace.
- `src/agents/tracing/span_data.py` `SpeechSpanData` (public_api): Represents a Speech Span in the trace.
- `src/agents/tracing/span_data.py` `TaskSpanData` (public_api): Represents one top-level Runner run.
- `src/agents/tracing/span_data.py` `TranscriptionSpanData` (public_api): Represents a Transcription Span in the trace.
- `src/agents/tracing/span_data.py` `TurnSpanData` (public_api): Represents one agent loop turn.
- `src/agents/tracing/spans.py` `NoOpSpan` (public_api): A no-op implementation of Span that doesn't record any data.
- `src/agents/tracing/spans.py` `SpanError` (public_api): Represents an error that occurred during span execution.
- `src/agents/tracing/spans.py` `SpanImpl` (public_api)
- `src/agents/tracing/traces.py` `NoOpTrace` (public_api): A no-op implementation of Trace that doesn't record any data.
- `src/agents/tracing/traces.py` `TraceImpl` (public_api): A trace that will be recorded by the tracing library.
- `src/agents/tracing/traces.py` `reattach_trace` (public_api): Build a live trace context from persisted state without notifying processors.

Calls not resolved statically on its threads, by the file they are written in:

- `src/agents/tracing/config.py`: 1 dynamic, 0 unresolved
- `src/agents/tracing/context.py`: 1 dynamic, 0 unresolved
- `src/agents/tracing/processors.py`: 27 dynamic, 5 unresolved
- `src/agents/tracing/provider.py`: 13 dynamic, 2 unresolved
- `src/agents/tracing/spans.py`: 5 dynamic, 0 unresolved
- `src/agents/tracing/traces.py`: 1 dynamic, 0 unresolved

### Stated rules with places in this folder

- c57: `__all__` at src/agents/tracing/__init__.py:45
- c68: `group_id` at src/agents/tracing/traces.py:201, `group_id` at src/agents/tracing/traces.py:223
<!-- vibegraph:end -->
