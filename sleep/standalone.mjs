import {mountSleep} from './app.mjs?v=9'

mountSleep(document.body)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./offline.js?v=9').catch(()=>{})
