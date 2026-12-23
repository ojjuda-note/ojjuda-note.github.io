import {mountSleep} from './app.mjs?v=19'

mountSleep(document.body)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./offline.js?v=19').catch(()=>{})
