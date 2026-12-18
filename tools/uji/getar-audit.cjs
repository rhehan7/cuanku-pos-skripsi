// Audit getar (Log Q-290): Pressable yang menjalankan aksi (onPress) tetapi belum bergetar (pressFeedback / onPressIn).
// Pakai dari app/src: node ../../tools/uji/getar-audit.cjs
const fs=require('fs'),path=require('path');
const files=[];(function walk(d){for(const f of fs.readdirSync(d)){const p=path.join(d,f);if(fs.statSync(p).isDirectory())walk(p);else if(/\.tsx$/.test(f))files.push(p);}})('.');
for(const f of files){const s=fs.readFileSync(f,'utf8');let i=0;
 while((i=s.indexOf('<Pressable',i))>=0){let j=i,depth=0;for(;j<s.length;j++){const c=s[j];if(c==='{')depth++;else if(c==='}')depth--;else if(c==='>'&&depth===0&&s[j-1]!=='='){break;}}
  const tag=s.slice(i,j);const line=s.slice(0,i).split('\n').length;
  const hasPress=/\bonPress[=\s]/.test(tag)||/\{\.\.\.\w+/.test(tag);const hasFb=/pressFeedback|onPressIn/.test(tag);
  if(hasPress&&!hasFb)console.log(f+':'+line+'  '+tag.replace(/\s+/g,' ').slice(0,150));i=j;}}
