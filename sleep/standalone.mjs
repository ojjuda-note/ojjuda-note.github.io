import {mountSleep} from './app.mjs?v=16'

mountSleep(document.body)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./offline.js?v=16').catch(()=>{})
