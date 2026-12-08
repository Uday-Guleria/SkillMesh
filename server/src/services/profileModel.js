import { readFileSync } from "node:fs";
import { terms } from "./profileTerms.js";
import { semanticSimilarities } from "./embeddings.js";

const model = JSON.parse(readFileSync(new URL("../data/profile-lsa.json", import.meta.url), "utf8"));

function encode(profile) {
  const vector = Array(model.dimensions).fill(0);
  for (const field of [...(profile.skills || []), ...(profile.interests || []), profile.role, profile.bio]) {
    for (const token of terms(field || "")) {
      if (!Object.hasOwn(model.weights, token)) continue;
      model.weights[token].forEach((w, i) => { vector[i] += w; });
    }
  }
  const norm = Math.hypot(...vector);
  return norm ? vector.map(w => w / norm) : null;
}

export async function matchEmbeddings(users) {
  const remote = await semanticSimilarities(users);
  if (remote) return { name: "Ollama · " + (process.env.OLLAMA_EMBED_MODEL || "nomic-embed-text"), similarities: remote };
  const [me, ...others] = users.map(encode);
  const similarities = others.map(v => me && v ?
    Math.max(0, Math.min(1, me.reduce((sum, w, i) => sum + w * v[i], 0))) : null);
  return { name: "SkillMesh LSA · 16 dimensions", similarities };
}
