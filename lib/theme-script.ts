/** The key next-themes saves the chosen theme under, and what applies before one is chosen. */
export const THEME_STORAGE_KEY = "theme";
export const DEFAULT_THEME = "dark";

/**
 * Sets the theme from the page's head, before anything can be painted. next-themes does the same
 * from inside the body, where a slow load can show the light background first as a white flash.
 */
export const themeScript = `(function(){var t=${JSON.stringify(DEFAULT_THEME)};try{t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})||t}catch(e){}if(t==="system")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";var d=document.documentElement;d.classList.add(t);d.style.colorScheme=t})()`;
