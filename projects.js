"use strict";

// Add one object for each project. Fill in title, category, summary, and technologies.
// Optional fields: repository, demo, caseStudy, and featured (true puts the card first).
// For a screenshot, use image: { src: "assets/your-project.webp", alt: "Describe the screenshot" }.
// The illustration field selects existing built-in artwork. New cards can omit it.
const portfolioProjects = [
  {
    "title": "Spring Boot Portfolio",
    "category": "Java web application",
    "summary": "A server-rendered portfolio with pages for projects, a résumé, and contact information. Spring MVC handles routing, and Thymeleaf provides reusable page layouts.",
    "technologies": [
      "Java",
      "Spring Boot",
      "Thymeleaf",
      "Bootstrap"
    ],
    "repository": "https://github.com/yahyeeee/my-portfolio",
    "illustration": "spring",
    "featured": true
  },
  {
    "title": "Animated Portfolio",
    "category": "Frontend development",
    "summary": "A responsive portfolio demo with CSS animations and a mobile navigation menu.",
    "technologies": [
      "HTML",
      "CSS",
      "Responsive design"
    ],
    "repository": "https://github.com/yahyeeee/Demo-Portfolio",
    "illustration": "animation"
  },
  {
    "title": "OS Troubleshooting Guide",
    "category": "Technical documentation",
    "summary": "A responsive reference for common Windows, macOS, and Linux problems, with a table of contents and command examples.",
    "technologies": [
      "HTML",
      "CSS",
      "Technical writing"
    ],
    "repository": "https://github.com/yahyeeee/Demo-of-Technical-Documentation-Page",
    "illustration": "docs"
  }
];
