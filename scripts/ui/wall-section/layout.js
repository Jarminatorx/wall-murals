import { wallHeightFields } from "../../host/heights.js";
import { slowDoorsSections } from "../../host/slow-doors.js";

/** The block of the form, or of its tab, that holds `el`. */
function blockOf(form, el) {
  let block = el.closest("fieldset") ?? el;
  while (block.parentElement !== form && !block.parentElement.matches(".tab, .standard-form")) block = block.parentElement;
  return block;
}

const isAfter = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

/**
 * Puts the section below the last of the wall's own: the restrictions, the heights and the door's. Slow Doors reorders
 * them, and its door section counts even while Door Type None hides it.
 */
function placeSection(form, section) {
  const { heights, door } = slowDoorsSections(form);
  const own = [
    ...form.querySelectorAll('[name="light"], [name="door"], [name="animation.type"], [name="animation.texture"]'),
    heights, door, wallHeightFields(form)?.section
  ];
  const blocks = own.filter(Boolean).map(el => blockOf(form, el));
  if (!blocks.length) form.querySelector(".form-footer").before(section);
  else {
    const last = blocks.reduce((a, b) => (isAfter(a, b) ? b : a));
    if (last.nextElementSibling !== section) last.after(section);
  }
}

/** Other modules add and move their sections later. placeSection leaves a placed section alone, so this settles. */
export function keepPlaced(form, section, signal) {
  placeSection(form, section);
  const observer = new MutationObserver(() => placeSection(form, section));
  observer.observe(form, { childList: true });
  signal.addEventListener("abort", () => observer.disconnect());
}

const CONTROLS = ".form-group:not(.stacked) > .form-fields, .form-group:not(.stacked) > :is(select, input, range-picker)";

/** The label column ends where the window's own rows start their inputs. The grid beside the card keeps its own width. */
function alignLabels(form, section) {
  const own = [...form.querySelectorAll(CONTROLS)].find(el => !section.contains(el) && el.getBoundingClientRect().width > 0);
  if (!own) return;
  const { left } = own.getBoundingClientRect();
  for (const grid of section.querySelectorAll(".pwm-sub > .pwm-grid")) {
    const { left: start, width } = grid.getBoundingClientRect(), labels = Math.round(left - start - parseFloat(getComputedStyle(grid).columnGap));
    if (labels > 40 && labels < width - 80) grid.style.setProperty("--pwm-label-w", `${labels}px`);
  }
}

export function keepAligned(form, section, signal) {
  const observer = new ResizeObserver(() => requestAnimationFrame(() => alignLabels(form, section)));
  observer.observe(section);
  signal.addEventListener("abort", () => observer.disconnect());
}

/** Foundry redraws the window on each click of Door Type, and the kit's fade would flash the greyed rows as it opens. */
export function openWithoutFade(section) {
  section.classList.add("pwm-no-anim");
  requestAnimationFrame(() => requestAnimationFrame(() => section.classList.remove("pwm-no-anim")));
}
