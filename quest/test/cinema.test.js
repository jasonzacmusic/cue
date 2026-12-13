// Run with node --test quest/test/cinema.test.js. Exercise the shipped content script.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const src = fs.readFileSync(require.resolve('../shield/src/vrscreen.js'), 'utf8');
function detect(file, width, height, metadata) {
  const document = {title: '', querySelectorAll: () => metadata ? [{textContent: JSON.stringify(metadata)}] : []};
  const api = vm.runInNewContext(src.slice(src.indexOf('const SHAPES'), src.indexOf('// ---')) +
    '\n({guessShape,guessPacking})', {document, location: {pathname:'/watch'}});
  const video = {currentSrc:'https://example.org/' + file, videoWidth:width, videoHeight:height};
  return [api.guessShape(video), api.guessPacking(video)];
}
// The canonical shape id carries a default layout. An independent packing value overrides it.
for (const [file,w,h,shape,packing,meta] of [
  ['VR180_SBS.webm',3840,1920,'180-sbs','sbs'],
  ['VR180_TB.mp4',2048,4096,'180-sbs','tb'],
  ['VR180_mono.mpd',4096,2048,'180','mono'],
  ['360_SBS.mp4',7680,1920,'360-tb','sbs'],
  ['360_top-bottom.m3u8',4096,4096,'360-tb','tb'],
  ['movie.mp4?token=VR180_SBS',3840,1920,'flat',null],
  ['movie-360p.mp4',640,360,'flat',null],
  ['video.mp4',4096,2048,'360-tb','sbs',{screenType:'sphere',stereoMode:'sbs'}],
  ['video-3d.mp4',1920,1080,'flat',null],
  ['fisheye_180_lr.mp4',4000,2000,'fisheye-sbs','sbs']
]) test(file, () => assert.deepEqual(detect(file,w,h,meta),[shape,packing]));
