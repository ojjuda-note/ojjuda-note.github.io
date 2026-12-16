import {el} from './reading-ui.js';

export async function showStories(url,signal){
  const params=url.searchParams;
  const section=params.has('photo') || params.get('section')==='gallery' ? 'gallery'
    : params.get('section')==='depth' ? 'depth' : params.get('section')==='journal' ? 'journal' : 'stories';
  const titles={stories:'별·별자리',gallery:'NASA 사진',depth:'먼 우주',journal:'우주 소식'};
  document.title=(section==='stories'?'':titles[section]+' · ')+'별 이야기 · 오쭈다 별보기';
  for(const tab of document.querySelectorAll('.story-sections a')){
    if(tab.dataset.section===section)tab.setAttribute('aria-current','page');
    else tab.removeAttribute('aria-current');
  }
  document.querySelector('[data-skin="depth"]').media=section==='depth'?'all':'not all';
  const page=el('main',undefined,section==='depth'?'voyage':'page');
  page.id='page';
  document.getElementById('page').replaceWith(page);
  if(section==='depth'){
    page.append(document.getElementById('depth-content').content.cloneNode(true));
    const {renderDepth}=await import('./depth.js');
    if(!signal.aborted)renderDepth(signal);
  }else{
    page.append(el('h1',titles[section],'sr'));
    if(section==='journal'){
      const {renderJournal}=await import('./journal.js?v=20261216-night2');
      if(!signal.aborted)renderJournal(page,signal);
    }else if(section==='gallery'){
      const {renderGallery}=await import('./gallery-page.js?v=20261216-sky1-hero1');
      if(!signal.aborted)await renderGallery(page,params,signal);
    }else{
      const {renderStories}=await import('./stories-page.js?v=20261216-sky1-hero1');
      if(!signal.aborted)await renderStories(page,params,signal);
    }
  }
}
