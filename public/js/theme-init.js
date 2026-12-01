// Applies the saved light or dark theme before the page paints (kept out of the HTML so the CSP can block inline scripts).
try { document.documentElement.dataset.theme = localStorage.getItem('nbl.theme') || 'dark'; } catch (e) { /* storage blocked */ }
