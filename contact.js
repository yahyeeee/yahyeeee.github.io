"use strict";

const contactForm = document.querySelector(".contact-form");
const copyButton = document.querySelector(".copy-email");
const copyStatus = document.querySelector("#copy-status");
const recipient = contactForm.getAttribute("action");

contactForm.addEventListener("input", event => {
  event.target.setCustomValidity("");
});

contactForm.addEventListener("submit", event => {
  event.preventDefault();
  const subject = contactForm.elements.namedItem("subject");
  const message = contactForm.elements.namedItem("body");

  for (const field of [subject, message]) {
    const empty = !field.value.trim();
    field.setCustomValidity(empty ? "Please enter some text." : "");
    if (empty) {
      field.reportValidity();
      return;
    }
  }

  const encodedSubject = encodeURIComponent(subject.value.trim());
  const encodedMessage = encodeURIComponent(message.value.trim().replace(/\r?\n/g, "\r\n"));
  window.location.href = `${recipient}?subject=${encodedSubject}&body=${encodedMessage}`;
});

if (navigator.clipboard?.writeText) {
  copyButton.hidden = false;
  copyButton.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(recipient.slice("mailto:".length));
      copyStatus.textContent = "Email address copied.";
    } catch {
      copyStatus.textContent = "Copy the email address from the link above.";
    }
  });
}
