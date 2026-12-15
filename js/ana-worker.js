/* Worker analisis lagu MME: tempo, birama, ketukan 1, beat map. */
importScripts('ana.js');
onmessage = e => {
  try { postMessage({ ok: 1, A: mmeAnalyze(e.data.x, e.data.sr, e.data.opt) }); }
  catch (err) { postMessage({ ok: 0, m: String(err && err.message || err) }); }
};
