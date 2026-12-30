import { _electron as electron, expect } from "@playwright/test";
import path from "path"; import fs from "fs";
const UD="/tmp/upg-ud"; fs.rmSync(UD,{recursive:true,force:true});
const quit=async()=>{await a.app.close().catch(()=>{});let calm=0;while(calm<6){let hit=false;for(const p of fs.readdirSync("/proc")){if(!/^\d+$/.test(p)||p==process.pid)continue;let c="";try{c=fs.readFileSync(`/proc/${p}/cmdline`,"utf8")}catch{}if(c.includes("--user-data-dir="+UD)&&c.includes("electron/dist")){hit=true;try{process.kill(+p,"SIGTERM")}catch{}}}calm=hit?0:calm+1;await new Promise(r=>setTimeout(r,500))}};
let n=0; const res=[];
const start=async(root)=>{const app=await electron.launch({executablePath:path.join(root,"node_modules/electron/dist/electron"),args:[path.join(root,"electron/main.cjs"),"--no-sandbox","--disable-gpu","--password-store=gnome-libsecret",`--user-data-dir=${UD}`],env:{...process.env},cwd:root});
 const page=await app.firstWindow();page.setDefaultTimeout(12000);page.errs=[];page.on("pageerror",e=>page.errs.push(e.message));await page.waitForLoadState("domcontentloaded");return{app,page}};
const step=async(name,page,fn)=>{try{const r=await fn();res.push(`OK ${name} ${r??""}`)}catch(e){res.push(`BŁĄD ${name}: ${e.message.split("\n").slice(0,5).join(" | ")}`);console.log("EKRAN",(await page().locator("body").innerText().catch(()=>"")).slice(0,500))}
 await page().screenshot({path:`/tmp/shots/${String(++n).padStart(2,"0")}.png`}).catch(()=>{});console.log(res.at(-1))};
let a; const P=()=>a.page;
const setts=async(tab)=>{await P().locator("#nav-settings").click();await P().locator("#tab-settings").click();await P().locator(`#btn-settings-tab-${tab}`).click()};
const day=n=>new Date(Date.now()-n*864e5).toISOString().slice(0,10);
const drop=csv=>P().evaluate(t=>{const d=new DataTransfer();d.items.add(new File([t],"w.csv",{type:"text/csv"}));window.dispatchEvent(new DragEvent("drop",{dataTransfer:d,bubbles:true}))},csv);
a=await start("/tmp/saldo-pin");
await step("1.9.0 w trybie PIN: profil z PIN-em 2468, konto, import",P,async()=>{
 await P().locator("#btn-onboarding-start").click();await P().locator("#input-onboarding-name").fill("Anna z PIN-em");await P().locator("#btn-onboarding-profile-next").click();
 const w=P().locator("#onboarding-wizard");for(const r of[0,1]){for(const d of"246813")await w.getByRole("button",{name:d,exact:true}).click();if(r==0)await P().getByRole("heading",{name:"Powtórz kod PIN"}).waitFor()}
 const sb=P().locator("#btn-onboarding-skip-biometrics");await Promise.race([sb.waitFor(),P().locator("#btn-tour-skip").waitFor()]);if(await sb.isVisible())await sb.click();
 await P().locator("#btn-tour-skip").click();await setts("accounts");if(await P().locator("#btn-open-add-account").isVisible())await P().locator("#btn-open-add-account").click();
 await P().locator("#input-account-name").fill("Konto osobiste");await P().locator("#input-account-balance").fill("5000,50");await P().locator("#btn-save-new-account").click();
 await P().locator("[id^=account-balance-]").waitFor();
 await P().locator("#btn-quick-add-tx").click();await P().locator("#input-tx-amount").click();await P().keyboard.type("19,99");await P().locator("#input-tx-name").fill("Wpis sprzed 1.9.2");await P().locator("#btn-tx-submit").click();await P().waitForTimeout(1500);
 });
await quit();a=await start("/tmp/saldo-190"); let key="";
await step("1.9.0: założenie skarbca bez PIN-u",P,async()=>{
 await P().getByRole("button",{name:"Dalej"}).click();key=await P().getByTestId("recovery-key").innerText();await P().getByLabel(/Zapisałem klucz/).check();await P().getByLabel(/drugą grupę/).fill(key.split("-")[1]);await P().getByRole("button",{name:"Zaszyfruj dane"}).click();
 await P().waitForTimeout(5000).catch(()=>{});const t=(await P().locator("body").innerText().catch(()=>"restart"));await a.app.close().catch(()=>{});return t.slice(0,120).replace(/\n/g," / ")});
