"use strict";
const { handle } = require("./handler");
test("greets", () => expect(handle("a")).toBe("hello a"));
