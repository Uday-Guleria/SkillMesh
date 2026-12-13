// Explainable match score = weighted rules (80 pts) + TF-IDF text similarity (20 pts).
export const WEIGHTS = { skills: 30, interests: 25, availability: 15, role: 10, similarity: 20 };

const STOP = new Set("a an and the of to in for on with is are i my me we our you your it that this as at by be from or loves love always building builds".split(" "));

const tokenize = (text) =>
  text.toLowerCase().split(/[^a-z0-9+#]+/).filter((t) => t.length > 1 && !STOP.has(t));

// Skills and interests are repeated so they matter more than free-text bio words.
const documentOf = (u) =>
  [...(u.skills || []).flatMap((s) => [s, s, s]), ...(u.interests || []).flatMap((s) => [s, s]), u.role || "", u.bio || ""].join(" ");

function buildVectors(docs) {
  const tokenized = docs.map(tokenize);
  const df = new Map();
  tokenized.forEach((tokens) => new Set(tokens).forEach((t) => df.set(t, (df.get(t) || 0) + 1)));
  const N = docs.length;
  return tokenized.map((tokens) => {
    const tf = new Map();
    tokens.forEach((t) => tf.set(t, (tf.get(t) || 0) + 1));
    const vec = new Map();
    tf.forEach((count, t) => vec.set(t, (count / tokens.length) * (Math.log((N + 1) / (df.get(t) + 1)) + 1)));
    return vec;
  });
}

function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  a.forEach((v, k) => { na += v * v; if (b.has(k)) dot += v * b.get(k); });
  b.forEach((v) => { nb += v * v; });
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

// Fit a multinomial topic classifier on short, labeled domain examples.
const examples = [
  "frontend frontend react vue angular javascript typescript web ui browser css html accessibility",
  "backend backend api server java spring node express databases postgres sql distributed systems",
  "machine learning artificial intelligence ai ml python pytorch tensorflow neural networks nlp statistics data science",
  "design design figma wireframes prototyping usability ux research interaction graphics visual",
  "mobile android ios kotlin swift flutter apps smartphones react native",
  "cloud infrastructure devops reliability aws terraform docker kubernetes deployment observability",
  "embedded robotics sensors arduino electronics firmware hardware circuits microcontrollers",
  "product startups entrepreneurship strategy marketing business founders market growth",
];
const training = examples.map(text => tokenize(text));
const vocabulary = new Set(training.flat());
const likelihoods = training.map(words => {
  const counts = new Map();
  for (const word of words) counts.set(word, (counts.get(word) || 0) + 1);
  return new Map([...vocabulary].map(word => [word,
    Math.log(((counts.get(word) || 0) + 1) / (words.length + vocabulary.size))]));
});

function topicVector(document) {
  const words = tokenize(document).filter(word => vocabulary.has(word));
  if (!words.length) return new Map();
  const logs = likelihoods.map(model => words.reduce((sum, word) => sum + model.get(word), 0));
  const peak = Math.max(...logs);
  const values = logs.map(value => Math.exp(value - peak));
  const total = values.reduce((sum, n) => sum + n, 0);
  return new Map(values.map((v, i) => [i, Math.max(0, v / total - 1 / values.length)]));
}

const lower = (arr = []) => arr.map((x) => x.toLowerCase());
const overlapRatio = (a, b) => {
  const setA = new Set(lower(a)), setB = new Set(lower(b));
  const shared = [...setA].filter((x) => setB.has(x)).length;
  return shared / Math.max(1, Math.min(setA.size, setB.size));
};

/** me: lean user, others: lean users -> Map(userId -> { score, breakdown }) */
export function scoreMatches(me, others, partners = new Set(), semantic = null) {
  const documents = [me, ...others].map(documentOf);
  const vectors = buildVectors(documents);
  const topics = documents.map(topicVector);
  const preference = new Map();
  others.forEach((user, i) => {
    if (partners.has(String(user._id))) {
      for (const [topic, value] of topics[i + 1]) preference.set(topic, (preference.get(topic) || 0) + value);
    }
  });
  const result = new Map();
  others.forEach((o, i) => {
    const lexical = Math.min(1, cosine(vectors[0], vectors[i + 1]) * 2);
    const profileFit = Math.max(lexical, 0.8 * cosine(topics[0], topics[i + 1]));
    const historyFit = partners.has(String(o._id)) ? 0 : cosine(preference, topics[i + 1]);
    const sim = Math.max(semantic?.[i] != null ? 0.7 * semantic[i] + 0.3 * profileFit : profileFit, 0.4 * historyFit);
    const days = me.availability?.days || [], theirs = o.availability?.days || [];
    const dayFit = days.length && theirs.length ? overlapRatio(days, theirs) : 1;
    const flexible = me.availability?.hours === "Flexible" || o.availability?.hours === "Flexible";
    const parts = {
      skills: WEIGHTS.skills * Math.min(1, overlapRatio(me.skills, o.skills)),
      interests: WEIGHTS.interests * Math.min(1, overlapRatio(me.interests, o.interests)),
      availability: WEIGHTS.availability * (flexible || me.availability?.hours === o.availability?.hours ? dayFit : 0),
      role: WEIGHTS.role * (me.role !== o.role ? 1 : 0), // different roles = complementary
      similarity: WEIGHTS.similarity * sim,
    };
    const total = Object.values(parts).reduce((s, n) => s + n, 0);
    result.set(String(o._id), {
      score: Math.max(1, Math.min(99, Math.round(total))),
      breakdown: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Math.round(v)])),
    });
  });
  return result;
}

// Score the entire board together so each listing uses the same IDF weights.
export function rankListings(user, teams) {
  const docs = [documentOf(user), ...teams.map(t =>
    documentOf({ skills: t.listing.skills, bio: t.name + " " + t.goal }))];
  const vectors = buildVectors(docs);
  const topics = docs.map(topicVector);
  const known = new Set(lower(user.skills));
  return teams.map((team, i) => {
    const shared = team.listing.skills.filter(s => known.has(s.toLowerCase()));
    const coverage = shared.length / Math.max(1, team.listing.skills.length);
    const text = cosine(vectors[0], vectors[i + 1]);
    const topic = cosine(topics[0], topics[i + 1]);
    return { shared, score: Math.round(60 * coverage + 25 * text + 15 * topic) };
  });
}
