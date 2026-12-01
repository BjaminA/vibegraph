// Project helpers that take a callback: what each does with it is in its body.

export function onTap(el, fn) {
  el.addEventListener("click", fn);
}

export function each(xs, fn) {
  for (const x of xs) fn(x);
}

const queue = [];

export function remember(fn) {
  queue.push(fn);
}

export function relay(fn) {
  onTap(globalThis, fn);
}
