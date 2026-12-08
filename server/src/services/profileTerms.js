const stop = new Set("a an and for in of on the to using with".split(" "));
export function terms(text) {
  return (text.toLowerCase().match(/[a-z0-9]+(?:[+#]+|\.[a-z0-9]+)*/g) || []).filter(t => !stop.has(t));
}
