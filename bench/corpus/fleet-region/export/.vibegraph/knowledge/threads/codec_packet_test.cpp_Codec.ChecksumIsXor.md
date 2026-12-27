# codec/packet_test.cpp:Codec.ChecksumIsXor

Entry point: `codec/packet_test.cpp:Codec.ChecksumIsXor` (test)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: codec/packet_test.cpp:Codec.ChecksumIsXor (C++, codec/packet_test.cpp); files reached: codec/packet_test.cpp, codec/packet.cpp
Enters: Codec, ChecksumIsXor
Leaves: no declared return type
Path (primary — what this thread does, in walk order): Codec.ChecksumIsXor
Also on this thread: 2 secondary (1 call, 1 helper), 0 tertiary — ranked as the thread view ranks them; the lists below lead with what matters.

Touches: no effectful external calls on this thread (pure as far as the IR sees).
Not attributed to a tool (no callee, binding, call site or funnel resolved — 1 of 1): EXPECT_EQ [external]

Round trips inside loops: none found.

Stack (tools this thread's files use — IR fact, project funnels first): gtest/gtest.h [test, 1 site]; cstring [runtime, stdlib, 1 site]

Cross-thread: reaches (none); reached by (none)
Configured by: no environment variable the IR sees.
Where static knowledge ends: 0 resolution gap(s), 0 runtime dispatch, 0 uncaptured, 1 boundary/boundaries with no tool

## Stack for this thread (IR fact — what its files import/call; a DECISION about a tool is stated separately below)
- standard library / build / test / in-process utility: gtest/gtest.h, cstring

Stated policies about these tools: none. Nothing has been decided about them beyond what the code does.

## Constraints for this thread (STATED)
None of the stated constraints route to this thread.
