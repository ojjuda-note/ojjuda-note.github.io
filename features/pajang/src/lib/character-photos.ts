import manifest from "./character-photo-manifest.json";

// Only photographs that passed the visual review enter this list. An outfit
// keeps its existing ID, ownership and miniature; the privacy character has
// no human photograph.
const ready = new Set(manifest.ids as number[]);
export function characterPhoto(id:number,high=false):string|undefined {
  if(!Number.isInteger(id)||id===201||!ready.has(id))return undefined;
  return "/features/pajang/assets/character-photos-"+manifest.revision+"/"+id+(high?"":"-thumb")+".webp";
}
