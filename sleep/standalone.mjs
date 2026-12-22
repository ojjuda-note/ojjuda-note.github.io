import {mountSleep} from './app.mjs?v=17'

mountSleep(document.body)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./offline.js?v=17').catch(()=>{})
