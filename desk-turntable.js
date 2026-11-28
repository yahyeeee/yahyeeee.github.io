"use strict";

(() => {
  const stage = document.querySelector(".desk-stage");
  const video = stage.querySelector("video");
  const controls = document.querySelector(".desk-controls");
  const slider = controls.querySelector("input");
  const readout = controls.querySelector("output");
  const play = controls.querySelector("[data-desk-play]");
  const back = controls.querySelector("[data-desk-back]");

  const frameRate = 16;
  const degreesPerFrame = 7.5;
  let drag;

  function updateAngle(angle) {
    slider.value = String(angle);
    readout.value = angle + "°";
    back.textContent = angle >= 135 && angle <= 225 ? "Show front" : "Show back";
  }

  function ready() {
    video.playbackRate = .75;
    stage.setAttribute("data-desk-ready", "");
    controls.hidden = false;
    updateAngle(0);
  }

  function seek(angle) {
    const frame = Math.round(angle / degreesPerFrame);
    video.pause();
    updateAngle(frame * degreesPerFrame);
    video.currentTime = Math.min(video.duration - .001, (frame + .125) / frameRate);
  }

  function updateFromVideo() {
    const frame = Math.min(48, Math.floor(video.currentTime * frameRate + .001));
    if (!video.seeking) updateAngle(frame * degreesPerFrame);
  }

  play.addEventListener("click", async () => {
    if (!video.paused) {
      video.pause();
      return;
    }
    if (video.ended || video.currentTime >= 48 / frameRate) video.currentTime = 0;
    try { await video.play(); } catch { play.textContent = "Play 360°"; }
  });
  back.addEventListener("click", () => {
    const angle = Number(slider.value);
    seek(angle >= 135 && angle <= 225 ? 0 : 180);
  });
  slider.addEventListener("input", () => seek(Number(slider.value)));

  video.addEventListener("pointerdown", event => {
    if (controls.hidden || !event.isPrimary || event.button !== 0) return;
    video.pause();
    drag = { id: event.pointerId, x: event.clientX, angle: Number(slider.value) };
    video.setPointerCapture(drag.id);
    stage.setAttribute("data-scrubbing", "");
  });
  video.addEventListener("pointermove", event => {
    if (!drag || drag.id !== event.pointerId) return;
    const angle = drag.angle + (event.clientX - drag.x) * 360 / video.clientWidth;
    seek(((angle % 360) + 360) % 360);
  });
  video.addEventListener("lostpointercapture", () => {
    drag = undefined;
    stage.removeAttribute("data-scrubbing");
  });

  video.addEventListener("play", () => { play.textContent = "Pause"; });
  video.addEventListener("pause", () => { play.textContent = "Play 360°"; });
  video.addEventListener("ended", () => {
    updateAngle(360);
    play.textContent = "Play 360°";
  });
  video.addEventListener("timeupdate", updateFromVideo);
  video.addEventListener("seeked", updateFromVideo);
  video.addEventListener("error", () => {
    controls.hidden = true;
    stage.removeAttribute("data-desk-ready");
  });
  if (video.readyState >= 1) ready();
  else video.addEventListener("loadedmetadata", ready, { once: true });
})();
