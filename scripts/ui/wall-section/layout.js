const CONTROLS = ".form-group:not(.stacked) > .form-fields, .form-group:not(.stacked) > :is(select, input, range-picker)";

/** The label column ends where the window's own rows start their inputs: the boxed rows, or the pinned ones when none shows. The grid beside the card keeps its own width. */
function alignLabels(form, section) {
  const shown = [...form.querySelectorAll(CONTROLS)].filter(el => !section.contains(el) && el.getBoundingClientRect().width > 0);
  const own = shown.find(el => el.closest("fieldset")?.querySelector(":scope > legend")) ?? shown[0];
  if (!own) return;
  const { left } = own.getBoundingClientRect();
  for (const grid of section.querySelectorAll(".wm-sub > .wm-grid")) {
    const { left: start, width } = grid.getBoundingClientRect(), labels = Math.round(left - start - parseFloat(getComputedStyle(grid).columnGap));
    if (labels > 40 && labels < width - 80) grid.style.setProperty("--wm-label-w", `${labels}px`);
  }
}

export function keepAligned(form, section, signal) {
  const observer = new ResizeObserver(() => requestAnimationFrame(() => alignLabels(form, section)));
  observer.observe(section);
  signal.addEventListener("abort", () => observer.disconnect());
}

/** Foundry redraws the window on each click of Door Type, and the kit's fade would flash the greyed rows as it opens. */
export function openWithoutFade(section) {
  section.classList.add("wm-no-anim");
  requestAnimationFrame(() => requestAnimationFrame(() => section.classList.remove("wm-no-anim")));
}
