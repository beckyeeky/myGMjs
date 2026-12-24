const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const botClientSource=fs.readFileSync(require('node:path').join(__dirname,'../dist/jingyu-bot-client.js'),'utf8');
const source=fs.readFileSync(process.env.TEST_SOURCE||require('node:path').join(__dirname,'../X Enhancement Suite.user.js'),'utf8');
(async()=>{
for(const [background,foreground] of [['rgb(0, 0, 0)','rgb(231, 233, 234)'],['rgb(255, 255, 255)','rgb(15, 20, 25)'],['rgb(21, 32, 43)','rgb(247, 249, 249)']]) {
 const dom=new JSDOM(`<body style="background-color:${background}"><article style="background-color:transparent"><div data-testid="tweetText" style="color:${foreground}">text</div><div role="group"></div></article></body>`,{url:'https://x.com/home',runScripts:'outside-only'});
 const w=dom.window;let captured;
 w.html2canvas=async(clone,options)=>{captured={background:clone.style.backgroundColor,text:w.getComputedStyle(clone.querySelector('[data-testid="tweetText"]')).color,canvas:options.backgroundColor};return{toBlob:cb=>cb(null)}};
 w.alert=()=>{};w.console.log=()=>{};w.console.error=()=>{};
 w.eval(botClientSource);w.eval(source);w.document.querySelector('.tm-screenshot-btn').click();
 await new Promise(r=>setTimeout(r,30));
 assert.ok(captured,'capture called');assert.equal(captured.background,background);assert.equal(captured.text,foreground);assert.equal(captured.canvas,background);w.close();
}
console.log('3 screenshot theme cases passed (renderer input only, not pixel rendering)');
})().catch(e=>{console.error(e);process.exitCode=1});
