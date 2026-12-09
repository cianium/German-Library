// Article UI locale is independent of the language in which an article was written.
export function articleLanguage(req) {
  const cookies=String(req.headers?.cookie||'');
  const preferred=cookies.split(';').map(part=>part.trim()).find(part=>part.startsWith('lexipfad_language='));
  const language=preferred==='lexipfad_language=fa'?'fa':'de';
  return {language,direction:language==='fa'?'rtl':'ltr',t:(fa,de)=>language==='fa'?fa:de};
}

export function editorialLanguage(value) {
  const language=['fa','de','en'].includes(value)?value:'de';
  return {language,direction:language==='fa'?'rtl':'ltr'};
}

// Avoid CDN reuse across visitors when choosing the initial HTML from a cookie.
export const articleLanguageHeaders={'Cache-Control':'private, no-store','Vary':'Cookie'};
