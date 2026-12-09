const fs = require('fs');
const path = require('path');
function transformAnalyzer(text) {
  const old = 'else if (j.poll) poll = setInterval(load, j.poll * 1000);';
  const next = 'else if (j.poll) poll = setInterval(load, j.source === "twelvedata" ? 300000 : j.poll * 1000);';
  if (!text.includes(next)) {
    if (!text.includes(old)) throw new Error('Analyzer polling differs. No files changed. Supply your current components/Analyzer.js.');
    text = text.replace(old, next);
  }
  return text.replaceAll('Twelve Data (1 min refresh)', 'Twelve Data (5 min refresh)');
}
function transformGuide(text) {
  if (text.includes('const refreshMs=feed?.source===')) return text;
  const replacements = [
    ['let active=true,timer,controller;', 'let active=true,timer,controller,delay=300000;'],
    ['timer=setTimeout(load,60000)', 'timer=setTimeout(load,delay)'],
    ['const sources=new Set(values.map(v=>v.source));', 'delay=values.some(v=>v.source==="twelvedata")?300000:60000;\n        const sources=new Set(values.map(v=>v.source));'],
    ['  const report=useMemo(()=>{', '  const refreshMs=feed?.source==="twelvedata"?300000:60000;\n  const report=useMemo(()=>{'],
    ['clock-feed.receivedAt>120000', 'clock-feed.receivedAt>refreshMs+120000'],
    ['[feed,error,disabled,clock,planOpts?.riskPct,planOpts?.capital]', '[feed,error,disabled,clock,refreshMs,planOpts?.riskPct,planOpts?.capital]'],
    ['It refreshes once a minute while visible,', 'It refreshes every five minutes for Twelve Data and every minute for other feeds while visible,']
  ];
  for (const [from, to] of replacements) {
    if (!text.includes(from)) throw new Error('Trade Entry Guide differs. No files changed. Supply your current components/TradeEntryPlaybook.js.');
    text = text.replaceAll(from, to);
  }
  return text;
}
function install(projectArg) {
  if (!projectArg) throw new Error('Usage: node install.cjs "C:\\path\\to\\extracted-project"');
  const project=path.resolve(projectArg);
  if (!fs.existsSync(path.join(project,'package.json'))) throw new Error('Choose the project folder containing package.json.');
  const changes = new Map();
  for (const [relative, transform] of [['components/Analyzer.js',transformAnalyzer],['components/TradeEntryPlaybook.js',transformGuide]]) {
    const target=path.join(project,relative);
    if (!fs.existsSync(target)) {
      if (relative.includes('TradeEntry')) { console.log('Trade Entry Guide is not installed; chart refresh will still be updated.'); continue; }
      throw new Error('Missing '+relative);
    }
    changes.set(relative,transform(fs.readFileSync(target,'utf8')));
  }
  const stamp=Date.now().toString();
  const upload=path.join(__dirname,'upload-ready-'+stamp);
  for (const [relative,text] of changes) {
    const target=path.join(project,relative),backup=path.join(project,'.refresh-backup',stamp,relative),out=path.join(upload,relative);
    fs.mkdirSync(path.dirname(backup),{recursive:true}); fs.copyFileSync(target,backup);
    fs.mkdirSync(path.dirname(out),{recursive:true}); fs.writeFileSync(out,text); fs.writeFileSync(target,text);
  }
  console.log('Updated chart and any installed Guide. Upload the CONTENTS of: '+upload);
}
module.exports={transformAnalyzer,transformGuide};
if(require.main===module) { try {install(process.argv[2]);} catch(e) {console.error(e.message);process.exitCode=1;} }
