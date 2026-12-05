// Keeps the short line on one line: measures the segments of a line and hides the least important ones until the rest fits
// (the choice itself is chooseVisible in line-parts.js). Runs again when the card changes its width (chat sidebar resized,
// popout window, sample window).
//
// The text "Breakdown" next to the line gives way when that keeps more parts: a line that carries parts of the user's own
// choice (not only the sources and the critical range) lets the text go when it would otherwise have to drop a part (data-custom on the ellipsis).
import { chooseVisible } from "./line-parts.js";

const SLACK = 2;

function measure(segments, more) {
  const moreWidth = more ? more.getBoundingClientRect().width : 0;
  return {
    moreWidth,
    items: segments.map((segment) => ({
      prio: Number(segment.dataset.prio) || 0,
      group: Number(segment.dataset.group) || 0,
      label: segment.dataset.label === "1",
      width: segment.getBoundingClientRect().width
    }))
  };
}

const kept = (visible, items) => visible.filter((value, index) => value && !items[index].label).length;

export function fitLine(line) {
  if (!line?.isConnected) return false;
  const segments = Array.from(line.querySelectorAll(":scope > .srb-seg"));
  const more = line.querySelector(":scope > .srb-seg-more");
  if (!segments.length) return false;
  const text = line.parentElement?.querySelector(":scope > .srb-breakdown__toggle-label") ?? null;
  // The text is measured as shown, so the room of the line is the same on every run
  if (text) text.hidden = false;
  const available = line.clientWidth;
  // A hidden chat (collapsed sidebar, closed tab) has no width: the resize observer calls again once it has one
  if (!available) return false;
  const capped = more?.dataset.capped === "1";
  for (const segment of segments) {
    segment.hidden = false;
    delete segment.dataset.first;
  }
  segments[0].dataset.first = "1";
  if (more) more.hidden = false;
  const { items, moreWidth } = measure(segments, more);
  let visible = chooseVisible(items, available - SLACK, { moreWidth, alwaysMore: capped });
  const custom = more?.dataset.custom === "1";
  if (text && custom && kept(visible, items) < items.filter((item) => !item.label).length) {
    // The room of the text (and the gap in front of it) goes to the line when it keeps more parts that way
    const room = text.getBoundingClientRect().width + (parseFloat(getComputedStyle(line.parentElement).columnGap) || 0);
    const without = chooseVisible(items, available + room - SLACK, { moreWidth, alwaysMore: capped });
    const over = (choice, room) => items.reduce((sum, item, index) => sum + (choice[index] ? item.width : 0), 0) - room;
    // More parts that way, or the same parts but the line no longer has to cut the last one
    const better = kept(without, items) > kept(visible, items)
      || (kept(without, items) === kept(visible, items) && over(visible, available - SLACK) > 0 && over(without, available + room - SLACK) < over(visible, available - SLACK));
    if (better) {
      visible = without;
      text.hidden = true;
    }
  }
  // The first segment on the line and the first after a roll label start without a separator
  let previous = null;
  segments.forEach((segment, index) => {
    segment.hidden = !visible[index];
    delete segment.dataset.first;
    if (!visible[index]) return;
    if (!previous || items[previous.index].label) segment.dataset.first = "1";
    previous = { index };
  });
  const hiddenSome = visible.some((value, index) => !value && !items[index].label);
  if (more) more.hidden = !(hiddenSome || capped);
  line.dataset.fitted = "1";
  return true;
}

// Fits now and again whenever the card changes its width. The observer ends with the element. It watches the summary and not
// the line: the line changes its width itself when the text next to it comes and goes.
export function observeLine(line) {
  if (!line) return;
  fitLine(line);
  // The fonts of the chat may arrive after the first measurement
  globalThis.document?.fonts?.ready?.then(() => fitLine(line)).catch(() => {});
  setTimeout(() => fitLine(line), 400);
  if (typeof ResizeObserver === "undefined") return;
  const box = line.parentElement ?? line;
  let width = box.clientWidth;
  const observer = new ResizeObserver(() => {
    if (!line.isConnected) {
      observer.disconnect();
      return;
    }
    if (box.clientWidth === width && line.dataset.fitted === "1") return;
    width = box.clientWidth;
    fitLine(line);
  });
  observer.observe(box);
}
