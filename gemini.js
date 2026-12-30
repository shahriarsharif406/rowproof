/* Optional Gemini call. The key stays in memory only and travels in a header, never in the URL. */
(function (root) {
  const BASE = 'https://generativelanguage.googleapis.com/v1beta/';
  function pickModel(models) {
    const ver = n => parseFloat((n.match(/gemini-(\d+(\.\d+)?)/) || [])[1] || 0);
    return models.filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map(m => m.name)
      .filter(n => /flash/.test(n) && !/2\.5|image|tts|audio|live|embed/.test(n) && ver(n) >= 3)
      .sort((a, b) => ver(b) - ver(a) || /preview|exp/.test(a) - /preview|exp/.test(b) || a.length - b.length)[0];
  }
  async function call(url, key, body) {
    const r = await fetch(url, { method: body ? 'POST' : 'GET',
      headers: { 'x-goog-api-key': key, ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body) });
    if (!r.ok) throw new Error('Gemini request failed (' + r.status + ')');
    return r.json();
  }
  async function ask(key, prompt) {
    const model = pickModel((await call(BASE + 'models?pageSize=200', key)).models || []);
    if (!model) throw new Error('No suitable Gemini Flash model is available for this key');
    const res = await call(BASE + model + ':generateContent', key, { contents: [{ parts: [{ text: prompt }] }] });
    const text = (res.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
    return { model: model.replace('models/', ''), text };
  }
  const api = { ask, pickModel };
  if (typeof module !== 'undefined') module.exports = api; else root.Gemini = api;
})(this);
