import {mountSleep} from './app.mjs?v=10'

mountSleep(document.body)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./offline.js?v=10').catch(()=>{})
