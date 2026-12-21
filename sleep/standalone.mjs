import {mountSleep} from './app.mjs?v=11'

mountSleep(document.body)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./offline.js?v=11').catch(()=>{})
