# codec/main.cpp:main

Entry point: `codec/main.cpp:main` (cli)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: codec/main.cpp:main (C++, codec/main.cpp); files reached: codec/main.cpp, codec/packet.cpp
Enters: int argc, char** argv
Leaves: declared return int; returns `2`, `1`, `bad > 0 ? 3 : 0`
Path (primary — what this thread does, in walk order): main → fopen → fclose → fread
Also on this thread: 6 secondary (2 helpers, 2 guards, 1 call, 1 unresolved), 5 tertiary (4 logs, 1 return) — ranked as the thread view ranks them; the lists below lead with what matters.

Touches (external calls, by effect — the literal call text is what the code uses):
- [fs] fopen: fopen(argv[1], "rb") → cstdio [runtime, stdlib] `external:fopen`
- [fs] fclose: fclose(capture) → cstdio [runtime, stdlib] `external:fclose`
- [fs] fread: fread(frame, 1, sizeof frame, capture) → cstdio [runtime, stdlib] `external:fread`
- [log] fprintf: fprintf(stderr, "decoded %d packets, %d rejected\n", good, bad) → cstdio [runtime, stdlib] `external:fprintf`
- [log] fprintf: fprintf(stderr, "usage: decode <capture.bin>\n") → cstdio [runtime, stdlib] `external:fprintf@1`
- [log] fprintf: fprintf(stderr, "cannot open %s\n", argv[1]) → cstdio [runtime, stdlib] `external:fprintf@2`
- [log] printf: printf("%.16s %u %u %f\n", p.device_id, p.ts, p.metric, scale(p.raw_value)) → cstdio [runtime, stdlib] `external:printf`
Untraceable hops: scale [unresolved]

Leaves the project through (boundaries by tool — IR fact; `via` = the project funnel the call lives in):
- cstdio [runtime, stdlib]: fopen(argv[1], "rb") [fs]; fclose(capture) [fs]; fprintf(stderr, "decoded %d packets, %d rejected\n", good, bad) [log]; fprintf(stderr, "usage: decode <capture.bin>\n") [log]; fprintf(stderr, "cannot open %s\n", argv[1]) [log]; fread(frame, 1, sizeof frame, capture) [fs]; printf("%.16s %u %u %f\n", p.device_id, p.ts, p.metric, scale(p.raw_value)) [log]
Not attributed to a tool (no callee, binding, call site or funnel resolved — 2 of 9): memcpy [external]; scale [unresolved]

Round trips inside loops (each iteration pays these — the lever to pull is batching, not micro-optimising):
- `codec/main.cpp:main.fn/while@0` (while fread(frame, 1, sizeof frame, capture) == sizeof frame): fread [fs] → cstdio [runtime, stdlib]

Stack (tools this thread's files use — IR fact, project funnels first): cstdio [runtime, stdlib, 1 site]; cstdlib [runtime, stdlib, 1 site]; cstring [runtime, stdlib, 1 site]

Cross-thread: reaches (none); reached by (none)
Tested by: `codec/packet_test.cpp:Codec.RejectsWrongLength` (reaches 2 of its steps); `codec/packet_test.cpp:Codec.ChecksumIsXor` (reaches 1 of its steps).
Configured by: no environment variable the IR sees.
Where static knowledge ends: 1 resolution gap(s), 0 runtime dispatch, 0 uncaptured, 2 boundary/boundaries with no tool
Note: resolution gaps are calls the linker could not resolve — they may be project code the contract cannot see.

## Stack for this thread (IR fact — what its files import/call; a DECISION about a tool is stated separately below)
- standard library / build / test / in-process utility: cstdio, cstdlib, cstring

Stated policies about these tools: none. Nothing has been decided about them beyond what the code does.

## Constraints for this thread (STATED)
None of the stated constraints route to this thread.
