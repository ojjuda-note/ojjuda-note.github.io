// Presentation only: every displayed part is an unchanged slice of the source.
type SentenceBreak = {at:number; mark:string};
const quotes:Record<string,string> = {'"':'"',"'":"'","“":"”","‘":"’","「":"」","『":"』","《":"》","〈":"〉"};
const brackets:Record<string,string> = {"(":")","[":"]","{":"}"};

function sentenceBreaks(text:string):SentenceBreak[] {
  const breaks:SentenceBreak[]=[];
  const stack:{end:string;quote:boolean}[]=[];
  for(let index=0;index<text.length;index++){
    const char=text[index],top=stack[stack.length-1];
    if(top?.quote){
      if(char==="\\"){index++;continue;}
      if(char===top.end)stack.pop();
      continue;
    }
    // An apostrophe within a word does not open a quotation.
    const apostrophe=char==="'"&&/[\p{L}\p{N}]/u.test(text[index-1]??"")&&/[\p{L}\p{N}]/u.test(text[index+1]??"");
    if(quotes[char]&&!apostrophe){stack.push({end:quotes[char],quote:true});continue;}
    if(brackets[char]){stack.push({end:brackets[char],quote:false});continue;}
    if(")]}".includes(char)){
      if(top?.end!==char)return [];
      stack.pop();continue;
    }
    if(stack.length||!/[.!?。！？]/.test(char))continue;
    let end=index+1;
    while(end<text.length&&/[.!?。！？]/.test(text[end]))end++;
    const mark=text.slice(index,end);
    const before=text[index-1]??"";
    index=end-1;
    // A number, abbreviation or trailing dots is not a reliable sentence boundary.
    if(mark.includes("..")||(char==="."&&!/[가-힣]/.test(before)))continue;
    if(!/\s/.test(text[end]??""))continue;
    while(end<text.length&&/\s/.test(text[end]))end++;
    if(end<text.length)breaks.push({at:end,mark});
  }
  // An incomplete quote or bracket makes an apparent boundary ambiguous.
  return stack.length?[]:breaks;
}

export function splitQuestionCopy(text:string):{context:string;title:string} {
  const breaks=sentenceBreaks(text);
  const last=breaks[breaks.length-1];
  // Keep multiple questions equally prominent instead of choosing one for the member.
  if(!last||!/[?？]\s*$/.test(text)||breaks.some(part=>/[?？]/.test(part.mark)))return {context:"",title:text};
  return {context:text.slice(0,last.at),title:text.slice(last.at)};
}

export function splitChoiceCopy(text:string):{lead:string;detail:string} {
  const first=sentenceBreaks(text)[0];
  return first?{lead:text.slice(0,first.at),detail:text.slice(first.at)}:{lead:text,detail:""};
}

export function QuestionCopy({text}:{text:string}) {
  const {context,title}=splitQuestionCopy(text);
  return <>{context&&<span className="pj-question-context">{context}</span>}<span className="pj-question-title">{title}</span></>;
}

export function ChoiceCopy({text}:{text:string}) {
  const {lead,detail}=splitChoiceCopy(text);
  return <><strong className="pj-answer-copy-lead">{lead}</strong>{detail&&<span className="pj-answer-copy-detail">{detail}</span>}</>;
}
