const mediaNames = new Set([
  "walk", "home", "coffee", "book", "travel", "together",
  "personality", "emotion", "intimacy", "calm", "art", "sport",
  "music", "camera",
]);

export function visualMedia(name:string):string {
  return "/features/pajang/assets/visuals/"+(mediaNames.has(name)?name:"art")+".webp";
}

const interestMedia:Record<string,string> = {
  vinyl:"music", coffee:"coffee", walk:"walk", camera:"camera", book:"book", tennis:"sport",
};

export function interestVisual(interest:string):string {
  return visualMedia(interestMedia[interest]??"art");
}

// An image is an illustration of the choice, never a replacement for its
// wording. Prefer concrete activities. Abstract or newly edited answers use
// the question's general subject, with neutral artwork as the final fallback.
const choiceMedia:readonly [RegExp,string][] = [
  [/산책|걷[고는기며]|걸[어으]|공원|숲길|한강|등산/,"walk"],
  [/독서|도서관|책방|서점|소설|시집|책[을이가과장]|책\s*읽/,"book"],
  [/커피|카페|원두|티타임|차\s*한\s*잔|찻집/,"coffee"],
  [/운동|테니스|배드민턴|볼링|헬스|러닝|달리기|자전거|수영|스키|스케이트/,"sport"],
  [/사진|카메라|필름|촬영/,"camera"],
  [/음악|음반|노래|콘서트|공연|재생목록/,"music"],
  [/여행|바다|해변|드라이브|비행기|기차|낯선\s*(동네|도시|곳)|풍경/,"travel"],
  [/전시|미술|그림|그리기|공예|도자기|수채화|스케치/,"art"],
  [/명상|호흡|마음[을이]\s*(가라앉|정리)|차분히\s*(생각|기다)|혼자\s*생각/,"calm"],
  [/포옹|손[을\s]*잡|스킨십|키스/,"intimacy"],
  [/친구[와랑를]|사람[을들]\s*만|함께\s*(만나|이야기|식사)|대화|이야기[를해]|식사|저녁\s*약속/,"together"],
  [/집에서|집에\s*(머물|있|돌아|가서)|집콕|소파|낮잠|침대|잠을|잠자|휴식|쉬[고는기며어]/,"home"],
];

export function choiceVisual(choice:string,context=""):string {
  const activity=choiceMedia.find(([pattern])=>pattern.test(choice));
  if(activity)return visualMedia(activity[1]);
  if(/성인\s*취향|스킨십|친밀감/.test(context))return visualMedia("intimacy");
  if(/연애|관계|친구|가족/.test(context))return visualMedia("together");
  if(/감정|마음/.test(context))return visualMedia("emotion");
  if(/성격|성향/.test(context))return visualMedia("personality");
  return visualMedia("art");
}
