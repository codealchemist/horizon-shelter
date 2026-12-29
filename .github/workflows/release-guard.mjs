#!/usr/bin/env node
// Checks that a release pull request changes only the version and the changelog.
// BranchValet runs it before it opens or updates one. A project can have a copy of this file
// in .github/workflows, where release-guard.yml runs it for each release pull request. So it
// needs nothing but Node and Git, and it only reads commits.
import {execFile} from 'node:child_process';
import {realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual,promisify} from 'node:util';

export const RELEASE_FILES=['CHANGELOG.md','package.json','package-lock.json'];
const VERSION=/^(\d+)\.(\d+)\.(\d+)$/;
export const plainVersion=text=>VERSION.test(text||'');
export function compareVersions(a,b){
  const [x,y]=[a,b].map(text=>VERSION.exec(text).slice(1).map(Number));
  return x[0]-y[0]||x[1]-y[1]||x[2]-y[2];
}
export const heading=line=>/^## \[?v?(\d+\.\d+\.\d+)\b/.exec(line)?.[1];

function read(text,file,problems){
  let data;
  try{data=JSON.parse(text);}catch{}
  if(!data||typeof data!=='object'||Array.isArray(data)){problems.push(file+' is not valid JSON.');return null;}
  // JSON.parse keeps only the last of two equal keys. Another reader could take the first.
  let keys=0;
  const count=value=>{if(value&&typeof value==='object')for(const item of Object.values(value)){if(!Array.isArray(value))keys++;count(item);}};
  count(data);
  if((text.match(/"[^"\\]*(?:\\.[^"\\]*)*"(\s*:)?/g)||[]).filter(part=>part.endsWith(':')).length!==keys){problems.push(file+' has a repeated key.');return null;}
  return data;
}
const lines=text=>text.replace(/\r/g,'').split('\n').filter(line=>line.trim());
// The first line of the old text that the new one lacks. Lines in between are additions.
function lost(before,after){
  let at=0;
  for(const line of lines(before)){
    while(at<after.length&&after[at]!==line)at++;
    if(at++>=after.length)return line;
  }
  return undefined;
}
// Whether the new lines are one block: the entry for the version, right before an older
// section or at the end. A changelog that did not exist has nothing to protect.
function onlyAdds(before,after,version){
  const start=after.findIndex(line=>heading(line)===version),end=start+after.length-before.length;
  return !before.length||isDeepStrictEqual([...after.slice(0,start),...after.slice(end)],before)&&(end===after.length||after[end].startsWith('## '));
}

// changed: paths of all changed files. before and after: {path: {mode, text}} of the
// three files, without the ones that do not exist. Returns what is wrong, or [].
export function releaseProblems({changed,before,after,title}){
  const problems=changed.filter(path=>!RELEASE_FILES.includes(path)).map(path=>'It changes '+path+'. A release changes only '+RELEASE_FILES.join(', ')+'.');
  for(const path of RELEASE_FILES){
    const old=before[path],now=after[path];
    if(old&&!now)problems.push('It deletes '+path+'.');
    if(!old&&now&&path!=='CHANGELOG.md')problems.push('It adds '+path+'.');
    if(now&&(old?now.mode!==old.mode:now.mode!=='100644'))problems.push('It changes the file mode of '+path+'.');
  }
  if(!after['package.json']||!before['package.json'])return problems.length?problems:['There is no package.json.'];

  const old=read(before['package.json'].text,'package.json on the base branch',problems),now=read(after['package.json'].text,'package.json',problems);
  if(!old||!now)return problems;
  const {version:from,...oldRest}=old,{version,...rest}=now;
  // In these two, the order of the keys has a meaning.
  if(!isDeepStrictEqual(oldRest,rest)||['exports','imports'].some(key=>JSON.stringify(old[key])!==JSON.stringify(now[key])))problems.push('package.json changes more than the version.');
  if(!plainVersion(from)||!plainVersion(version))return [...problems,'The version in package.json is not of the form 1.2.3.'];
  if(compareVersions(version,from)<=0)problems.push('The version '+version+' is not higher than '+from+'.');

  const locks=[before,after].map((side,i)=>side['package-lock.json']&&read(side['package-lock.json'].text,'package-lock.json'+(i?'':' on the base branch'),problems));
  if(locks[0]&&locks[1]){
    const root=locks[1].packages?.[''];
    if(locks[1].version!==version||root&&root.version!==version)problems.push('The version in package-lock.json is not '+version+'.');
    for(const lock of locks){delete lock.version;if(lock.packages?.[''])delete lock.packages[''].version;}
    if(!isDeepStrictEqual(...locks))problems.push('package-lock.json changes more than the version, such as a dependency.');
  }

  const text=before['CHANGELOG.md']?.text||'',changelog=lines(after['CHANGELOG.md']?.text||''),gone=lost(text,changelog);
  if(gone!==undefined)problems.push('CHANGELOG.md loses or changes an earlier line: '+gone.slice(0,120));
  const known=lines(text).map(heading).filter(Boolean),found=changelog.map(heading).filter(Boolean),added=found.filter(item=>!known.includes(item));
  if(known.includes(version))problems.push('CHANGELOG.md already had an entry for '+version+'.');
  else if(found.length!==known.length+1||added[0]!==version)problems.push('CHANGELOG.md must get one new entry, for '+version+'. New ones: '+(added.join(', ')||'none')+'.');
  else if(found[0]!==version)problems.push('The entry for '+version+' is not the first one in CHANGELOG.md.');
  else if(gone===undefined&&!onlyAdds(lines(text),changelog,version))problems.push('CHANGELOG.md changes outside the new entry for '+version+'.');

  const named=String(title).match(/(?<![\d.])\d+\.\d+\.\d+(?![\d.]*\d)/g)||[];
  if(named.length!==1||named[0]!==version)problems.push('The title of the pull request does not name the version '+version+'.');
  return problems;
}

// git: runs Git in the repository and gives its output. The pull request is compared with
// the commit where it left the base branch, as GitHub does.
export async function checkRelease({git,base,head,title}){
  const run=(...args)=>git('--no-replace-objects',...args),from=(await run('merge-base',base,head)).trim();
  const changed=(await run('diff-tree','-r','--name-only','--no-renames','-z',from,head)).split('\0').filter(Boolean);
  async function side(commit){
    const files={};
    for(const entry of (await run('ls-tree','-z','--full-tree',commit,'--',...RELEASE_FILES)).split('\0').filter(Boolean)){
      const [,mode,type,id,path]=/^(\d+) (\w+) ([a-f0-9]+)\t([^]*)$/.exec(entry);
      files[path]={mode,text:type==='blob'?await run('cat-file','blob',id):''};
    }
    return files;
  }
  return releaseProblems({changed,before:await side(from),after:await side(head),title});
}

async function main(argv){
  const value=name=>argv[argv.indexOf(name)+1],[base,head,title]=['--base','--head','--title'].map(name=>argv.includes(name)?value(name):'');
  if(![base,head].every(commit=>/^[a-f0-9]{40}([a-f0-9]{24})?$/.test(commit||''))||!title){console.error('Usage: node release-guard.mjs --base COMMIT --head COMMIT --title "Release v1.2.3"');process.exitCode=2;return;}
  const git=async(...args)=>(await promisify(execFile)('git',args,{maxBuffer:64<<20})).stdout;
  const problems=await checkRelease({git,base,head,title});
  if(!problems.length)return console.log('Only the version and the changelog change.');
  // GitHub reads commands from the output, so a file name must not be able to write one.
  for(const problem of problems){const text=problem.replace(/[\x00-\x1f\x7f-\x9f]/g,' ');console.log(process.env.GITHUB_ACTIONS?'::error title=Release check::'+text.replace(/%/g,'%25'):'✗ '+text);}
  process.exitCode=1;
}
if(process.argv[1]&&realpathSync(process.argv[1])===fileURLToPath(import.meta.url))
  main(process.argv.slice(2)).catch(error=>{console.error(error.stderr||error.message);process.exitCode=1;});
