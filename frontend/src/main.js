import { createApp } from 'vue';
import router from './router/index.js';
import App from './App.vue';

import './styles/main.css';
import './styles/animations.css';
import './styles/glass.css';

const app = createApp(App);
app.use(router);
app.mount('#app');
