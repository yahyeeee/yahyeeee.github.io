"use strict";

(() => {
  if (typeof portfolioProjects === "undefined") return;

  const catalog = document.querySelector("#project-catalog");
  const template = document.querySelector("#project-card");
  const fragment = document.createDocumentFragment();
  const sorted = [...portfolioProjects].sort((a, b) => Number(b?.featured === true) - Number(a?.featured === true));

  function addLink(links, label, href, title) {
    if (!href) return;
    const link = document.createElement("a");
    link.className = "text-link";
    link.href = href;
    link.textContent = label;
    link.setAttribute("aria-label", label + " for " + title);
    links.append(link);
  }

  for (const [index, project] of sorted.entries()) {
    if (!project?.title || !project.category || !project.summary || !Array.isArray(project.technologies)) continue;

    const card = template.content.firstElementChild.cloneNode(true);
    card.classList.toggle("project-feature", project.featured === true);
    card.dataset.slide = index % 2 === 0 ? "right" : "left";

    card.querySelector("[data-project-category]").textContent = project.category;
    card.querySelector("[data-project-title]").textContent = project.title;
    card.querySelector("[data-project-summary]").textContent = project.summary;

    const technologies = card.querySelector("[data-project-technologies]");
    for (const technology of project.technologies) {
      const tag = document.createElement("li");
      tag.textContent = technology;
      technologies.append(tag);
    }

    const illustration = document.getElementById("project-art-" + project.illustration);
    if (project.image?.src) {
      const cover = document.createElement("figure");
      cover.className = "project-art project-cover";
      const image = document.createElement("img");
      image.src = project.image.src;
      image.alt = project.image.alt ?? "";
      image.loading = "lazy";
      image.decoding = "async";
      cover.append(image);
      card.prepend(cover);
    } else if (illustration) {
      card.prepend(illustration.content.cloneNode(true));
    }

    const links = card.querySelector("[data-project-links]");
    addLink(links, "Live demo", project.demo, project.title);
    addLink(links, "Read case study", project.caseStudy, project.title);
    addLink(links, "View repository", project.repository, project.title);
    fragment.append(card);
  }

  if (fragment.childElementCount) {
    catalog.replaceChildren(fragment);
    document.querySelector("#project-fallback").hidden = true;
  }
})();
