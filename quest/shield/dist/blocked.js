const info = (() => { try { return JSON.parse(decodeURIComponent(location.hash.slice(1))); } catch { return {}; } })();
const host = (() => { try { return new URL(info.url).hostname; } catch { return 'This site'; } })();
document.getElementById('why').textContent = info.kind === 'phishing'
  ? `${host} is on a public list of sites that pretend to be someone else to steal passwords or payments.`
  : `${host} is on a public list of sites that are spreading malware right now.`;
document.getElementById('back').onclick = () => (history.length > 2 ? history.go(-2) : location.replace('about:blank'));
document.getElementById('open').onclick = async () => {
  await browser.runtime.sendMessage({ action: 'cueShieldPass', url: info.url });
  location.replace(info.url);
};
