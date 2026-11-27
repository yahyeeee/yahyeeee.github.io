"use strict";

const header = document.querySelector(".site-header");
const navLinks = Array.from(header.querySelectorAll('a[href^="#"]'))
  .filter(link => link.getAttribute("href") !== "#top");
const sections = navLinks.map(link => document.querySelector(link.getAttribute("href")));
const revealItems = document.querySelectorAll("[data-reveal]");
const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");

let activeLink = null;
let pendingFrame = null;
let observer = null;
let initialMotion = true;
let observedHeaderHeight = 0;

function updateNavigation() {
  pendingFrame = null;
  const headerBottom = header.getBoundingClientRect().bottom;
  const atPageEnd = window.scrollY > 0 &&
    Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight - 2;
  const requestedIndex = navLinks.findIndex(link => link.hash === window.location.hash);
  const requestedSection = sections[requestedIndex];
  const requestedBounds = requestedSection?.getBoundingClientRect();
  const requestedSectionIsVisible = requestedBounds &&
    requestedBounds.top < window.innerHeight && requestedBounds.bottom > headerBottom;

  const activeIndex = atPageEnd
    ? (requestedSectionIsVisible ? requestedIndex : sections.length - 1)
    : sections.findLastIndex(section => section.getBoundingClientRect().top <= headerBottom + 34);
  const nextLink = navLinks[activeIndex] ?? null;

  if (nextLink === activeLink) return;
  activeLink?.removeAttribute("aria-current");
  nextLink?.setAttribute("aria-current", "location");
  activeLink = nextLink;
}

function scheduleNavigation() {
  if (pendingFrame === null) pendingFrame = window.requestAnimationFrame(updateNavigation);
}

function configureMotion() {
  observer?.disconnect();
  observer = null;
  document.documentElement.classList.remove("motion-enabled");

  for (const item of revealItems) {
    item.dataset.reveal = "";
    item.removeAttribute("data-hero-entrance");
  }

  if (motionPreference.matches || !("IntersectionObserver" in window)) return;

  observedHeaderHeight = header.offsetHeight;
  const topEdge = header.getBoundingClientRect().bottom;
  const bottomEdge = window.innerHeight - 20;
  for (const item of revealItems) {
    const bounds = item.getBoundingClientRect();
    const visible = bounds.bottom > topEdge && bounds.top < bottomEdge;
    item.dataset.reveal = visible ? "inside" : "outside";
    if (initialMotion && visible && item.closest(".hero")) {
      item.setAttribute("data-hero-entrance", "");
      item.addEventListener("animationend", () => item.removeAttribute("data-hero-entrance"), { once: true });
    }
  }

  observer = new IntersectionObserver(entries => {
    for (const { target, intersectionRatio } of entries) {
      if (intersectionRatio >= 0.14) target.dataset.reveal = "inside";
      else if (intersectionRatio <= 0.02) target.dataset.reveal = "outside";
    }
  }, {
    rootMargin: `-${Math.round(topEdge + 12)}px 0px -32px 0px`,
    threshold: [0.02, 0.14]
  });

  document.documentElement.classList.add("motion-enabled");
  for (const item of revealItems) observer.observe(item);
}

configureMotion();
initialMotion = false;
scheduleNavigation();
motionPreference.addEventListener("change", configureMotion);
window.addEventListener("scroll", scheduleNavigation, { passive: true });
window.addEventListener("hashchange", scheduleNavigation);
window.addEventListener("resize", () => {
  if (observer && observedHeaderHeight !== header.offsetHeight) configureMotion();
  scheduleNavigation();
});

const heroVisual = document.querySelector(".hero-visual");
const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

function resetHeroTilt() {
  heroVisual.removeAttribute("data-tilting");
  for (const property of ["--tilt-x", "--tilt-y", "--light-x", "--light-y"]) {
    heroVisual.style.removeProperty(property);
  }
}

heroVisual.addEventListener("pointermove", event => {
  if (!finePointer.matches || motionPreference.matches || event.pointerType === "touch") return;

  const bounds = heroVisual.getBoundingClientRect();
  const x = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
  const y = Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height));

  heroVisual.setAttribute("data-tilting", "");
  heroVisual.style.setProperty("--tilt-x", `${(0.5 - y) * 16}deg`);
  heroVisual.style.setProperty("--tilt-y", `${(x - 0.5) * 20}deg`);
  heroVisual.style.setProperty("--light-x", `${x * 100}%`);
  heroVisual.style.setProperty("--light-y", `${y * 100}%`);
}, { passive: true });

heroVisual.addEventListener("pointerleave", resetHeroTilt);
heroVisual.addEventListener("pointercancel", resetHeroTilt);
motionPreference.addEventListener("change", resetHeroTilt);
finePointer.addEventListener("change", resetHeroTilt);
