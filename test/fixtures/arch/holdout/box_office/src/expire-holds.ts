#!/usr/bin/env node
import { dropExpired } from "./holds";

const dropped = dropExpired(Date.now());
if (dropped) console.log(`${dropped} seats back on sale`);
