# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\helper.spec.ts >> folder zadań z 0.2.0: opóźnienia, które w nim są, zostają takie, jakie były
- Location: tests\windows\helper.spec.ts:784:1

# Error details

```
Error: expect(received).toMatch(expected)

Expected pattern: /^O:(SY|BA)G:\w+D:P(AI)?(\(A;[A-Z]*;[^;]*;;;(SY|BA)\)|\(A;[A-Z]*;(FRFX|0x1200a9);;;BU\))+$/
Received string:  "O:BAG:S-1-5-21-1326781838-1725453237-3268527573-513D:AI(A;CIID;FA;;;BA)(A;OIIOID;0x1f019f;;;BA)(A;CIID;FA;;;SY)(A;OIIOID;0x1f019f;;;SY)(A;CIID;FW;;;AU)(A;CIID;FW;;;NS)(A;CIID;FW;;;LS)(A;OICIIOID;FA;;;CO)"
```

```
Error: connect ENOENT \\.\pipe\RegulatedSpace.Helper.Test
```