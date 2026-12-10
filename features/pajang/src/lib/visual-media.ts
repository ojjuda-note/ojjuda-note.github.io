const mediaNames = new Set([
  "walk", "home", "coffee", "book", "travel", "together",
  "personality", "emotion", "intimacy", "calm", "art", "sport",
  "music", "camera", "night-call",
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

// Scenes are reviewed against the whole question. A word such as "쉬는" in
// an answer does not make a sofa an explanation of that answer. New or edited
// questions stay text-only until a matching scene has been reviewed.
const questionScenes = new Map([
  ["급한 일이 아닌데 늦은 밤 전화가 오면 어떻게 하나요?","night-call"],
]);

export function questionVisual(prompt:string):string|undefined {
  const scene=questionScenes.get(prompt.replace(/\s+/g," ").trim());
  return scene?visualMedia(scene):undefined;
}
