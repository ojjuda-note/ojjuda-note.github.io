import {mountSleep} from './app.mjs?v=18'

mountSleep(document.body)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./offline.js?v=18').catch(()=>{})
