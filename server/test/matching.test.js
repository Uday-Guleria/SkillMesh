import test from "node:test";
import assert from "node:assert/strict";
import { scoreMatches } from "../src/services/matching.js";

const profile = (id, skill, day = "Monday") => ({
  _id: id, skills: [skill], interests: [], availability: { hours: "Evenings", days: [day] },
});

test("topic classifier connects related vocabulary and accounts for actual weekdays", () => {
  const scores = scoreMatches(profile("me", "Pytorch"), [profile("ml", "Tensorflow"), profile("ux", "Figma", "Friday")]);
  assert.ok(scores.get("ml").breakdown.similarity > scores.get("ux").breakdown.similarity);
  assert.equal(scores.get("ml").breakdown.skills, 0);
  assert.equal(scores.get("ux").breakdown.availability, 0);
  assert.equal(scores.get("ml").breakdown.availability, 15);
});

test("accepted collaborators influence new candidates with related topics", () => {
  const me = profile("me", "Figma");
  const people = [profile("friend", "Swift"), profile("new", "Kotlin")];
  const baseline = scoreMatches(me, people);
  const ranked = scoreMatches(me, people, new Set(["friend"]));
  assert.ok(ranked.get("new").score > baseline.get("new").score);
});

import { semanticSimilarities } from "../src/services/embeddings.js";

test("embedding adapter sends only profile text and computes cosine", async () => {
  const users = [{ role: "Designer", email: "private" }, { skills: ["UX"] }];
  const result = await semanticSimilarities(users, "http://localhost:11434", async (url, options) => {
    assert.equal(url.pathname, "/api/embed");
    assert.deepEqual(JSON.parse(options.body).input, ["Designer", "UX"]);
    return { ok: true, json: async () => ({ embeddings: [[3, 0], [4, 3]] }) };
  });
  assert.deepEqual(result, [0.8]);
});

test("invalid model responses allow local ranking", async () => {
  const result = await semanticSimilarities([{}, {}], "http://localhost:11434", async () => ({
    ok: true, json: async () => ({ embeddings: [[1], []] }),
  }));
  assert.equal(result, null);
});

import { matchEmbeddings } from "../src/services/profileModel.js";

test("bundled model ranks related tools without exact overlap and handles unknown vocabulary", async () => {
  const [me, ...others] = ["Keras", "PyTorch", "Terraform", "zzzzzz"].map((skill, i) => profile(String(i), skill));
  const result = await matchEmbeddings([me, ...others]);
  assert.match(result.name, /LSA/);
  assert.ok(result.similarities[0] > result.similarities[1]);
  assert.equal(result.similarities[2], null);
  const scores = scoreMatches(me, others, new Set(), result.similarities);
  assert.ok(scores.get("1").score > scores.get("2").score);
});

test("board ranks required skills and related topics above unrelated listings", async () => {
  const { rankListings } = await import("../src/services/matching.js");
  const teams = ["Java", "Spring", "Figma"].map(skill => ({name:"Build",goal:"",listing:{skills:[skill]}}));
  const [exact,related,other] = rankListings({skills:["JAVA"],bio:"backend databases"},teams);
  assert.deepEqual(exact.shared, ["Java"]);
  assert.ok(exact.score > related.score && related.score > other.score);
});
