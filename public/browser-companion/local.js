import {mount} from './widget.js';
mount({
  css:'/browser-companion/companion.css',
  prefs:{
    get:()=>localStorage.getItem('browser-cat-greeting'),
    set:minutes=>localStorage.setItem('browser-cat-greeting',minutes)
  }
});
