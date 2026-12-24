/** Listens to a hook until `signal` aborts. */
export function onHook(name, listener, signal) {
  const id = Hooks.on(name, listener);
  signal.addEventListener("abort", () => Hooks.off(name, id));
}
