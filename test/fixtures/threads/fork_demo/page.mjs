#!/usr/bin/env node
// Handlers registered in a loop fetch when clicked, not per iteration.

function on(el, ev, fn) {
  el.addEventListener(ev, fn);
  return el;
}

async function refresh() {
  await fetch("https://example.com/api/items");
}

function chip(btn) {
  return on(btn, "click", () => { refresh(); });
}

async function main(buttons, urls) {
  for (const b of buttons) chip(b);
  for (const b of buttons) b.addEventListener("click", () => fetch("https://example.com/api/click"));
  for (const u of urls) await fetch(u);
  for (const u of urls) [u, u].forEach((x) => fetch(x));
}

main([], []);
