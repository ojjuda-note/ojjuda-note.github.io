import {mountSleep} from './app.mjs?v=14'

mountSleep(document.body)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./offline.js?v=14').catch(()=>{})
