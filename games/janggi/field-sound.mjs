// Non-musical prop sounds. Each transient uses the battle clock rather than
// wall time. Reuse the existing damped body, air and friction generators.
function rotors(begin,end,volume,{friction,wind,next,impulse}){
 wind(begin,end-begin,.32);
 let t=begin;
 while(t<end){
  const u=(t-begin)/(end-begin),gain=volume*Math.sin(u*Math.PI)**.84;
  impulse(t,.091,gain*.376,61+4*next(),.58);
  friction(t,.118,gain,.043);
  friction(t+.017,.103,gain*.36,.076);
  t+=.076+.016*u+.0038*next();
 }
}
// The short reaction sits under a spoken reply. Use a quiet mechanical or
// physical accent on the key frames, then leave room for the flag cloth.
function aside(material,take,at,{impulse,wind,friction,next}){
 const knock=(t,frequency,level=.09)=>{
  const a=at(t);
  impulse(a,.162,level,frequency,.68);
  friction(a+.013,.096,level*.82,.12);
 };
 if(material==='cyber'){
  if(!take){
   friction(at(.543),at(.584)-at(.543),.121,.069);
   knock(.584,286,.131);
   wind(at(.588),at(.655)-at(.588),.254);
   friction(at(.594),.51,.17,.1);
  }else if(take===1){
   for(const t of [.548,.594,.646]){
    wind(at(t)-.121,.249,.199);
    impulse(at(t),.19,.107,103,.54);
    friction(at(t)+.023,.192,.128,.083);
   }
  }else{
   knock(.491,195);
   knock(.525,251,.071);
   wind(at(.535),at(.62)-at(.535),.243);
   friction(at(.571),.411,.132,.073);
   knock(.614,139,.132);
   wind(at(.614),.571,.24);
  }
 }else if(material==='plastic'){
  if(!take){
   const start=at(.492),end=at(.642);
   for(let t=start;t<end;t+=.097+next()*.009){
    const u=(t-start)/(end-start),v=Math.sin(u*Math.PI);
    impulse(t,.138,v*.087,88+11*u,.67);
    friction(t+.029,.163,v*.094,.063);
   }
   wind(at(.577),.583,.187);
  }else if(take===1){
   knock(.541,124,.113);
   knock(.56,191,.078);
   for(const t of [.557,.589])friction(at(t),.216,.108,.197,.82);
   knock(.644,117,.143);
  }else{
   wind(at(.468),at(.564)-at(.468),.182);
   knock(.568,93,.166);
   knock(.597,162,.08);
   friction(at(.593),.413,.144,.119,.91);
  }
 }else if(material==='classic'){
  if(!take){
   for(const t of [.509,.575])friction(at(t),.29,.173,.061,.78);
   knock(.532,236,.073);
   knock(.598,176,.161);
  }else if(take===1){
   for(let i=0;i<7;i++){
    knock(.511+.0053*i,174+next()*41,.066);
    knock(.589+.0062*i,155+next()*26,.072);
   }
   wind(at(.583),.424,.158);
  }else{
   wind(at(.531),at(.572)-at(.531),.173);
   knock(.572,74,.167);
   impulse(at(.572)+.013,.354,.069,811,.29);
   knock(.596,411,.073);
  }
 }else if(material==='jade'){
  if(take===1){
   for(const t of [.499,.552,.597]){
    wind(at(t)-.149,.42,.25);
    friction(at(t),.237,.117,.083,.78);
   }
  }else{
   for(const t of (take===0?[.501,.617]:[.484,.605])){
    const start=at(t);
    friction(start,.478,.202,.132,.73);
    for(let i=0;i<17;i++){
     const u=(i+.25*next())/17;
     friction(start+.014+.41*u,.099,.121*(1-u),.178);
     if(i%3===0)impulse(start+.054+.491*u,.076,.048*(1-u),712+next()*312,.63);
    }
   }
  }
 }else if(material==='oak'){
  if(!take){
   // The skin answers the drumstick with two decreasing bounces.
   for(const [t,l] of [[.537,.154],[.585,.099],[.618,.064]]){
    knock(t,213,l*.74);
    impulse(at(t)+.014,.529,l,88,.29,.003,.34+2*l);
   }
  }else{
   const start=at(.517),end=at(.651);
   for(let t=start;t<end;t+=.119+next()*.022){
    if(t>at(.567)&&t<at(.606))continue;
    const weight=take===1?.066:.098;
    friction(t,.123,weight,.16);
    impulse(t+.023,.066,weight,152+next()*42,.72);
   }
   knock(.62,take===1?327:257,.075);
   if(take===2)impulse(at(.622),.296,.046,733,.41);
  }
 }
}
export function retreatSounds(material,stamp,tools,take=0){
 const {friction,wind,next,impulse}=tools;
 if(material==='flat'){
  if(take===0){
   const start=stamp(.284),duration=stamp(.573)-start;
   friction(start,duration,.282,.146,.62);
   wind(stamp(.373),stamp(.527)-stamp(.373),.345);
  }else if(take===1){
   const t=stamp(.291);
   impulse(t,.223,.24,135,.61);
   impulse(t+.043,.279,.116,512,.47);
   friction(t+.021,stamp(.577)-t,.224,.08,.74);
   for(let n=0;n<11;n++){
    const v=stamp(.302+.014*n);
    impulse(v,.093,.076,437+236*next(),.71);
    friction(v+.031,.094,.141,.16);
   }
  }else{
   const t=stamp(.305);
   wind(t-.318,.311,.342);
   impulse(t,.451,.336,69,.55);
   impulse(t+.006,.196,.213,181,.78);
   friction(t,.272,.302,.061);
   impulse(t+.154,.134,.132,89,.74);
   friction(stamp(.362),.171,.19,.149);
  }
 }else if(material==='cyber'){
  const jump=stamp(.332);
  wind(stamp(.264),stamp(.53)-stamp(.264),.31);
  for(let i=0;i<6;i++){
   const at=stamp(.27+.026*i);
   friction(at,.444,.239,.052);
   wind(at,.445,.34);
   impulse(at+.036,.195,.12,83,.62);
  }
  impulse(jump,.48,.19,63,.56);
  const snap=stamp(.51);
  wind(snap-.305,.38,.486);
  impulse(snap,.401,.281,76,.49);
  friction(snap+.03,.531,.224,.138);
  wind(stamp(.673),.61,.225);
 }else if(material==='plastic'){
  rotors(stamp(.141),stamp(.586),.43,tools);
  for(let j=0;j<4;j++)impulse(stamp(.439+j*.018),.072,.107,413,.68);
  // Radio squelch cuts off when the last aircraft is out of sight.
  for(let j=0;j<2;j++){
   const at=stamp(.515+j*.055);
   friction(at,.325,.147,.176);
   impulse(at+.009,.093,.089,512,.83);
  }
  impulse(stamp(.705),.14,.137,143,.67);
 }else if(material==='jade'){
  wind(stamp(.221),stamp(.57)-stamp(.221),.339);
  for(let i=0;i<14;i++){
   const u=stamp(.308+i*.012);
   friction(u,.284,.16,.139);
   impulse(u+.067,.154,.079,493+333*next(),.49);
  }
  for(const t of [.26,.31,.35,.398,.458,.508])wind(stamp(t),.45,.186);
  friction(stamp(.562),1.426,.276,.113);
 }else if(material==='classic'){
  friction(stamp(.32),stamp(.524)-stamp(.32),.36,.036,.84);
  for(let j=0;j<11;j++)impulse(stamp(.351+j*.013),.192,.107,85+24*next(),.55);
  const bolt=stamp(.504);
  impulse(bolt,.694,.391,65,.48);
  impulse(bolt+.053,.42,.236,114,.69);
  friction(bolt+.015,.732,.41,.065);
  impulse(stamp(.552),.312,.19,186,.56);
  impulse(stamp(.562),.21,.17,569,.47);
 }
 aside(material,take,stamp,tools);
}
export function soundtrack(material,film,tools){
 const {hit,impulse,wind,friction,next}=tools;
 const {type,take}=film;
 const start=hit(.13),launch=hit(.312),impact=hit(.57);
 const period=impact-start;
 const run=type==='R'||type==='P';
 const mass=type==='C'||type==='E'||type==='K';
 if(material==='cyber'){
  // Reactor charge, mechanical latch, exhaust and the shock front.
  wind(start,period*.86,.34);
  friction(start+.015,period,.31,.041);
  for(let j=0;j<5;j++)friction(hit(.169+j*.029),.176,.12+j*.047,.026+j*.016);
  if(!run){
   impulse(launch-.044,.092,.135,434,.69);
   impulse(launch,.465,.345,mass?68:102,.37);
   impulse(launch+.011,.183,.24,132,.81);
   friction(launch,.782,.39,.11);
  }
  const sheets=type==='R'?5:take===2?3:1;
  for(let j=0;j<sheets;j++){
   const t=run?hit(.234+j*.069):hit(.312-j*.027);
   wind(t-.046,.47,.34);
   friction(t,.27,.241,.09+.018*next());
   impulse(t,.184,.161,87+15*next(),.64);
  }
  wind(impact-.263,.44,.58);
  impulse(impact+.016,.49,.235,66,.59);
  friction(impact+.06,.92,.163,.109);
 }else if(material==='plastic'){
  if(type==='H'||type==='K')rotors(start,impact+.42,.42,tools);
  else if(type==='P'){
   for(let i=0;i<9;i++)friction(hit(.15+i*.046),.156,.264,.097);
  }else{
   for(let at=start;at<impact;at+=.091+next()*.014){
    impulse(at,.106,.118,68+12*next(),.71);
    friction(at,.137,.153,.052);
   }
   wind(hit(.162),period,.246);
  }
  if(type!=='R'){
   const t=type==='P'?hit(.482):launch;
   const n=take===2?3:1;
   for(let j=0;j<n;j++){
    const fire=t-.104*j;
    impulse(fire,mass?.52:.286,mass?.48:.25,mass?66:138,.53);
    impulse(fire+.008,.091,.32,273,.86);
    friction(fire+.039,mass?.975:.421,.35,.084);
    wind(fire+.012,.52,.231);
   }
   wind(impact-.23,.34,.43);
  }
  impulse(impact,.643,.277,62,.52);
  friction(impact+.027,.527,.173,.166);
 }else if(material==='jade'){
  // Broken sheets of water and individual beads in their wake.
  wind(start,period,.31);
  for(let j=0;j<27;j++){
   const u=(j+.24*next())/27;
   friction(start+u*period,.28+.13*next(),.14+.06*u,.09+.04*next(),.154);
   if(j%6===0)wind(start+u*period,.371,.195);
  }
  impulse(launch,.542,.21,88,.72);
  wind(launch,.481,.355);
  wind(impact-.432,.55,.509);
  friction(impact,.561,.372,.141);
  for(let j=0;j<18;j++){
   const u=j/18;
   const at=impact+.017+u*(.78+.14*next());
   friction(at,.137,.156*(1-u),.181);
   impulse(at,.069,.043*(1-u),641+386*next(),.63);
  }
 }else{
  if(type==='R'||type==='E')for(let i=0;i<14;i++){
   const mark=hit(.161+.028*i);
   impulse(mark,.195,.131,91+27*next(),.6);
   friction(mark+.048,.241,.184,.063);
  }
  const n=take===2?3:1;
  for(let i=0;i<n;i++){
   const when=hit(.312-.027*i);
   impulse(when,.245,.19,130+35*next(),.47);
   impulse(when+.027,.186,.101,326,.64);
   friction(when,.54,.33,.095);
  }
  if(type==='C'){
   impulse(launch,.56,.437,63,.63);
   friction(launch,.994,.371,.063);
  }
  if(type==='H'||type==='P')for(let i=0;i<11;i++){
   const beat=hit(.142+.039*i);
   friction(beat,.176,.216,.102);
   impulse(beat,.122,.14,146,.42);
  }
  wind(impact-.317,.476,.44);
  impulse(impact,.272,.241,119,.67);
 }
}
