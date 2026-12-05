// Fixed English descriptions because the hosted gte-small encoder supports English.
export const descriptions = {
  luxury: 'A special occasion at an elegant hotel lounge, fine dining restaurant or refined tasting menu. An unhurried upscale evening indoors.',
  dynamic: 'An active date together: bowl at indoor lanes, play at an arcade or skate at an ice rink. Outdoors enjoy cycling, skiing, sledding, a water park or a theme park ride.',
  fishing: 'Go fishing together at an angling pond, a fishing pier or on a guided boat. Cast a line and wait for a bite during a leisurely outing by the water in calm, dry weather.',
  hiking: 'Hike up a mountain trail together on foot, follow a ridge and climb towards a summit. A physically active daylight outing with several hours on a dry trail in fair weather.',
  healing: 'A peaceful daytime walk outdoors through a garden, woodland trail, botanical park or riverside promenade. Enjoy fresh air, nature and a leisurely pace on foot.',
  art: 'A cultural date indoors at an art gallery, museum, exhibition hall, theater or live performance. Explore a collection and enjoy sheltered spaces.',
  craft: 'A hands-on workshop indoors. Make pottery, rings, woodwork, perfume, leather or glass together in a studio at a reserved time.',
  night: 'An evening walk after sunset for sparkling city lights, an illuminated bridge, a night market or a night view from an observatory.',
  drive: 'A scenic drive together by car along a coastal road, tree-lined avenue or lakeside highway. Stop at viewpoints between car journeys.',
  foodie: 'A lunch or dinner date at restaurants. Explore local food specialties, traditional cuisine and delicious meals together indoors.',
  cafe: 'A short relaxed indoor date for coffee, tea, cake or dessert. Sit and talk together at a cozy cafe or bakery.',
  festival: 'An outing at a scheduled local festival, street fair or cultural celebration. Enjoy lively music, outdoor booths, crowds and performances.'
};
const transportPhrases = {
  walk:'Nearby destinations within easy walking distance.',
  traffic:'Travel by bus or subway to accessible local destinations.',
  car:'A road trip by car with stops at scenic viewpoints between destinations.'
};
const budgetPhrases = {low:'Prefer free public parks, affordable exhibitions or inexpensive neighborhood food.',mid:'A moderate spending budget.', high:'An upscale special occasion.',any:''};
const weatherPhrases = {
  rain:'A rainy-day date indoors: browse a museum exhibition, join a craft workshop, or share a warm meal or coffee in a cozy cafe.',
  snow:'A snowy-day date in a warm indoor space: enjoy art or hands-on crafts, hot food and coffee.',
  hot:'On a hot day, cool down inside an air-conditioned gallery, museum or cafe.',
  cold:'In cold weather, enjoy warm interiors at a gallery, workshop, restaurant or cafe.',
  fair:'Fine weather for a nature walk, an outdoor adventure such as fishing by the water or hiking a mountain trail, scenic viewpoints and open-air festivals.',
  unknown:''
};
const conditionIds = Object.keys(weatherPhrases);
const activityNames = {
  fishing:'fishing', hiking:'hiking mountain trails', rides:'amusement park rides',
  bowling:'bowling', arcade:'arcade games', skating:'ice skating', skiing:'skiing',
  sledding:'sledding', waterpark:'water parks', craft:'hands-on craft workshops',
  art:'museums and art exhibitions', walk:'gentle walks', drive:'scenic drives',
  cafe:'relaxed cafes', foodie:'exploring local restaurants', night:'night views', festival:'festivals'
};
const fields = ['likedActivities','theme','transport','pace','budget','startTime','endTime','conditions','availableThemes'];
function minutes(value) {
  if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return NaN;
  return Number(value.slice(0,2))*60+Number(value.slice(3));
}
function enums(list, allowed, limit) {
  return Array.isArray(list) && list.length>0 && list.length<=limit && list.every(x=>allowed.includes(x));
}
export function readProfile(input) {
  if (!input || Array.isArray(input) || typeof input !== 'object' ||
      Object.keys(input).some(key=>!fields.includes(key))) return null;
  const {theme,transport,pace,budget,conditions,availableThemes}=input;
  const ids=Object.keys(descriptions);
  const likes=input.likedActivities??[];
  if(!Array.isArray(likes)||likes.length>Object.keys(activityNames).length||
      !likes.every(id=>typeof id==='string'&&Object.hasOwn(activityNames,id))) return null;
  const liked=Object.keys(activityNames).filter(id=>likes.includes(id)).map(id=>activityNames[id]);
  const start=minutes(input.startTime), end=minutes(input.endTime);
  if (!(theme==='auto'||ids.includes(theme)) || !Object.hasOwn(transportPhrases,transport) || typeof transport!=='string' ||
      !['normal','slow'].includes(pace) || !Object.hasOwn(budgetPhrases,budget) || typeof budget!=='string' ||
      !Number.isFinite(start) || !Number.isFinite(end) || end-start<60 ||
      !enums(conditions,conditionIds,12) || !enums(availableThemes,ids,ids.length) ||
      new Set(availableThemes).size!==availableThemes.length) return null;
  const weather=conditionIds.filter(k=>conditions.includes(k) && k!=='unknown');
  const when=start<360?'Early morning before sunrise.':start<690?'A morning outing.':start<840?'Meet for lunch.':
    start<1020?'Meet in the afternoon.':start<1140?'Meet for an evening outing around dinner.':'Meet at night after sunset.';
  const endPhrase=end>=1140?'The date continues after dark.':end<1020?'Finish in daylight.':'';
  const duration=end-start<=150?'A short outing for one or two nearby stops.':
    end-start>=360?'A long outing with several stops.':'Several hours together.';
  const phrases=[
    ...(liked.length?['Favorite date activities: '+liked.join(', ')+'.']:[]),
    ...(theme==='auto'?[]:[descriptions[theme]]), ...weather.map(k=>weatherPhrases[k]), when,endPhrase,duration,
    pace==='slow'?'A peaceful, unhurried date for conversation and sitting down between stops.':'', transportPhrases[transport],budgetPhrases[budget]
  ];
  // This bounded descriptor also serves as the cache key. Minutes, order and duplicate weather flags do not fragment it.
  return {query:phrases.filter(Boolean).join(' '), ids:availableThemes};
}
