// Bundle the same offline converter for Android WebView and Electron.
const path = require('node:path'), fs = require('node:fs'), esbuild = require('esbuild');
process.chdir(__dirname);
const dir = '../../app/src/main/assets/documents';
fs.mkdirSync(dir, {recursive:true});
const licenses = [];
for (const name of ['cfb','saxes','xmlchars','pdfjs-dist','node-unrar-js','fflate','adler-32','crc-32']) {
  const base = 'node_modules/'+name;
  if (!fs.existsSync(base)) continue;
  const license = fs.readdirSync(base).find(n=>/^license(\..*)?$/i.test(n));
  if(name==='saxes'){licenses.push('saxes\n'+fs.readFileSync('saxes-LICENSE','utf8'));continue}
  if(!license) throw Error('missing license '+name);
  licenses.push(name+' '+require('./'+base+'/package.json').version+'\n'+fs.readFileSync(base+'/'+license,'utf8'));
}
licenses.push(fs.readFileSync('node_modules/pdfjs-dist/cmaps/LICENSE','utf8'));
fs.writeFileSync(dir+'/NOTICES.txt',licenses.join('\n\n'));
const cmaps = {};
for(const p of fs.readdirSync('node_modules/pdfjs-dist/cmaps')) if(p.endsWith('.bcmap'))
  cmaps[p.slice(0,-6)] = fs.readFileSync('node_modules/pdfjs-dist/cmaps/'+p).toString('base64');
esbuild.buildSync({absWorkingDir:__dirname,entryPoints:['convert.js'], outfile:dir+'/convert.js', platform:'browser',
  target:'chrome95',bundle:true,minify:true,format:'iife',loader:{'.wasm':'binary'},
  define:{'import.meta.url':'"https://reader.invalid/convert.js"',CMAP:JSON.stringify(cmaps)},
  alias:{'cfb':path.resolve('node_modules/cfb/dist/cfb.js')}, logLevel:'error'});
