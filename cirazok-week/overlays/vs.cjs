const {chromium}=require("playwright"),fs=require("fs"),path=require("path");
(async()=>{const b=await chromium.launch(),p=await b.newPage();await p.goto("file://"+path.join(__dirname,"vs.html"));
const u=await p.evaluate(()=>window.ready);fs.writeFileSync(path.join(__dirname,"dist/VS_linija_3x4.png"),Buffer.from(u.split(",")[1],"base64"));await b.close();})();
