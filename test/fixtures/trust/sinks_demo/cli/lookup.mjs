#!/usr/bin/env node
// A person's name on the command line, then a number read from a registry's
// answer: the shell string is built from the number, which came back from an
// API. The command-line source is followed; the registry's field is not.
import { execSync } from "node:child_process";

const name = process.argv[2];
const res = await fetch("https://registry.example/search?q=" + encodeURIComponent(name));
const body = await res.json();
const number = body.items[0].number;
execSync("officers " + number + " --label " + name);
