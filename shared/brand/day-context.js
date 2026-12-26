(() => {
  const days={
    "01-01":"새해 첫날 · 오늘의 작은 목표를 정해 보세요.",
    "12-24":"크리스마스 이브 · 소중한 사람에게 안부를 전해 보세요.",
    "12-25":"크리스마스 · 따뜻한 하루의 순간을 남겨 보세요.",
    "12-31":"올해 마지막 날 · 기억에 남는 순간을 돌아보세요."
  };
  let timer;
  const copy=()=>days[new Date(Date.now()+9*3600000).toISOString().slice(5,10)]||"";
  const refresh=()=>{clearTimeout(timer);const str=copy();for(const el of document.querySelectorAll("[data-ojjuda-day-context]")){el.textContent=str;el.hidden=!str;}timer=setTimeout(refresh,60000);};
  window.OjjudaDayContext=Object.freeze({copy,refresh});
  document.addEventListener("DOMContentLoaded",refresh,{once:true});
  document.addEventListener("visibilitychange",refresh);
  window.addEventListener("pageshow",refresh);
  refresh();
})();
