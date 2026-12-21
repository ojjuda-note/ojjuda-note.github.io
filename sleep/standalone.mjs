import {mountSleep} from './app.mjs?v=8'

mountSleep(document.body)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./offline.js?v=8').catch(()=>{})
