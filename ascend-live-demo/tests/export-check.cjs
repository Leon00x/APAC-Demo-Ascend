/* Optional integration check: requires Playwright and Chromium. */
const {execFileSync}=require('node:child_process');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const assert=require('node:assert/strict');
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'slides-export-'));
try{
 const deck=JSON.parse(fs.readFileSync('content/deck.json','utf8'));
 const bilingual=deck.bilingual!==false;
 const languages=bilingual?['zh','en']:['zh'];
 execFileSync(process.execPath,['tools/export.cjs','all','--lang',bilingual?'both':'zh','--output-dir',directory],{stdio:'inherit'});
 const html=fs.readFileSync(path.join(directory,'presentation.html'),'utf8');
 assert.equal([...html.matchAll(/<section class="slide /g)].length,deck.slides.length);
 assert.ok(!/<(?:script|link)[^>]+(?:src|href)="(?:js|css)\//.test(html));
 for(const lang of languages){
  const pdf=fs.readFileSync(path.join(directory,`presentation-${lang}.pdf`));
  assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
  assert.equal([...pdf.toString('latin1').matchAll(/\/Type\s*\/Page\b/g)].length,deck.slides.length,'PDF page count must match deck');
 }
 const selected=path.join(directory,'selected');
 const before=fs.readFileSync('content/deck.json','utf8');
 const spec=deck.slides.length>1?`${deck.slides.length},1`:'1';
 const selectedLanguage=languages.at(-1);
 execFileSync(process.execPath,['tools/export.cjs','all','--lang',selectedLanguage,'--slides',spec,'--output-dir',selected],{stdio:'inherit'});
 const expected=Math.min(2,deck.slides.length);
 assert.equal([...fs.readFileSync(path.join(selected,'presentation.html'),'utf8').matchAll(/<section class="slide /g)].length,expected);
 assert.equal([...fs.readFileSync(path.join(selected,`presentation-${selectedLanguage}.pdf`)).toString('latin1').matchAll(/\/Type\s*\/Page\b/g)].length,expected);
 assert.equal(fs.readFileSync('content/deck.json','utf8'),before);
 console.log(`PASS: CLI exports self-contained HTML and PDF (${languages.join(', ')}) with the expected page counts.`);
}finally{fs.rmSync(directory,{recursive:true,force:true});}
