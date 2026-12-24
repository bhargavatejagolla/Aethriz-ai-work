import { WEBSITE_LANGUAGE_CODES } from "@/lib/languages-shared";

export const PENDING_CLASS = "i18n-pending";

/**
 * Runs while the page is parsed, before the first paint. The server always sends English, so for any other
 * language this sets the document language and hides the page until the wording is in place. The timer shows
 * the page anyway if that never happens, for example when a script fails to load.
 * Keep the order of preference in step with getStoredLanguage in lib/language.ts.
 */
export const LANGUAGE_INIT_SCRIPT = `(function(){try{
var codes=${JSON.stringify(WEBSITE_LANGUAGE_CODES)},root=document.documentElement;
var lang=localStorage.getItem("aethriz_preferred_language");
if(!lang){lang=(navigator.languages||[]).map(function(l){return l.toLowerCase().split("-")[0]}).filter(function(l){return codes.indexOf(l)>-1})[0]}
if(!lang||lang==="en"||codes.indexOf(lang)<0)return;
root.lang=lang;root.classList.add("${PENDING_CLASS}");
setTimeout(function(){root.classList.remove("${PENDING_CLASS}")},4000);
}catch(e){}})()`;
