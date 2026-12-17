// Puts the visitor's own device first, with its steps open. Without this script the page still lists all three.
const agent=navigator.userAgent;
const device=/iPhone|iPad|iPod/.test(agent)||(/Macintosh/.test(agent)&&navigator.maxTouchPoints>1)?'iphone':/Android/.test(agent)?'android':/Windows/.test(agent)?'windows':'';
const card=device&&document.querySelector(`[data-device="${device}"]`);
if(card){card.classList.add('yours');card.querySelector('details').open=true;document.getElementById('in-app').after(card);}
// TikTok, Instagram and Facebook open links in their own small browser, where downloads and Add to Home Screen can fail.
if(/Instagram|FBAN|FBAV|musical_ly|BytedanceWebview|TikTok|trill/i.test(agent))document.getElementById('in-app').hidden=false;
