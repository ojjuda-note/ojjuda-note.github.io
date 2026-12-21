import {mountSleep} from './app.mjs?v=12'

mountSleep(document.body)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./offline.js?v=12').catch(()=>{})
