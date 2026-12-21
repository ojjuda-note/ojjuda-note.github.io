import {mountSleep} from './app.mjs?v=15'

mountSleep(document.body)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./offline.js?v=15').catch(()=>{})
