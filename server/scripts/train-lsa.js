/* Fit a small latent semantic analysis model on curated project descriptions.
   Run node server/scripts/train-lsa.js after editing the training corpus. */
import { writeFileSync } from "node:fs";
import { terms } from "../src/services/profileTerms.js";

const projects = [
  "Accessible web interfaces with React, CSS, ARIA and screen readers",
  "Vue and Svelte components for accessible frontend web applications",
  "TypeScript web components with JavaScript React HTML and CSS",
  "Accessibility audits for HTML forms, keyboard navigation and screen readers",
  "Interactive frontend dashboards with Angular TypeScript and web components",
  "Design systems for accessible web components in Figma and React",
  "Usability research with wireframes, user interviews and prototype testing",
  "Mobile app prototypes and interaction design in Figma",
  "UX designers testing product prototypes with usability research and interviews",
  "Android mobile apps with Kotlin, Jetpack Compose and offline storage",
  "Swift and SwiftUI for native iOS mobile apps",
  "Cross platform mobile apps using Flutter, Dart and offline storage",
  "Android and iOS mobile accessibility testing for native apps",
  "Computer vision with PyTorch, convolutional networks and image recognition",
  "TensorFlow and Keras neural networks for image classification and computer vision",
  "Deep learning with Python neural networks and PyTorch training pipelines",
  "Natural language processing with transformers, text classification and embeddings",
  "Semantic search and recommendation systems using sentence embeddings and NLP",
  "Machine learning pipelines for classification, feature engineering and evaluation",
  "Predictive analytics with pandas, scikit-learn, Python and statistics",
  "SQL analytics dashboards for business intelligence and data visualization",
  "Data engineering pipelines using Spark, Kafka, ETL and SQL",
  "Distributed stream processing for event driven data pipelines using Kafka",
  "REST APIs with Java Spring Boot and PostgreSQL for backend services",
  "Node.js Express REST endpoints and PostgreSQL database migrations",
  "Backend API services using Django, Python and relational databases",
  "Database performance tuning with SQL indexes, query plans and PostgreSQL",
  "Distributed services with caching, Redis, message queues and backend APIs",
  "Cloud infrastructure automation with Terraform, AWS and deployment pipelines",
  "Container orchestration with Docker, Kubernetes and cloud deployments",
  "DevOps automation and continuous delivery pipelines using Kubernetes and Terraform",
  "Service reliability with observability, Prometheus monitoring and incident response",
  "Cloud platform monitoring with Grafana, Prometheus and infrastructure metrics",
  "Embedded firmware in C++ for Arduino sensors and microcontrollers",
  "Robotics control with hardware sensors, embedded C and Raspberry Pi",
  "IoT devices with microcontroller firmware and sensor telemetry",
  "Product strategy for startups through customer interviews and market research",
  "Startup growth experiments using product analytics, marketing and customer acquisition",
  "Game development with Unity, C# and gameplay programming",
  "Unreal Engine and C++ for real time game development and graphics",
];
const docs = projects.map(terms);
const vocabulary = [...new Set(docs.flat())].sort();
const idf = vocabulary.map(t => 1 + Math.log((1 + docs.length) / (1 + docs.filter(d => d.includes(t)).length)));
const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
const unit = v => { const norm = Math.sqrt(dot(v, v)); return v.map(x => x / (norm || 1)); };
const matrix = docs.map(d => unit(vocabulary.map((t, i) => d.filter(x => x === t).length * idf[i])));
const gram = matrix.map(row => matrix.map(other => dot(row, other)));
// Extract the leading left singular vectors by power iteration and deflation.
const axes = [];
for (let k = 0; k < 16; k++) {
  let u = unit(docs.map((_, i) => Math.sin((i + 1) * (k + 1))));
  for (let step = 0; step < 250; step++) {
    const next = unit(gram.map(row => dot(row, u)));
    const aligned = dot(next, u);
    u = next;
    if (aligned > 0.999999999) break;
  }
  const eigenvalue = dot(u, gram.map(row => dot(row, u)));
  if (eigenvalue < 1e-8) break;
  axes.push(vocabulary.map((_, j) => matrix.reduce((sum, row, i) => sum + row[j] * u[i], 0) / Math.sqrt(eigenvalue)));
  gram.forEach((row, i) => row.forEach((_, j) => { row[j] -= eigenvalue * u[i] * u[j]; }));
}
const weights = Object.fromEntries(vocabulary.map((t, j) => [t, axes.map(a => Number((a[j] * idf[j]).toFixed(6)))]));
writeFileSync(new URL("../src/data/profile-lsa.json", import.meta.url), JSON.stringify({ dimensions: axes.length, weights }) + "\n");