await quit();
a=await start("/home/user/saldo");
await step("main: pyta o stary PIN, zły odrzuca, dobry przyjmuje",P,async()=>{
 await expect(P().locator("#vault-title")).toContainText("Podaj stary PIN profilu",{timeout:20000});
 await P().getByRole("textbox",{name:"Stary PIN profilu"}).fill("1111");await P().getByRole("button",{name:"Dalej"}).click();await P().getByText("Nieprawidłowy PIN.").waitFor();
 await P().getByRole("textbox",{name:"Stary PIN profilu"}).fill("246813");await P().getByRole("button",{name:"Dalej"}).click();
 await P().waitForTimeout(3000)});
await quit();
a=await start("/home/user/saldo");
await step("main: po restarcie jeden PIN otwiera, dane są",P,async()=>{
 await expect(P().locator("#vault-title")).toHaveText("Odblokuj Saldo",{timeout:20000});await P().getByRole("textbox",{name:"PIN",exact:true}).fill("246813");await P().getByRole("button",{name:"Odblokuj",exact:true}).click();
 await P().locator("#nav-transactions").click();await P().getByText("Wpis sprzed 1.9.2").first().waitFor();await setts("accounts");return (await P().locator("[id^=account-balance-]").innerText())});
await step("main: stare konto pyta o dzień stanu przy imporcie",P,async()=>{
 await P().locator("#nav-transactions").click();await drop(`Data;Kwota;Tytuł\n${day(20)};9200,00;Pensja\n${day(5)};-3048,14;Remont`);await P().getByRole("button",{name:/podgląd/i}).click();await P().locator("#btn-confirm-import").waitFor();
 const q=P().locator("#import-stated-balance");await q.waitFor();const t=(await q.innerText()).replace(/\s+/g," ");await P().screenshot({path:"/tmp/shots/import.png"});if(await P().locator("#btn-confirm-import").isEnabled())throw new Error("import bez dnia");await P().locator("#input-import-balance-date").fill(day(1));await P().locator("#btn-confirm-import").click();await P().waitForTimeout(800);await setts("accounts");return t+" => "+(await P().locator("[id^=account-balance-]").innerText())});
await step("main: drugi import już nie pyta od nowa",P,async()=>{
 await P().locator("#nav-transactions").click();await drop(`Data;Kwota;Tytuł\n${day(15)};-10,00;Kiosk`);await P().getByRole("button",{name:/podgląd/i}).click();await P().locator("#btn-confirm-import").waitFor();
 const t=(await P().locator("#import-stated-balance").innerText().catch(()=>"brak pytania")).replace(/\s+/g," ");await P().locator("#btn-confirm-import").click();await P().waitForTimeout(800);await setts("accounts");return t+" => "+(await P().locator("[id^=account-balance-]").innerText())});
await step("main: ustawienia bezpieczeństwa, blokada i odblokowanie",P,async()=>{await setts("security");await P().screenshot({path:"/tmp/shots/bezp.png",fullPage:true});await P().locator("#btn-lock-vault").click();await expect(P().locator("#vault-title")).toHaveText("Odblokuj Saldo");await P().getByRole("textbox",{name:"PIN",exact:true}).fill("246813");await P().keyboard.press("Enter");await P().locator("#app-root-shell").waitFor()});
await step("main: widoki bez błędów",P,async()=>{for(const s of["start","transactions","plan","wealth","analysis","settings"]){await P().locator(`#nav-${s}`).click();await P().waitForTimeout(500);await P().screenshot({path:`/tmp/shots/v-${s}.png`})}if(P().errs.length)throw new Error(P().errs.join(";"))});
await a.app.close();
const blob=fs.readdirSync(UD,{recursive:true}).filter(f=>fs.statSync(path.join(UD,f)).isFile()&&fs.readFileSync(path.join(UD,f)).includes("Wpis sprzed 1.9.2"));
console.log("Jawny wpis w plikach:",blob);console.log("\n"+res.join("\n"));process.exit(0);
