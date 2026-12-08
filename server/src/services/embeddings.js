/** Optionally encode public profile text with an operator-configured Ollama instance. */
export async function semanticSimilarities(users, endpoint = process.env.OLLAMA_URL, request = fetch) {
  if (!endpoint || users.length < 2) return null;
  const documents = users.map(user => [user.role, ...(user.skills || []), ...(user.interests || []), user.bio]
    .filter(Boolean).join(". "));
  const embeddings = [];
  const signal = AbortSignal.timeout(12000);
  try {
    for (let start = 0; start < documents.length; start += 64) {
      const input = documents.slice(start, start + 64);
      const response = await request(new URL("/api/embed", endpoint), {
        method: "POST", signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: process.env.OLLAMA_EMBED_MODEL || "nomic-embed-text", input }),
      });
      if (!response.ok) return null;
      const { embeddings: batch } = await response.json();
      if (!Array.isArray(batch) || batch.length !== input.length) return null;
      for (const vector of batch) {
        if (!Array.isArray(vector) || !vector.length || !vector.every(Number.isFinite) ||
            (embeddings.length && vector.length !== embeddings[0].length)) return null;
        const norm = Math.sqrt(vector.reduce((sum, x) => sum + x * x, 0));
        if (!Number.isFinite(norm) || !norm) return null;
        embeddings.push(vector.map(x => x / norm));
      }
    }
    return embeddings.slice(1).map((v, i) => documents[0] && documents[i + 1] ?
      Math.max(0, Math.min(1, v.reduce((sum, x, j) => sum + x * embeddings[0][j], 0))) : 0);
  } catch { return null; }
}
