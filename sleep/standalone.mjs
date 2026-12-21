import {mountSleep} from './app.mjs?v=13'

mountSleep(document.body)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./offline.js?v=13').catch(()=>{})
